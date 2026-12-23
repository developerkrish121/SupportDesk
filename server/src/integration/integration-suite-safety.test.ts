import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, it } from "node:test";

const integrationDirectory = fileURLToPath(new URL(".", import.meta.url));
const suites = Array.from({ length: 9 }, (_, index) =>
  readFileSync(
    `${integrationDirectory}phase${index + 2}.integration.test.ts`,
    "utf8",
  ),
);

describe("Phase 2-10 integration cleanup source safety", () => {
  suites.forEach((source, index) => {
    const phase = index + 2;

    it(`keeps Phase ${phase} fixtures run-scoped and cleanup exact`, () => {
      assert.match(source, /randomUUID\(\)/);
      assert.match(source, /const runEmail =/);
      assert.match(source, /const runSlug =/);
      assert.match(source, /new TestRunCleanup\("supportdesk_test"\)/);
      assert.match(source, /monitorCommands: true/);
      assert.match(
        source,
        /cleanup\.attach\(mongoose\.connection\.getClient\(\)\)/,
      );
      assert.match(source, /await cleanup\.cleanup\(database\)/);
      assert.doesNotMatch(source, /deleteMany\(\s*\{\s*\}\s*\)/);
      assert.doesNotMatch(
        source,
        /\.(?:drop|dropDatabase|dropCollection|syncIndexes|createIndexes)\(/,
      );
      assert.doesNotMatch(source, /(?:email:\s*|identity\()\s*["'][^"']+@/);
      assert.doesNotMatch(source, /(?:slug|workspaceSlug):\s*["']/);
    });
  });

  it("keeps Phase 3 notification totals scoped to its run workspace", () => {
    const phase3 = suites[1];
    assert.doesNotMatch(phase3, /Notification\.countDocuments\(\{\}\)/);
    assert.match(
      phase3,
      /Notification\.countDocuments\(\{ workspaceId: workspace\._id \}\)/,
    );
  });
});
