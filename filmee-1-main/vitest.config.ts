import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./tests/setup.ts"],
    include: ["tests/**/*.test.{ts,tsx}"],
    exclude: ["tests/e2e/**", "**/node_modules/**", "**/dist/**", "mobile/**"],
    css: true,
    restoreMocks: true,
    // Full-suite jsdom runs exercise several animation-heavy composer flows in
    // parallel; allow realistic interaction completion on slower CI workers.
    testTimeout: 10_000,
  },
});
