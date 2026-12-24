import { readFile, writeFile, rename } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { EXTRACTED_FIELD_KEYS } from "./collect-profiles.mjs";

/**
 * 把「逐个作品抽出来的字段」合并进 public/data/profiles/topic-<id>.json。
 *
 * 为什么要有这个脚本：抽取是人工/分批做的，写盘必须过一道机械校验，
 * 否则「未说明」占位、编造的引文、拼错的 key 会悄悄进产品。
 *
 * 校验（任一条不过 → 该字段拒收，进程退出码 1）：
 *   1. topicId 必须在 public/data/stations.json 里；
 *   2. 字段名只能是 problem / audience / interaction / technology；
 *   3. value 必须是 3–120 字的字符串，且不含「未说明 / 暂无 / 未知 / 待补充 / N/A」这类占位；
 *   4. confidence 只能是 strong / medium / weak；
 *   5. evidence 必须是首帖正文里逐字连续出现的一段原文（不允许「……」省略），
 *      过不了这一条就说明引文不是原文，直接拒收。
 *
 * 用法：
 *   node scripts/apply-profile-fields.mjs <payload.json> [--dry]
 *   node scripts/apply-profile-fields.mjs --audit        # 体检全部档案，不改文件
 */

export const CONFIDENCE_LEVELS = new Set(["strong", "medium", "weak"]);
export const PLACEHOLDER_PATTERN = /未说明|暂无|未知|未提及|待补充|不明确|not[\s-]?stated|n\/a|待定/i;
const ELLIPSIS_PATTERN = /…|\.\.\./;
const MAX_VALUE = 120;
const MAX_EVIDENCE = 200;

export function normalizeForMatch(value) {
  return String(value ?? "")
    .normalize("NFKC")
    // 论坛正文里 ’ “ ” 这类排印引号与 ASCII 引号混用；只折叠引号，不折叠词句。
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, "\"")
    .replace(/[\s\u3000]+/g, "")
    .toLowerCase();
}

export function evidenceInText(evidence, text) {
  const needle = normalizeForMatch(evidence);
  if (!needle) return false;
  return normalizeForMatch(text).includes(needle);
}

/** 校验单个字段，返回 {ok, errors[]}。 */
export function checkField(key, field, profileText) {
  const errors = [];
  if (!EXTRACTED_FIELD_KEYS.includes(key)) errors.push(`未知字段名 ${key}（只允许 ${EXTRACTED_FIELD_KEYS.join(" / ")}）`);
  const value = typeof field?.value === "string" ? field.value.trim() : "";
  if (!value) errors.push("value 为空");
  else if (value.length < 3) errors.push("value 太短（<3 字）");
  else if (value.length > MAX_VALUE) errors.push(`value 太长（${value.length} > ${MAX_VALUE} 字）`);
  else if (PLACEHOLDER_PATTERN.test(value)) errors.push("value 含占位词，抽不到就该删掉这个字段");
  if (!CONFIDENCE_LEVELS.has(field?.confidence)) errors.push(`confidence 必须是 ${[...CONFIDENCE_LEVELS].join(" / ")}`);
  const evidence = typeof field?.evidence === "string" ? field.evidence.trim() : "";
  if (!evidence) errors.push("evidence 为空");
  else if (evidence.length > MAX_EVIDENCE) errors.push(`evidence 太长（${evidence.length} > ${MAX_EVIDENCE} 字）`);
  else if (ELLIPSIS_PATTERN.test(evidence)) errors.push("evidence 里不许用省略号，必须是连续原文");
  else if (!evidenceInText(evidence, profileText)) errors.push("evidence 没有在首帖正文里逐字出现");
  return { ok: errors.length === 0, errors };
}

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, "utf8"));
}

async function writeJsonAtomic(filePath, data) {
  const tempPath = `${filePath}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(data, null, 2)}\n`, "utf8");
  await rename(tempPath, filePath);
}

