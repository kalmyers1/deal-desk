import { defineConfig } from "vitest/config";

// The browser play-through. Run with `npm run e2e` after `npm run build`.
export default defineConfig({
  test: {
    include: ["e2e/**/*.e2e.ts"],
    environment: "node",
    testTimeout: 240_000,
    hookTimeout: 120_000,
  },
});
