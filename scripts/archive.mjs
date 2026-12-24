import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { buildRelationEvidence } from "./lib/relations.mjs";

const ARCHIVE_SCHEMA_VERSION = 1;
const CHECKSUM_FILE = "SHA256SUMS.json";

function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function safeTimestamp(value) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) throw new Error("archive now 必须是合法时间");
  return parsed.toISOString().replace(/[-:]/g, "").replace(/\.(\d{3})Z$/, "$1Z");
}

function slash(value) {
  return value.split(path.sep).join("/");
}

async function writeBuffer(target, value) {
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, value);
}

async function walkFiles(directory, relative = "") {
  const result = [];
  for (const entry of await readdir(path.join(directory, relative), { withFileTypes: true })) {
    const child = relative ? path.join(relative, entry.name) : entry.name;
    if (entry.isDirectory()) result.push(...await walkFiles(directory, child));
    else if (entry.isFile()) result.push(slash(child));
  }
  return result.sort((left, right) => left.localeCompare(right));
}

function readmeFor({ now, snapshot, relations, relationOrigin, copiedFiles }) {
  const lines = [
    "# SEE 静态归档",
    "",
    `归档生成时间：${now}`,
    `快照生成时间：${snapshot.generatedAt ?? "未提供"}`,
    `收录数：${snapshot.stats?.total ?? snapshot.stations?.length ?? 0}；indexed：${snapshot.stats?.indexed ?? "未提供"}；connected：${snapshot.stats?.connected ?? "未提供"}；linkOk：${snapshot.stats?.linkOk ?? "未提供"}`,
    `关系记录：${relations.entries?.length ?? 0} 条 text-similarity 边（来源：${relationOrigin}）`,
    "",
    "## 状态语义",
    "",
    "- `indexed` 表示作品由公开索引发现并进入快照，不表示作者授权、推荐或背书。",
    "- `connected` 只表示原帖与正式 SEE 站点之间的双向公开证据通过严格巡检。",
    "- `linkOk` 只表示原帖 URL 在相应巡检时可达，不表示标题、摘要或功能描述已核实。",
    "- `text-similarity` 是按快照标题、摘要和标签计算的算法观察，不表示作者合作、公开互链或认同。共同词与片段是算法证据，读者应回到来源 URL 复核。",
    "- diff 中的 `removed` 表示作品在本次成功索引中未出现，不代表原帖或作品已删除。",
    "",
    "## 文件",
    "",
    "归档保留采集输入和生成的静态数据文件；`source-manifest.json` 记录文件来源及原文件 SHA256，`SHA256SUMS.json` 校验清单内列出的文件（不含 SHA256SUMS.json 本身）。缺失的可选输入会在来源清单中标为 missing。",
    "",
    "## 边界",
    "",
    "本归档不包含外部论坛的完整帖子正文，也不保证外部链接长期可用。若 `relations.json` 是在归档时从站点快照派生，来源清单会明确标记。仓库没有提供明确许可证文件，因此本归档不授予额外的内容再发布许可；原帖内容和外链归原作者/来源平台。",
    "",
    `实际输入文件：${copiedFiles.filter((item) => item.status === "copied").length} 个已复制；${copiedFiles.filter((item) => item.status === "missing").length} 个缺失。`
  ];
  return lines.join("\n") + "\n";
}

function licenseNote() {
  return [
    "# License status",
    "",
    "This archive does not add a license to the SEE source project or to the linked forum posts. The source workspace did not provide an explicit project license file. No permission to redistribute third-party post content is granted here. Review the original forum post and its platform terms before reuse.",
    "",
    "The archive's generated metadata and evidence records are provided as factual records of the snapshot process, without warranty. This note is a rights-status notice, not an open-source license.",
    ""
  ].join("\n");
}

/**
 * Creates a self-contained, checksummed archive under reports/archive/<UTC>.
 * The archive directory is published atomically by renaming a sibling temp
 * directory; an existing timestamped archive is never overwritten.
 */
