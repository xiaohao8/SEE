#!/usr/bin/env node
// 创建/核验 SEE 数据不可变快照目录包。只使用 Node 内置 fs/crypto/path/url。
// 用法：
//   node scripts/snapshot-freeze.mjs
//   node scripts/snapshot-freeze.mjs --verify dist/snapshots/snapshot-YYYYMMDD-HHmm

import { createHash } from "node:crypto";
import { access, mkdir, mkdtemp, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

export const SNAPSHOT_SCHEMA_VERSION = 1;
export const SNAPSHOT_PREFIX = "snapshot-";
export const CHECKSUMS_FILE = "SHA256SUMS";
export const MANIFEST_FILE = "SNAPSHOT.json";

function slash(value) {
  return value.split(path.sep).join("/");
}

function sha256(buffer) {
  return createHash("sha256").update(buffer).digest("hex");
}

function parseDate(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error("时间必须是合法 ISO 日期");
  return date;
}

export function formatSnapshotTimestamp(value) {
  const date = parseDate(value);
  const year = String(date.getUTCFullYear());
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  const hour = String(date.getUTCHours()).padStart(2, "0");
  const minute = String(date.getUTCMinutes()).padStart(2, "0");
  return `${year}${month}${day}-${hour}${minute}`;
}

async function exists(filePath) {
  try {
    await access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function walkFiles(directory, relative = "") {
  const entries = await readdir(path.join(directory, relative), { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const child = relative ? path.join(relative, entry.name) : entry.name;
    if (entry.isDirectory()) files.push(...await walkFiles(directory, child));
    else if (entry.isFile()) files.push(slash(child));
  }
  return files.sort((left, right) => left.localeCompare(right));
}

async function collectSourcePaths(rootDir) {
  const configPath = path.join(rootDir, "config/site.json");
  const dataDir = path.join(rootDir, "public/data");
  if (!await exists(configPath)) throw new Error("缺少 config/site.json，无法冻结快照");
  if (!await exists(dataDir)) throw new Error("缺少 public/data，无法冻结快照");
  const dataFiles = await walkFiles(dataDir);
  const jsonFiles = dataFiles.filter((file) => file.toLowerCase().endsWith(".json"));
  return ["config/site.json", ...jsonFiles.map((file) => `public/data/${file}`)];
}

function parseJsonOrThrow(relativePath, contents) {
  try {
    JSON.parse(contents.toString("utf8"));
  } catch (error) {
    throw new Error(`${relativePath} 不是合法 JSON：${error.message}`);
  }
}

function checksumLines(files) {
  return files
    .slice()
    .sort((left, right) => left.path.localeCompare(right.path))
    .map((file) => `${file.sha256}  ${file.path}`)
    .join("\n") + "\n";
}

async function readChecksumLines(snapshotDir) {
  const contents = await readFile(path.join(snapshotDir, CHECKSUMS_FILE), "utf8");
  const rows = [];
  for (const [index, rawLine] of contents.split(/\r?\n/).entries()) {
    if (!rawLine.trim()) continue;
    const match = rawLine.match(/^([0-9a-f]{64})  (.+)$/i);
    if (!match) throw new Error(`${CHECKSUMS_FILE} 第 ${index + 1} 行格式错误`);
    rows.push({ sha256: match[1].toLowerCase(), path: match[2] });
  }
  return rows;
}

export async function verifySnapshot(snapshotDir) {
  const directory = path.resolve(snapshotDir);
  const errors = [];
  let rows;
  try {
    rows = await readChecksumLines(directory);
  } catch (error) {
    return { ok: false, snapshotDir: directory, checkedFiles: 0, errors: [error.message] };
  }
  const listed = new Set();
  for (const row of rows) {
    if (listed.has(row.path)) {
      errors.push(`清单重复路径：${row.path}`);
      continue;
    }
    listed.add(row.path);
    if (row.path.includes("..") || path.isAbsolute(row.path)) {
      errors.push(`清单包含不安全路径：${row.path}`);
      continue;
    }
    const filePath = path.join(directory, row.path);
    try {
      const contents = await readFile(filePath);
      const actual = sha256(contents);
      if (actual !== row.sha256) errors.push(`${row.path} SHA-256 不一致：期望 ${row.sha256}，实际 ${actual}`);
    } catch (error) {
      errors.push(`${row.path} 无法读取：${error.message}`);
    }
  }
  try {
    const actualFiles = (await walkFiles(directory)).filter((file) => file !== CHECKSUMS_FILE);
    const actualSet = new Set(actualFiles);
    for (const file of actualFiles) if (!listed.has(file)) errors.push(`存在未列入 SHA256SUMS 的文件：${file}`);
    for (const file of listed) if (!actualSet.has(file)) errors.push(`SHA256SUMS 列出的文件不存在：${file}`);
  } catch (error) {
    errors.push(`无法枚举快照文件：${error.message}`);
  }
  return { ok: errors.length === 0, snapshotDir: directory, checkedFiles: rows.length, errors };
}

export async function createSnapshotFreeze({
  rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
  outputRoot = path.join(rootDir, "dist/snapshots"),
  now = new Date().toISOString()
} = {}) {
  const generatedAt = parseDate(now).toISOString();
  const timestamp = formatSnapshotTimestamp(generatedAt);
  const destination = path.join(outputRoot, `${SNAPSHOT_PREFIX}${timestamp}`);
  if (await exists(destination)) throw new Error(`不可变快照已存在，拒绝覆盖：${destination}`);
  await mkdir(outputRoot, { recursive: true });
  const tempDir = await mkdtemp(path.join(outputRoot, `.snapshot-${timestamp}-`));
  try {
    const sourcePaths = await collectSourcePaths(rootDir);
    const copied = [];
    for (const relativePath of sourcePaths) {
      const sourcePath = path.join(rootDir, relativePath);
      const contents = await readFile(sourcePath);
      if (relativePath.toLowerCase().endsWith(".json")) parseJsonOrThrow(relativePath, contents);
      const targetPath = path.join(tempDir, relativePath);
      await mkdir(path.dirname(targetPath), { recursive: true });
      await writeFile(targetPath, contents);
      copied.push({ path: slash(relativePath), sha256: sha256(contents), sizeBytes: contents.length });
    }
    copied.sort((left, right) => left.path.localeCompare(right.path));
    const manifest = {
      schemaVersion: SNAPSHOT_SCHEMA_VERSION,
      packageType: "directory",
      generatedAt,
      timestamp,
      sourceFiles: copied.map((file) => file.path),
      fileCount: copied.length,
      totalBytes: copied.reduce((sum, file) => sum + file.sizeBytes, 0),
      checksumAlgorithm: "SHA-256",
      checksumFile: CHECKSUMS_FILE,
      immutablePolicy: "timestamped target is never overwritten; verify SHA256SUMS before use"
    };
    await writeFile(path.join(tempDir, MANIFEST_FILE), JSON.stringify(manifest, null, 2) + "\n", "utf8");
    const manifestContents = await readFile(path.join(tempDir, MANIFEST_FILE));
    const checksumFiles = [...copied, { path: MANIFEST_FILE, sha256: sha256(manifestContents), sizeBytes: manifestContents.length }];
    await writeFile(path.join(tempDir, CHECKSUMS_FILE), checksumLines(checksumFiles), "utf8");
    try {
      await rename(tempDir, destination);
    } catch (error) {
      if (error?.code === "EEXIST" || error?.code === "ENOTEMPTY" || error?.code === "EPERM") {
        throw new Error(`不可变快照目标已存在或不可替换，拒绝覆盖：${destination}`);
      }
      throw error;
    }
    return {
      ok: true,
      snapshotDir: destination,
      generatedAt,
      timestamp,
      fileCount: copied.length,
      totalBytes: manifest.totalBytes,
      checksumCount: checksumFiles.length,
    };
  } catch (error) {
    await rm(tempDir, { recursive: true, force: true }).catch(() => {});
    throw error;
  }
}

function parseCli(argv) {
  const options = {};
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === "--verify" && argv[index + 1]) options.verify = argv[++index];
    else if (value === "--at" && argv[index + 1]) options.now = argv[++index];
    else if (value === "--output-root" && argv[index + 1]) options.outputRoot = path.resolve(argv[++index]);
    else if (value === "--root" && argv[index + 1]) options.rootDir = path.resolve(argv[++index]);
    else if (value === "--help" || value === "-h") options.help = true;
  }
  return options;
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isCli) {
  const options = parseCli(process.argv.slice(2));
  if (options.help) {
    console.log("用法：node scripts/snapshot-freeze.mjs [--at ISO] [--output-root DIR] [--root DIR]");
    console.log("核验：node scripts/snapshot-freeze.mjs --verify dist/snapshots/snapshot-YYYYMMDD-HHmm");
  } else if (options.verify) {
    verifySnapshot(options.verify).then((result) => {
      if (result.ok) console.log(`快照完整性通过：${result.checkedFiles} 个文件 · ${result.snapshotDir}`);
      else {
        console.error("快照完整性失败：");
        for (const error of result.errors) console.error(`- ${error}`);
        process.exitCode = 1;
      }
    }).catch((error) => { console.error(`快照核验失败：${error.message}`); process.exitCode = 1; });
  } else {
    createSnapshotFreeze(options).then((result) => {
      console.log(JSON.stringify(result, null, 2));
    }).catch((error) => { console.error(`快照冻结失败：${error.message}`); process.exitCode = 1; });
  }
}
