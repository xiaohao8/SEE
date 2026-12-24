import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createArchive } from "../scripts/archive.mjs";

function hash(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

async function writeJson(rootDir, relativePath, value) {
  const filePath = path.join(rootDir, relativePath);
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, JSON.stringify(value, null, 2) + "\n", "utf8");
}

test("createArchive copies inputs, derives relations, and writes verifiable checksums", async () => {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), "see-archive-"));
  try {
    const snapshot = {
      generatedAt: "2026-12-23T01:00:00.000Z",
      stats: { total: 2, indexed: 2, connected: 0, linkOk: 2 },
      stations: [
        { topicId: 1, title: "校园计划工作台", summary: "学习计划便签任务安排", tags: [], url: "https://forum.trae.cn/t/topic/1", similarity: { relatedTopicIds: [2] } },
        { topicId: 2, title: "校园学习计划工具", summary: "学习任务工作台帮助计划管理", tags: [], url: "https://forum.trae.cn/t/topic/2", similarity: { relatedTopicIds: [] } }
      ]
    };
    await writeJson(rootDir, "public/data/stations.json", snapshot);
    await writeJson(rootDir, "public/data/diff.json", { summary: {} });
    await writeJson(rootDir, "public/data/patrol-history.json", { entries: [] });
    await writeJson(rootDir, "config/site.json", { siteUrl: "" });
    await writeJson(rootDir, "data/connected.json", { entries: [] });
    const result = await createArchive({ rootDir, now: "2026-12-24T02:03:04.005Z" });
    assert.equal(result.ok, true);
    assert.equal(result.stationCount, 2);
    assert.equal(result.relationOrigin, "derived-from-public/data/stations.json");

    const archiveRoot = path.join(rootDir, "reports/archive");
    const archiveDirs = await readdir(archiveRoot);
    assert.equal(archiveDirs.length, 1);
    const archivePath = result.archivePath;
    const manifest = JSON.parse(await readFile(path.join(archivePath, "source-manifest.json"), "utf8"));
    assert.equal(manifest.relationOrigin, "derived-from-public/data/stations.json");
    assert.equal(manifest.sourceFiles.find((item) => item.path === "public/data/preview.json").status, "missing");
    const relations = JSON.parse(await readFile(path.join(archivePath, "public/data/relations.json"), "utf8"));
    assert.equal(relations.entries.length, 1);

    const checksums = JSON.parse(await readFile(path.join(archivePath, "SHA256SUMS.json"), "utf8"));
    assert.ok(checksums.files.length >= 5);
    for (const item of checksums.files) {
      const contents = await readFile(path.join(archivePath, item.path));
      assert.equal(hash(contents), item.sha256, item.path);
      assert.equal(contents.length, item.sizeBytes);
    }
  } finally {
    await rm(rootDir, { recursive: true, force: true });
  }
});

