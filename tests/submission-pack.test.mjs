import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createSubmissionPack } from "../scripts/submission-pack.mjs";

test("submission pack creates store ZIP and manifest", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "see-pack-"));
  try {
    const docs = path.join(root, "docs");
    const dist = path.join(root, "dist");
    const shots = path.join(root, ".screenshots", "final");
    await mkdir(docs, { recursive: true });
    await mkdir(dist, { recursive: true });
    await mkdir(shots, { recursive: true });
    await writeFile(path.join(dist, "see-standalone.html"), "standalone", "utf8");
    await writeFile(path.join(docs, "SUBMISSION_TEST.md"), "submission", "utf8");
    await writeFile(path.join(shots, "01-test.png"), Buffer.from([1, 2, 3]));
    const result = await createSubmissionPack({
      rootDir: root,
      output: path.join(root, "submit", "see-submission.zip"),
      manifestPath: path.join(root, "docs", "PACK_MANIFEST.md"),
    });
    assert.equal(result.memberCount, 3);
    assert.ok(result.zipBytes > 0);
    const zip = await readFile(result.output);
    assert.equal(zip.readUInt32LE(0), 0x04034b50);
    const manifest = await readFile(result.manifestPath, "utf8");
    assert.match(manifest, /dist\/see-standalone\.html/);
    assert.match(manifest, /docs\/SUBMISSION_TEST\.md/);
    assert.match(manifest, /\.screenshots\/final\/01-test\.png/);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
