import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { AggregateField, FieldPath } from "firebase-admin/firestore";
import { readPredictionCatalogue } from "./catalogue.js";
import {
  PREDICT_CONFIG,
  PREDICT_VERDICTS,
  PREDICT_DEADLINE_POLICY,
  PREDICT_PENDING_RELEASE_POLICY,
  releasePredictionCutoff,
  predictTopFive,
  eligiblePredictionMovies,
  validPredictMovieId,
  validOpening,
  challengeState,
} from "../../utils/predict.js";
const fail = (status, message) => Object.assign(new Error(message), { status });
// Keep Auth on the same CommonJS Admin registry as the app/Firestore wrappers.
// A literal lazy require is also traceable by the serverless dependency packager.
const require = createRequire(import.meta.url);
const invalidSessionCodes = new Set([
  "auth/argument-error", "auth/invalid-argument", "auth/invalid-id-token",
  "auth/id-token-expired", "auth/id-token-revoked", "auth/user-disabled",
  "auth/user-not-found", "auth/tenant-id-mismatch",
]);
const hash = (value) => createHash("sha256").update(value).digest("hex");
const memberRef = (db, uid, id) =>
  db.doc(`predict_members/${uid}/entries/${id}`);
const publicProfile = (profile) =>
  profile &&
  profile.isProfileSetup !== false &&
  !profile.isSuspended &&
  !profile.isShadowBanned &&
  !profile.accountDeletionPending &&
  !profile.isPrivate &&
  !profile.isDeactivated &&
  typeof profile.username === "string";
const cleanMovie = (movie) => ({
  movieId: movie.movieId,
  title: movie.title,
  posterPath: movie.posterPath || null,
  releaseDate: movie.releaseDate || null,
  eventId: movie.eventId,
  totalInterested: movie.totalInterested ?? null,
});
// Only an open TBA challenge may adopt its first verified release date.
// Dated/paused challenges keep the existing fail-closed revision policy.
function announcedReleaseChallenge(challenge, movie, now) {
  if (!challenge || !movie || challenge.status !== "open" ||
      challenge.deadlinePolicy !== PREDICT_PENDING_RELEASE_POLICY ||
      challenge.releaseDateSnapshot !== null || challenge.deadlineAt !== null ||
      challenge.firstShowAt !== null || challenge.eventId !== movie.eventId)
    return challenge;
  const deadlineAt = releasePredictionCutoff(movie.releaseDate);
  if (!deadlineAt) return challenge;
  return { ...challenge, movie: cleanMovie(movie), releaseDateSnapshot: movie.releaseDate,
    deadlineAt, deadlinePolicy: PREDICT_DEADLINE_POLICY,
    revision: challenge.revision + 1, updatedAt: now.toISOString() };
}
function publicChallenge(challenge, movie, now) {
  const state = challengeState(challenge, movie, now);
  return {
    ...state,
    ...(challenge
      ? {
          movieId: challenge.movieId,
          opensAt: challenge.opensAt,
          deadlineAt: challenge.deadlineAt,
          revision: challenge.revision,
          resultStatus: challenge.resultStatus || "unresolved",
          actualOpeningLakh: challenge.actualOpeningLakh ?? null,
          actualVerdict: challenge.actualVerdict ?? null,
        }
      : {}),
  };
}
function cursorValue(value) {
  if (!value) return null;
  try {
    if (typeof value !== "string" || value.length > 600) throw Error();
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString());
    if (
      !Number.isFinite(Date.parse(parsed.at)) ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(parsed.id)
    )
      throw Error();
    return parsed;
  } catch {
    throw fail(400, "Invalid page cursor.");
  }
}
const nextCursor = (doc) =>
  Buffer.from(
    JSON.stringify({ at: doc.data().submittedAt, id: doc.id }),
  ).toString("base64url");
