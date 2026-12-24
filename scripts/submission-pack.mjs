#!/usr/bin/env node
// 创建 SEE 提交包：dist 单文件、SUBMISSION 文档和 final 截图。
// ZIP 使用 store 模式，不压缩；CRC32 手写，SHA-256 使用 Node 内置 crypto。
import { createHash } from "node:crypto";
import { mkdir, readFile, readdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUTPUT = path.join(ROOT, "submit", "see-submission.zip");
const MANIFEST = path.join(ROOT, "docs", "PACK_MANIFEST.md");

function sha256(buffer) { return createHash("sha256").update(buffer).digest("hex"); }
function slash(value) { return value.split(path.sep).join("/"); }
function dosDateTime(date = new Date()) {
  const year = Math.max(1980, date.getFullYear());
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  };
}
function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function u16(value) { const buffer = Buffer.alloc(2); buffer.writeUInt16LE(value & 0xffff); return buffer; }
function u32(value) { const buffer = Buffer.alloc(4); buffer.writeUInt32LE(value >>> 0); return buffer; }
function zipLocalHeader(name, data, stamp) {
  const nameBuffer = Buffer.from(name, "utf8");
  // Local File Header 固定 30 字节：sig + version/flags/method/time/date + crc/sizes + name/extra。
  // 之前多写了一个 u16(0)，导致 time/date/CRC/size 和文件名整体偏移 2 字节。
  return Buffer.concat([
    Buffer.from([0x50, 0x4b, 0x03, 0x04]),
    u16(20), u16(0), u16(0), u16(stamp.time), u16(stamp.date),
    u32(crc32(data)), u32(data.length), u32(data.length), u16(nameBuffer.length), u16(0), nameBuffer, data,
  ]);
}
function zipCentralHeader(name, data, stamp, offset) {
  const nameBuffer = Buffer.from(name, "utf8");
  // Central Directory Header 固定 46 字节；relative offset 必须指向同名 Local Header 起点。
  return Buffer.concat([
    Buffer.from([0x50, 0x4b, 0x01, 0x02]),
    u16(20), u16(20), u16(0), u16(0), u16(stamp.time), u16(stamp.date),
    u32(crc32(data)), u32(data.length), u32(data.length), u16(nameBuffer.length), u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), nameBuffer,
  ]);
}
function zipEnd(count, centralSize, centralOffset) {
  return Buffer.concat([Buffer.from([0x50, 0x4b, 0x05, 0x06]), u16(0), u16(0), u16(count), u16(count), u32(centralSize), u32(centralOffset), u16(0)]);
}
async function collectFiles(rootDir = ROOT) {
  const candidates = [["dist/see-standalone.html", path.join(rootDir, "dist/see-standalone.html")]];
  for (const entry of await readdir(path.join(rootDir, "docs"), { withFileTypes: true })) {
    if (entry.isFile() && /^SUBMISSION_.*\.md$/i.test(entry.name)) candidates.push(["docs/" + entry.name, path.join(rootDir, "docs", entry.name)]);
  }
  const screenshotDir = path.join(rootDir, ".screenshots", "final");
  if (await stat(screenshotDir).catch(() => null)) {
    for (const entry of await readdir(screenshotDir, { withFileTypes: true })) {
      if (entry.isFile() && /\.(?:png|jpe?g|webp)$/i.test(entry.name)) candidates.push([".screenshots/final/" + entry.name, path.join(screenshotDir, entry.name)]);
    }
  }
  const files = [];
  for (const pair of candidates.sort((a, b) => a[0].localeCompare(b[0]))) {
    const data = await readFile(pair[1]);
    files.push({ path: slash(pair[0]), data, bytes: data.length, sha256: sha256(data) });
  }
  if (!files.some((file) => file.path === "dist/see-standalone.html")) throw new Error("缺少 dist/see-standalone.html");
  if (!files.some((file) => file.path.startsWith("docs/SUBMISSION_") && file.path.endsWith(".md"))) throw new Error("缺少 docs/SUBMISSION_*.md");
  if (!files.some((file) => file.path.startsWith(".screenshots/final/") && /\.png$/i.test(file.path))) throw new Error("缺少 .screenshots/final/*.png");
  return files;
}
function renderManifest(files, zipBytes, zipSha256, generatedAt) {
  const total = files.reduce((sum, file) => sum + file.bytes, 0);
  const lines = [
    "# SEE 提交包清单", "",
    "本清单由 `scripts/submission-pack.mjs` 生成，列出提交 ZIP 的每个成员、原始字节数和 SHA-256。ZIP 使用 store 模式，不压缩文件内容，便于复核。", "",
    "生成时间：" + generatedAt,
    "提交包：`submit/see-submission.zip`",
    "ZIP 字节数：" + zipBytes,
    "ZIP SHA-256：`" + zipSha256 + "`",
    "成员数：" + files.length,
    "成员原始总字节数：" + total, "",
    "| # | 成员路径 | 字节数 | SHA-256 |", "|---:|---|---:|---|",
  ];
  files.forEach((file, index) => lines.push(`| ${index + 1} | \`${file.path}\` | ${file.bytes} | \`${file.sha256}\` |`));
  lines.push("", "核对方式：重新计算清单中原始文件的 SHA-256；再确认 ZIP 文件 SHA-256 与本清单一致。ZIP 只包含上述路径。");
  return lines.join("\n") + "\n";
}
export async function createSubmissionPack({ rootDir = ROOT, output = null, manifestPath = null } = {}) {
  const outputPath = output || path.join(rootDir, "submit", "see-submission.zip");
  const manifestOutput = manifestPath || path.join(rootDir, "docs", "PACK_MANIFEST.md");
  const files = await collectFiles(rootDir);
  const stamp = dosDateTime(new Date());
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const file of files) {
    const local = zipLocalHeader(file.path, file.data, stamp);
    locals.push(local);
    centrals.push(zipCentralHeader(file.path, file.data, stamp, offset));
    offset += local.length;
  }
  const central = Buffer.concat(centrals);
  const zip = Buffer.concat([...locals, central, zipEnd(files.length, central.length, offset)]);
  await mkdir(path.dirname(outputPath), { recursive: true });
  await mkdir(path.dirname(manifestOutput), { recursive: true });
  await writeFile(outputPath, zip);
  const zipSha = sha256(zip);
  const generatedAt = new Date().toISOString();
  await writeFile(manifestOutput, renderManifest(files, zip.length, zipSha, generatedAt), "utf8");
  return { output: outputPath, manifestPath: manifestOutput, memberCount: files.length, zipBytes: zip.length, zipSha256: zipSha, members: files.map((file) => ({ path: file.path, bytes: file.bytes, sha256: file.sha256 })) };
}
const isCli = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isCli) createSubmissionPack().then((result) => console.log(JSON.stringify(result, null, 2))).catch((error) => { console.error(`提交包生成失败：${error.message}`); process.exitCode = 1; });