export function applyEntries({ entries, profileDir, stationIds, appliedAt = new Date().toISOString(), dryRun = false }) {
  return (async () => {
    const accepted = [];
    const rejected = [];
    for (const entry of entries) {
      const topicId = Number(entry?.topicId);
      if (!stationIds.has(topicId)) {
        rejected.push({ topicId, key: "*", reason: "stations.json 里没有这个 topicId" });
        continue;
      }
      const filePath = path.join(profileDir, `topic-${topicId}.json`);
      let profile;
      try {
        profile = await readJson(filePath);
      } catch (error) {
        rejected.push({ topicId, key: "*", reason: `读不到档案文件：${error?.code || error}` });
        continue;
      }
      const text = profile?.content?.text || "";
      const fields = entry?.fields && typeof entry.fields === "object" ? entry.fields : {};
      let touched = false;
      for (const [key, field] of Object.entries(fields)) {
        const result = checkField(key, field, text);
        if (!result.ok) {
          rejected.push({ topicId, key, reason: result.errors.join("；") });
          continue;
        }
        profile[key] = field.value.trim();
        profile.extraction = profile.extraction && typeof profile.extraction === "object" ? profile.extraction : {};
        profile.extraction[key] = {
          confidence: field.confidence,
          evidence: field.evidence.trim(),
          source: "public-json-first-post",
          appliedAt
        };
        touched = true;
        accepted.push({ topicId, key });
      }
      if (touched && !dryRun) await writeJsonAtomic(filePath, profile);
    }
    return { accepted, rejected };
  })();
}

/** 体检：现有档案里不该有占位词、不该有对不上原文的引文。 */
export async function auditProfiles({ profileDir, stationIds }) {
  const problems = [];
  const stats = { profiles: 0, withFields: 0, fields: 0, byKey: {} };
  for (const topicId of [...stationIds].sort((a, b) => a - b)) {
    let profile;
    try {
      profile = await readJson(path.join(profileDir, `topic-${topicId}.json`));
    } catch (error) {
      problems.push({ topicId, key: "*", reason: `缺档案文件：${error?.code || error}` });
      continue;
    }
    stats.profiles += 1;
    const text = profile?.content?.text || "";
    let counted = 0;
    for (const key of EXTRACTED_FIELD_KEYS) {
      if (!(key in profile)) continue;
      counted += 1;
      stats.fields += 1;
      stats.byKey[key] = (stats.byKey[key] || 0) + 1;
      const meta = profile?.extraction?.[key];
      const result = checkField(key, { value: profile[key], confidence: meta?.confidence, evidence: meta?.evidence }, text);
      if (!result.ok) problems.push({ topicId, key, reason: result.errors.join("；") });
    }
    if (counted) stats.withFields += 1;
    if (profile?.collectionStatus !== "ok") problems.push({ topicId, key: "*", reason: `采集状态异常：${profile?.collectionStatus}` });
  }
  return { problems, stats };
}

async function main() {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const profileDir = path.join(rootDir, "public/data/profiles");
  const snapshot = await readJson(path.join(rootDir, "public/data/stations.json"));
  const stationIds = new Set((snapshot?.stations || []).map((station) => Number(station.topicId)));
  const args = process.argv.slice(2);

  if (args.includes("--audit")) {
    const { problems, stats } = await auditProfiles({ profileDir, stationIds });
    console.log(`体检：${stats.profiles} 份档案，${stats.withFields} 份有抽取字段，共 ${stats.fields} 个字段`);
    console.log(`分布：${EXTRACTED_FIELD_KEYS.map((key) => `${key}=${stats.byKey[key] || 0}`).join(" · ")}`);
    if (problems.length) {
      console.error(`问题 ${problems.length} 条：`);
      for (const row of problems) console.error(`- ${row.topicId} ${row.key}: ${row.reason}`);
      process.exitCode = 1;
      return;
    }
    console.log("全部档案通过校验。");
    return;
  }

  const payloadPath = args.find((arg) => !arg.startsWith("--"));
  if (!payloadPath) {
    console.error("用法：node scripts/apply-profile-fields.mjs <payload.json> [--dry]  或  --audit");
    process.exitCode = 2;
    return;
  }
  const payload = await readJson(path.resolve(payloadPath));
  const entries = Array.isArray(payload?.entries) ? payload.entries : [];
  const dryRun = args.includes("--dry");
  const { accepted, rejected } = await applyEntries({ entries, profileDir, stationIds, dryRun });
  console.log(`${dryRun ? "（dry-run）" : ""}接收 ${accepted.length} 个字段，拒收 ${rejected.length} 个`);
  for (const row of rejected) console.error(`拒收 ${row.topicId} ${row.key}: ${row.reason}`);
  if (rejected.length) process.exitCode = 1;
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isCli) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}