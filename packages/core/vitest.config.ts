import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["packages/core/core.test.ts", "packages/core/lens.test.ts", "packages/core/story-build.test.ts", "packages/core/story-history.test.ts", "packages/core/story-declared.test.ts", "packages/core/story-snapshots.test.ts"],
    pool: "forks",
    maxWorkers: 2,
  },
});