export function createPredictService({
  db,
  authApp,
  catalogue = () => readPredictionCatalogue(db,clock()),
  clock = () => new Date(),
  verify = (token) => require("firebase-admin/auth").getAuth(authApp).verifyIdToken(token, true),
} = {}) {
  async function identity(req, { deleting = false } = {}) {
    const token = (req.headers?.authorization || "").match(
      /^Bearer (\S{1,16000})$/,
    )?.[1];
    if (!token) throw fail(401, "Sign in to continue.");
    let account;
    try {
      account = await verify(token);
    } catch (error) {
      if (invalidSessionCodes.has(error?.code))
        throw fail(401, "Your session expired. Please sign in again.");
      // SDK startup, permissions and provider outages are server failures, not
      // proof that a member's valid session expired. Never log tokens/messages.
      console.error("predict_identity_unavailable", { code: typeof error?.code === "string" ? error.code : "auth/provider-unavailable" });
      const code = /^(?:(?:auth|app)\/[a-z-]+|ERR_[A-Z_]+|MODULE_NOT_FOUND)$/.test(error?.code || "")
        ? error.code : error instanceof TypeError ? "AUTH_SDK_TYPE_ERROR" : "AUTH_PROVIDER_UNAVAILABLE";
      throw Object.assign(fail(503, "We couldn’t check your session. Please try again; your draft is preserved."), { diagnostic: code });
    }
    if (typeof account.uid !== "string" || !/^[^/]{1,128}$/.test(account.uid))
      throw fail(401, "Invalid session.");
    const profile = (await db.doc(`users/${account.uid}`).get()).data();
    if (deleting) return { uid: account.uid, authTime: account.auth_time };
    if (!publicProfile(profile))
      throw fail(403, "Your account is unavailable for predictions.");
    if (
      profile.requiresEmailVerification === true &&
      account.email_verified !== true
    )
      throw fail(403, "Verify your email to submit predictions.");
    return { uid: account.uid, profile };
  }
  async function throttle(uid) {
    const ref = db.doc(`predict_members/${uid}`),
      now = +clock();
    await db.runTransaction(async (tx) => {
      const old = (await tx.get(ref)).data() || {},
        active = now - (old.rateAt || 0) < 60000,
        count = active ? old.rateCount || 0 : 0;
      if (count >= 40)
        throw fail(429, "Please wait a minute before trying again.");
      tx.set(ref, {
        ...old,
        rateAt: active ? old.rateAt : now,
        rateCount: count + 1,
      });
    });
  }
  async function ensureChallenge(movie) {
    const ref = db.doc(`predict_challenges/${movie.movieId}`),
      existing = (await ref.get()).data();
    if (existing && announcedReleaseChallenge(existing, movie, clock()) === existing) return existing;
    const deadlineAt = releasePredictionCutoff(movie.releaseDate),
      now = clock(),
      pendingRelease = movie.releaseDate === null && movie.upcoming === true;
    if (!existing && !pendingRelease && (!deadlineAt || Date.parse(deadlineAt) <= +now)) return null;
    return db.runTransaction(async (tx) => {
      const old = (await tx.get(ref)).data();
      if (old) {
        const next = announcedReleaseChallenge(old, movie, now);
        if (next !== old) tx.set(ref, next);
        return next;
      }
      const challenge = {
        movieId: movie.movieId,
        movie: cleanMovie(movie),
        eventId: movie.eventId,
        releaseDateSnapshot: movie.releaseDate,
        metric: PREDICT_CONFIG.metric,
        verdictMetric: PREDICT_CONFIG.verdictMetric,
        opensAt: now.toISOString(),
        deadlineAt,
        firstShowAt: null,
        deadlinePolicy: pendingRelease ? PREDICT_PENDING_RELEASE_POLICY : PREDICT_DEADLINE_POLICY,
        status: "open",
        revision: 1,
        resultStatus: "unresolved",
        actualOpeningLakh: null,
        actualVerdict: null,
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
        configuredBy: "approved-release-cutoff-policy",
      };
      tx.set(ref, challenge);
      return challenge;
    });
  }
  async function rankedMovies(data) {
    const pool = { ...data, windowDays: Number(process.env.PREDICT_WINDOW_DAYS || 120) }, now = clock();
    const counts = Object.fromEntries(await Promise.all(eligiblePredictionMovies(pool, now).map(async movie => {
      const snapshot = await db.collection(`predict_communities/${movie.movieId}/entries`)
        .aggregate({ predictionCount: AggregateField.count() }).get();
      const count = snapshot.data().predictionCount;
      if (!Number.isSafeInteger(count) || count < 0)
        throw fail(503, 'Prediction rankings are temporarily unavailable.');
      return [movie.movieId, count];
    })));
    return { movies: predictTopFive(pool, now, counts), counts };
  }
  async function discovery() {
    const data = await catalogue();
    if (!data)
      throw fail(503, "The movie catalogue is temporarily unavailable. Please retry.");
    const { movies, counts } = await rankedMovies(data);
    const rows = await Promise.all(
      movies.map(async (movie, index) => ({
        movie: cleanMovie(movie),
        rank: index + 1,
        predictionCount: counts[movie.movieId],
        challenge: publicChallenge(
          await ensureChallenge(movie),
          movie,
          clock(),
        ),
      })),
    );
    return {
      movies: rows,
      status: data.status,
      sourceUpdatedAt: data.sourceUpdatedAt,
      config: PREDICT_CONFIG,
    };
  }
  async function movie(id) {
    if (!validPredictMovieId(id)) throw fail(400, "Invalid movie.");
    let challenge = (await db.doc(`predict_challenges/${id}`).get()).data();
    let data = null;
    try {
      data = await catalogue();
    } catch {
      /* Saved challenge identities remain reachable during catalogue outages. */
    }
    const current = data?.movies.find((movie) => movie.movieId === id);
    if (
      current &&
      (challenge?.deadlinePolicy === PREDICT_PENDING_RELEASE_POLICY || !challenge &&
        (await rankedMovies(data)).movies.some((movie) => movie.movieId === id))
    )
      challenge = await ensureChallenge(current);
    const snapshot = current || challenge?.movie;
    if (!snapshot) throw fail(404, "This prediction film is unavailable.");
    return {
      movie: cleanMovie(snapshot),
      challenge: publicChallenge(challenge, current, clock()),
      config: PREDICT_CONFIG,
    };
  }
  async function submit(account, body) {
    if (
      !body ||
      Object.keys(body).some(
        (key) => !["action", "requestId", "predictions"].includes(key),
      ) ||
      typeof body.requestId !== "string" ||
      !/^[A-Za-z0-9_-]{16,80}$/.test(body.requestId) ||
      !Array.isArray(body.predictions) ||
      body.predictions.length < 1 ||
      body.predictions.length > 5
    )
      throw fail(400, "Select one to five complete predictions.");
    const seen = new Set();
    for (const row of body.predictions) {
      if (
        !row ||
        Object.keys(row).some(
          (key) =>
            !["movieId", "openingLakh", "verdict", "version"].includes(key),
        ) ||
        !validPredictMovieId(row.movieId) ||
        !validOpening(row.openingLakh) ||
        !PREDICT_VERDICTS.includes(row.verdict) ||
        !Number.isSafeInteger(row.version) ||
        row.version < 0 ||
        seen.has(row.movieId)
      )
        throw fail(400, "Check each collection amount and verdict.");
      seen.add(row.movieId);
    }
    const receipt = db.doc(
        `predict_members/${account.uid}/requests/${body.requestId}`,
      ),
      digest = hash(JSON.stringify(body.predictions));
    const prior = (await receipt.get()).data();
    if (prior) {
      if (prior.digest !== digest)
        throw fail(409, "This submission request has already been used.");
      return { ...prior.result, replayed: true };
    }
    const data = await catalogue();
    if (!data)
      throw fail(
        503,
        "We could not verify release information. Your drafts are preserved.",
      );
    const canonical = new Map(
      data.movies.map((movie) => [movie.movieId, movie]),
    );
    await throttle(account.uid);
    return db.runTransaction(async (tx) => {
      const existingReceipt = (await tx.get(receipt)).data();
      if (existingReceipt) {
        if (existingReceipt.digest !== digest)
          throw fail(409, "This submission request has already been used.");
        return { ...existingReceipt.result, replayed: true };
      }
      const challenges = await Promise.all(
        body.predictions.map((row) =>
          tx.get(db.doc(`predict_challenges/${row.movieId}`)),
        ),
      );
      const own = await Promise.all(
        body.predictions.map((row) =>
          tx.get(memberRef(db, account.uid, row.movieId)),
        ),
      );
      // Re-read profile in the same transaction so a concurrent account restriction
      // cannot race an authenticated submission.
      const profile = (await tx.get(db.doc(`users/${account.uid}`))).data();
      if (!publicProfile(profile))
        throw fail(403, "Your account is unavailable for predictions.");
      const now = clock(),
        at = now.toISOString(),
        results = [];
      for (let index = 0; index < body.predictions.length; index++) {
        const row = body.predictions[index],
          old = own[index].data(),
          current = canonical.get(row.movieId),
          storedChallenge = challenges[index].data(),
          challenge = announcedReleaseChallenge(storedChallenge, current, now),
          state = challengeState(challenge, current, now);
        if (challenge !== storedChallenge)
          tx.set(db.doc(`predict_challenges/${row.movieId}`), challenge);
        if (!state.accepting) {
          results.push({
            movieId: row.movieId,
            status: "closed",
            message: state.reason,
          });
          continue;
        }
        if (
          old &&
          old.openingLakh === row.openingLakh &&
          old.verdict === row.verdict
        ) {
          results.push({
            movieId: row.movieId,
            status: "saved",
            prediction: old,
            unchanged: true,
          });
          continue;
        }
        if ((old?.version || 0) !== row.version) {
          results.push({
            movieId: row.movieId,
            status: "conflict",
            message:
              "This prediction changed in another session. Reload your saved prediction.",
            prediction: old || null,
          });
          continue;
        }
        const prediction = {
          movieId: row.movieId,
          userId: account.uid,
          movie: cleanMovie(current),
          metric: PREDICT_CONFIG.metric,
          verdictMetric: PREDICT_CONFIG.verdictMetric,
          openingLakh: row.openingLakh,
          verdict: row.verdict,
          submittedAt: old?.submittedAt || at,
          updatedAt: at,
          version: (old?.version || 0) + 1,
          status: "active",
          challengeRevision: challenge.revision,
          editCount: (old?.editCount || 0) + (old ? 1 : 0),
        };
        tx.set(memberRef(db, account.uid, row.movieId), prediction);
        tx.set(
          db.doc(
            `predict_communities/${row.movieId}/entries/${hash(account.uid)}`,
          ),
          prediction,
        );
        if (old)
          tx.set(
            db.doc(
              `predict_members/${account.uid}/entries/${row.movieId}/edits/${prediction.version}`,
            ),
            {
              openingLakh: old.openingLakh,
              verdict: old.verdict,
              updatedAt: old.updatedAt,
              replacedAt: at,
            },
          );
        results.push({
          movieId: row.movieId,
          status: "saved",
          prediction,
          edited: !!old,
        });
      }
      const result = { results };
      tx.set(receipt, {
        digest,
        result,
        createdAt: at,
        expiresAt: new Date(+now + 7 * 86400000),
      });
      return result;
    });
  }
  async function page(collection, cursor) {
    let query = collection
      .orderBy("submittedAt", "desc")
      .orderBy(FieldPath.documentId(), "desc")
      .limit(PREDICT_CONFIG.pageSize + 1);
    const after = cursorValue(cursor);
    if (after) query = query.startAfter(after.at, after.id);
    const result = await query.get(),
      docs = result.docs.slice(0, PREDICT_CONFIG.pageSize);
    return {
      docs,
      nextCursor:
        result.docs.length > PREDICT_CONFIG.pageSize
          ? nextCursor(docs.at(-1))
          : null,
    };
  }
  async function owned(account, ids) {
    await throttle(account.uid);
    if (
      !Array.isArray(ids) ||
      ids.length > 5 ||
      ids.some((id) => !validPredictMovieId(id))
    )
      throw fail(400, "Invalid films.");
    const entries = await Promise.all(
      ids.map(async (id) =>
        (await memberRef(db, account.uid, id).get()).data(),
      ),
    );
    return { predictions: entries.filter(Boolean) };
  }
  async function averages(ids, { includeTotal = false } = {}) {
    if (!Array.isArray(ids) || !ids.length || ids.length > 5 ||
        new Set(ids).size !== ids.length || ids.some(id => !validPredictMovieId(id)))
      throw fail(400, "Choose one to five valid prediction films.");
    const counts = new Map();
    const rows = await Promise.all(ids.map(async movieId => {
      if (!(await db.doc(`predict_challenges/${movieId}`).get()).exists) return null;
      // Each server-owned mirror is the user's current pick, replaced on edits
      // and removed on account deletion. Aggregate the full collection, never
      // a page of community results or the viewer's own predictions.
      const snapshot = await db.collection(`predict_communities/${movieId}/entries`)
        .aggregate({ predictionCount: AggregateField.count(),
          averageOpeningLakh: AggregateField.average("openingLakh") }).get();
      const { predictionCount, averageOpeningLakh } = snapshot.data();
      if (Number.isSafeInteger(predictionCount) && predictionCount >= 0)
        counts.set(movieId, predictionCount);
      // Product policy: show the numeric average for every nonempty cohort,
      // including one pick. Participant identities/records remain gated.
      return Number.isSafeInteger(predictionCount) && predictionCount > 0 &&
        Number.isFinite(averageOpeningLakh) && averageOpeningLakh >= PREDICT_CONFIG.minLakh &&
        averageOpeningLakh <= PREDICT_CONFIG.maxLakh
        ? { movieId, predictionCount, averageOpeningLakh } : null;
    }));
    const result = { averages: rows.filter(Boolean) };
    if (includeTotal) {
      // Count current community mirrors once across every configured film,
      // including films that have left the discovery Top 5. Never count the
      // member copy, edit history or submission receipts a second time.
      const challenges = await db.collection('predict_challenges').get();
      const totals = await Promise.all(challenges.docs.filter(doc => validPredictMovieId(doc.id)).map(async doc => {
        if (counts.has(doc.id)) return counts.get(doc.id);
        const snapshot = await db.collection(`predict_communities/${doc.id}/entries`)
          .aggregate({ predictionCount: AggregateField.count() }).get();
        return snapshot.data().predictionCount;
      }));
      if (totals.some(count => !Number.isSafeInteger(count) || count < 0))
        throw fail(503, 'Prediction totals are temporarily unavailable.');
      result.totalPredictions = totals.reduce((sum, count) => sum + count, 0);
    }
    return result;
  }
  async function mine(account, cursor) {
    await throttle(account.uid);
    const result = await page(
      db.collection(`predict_members/${account.uid}/entries`),
      cursor,
    );
    const entries = await Promise.all(
      result.docs.map(async (doc) => {
        const prediction = doc.data();
        const detail = await movie(prediction.movieId);
        return { ...prediction, challenge: detail.challenge };
      }),
    );
    return { predictions: entries, nextCursor: result.nextCursor };
  }
  async function community(account, id, cursor) {
    if (!validPredictMovieId(id)) throw fail(400, "Invalid movie.");
    const membership = (await memberRef(db, account.uid, id).get()).data();
    if (membership?.status !== "active" || membership.movieId !== id)
      throw fail(
        403,
        "Submit your prediction for this film to unlock its community.",
      );
    await throttle(account.uid);
    const result = await page(
      db.collection(`predict_communities/${id}/entries`),
      cursor,
    );
    const rows = await Promise.all(
      result.docs.map(async (doc) => {
        const entry = doc.data(),
          profile = (await db.doc(`users/${entry.userId}`).get()).data();
        if (!publicProfile(profile)) return null;
        return {
          id: doc.id,
          username: profile.username,
          displayName: profile.displayName || profile.username,
          avatar: profile.profileImageUrl || null,
          openingLakh: entry.openingLakh,
          verdict: entry.verdict,
          submittedAt: entry.submittedAt,
          updatedAt: entry.updatedAt,
          edited: entry.editCount > 0,
        };
      }),
    );
    return { predictions: rows.filter(Boolean), nextCursor: result.nextCursor };
  }
  async function configure(account, body) {
    if (account.profile.isAdmin !== true)
      throw fail(
        403,
        "Only Filmee administrators can configure prediction cutoffs.",
      );
    if (
      !body ||
      Object.keys(body).some(
        (key) =>
          ![
            "action",
            "movieId",
            "opensAt",
            "deadlineAt",
            "firstShowAt",
            "evidence",
            "status",
          ].includes(key),
      ) ||
      !validPredictMovieId(body.movieId) ||
      !["open", "paused"].includes(body.status) ||
      typeof body.evidence !== "string" ||
      body.evidence.trim().length < 10 ||
      body.evidence.length > 1000
    )
      throw fail(400, "Provide a verified movie cutoff and its source.");
    const data = await catalogue();
    const current = data?.movies.find(
      (movie) => movie.movieId === body.movieId,
    );
    if (!current) throw fail(400, "Choose a verified upcoming movie.");
    if (
      !["opensAt", "deadlineAt", "firstShowAt"].every(
        (key) =>
          typeof body[key] === "string" &&
          Number.isFinite(Date.parse(body[key])) &&
          new Date(body[key]).toISOString() === body[key],
      )
    )
      throw fail(400, "Use valid explicit cutoff timestamps.");
    const start = Date.parse(body.opensAt),
      end = Date.parse(body.deadlineAt),
      show = Date.parse(body.firstShowAt),
      now = clock();
    const releaseBoundary = current.releaseDate
      ? Date.parse(current.releaseDate + "T00:00:00+05:30")
      : Infinity;
    if (
      ![start, end, show].every(Number.isFinite) ||
      start >= end ||
      end > show ||
      end <= +now ||
      end > releaseBoundary ||
      show > releaseBoundary + 86400000
    )
      throw fail(
        400,
        "The cutoff must be before the verified first show and no later than the start of the announced India release day.",
      );
    await throttle(account.uid);
    const ref = db.doc(`predict_challenges/${body.movieId}`);
    await db.runTransaction(async (tx) => {
      const old = (await tx.get(ref)).data();
      const profile = (await tx.get(db.doc(`users/${account.uid}`))).data();
      if (profile?.isAdmin !== true || !publicProfile(profile))
        throw fail(403, "Administrator access required.");
      if (old?.deadlineAt && Date.parse(old.deadlineAt) <= +clock())
        throw fail(409, "A closed challenge cannot be reopened.");
      tx.set(ref, {
        ...old,
        movieId: body.movieId,
        movie: cleanMovie(current),
        eventId: current.eventId,
        releaseDateSnapshot: current.releaseDate,
        metric: PREDICT_CONFIG.metric,
        verdictMetric: PREDICT_CONFIG.verdictMetric,
        opensAt: new Date(start).toISOString(),
        deadlineAt: new Date(end).toISOString(),
        firstShowAt: new Date(show).toISOString(),
        evidence: body.evidence.trim(),
        deadlinePolicy: "verified_show",
        status: body.status,
        revision: (old?.revision || 0) + 1,
        resultStatus: old?.resultStatus || "unresolved",
        actualOpeningLakh: old?.actualOpeningLakh ?? null,
        actualVerdict: old?.actualVerdict ?? null,
        createdAt: old?.createdAt || now.toISOString(),
        updatedAt: now.toISOString(),
        configuredBy: account.uid,
      });
    });
    return movie(body.movieId);
  }
  async function deleteAccountData(account) {
    // This is only callable after the existing irreversible deletion marker has
    // been created and the owner has just reauthenticated with Firebase.
    if (
      !Number.isFinite(account.authTime) ||
      +clock() - account.authTime * 1000 > 300000 ||
      account.authTime * 1000 > +clock() + 60000
    )
      throw fail(
        401,
        "Confirm your password again to finish deleting predictions.",
      );
    if (!(await db.doc(`account_deletions/${account.uid}`).get()).exists)
      throw fail(
        403,
        "Start account deletion before removing prediction data.",
      );
    while (true) {
      const entries = await db
        .collection(`predict_members/${account.uid}/entries`)
        .limit(100)
        .get();
      if (entries.empty) break;
      const batch = db.batch();
      for (const entry of entries.docs) {
        batch.delete(memberRef(db, account.uid, entry.id));
        batch.delete(
          db.doc(
            `predict_communities/${entry.id}/entries/${hash(account.uid)}`,
          ),
        );
      }
      await batch.commit();
    }
    await db.recursiveDelete(db.doc(`predict_members/${account.uid}`));
    return { deleted: true };
  }
  return {
    identity,
    discovery,
    movie,
    submit,
    mine,
    owned,
    averages,
    community,
    configure,
    deleteAccountData,
  };
}
