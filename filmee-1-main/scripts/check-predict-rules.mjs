import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { initializeApp, deleteApp } from "firebase/app";
import { initializeApp as initializeAdmin, deleteApp as deleteAdmin } from "firebase-admin/app";
import { getFirestore as adminFirestore } from "firebase-admin/firestore";
import { createPredictService } from "../server/predict/service.js";
import {
  connectFirestoreEmulator,
  doc,
  getDoc,
  getDocs,
  collection,
  setDoc,
  deleteDoc,
  getFirestore,
} from "firebase/firestore";
const host = process.env.FIRESTORE_EMULATOR_HOST;
assert.match(
  host || "",
  /^127\.0\.0\.1:\d+$/,
  "Only the disposable local emulator is allowed.",
);
const projectId = "demo-filmee",
  apps = [];
const client = (uid) => {
  const app = initializeApp(
    { projectId, apiKey: "emulator-only" },
    uid || "anonymous",
  );
  apps.push(app);
  const db = getFirestore(app);
  connectFirestoreEmulator(
    db,
    "127.0.0.1",
    Number(host.split(":")[1]),
    uid ? { mockUserToken: { sub: uid, user_id: uid } } : undefined,
  );
  return db;
};
const clients = [client(), client("owner"), client("other"), client("admin")];
const denied = (work) =>
  assert.rejects(work, (error) => error.code === "permission-denied");
const paths = [
  "predict_challenges/101",
  "predict_members/owner",
  "predict_members/owner/entries/101",
  "predict_members/owner/entries/101/edits/2",
  "predict_members/owner/requests/request-1234567890123456",
  "predict_communities/101/entries/owner",
];
try {
  for (const file of ["firestore.rules", "firestore.spark-deletion.rules"]) {
    const response = await fetch(
      `http://${host}/emulator/v1/projects/${projectId}:securityRules`,
      {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          rules: {
            files: [{ name: file, content: readFileSync(file, "utf8") }],
          },
        }),
      },
    );
    assert.equal(response.status, 200, await response.text());
    for (const uid of ["owner", "other", "admin"]) {
      const seed = await fetch(
        `http://${host}/v1/projects/${projectId}/databases/(default)/documents/users/${uid}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer owner",
          },
          body: JSON.stringify({
            fields: {
              username: { stringValue: uid },
              isAdmin: { booleanValue: uid === "admin" },
            },
          }),
        },
      );
      assert.equal(seed.status, 200, await seed.text());
    }
    for (const db of clients) {
      for (const path of paths) {
        await denied(getDoc(doc(db, path)));
        await denied(
          setDoc(doc(db, path), {
            userId: "owner",
            openingLakh: 100,
            verdict: "HIT",
          }),
        );
        await denied(deleteDoc(doc(db, path)));
      }
      await denied(getDocs(collection(db, "predict_communities/101/entries")));
      await denied(getDocs(collection(db, "predict_members/owner/entries")));
    }
    console.log(
      `${file}: anonymous, owner, other member and administrator direct reads, lists, writes and deletes denied for all prediction namespaces.`,
    );
  }
  // Exercise the production aggregate API against real Firestore semantics,
  // including pre-existing rows, fractional means, replacement and deletion.
  const admin = initializeAdmin({ projectId }, "predict-average-emulator");
  try {
    const db = adminFirestore(admin), id = "987654321";
    await db.doc(`predict_challenges/${id}`).set({ movieId: id });
    const entries = db.collection(`predict_communities/${id}/entries`);
    await Promise.all([5000, 8050, 11000].map((openingLakh, i) =>
      entries.doc(`average-${i}`).set({ openingLakh, status: "active" })));
    const service = createPredictService({ db });
    const first = (await service.averages([id])).averages[0];
    assert.equal(first.predictionCount, 3);
    assert.ok(Math.abs(first.averageOpeningLakh - 24050 / 3) < 0.00001);
    await entries.doc("average-0").set({ openingLakh: 10000, status: "active" });
    await entries.doc("average-2").delete();
    assert.deepEqual(await service.averages([id]), { averages: [
      { movieId: id, predictionCount: 2, averageOpeningLakh: 9025 },
    ] });
    await Promise.all([0, 1].map(i => entries.doc(`average-${i}`).delete()));
    assert.deepEqual(await service.averages([id]), { averages: [] });
    console.log("Real Firestore aggregates: existing predictions, fractional average, edits, deletions and empty data passed; direct participant access remains denied.");
  } finally {
    await deleteAdmin(admin);
  }
} finally {
  await Promise.all(apps.map(deleteApp));
}
