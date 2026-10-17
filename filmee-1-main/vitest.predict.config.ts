import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/predict-server.spec.ts", "tests/predict-auth-runtime.spec.ts"],
    restoreMocks: true,
  },
});
