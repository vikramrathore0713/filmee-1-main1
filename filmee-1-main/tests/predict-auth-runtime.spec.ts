import { createServer } from "node:http";
import { initializeApp, deleteApp } from "firebase-admin/app";
import { expect, it } from "vitest";
import { createPredictService } from "../server/predict/service.js";
import { predictStore } from "./helpers/predictStore";

it("loads the real Admin Auth verifier, binds its app and enforces revocation without touching production", async () => {
  let disabled = false;
  let validSince = "0";
  let lookups = 0;
  const server = createServer((req, res) => {
    expect(req.url).toContain("accounts:lookup");
    lookups++;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ users: [{ localId: "runtime-member", emailVerified: true, disabled, validSince }] }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const previousHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  process.env.FIREBASE_AUTH_EMULATOR_HOST = `127.0.0.1:${(server.address() as { port: number }).port}`;
  const app = initializeApp({ projectId: "demo-filmee" }, "predict-auth-runtime");
  try {
    const store = predictStore({ "users/runtime-member": { username: "runtime-member", isProfileSetup: true } });
    const service = createPredictService({ db: store.db, authApp: app });
    const issuedAt = Math.floor(Date.now() / 1000);
    const token = [
      { alg: "none", typ: "JWT" },
      { aud: "demo-filmee", iss: "https://securetoken.google.com/demo-filmee", sub: "runtime-member", iat: issuedAt, exp: issuedAt + 3600, auth_time: issuedAt, email_verified: true, firebase: { sign_in_provider: "password" } },
    ].map((part) => Buffer.from(JSON.stringify(part)).toString("base64url")).join(".") + ".";
    const request = { headers: { authorization: `Bearer ${token}` } };
    await expect(service.identity(request)).resolves.toMatchObject({ uid: "runtime-member" });
    disabled = true;
    await expect(service.identity(request)).rejects.toMatchObject({ status: 401 });
    disabled = false;
    validSince = String(issuedAt + 60);
    await expect(service.identity(request)).rejects.toMatchObject({ status: 401 });
    expect(lookups).toBe(3);
    await expect(service.identity({ headers: { authorization: "Bearer malformed" } })).rejects.toMatchObject({ status: 401 });
  } finally {
    await deleteApp(app);
    if (previousHost === undefined) delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
    else process.env.FIREBASE_AUTH_EMULATOR_HOST = previousHost;
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
