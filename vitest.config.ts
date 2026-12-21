import { defineConfig } from "vitest/config";

// One test run for every plugin: each test file in plugins/<name>/ is found by
// the glob, so a new plugin needs no change here.
export default defineConfig({
  test: {
    include: ["plugins/*/**/*.test.ts", "plugins/*/**/*.test.tsx", "tests/**/*.test.ts"],
    exclude: ["**/node_modules/**", "**/dist/**"],
    // Removes the temporary folders of bb's fake plugin host after the run.
    globalSetup: ["@get-bb/plugin-sdk/testing/vitest-global-setup"],
  },
});