export async function createArchive({
  rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  archiveRoot = path.join(rootDir, "reports/archive"),
  now = new Date().toISOString()
} = {}) {
  const timestamp = safeTimestamp(now);
  const destination = path.join(archiveRoot, timestamp);
  await mkdir(archiveRoot, { recursive: true });
  const tempDir = await mkdtemp(path.join(archiveRoot, `.archive-${timestamp}-`));

  const publicFiles = (await walkFiles(path.join(rootDir, "public"))).map((relativePath) => `public/${relativePath}`);
  const sourceFiles = [
    ...publicFiles,
    // Keep these as explicit optional entries even if absent, so the manifest
    // records missing provenance/configuration rather than silently dropping it.
    "public/data/relations.json",
    "public/data/preview.json",
    "config/site.json",
    "data/connected.json",
    "data/seed-stations.json"
  ].filter((relativePath, index, list) => list.indexOf(relativePath) === index);
  const sourceManifestEntries = [];
  const generatedFiles = [];
  let snapshot;
  let relations;
  let relationOrigin;

  try {
    for (const relativePath of sourceFiles) {
      const sourcePath = path.join(rootDir, relativePath);
      let contents;
      try {
        contents = await readFile(sourcePath);
      } catch (error) {
        if (error?.code === "ENOENT") {
          sourceManifestEntries.push({ path: slash(relativePath), status: "missing", includedAs: null, sha256: null });
          continue;
        }
        throw error;
      }

      if (relativePath === "public/data/stations.json") {
        try {
          snapshot = JSON.parse(contents.toString("utf8"));
        } catch {
          throw new Error("public/data/stations.json 不是有效 JSON，未创建归档");
        }
      } else if (relativePath === "public/data/relations.json") {
        try {
          relations = JSON.parse(contents.toString("utf8"));
        } catch {
          throw new Error("public/data/relations.json 不是有效 JSON，未创建归档");
        }
      }

      await writeBuffer(path.join(tempDir, relativePath), contents);
      sourceManifestEntries.push({
        path: slash(relativePath),
        status: "copied",
        includedAs: slash(relativePath),
        sha256: sha256(contents),
        sizeBytes: contents.length
      });
    }

    if (!snapshot || !Array.isArray(snapshot.stations)) {
      throw new Error("缺少有效的 public/data/stations.json，无法归档");
    }

    if (!relations) {
      relations = buildRelationEvidence(snapshot, { computedAt: now });
      relationOrigin = "derived-from-public/data/stations.json";
      const contents = Buffer.from(JSON.stringify(relations, null, 2) + "\n", "utf8");
      await writeBuffer(path.join(tempDir, "public/data/relations.json"), contents);
      generatedFiles.push({
        path: "public/data/relations.json",
        status: "derived",
        derivedFrom: "public/data/stations.json",
        sourceSha256: sourceManifestEntries.find((item) => item.path === "public/data/stations.json")?.sha256 ?? null,
        algorithm: relations.algorithm,
        sizeBytes: contents.length
      });
    } else {
      relationOrigin = "copied-public/data/relations.json";
    }

    const copiedFiles = sourceManifestEntries;
    const sourceManifest = {
      schemaVersion: ARCHIVE_SCHEMA_VERSION,
      generatedAt: now,
      snapshotGeneratedAt: snapshot.generatedAt ?? null,
      stationCount: snapshot.stations.length,
      relationCount: Array.isArray(relations.entries) ? relations.entries.length : 0,
      relationOrigin,
      sourceFiles: copiedFiles,
      generatedFiles
    };
    await writeBuffer(path.join(tempDir, "source-manifest.json"), Buffer.from(JSON.stringify(sourceManifest, null, 2) + "\n", "utf8"));
    await writeBuffer(path.join(tempDir, "README.md"), Buffer.from(readmeFor({ now, snapshot, relations, relationOrigin, copiedFiles }), "utf8"));
    await writeBuffer(path.join(tempDir, "LICENSE.md"), Buffer.from(licenseNote(), "utf8"));

    const files = await walkFiles(tempDir);
    const checksums = {
      schemaVersion: ARCHIVE_SCHEMA_VERSION,
      algorithm: "SHA-256",
      generatedAt: now,
      files: []
    };
    for (const relativePath of files) {
      if (relativePath === CHECKSUM_FILE) continue;
      const contents = await readFile(path.join(tempDir, relativePath));
      checksums.files.push({ path: relativePath, sha256: sha256(contents), sizeBytes: contents.length });
    }
    await writeBuffer(path.join(tempDir, CHECKSUM_FILE), Buffer.from(JSON.stringify(checksums, null, 2) + "\n", "utf8"));

    try {
      await rename(tempDir, destination);
    } catch (error) {
      if (error?.code === "EEXIST" || error?.code === "ENOTEMPTY") {
        throw new Error(`归档目标已存在，未覆盖：${destination}`);
      }
      throw error;
    }
    return {
      ok: true,
      archivePath: destination,
      snapshotGeneratedAt: snapshot.generatedAt ?? null,
      stationCount: snapshot.stations.length,
      relationCount: Array.isArray(relations.entries) ? relations.entries.length : 0,
      relationOrigin,
      checksumCount: checksums.files.length
    };
  } catch (error) {
    await rm(tempDir, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}

export async function main(options = {}) {
  const result = await createArchive(options);
  console.log(`已生成静态归档：${result.archivePath}`);
  console.log(`快照 ${result.snapshotGeneratedAt ?? "未知"}，${result.stationCount} 站，${result.relationCount} 条关系记录，SHA256 ${result.checksumCount} 项`);
  return result;
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isCli) {
  main()
    .catch((error) => {
      console.error(`归档失败：${error.message}`);
      process.exitCode = 1;
    });
}
