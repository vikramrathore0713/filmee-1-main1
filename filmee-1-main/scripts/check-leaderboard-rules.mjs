import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectFirestoreEmulator, deleteDoc, doc, getDoc, getFirestore, serverTimestamp, setDoc } from 'firebase/firestore';

const host = process.env.FIRESTORE_EMULATOR_HOST;
assert.match(host || '', /^127\.0\.0\.1:\d+$/, 'Run only with the local Firestore emulator.');
const projectId = 'demo-filmee', contestId = 'ramayana-raffle-2026';
const approverId = 'fsvk8oEyojbDkvSWdM68LdNUGvA3';
const apps = [];
const client = uid => {
    const app = initializeApp({ projectId, apiKey: 'emulator-only' }, uid || 'anonymous'); apps.push(app);
    const db = getFirestore(app);
    connectFirestoreEmulator(db, '127.0.0.1', Number(host.split(':')[1]), uid ? { mockUserToken: { sub: uid, user_id: uid } } : undefined);
    return db;
};
const seed = async (path, fields) => {
    const response = await fetch(`http://${host}/v1/projects/${projectId}/databases/(default)/documents/${path}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify({ fields }),
    });
    assert.equal(response.status, 200, await response.text());
};
const loadRules = async (source, name) => {
    const response = await fetch(`http://${host}/emulator/v1/projects/${projectId}:securityRules`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rules: { files: [{ name, content: source }] } }),
    });
    assert.equal(response.status, 200, await response.text());
};
const team = client(approverId), former = client('5kvpp31VZISnXojZQRFwzbcZvtp2');
const member = client('member'), impostor = client('impostor'), anonymous = client();
const approval = (db, id) => doc(db, 'leaderboard_approvals', id);
const data = id => ({ reviewId: id, userId: 'member', contestId, approvedBy: approverId,
    approvedAt: serverTimestamp(), socialPostUrl: 'https://x.com/filmfan/status/1234567890', contentHash: 'a'.repeat(64),
    followedAccount: true, taggedAccount: true, sharedCardWithLink: true });
const denied = work => assert.rejects(work, error => error.code === 'permission-denied');
try {
    for (const [id, username] of [[approverId, 'teamfilmee'], ['5kvpp31VZISnXojZQRFwzbcZvtp2', 'iamharryghai'], ['member', 'member']]) {
        await seed(`users/${id}`, { username: { stringValue: username }, requiresEmailVerification: { booleanValue: false } });
    }
    await seed('users/impostor', { username: { stringValue: 'teamfilmee' }, isAdmin: { booleanValue: true } });
    for (const [index, file] of ['firestore.rules', 'firestore.spark-deletion.rules'].entries()) {
        const source = readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
        assert.ok(source.includes('timestamp.date(2026, 11, 4)'));
        assert.ok(source.includes('timestamp.date(2026, 12, 1)'));
        // Compile the unchanged release rules first. The following calendar
        // shifts exist only in this loopback demo emulator to exercise each phase.
        await loadRules(source, file);
        const id = `review-${index}`, drawId = doc(team, 'raffle_draws', contestId);
        await seed(`reviews/${id}`, { userId: { stringValue: 'member' }, movieId: { stringValue: '656908' } });
        const beforeOpen = source.replaceAll('timestamp.date(2026, 11, 4)', 'timestamp.date(2099, 11, 4)').replaceAll('timestamp.date(2026, 12, 1)', 'timestamp.date(2099, 12, 1)');
        await loadRules(beforeOpen, file);
        await denied(setDoc(approval(team, id), data(id)));
        const entryOpen = source.replaceAll('timestamp.date(2026, 11, 4)', 'timestamp.date(2000, 11, 4)').replaceAll('timestamp.date(2026, 12, 1)', 'timestamp.date(2099, 12, 1)');
        await loadRules(entryOpen, file);
        for (const db of [former, member, impostor, anonymous]) await denied(setDoc(approval(db, id), data(id)));
        await setDoc(approval(team, id), data(id));
        for (const patch of [{ userId: 'wrong' }, { contestId: 'launch-2026' }, { approvedBy: 'member' },
            { socialPostUrl: 'https://evil.com/post' }, { points: 1000 }, { approvedAt: new Date('2026-01-01') },
            { followedAccount: false }, { sharedCardWithLink: false }, { taggedAccount: false }]) {
            await denied(setDoc(approval(team, id), { ...data(id), ...patch }));
        }
        await denied(deleteDoc(approval(member, id)));
        await deleteDoc(approval(team, id)); await setDoc(approval(team, id), data(id));
        const draw = { contestId, winnerId: 'member', winnerName: 'Member', winnerUsername: 'member', reviewId: id,
            poolSize: 1, poolHash: 'b'.repeat(64), drawnBy: approverId, drawnAt: serverTimestamp() };
        await denied(setDoc(drawId, draw));
        await loadRules(entryOpen.replaceAll('timestamp.date(2099, 12, 1)', 'timestamp.date(2000, 12, 1)'), file);
        await denied(setDoc(doc(former, 'raffle_draws', contestId), draw));
        await denied(setDoc(doc(member, 'raffle_draws', contestId), draw));
        await setDoc(drawId, draw);
        assert.equal((await getDoc(doc(anonymous, 'raffle_draws', contestId))).data().winnerId, 'member');
        await denied(setDoc(drawId, { ...draw, winnerName: 'Replacement' })); await denied(deleteDoc(drawId));
        await denied(setDoc(approval(team, id), data(id))); await denied(deleteDoc(approval(team, id)));
        // Admin fixture cleanup is restricted to the disposable demo emulator.
        const response = await fetch(`http://${host}/v1/projects/${projectId}/databases/(default)/documents/raffle_draws/${contestId}`, { method: 'DELETE', headers: { Authorization: 'Bearer owner' } });
        assert.equal(response.status, 200);
        await loadRules(source, file);
        console.log(`${file}: compiled; early actions, former owner and impersonation denied; proof checks, approval/revocation and single immutable draw passed.`);
    }
} finally { await Promise.all(apps.map(deleteApp)); }
