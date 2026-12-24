import { readFile, readdir, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MISSING = "缺";
const FORBIDDEN_TOKENS = ["未说明", "暂无", "N/A"];

const FIELDS = [
  { key: "author", label: "作者" },
  { key: "school", label: "学校" },
  { key: "track", label: "赛道" },
  { key: "sourceUrl", label: "原帖链接" },
  { key: "demoUrl", label: "演示链接" },
  { key: "summary", label: "一句话简介" },
  { key: "tags", label: "标签" }
];

function isNonEmptyString(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function isHttpUrl(value) {
  if (!isNonEmptyString(value)) return false;
  try {
    const url = new URL(value);
    return (url.protocol === "http:" || url.protocol === "https:") && Boolean(url.hostname);
  } catch {
    return false;
  }
}

function extractSchool(text) {
  if (!isNonEmptyString(text)) return null;
  const compact = text.replace(/\s+/g, "");
  const schoolPattern = /[\u4e00-\u9fa5]{2,30}?(?:大学(?!生)|学院(?!生)|职业技术学院|职业学院|高等专科学校)/;
  const explicit = compact.match(/学校[+＋]?专业[：:]([^。；\n]{1,120})/);
  if (explicit) {
    const match = explicit[1].match(schoolPattern);
    if (match) return match[0];
  }
  const schoolLabel = compact.match(/学校[：:]([^。；\n]{1,80})/);
  if (schoolLabel) {
    const match = schoolLabel[1].match(schoolPattern);
    if (match) return match[0];
  }
  const from = compact.match(/来自([\u4e00-\u9fa5]{2,30}?(?:大学(?!生)|学院(?!生)|职业技术学院|职业学院|高等专科学校))/);
  if (from) return from[1];
  const generic = compact.match(schoolPattern);
  return generic ? generic[0] : null;
}

function firstDemoLink(profile) {
  const links = profile?.media?.experienceLinks;
  if (!Array.isArray(links)) return null;
  for (const item of links) {
    const candidate = typeof item === "string" ? item : item?.url;
    if (!isHttpUrl(candidate)) continue;
    if (/\.(ico|png|jpe?g|svg|gif|webp)(?:[?#]|$)/i.test(candidate)) continue;
    return candidate;
  }
  return null;
}

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, "utf8"));
}

async function loadProfile(rootDir, topicId) {
  const filePath = path.join(rootDir, "public/data/profiles", `topic-${topicId}.json`);
  try {
    return { profile: await readJson(filePath), filePath };
  } catch {
    return { profile: null, filePath };
  }
}

export async function collectCoverage({ rootDir = ROOT } = {}) {
  const stationsDoc = await readJson(path.join(rootDir, "public/data/stations.json"));
  const configDoc = await readJson(path.join(rootDir, "config/site.json"));
  const stations = Array.isArray(stationsDoc.stations) ? stationsDoc.stations : [];
  let profileFiles = [];
  try {
    profileFiles = (await readdir(path.join(rootDir, "public/data/profiles"))).filter((name) => /^topic-\d+\.json$/.test(name));
  } catch {
    profileFiles = [];
  }
  const diskIds = new Set(profileFiles.map((name) => Number(name.match(/\d+/)?.[0])));
  const configIds = new Set((Array.isArray(configDoc.profileTopicIds) ? configDoc.profileTopicIds : []).map(Number));
  const profileIds = [...diskIds].filter((id) => configIds.size === 0 || configIds.has(id));

  const rows = [];
  let profilePresent = 0;
  let fullyComplete = 0;
  const fieldPresent = Object.fromEntries(FIELDS.map((field) => [field.key, 0]));

  for (const [index, station] of [...stations].sort((a, b) => (a.seq ?? index) - (b.seq ?? index)).entries()) {
    const topicId = Number(station.topicId);
    const { profile } = await loadProfile(rootDir, topicId);
    const hasProfileFile = diskIds.has(topicId);
    if (hasProfileFile) profilePresent += 1;

    const author = isNonEmptyString(profile?.author) ? profile.author.trim() : isNonEmptyString(station.author) ? station.author.trim() : MISSING;
    const school = extractSchool(profile?.content?.text) || MISSING;
    const track = isNonEmptyString(station.track) ? station.track.trim() : isNonEmptyString(station.seeTheme) ? station.seeTheme.trim() : MISSING;
    const sourceUrl = isHttpUrl(station.url) ? station.url : MISSING;
    const demoUrl = firstDemoLink(profile) || MISSING;
    const summary = isNonEmptyString(station.summary) ? station.summary.trim() : MISSING;
    const tags = Array.isArray(station.tags) && station.tags.length > 0 ? station.tags.join("、") : MISSING;

    const values = { author, school, track, sourceUrl, demoUrl, summary, tags };
    let presentCount = 0;
    for (const field of FIELDS) {
      if (values[field.key] !== MISSING) presentCount += 1;
    }
    for (const field of FIELDS) {
      if (values[field.key] !== MISSING) fieldPresent[field.key] += 1;
    }
    const isComplete = presentCount === FIELDS.length;
    if (isComplete) fullyComplete += 1;

    rows.push({
      seq: Number.isInteger(station.seq) ? station.seq : index,
      topicId,
      title: station.title || `topic-${topicId}`,
      profileFile: hasProfileFile ? "有" : MISSING,
      ...values,
      completeFields: `${presentCount}/${FIELDS.length}`,
      fullyComplete: isComplete ? "是" : "否"
    });
  }

  const total = rows.length;
  const fieldCoverage = Object.fromEntries(
    FIELDS.map((field) => [
      field.key,
      {
        present: fieldPresent[field.key],
        missing: total - fieldPresent[field.key],
        source: {
          author: "profile.author → station.author",
          school: "profile.content.text 提取",
          track: "station.track → station.seeTheme",
          sourceUrl: "station.url",
          demoUrl: "profile.media.experienceLinks 首个安全非图片链接",
          summary: "station.summary",
          tags: "station.tags"
        }[field.key]
      }
    ])
  );

  const profileCount = profileIds.length || profilePresent;
  const schoolRate = profileCount > 0 ? fieldCoverage.school.present / profileCount : 0;
  const demoRate = profileCount > 0 ? fieldCoverage.demoUrl.present / profileCount : 0;
  const projectedSchool = Math.round(schoolRate * total);
  const projectedDemo = Math.round(demoRate * total);
  const theoreticalLimit = Math.min(
    total,
    projectedSchool,
    total,
    total,
    projectedDemo,
    fieldCoverage.summary.present,
    total
  );

  return {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    source: {
      stations: "public/data/stations.json",
      profilesDir: "public/data/profiles",
      profileTopicIds: profileIds.sort((a, b) => a - b)
    },
    totals: {
      stations: total,
      profileFilePresent: profilePresent,
      profileFileMissing: total - profilePresent,
      fullyComplete
    },
    completeness: {
      filePresence: { present: profilePresent, total, ratio: total ? profilePresent / total : 0 },
      fullyComplete: { present: fullyComplete, total, ratio: total ? fullyComplete / total : 0 }
    },
    fieldCoverage,
    stations: rows,
    projection: {
      filePresence: {
        current: `${profilePresent}/${total}`,
        projected: `${total}/${total}`,
        formula: "存在 profile 文件的站数 / 总站数；补齐 49 份资料卡后可达 100%"
      },
      fullyComplete: {
        current: `${fullyComplete}/${total}`,
        afterProfileOnly: `${fullyComplete}/${total}`,
        theoretical: `${theoreticalLimit}/${total}`,
        formula: "理论上限 = min(七字段可得站数)；作者/标签缺源时不提升",
        assumptions: {
          schoolRate: `${fieldCoverage.school.present}/${profileCount}`,
          demoRate: `${fieldCoverage.demoUrl.present}/${profileCount}`,
          projectedSchool,
          projectedDemo,
          note: "基于 10 份资料卡可提取率外推，非逐站实测"
        }
      }
    },
    missingToken: MISSING
  };
}

function cell(value) {
  return String(value).replace(/\|/g, "\\|");
}

function renderMarkdown(report) {
  const percent = (value) => `${(value * 100).toFixed(1)}%`;
  const lines = [];
  lines.push("# SEE 资料卡完整度报告");
  lines.push("");
  lines.push(`- 生成时间：${report.generatedAt}`);
  lines.push(`- 数据源：${report.source.stations}（${report.totals.stations} 站）、${report.source.profilesDir}/（${report.totals.profileFilePresent} 份）`);
  lines.push(`- 缺失值统一记为「${report.missingToken}」。`);
  lines.push("");
  lines.push("## 字段覆盖率");
  lines.push("");
  lines.push("| 字段 | 有值 | 缺失 | 覆盖率 |");
  lines.push("| --- | ---: | ---: | ---: |");
  for (const field of FIELDS) {
    const item = report.fieldCoverage[field.key];
    lines.push(`| ${field.label} | ${item.present} | ${item.missing} | ${percent(item.present / report.totals.stations)} |`);
  }
  lines.push("");
  lines.push("## 完整度口径");
  lines.push("");
  lines.push(`- 口径 A（资料卡文件存在）：**${report.totals.profileFilePresent}/${report.totals.stations}**（${percent(report.completeness.filePresence.ratio)}）`);
  lines.push(`- 口径 B（七字段全齐）：**${report.totals.fullyComplete}/${report.totals.stations}**（${percent(report.completeness.fullyComplete.ratio)}）`);
  lines.push("");
  lines.push("## 逐站覆盖");
  lines.push("");
  lines.push("| 序号 | topicId | 标题 | 作者 | 学校 | 赛道 | 原帖链接 | 演示链接 | 一句话简介 | 标签 | 资料卡 | 全齐 |");
  lines.push("| ---: | ---: | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const row of report.stations) {
    lines.push(
      `| ${row.seq} | ${row.topicId} | ${cell(row.title)} | ${cell(row.author)} | ${cell(row.school)} | ${cell(row.track)} | ${cell(row.sourceUrl)} | ${cell(row.demoUrl)} | ${cell(row.summary)} | ${cell(row.tags)} | ${row.profileFile} | ${row.fullyComplete} |`
    );
  }
  lines.push("");
  lines.push("## 补齐后完整度测算");
  lines.push("");
  lines.push(`- 口径 A（文件存在）：当前 ${report.projection.filePresence.current} → 补齐 49 份资料卡后 **${report.projection.filePresence.projected}**（100%）。`);
  lines.push(`- 口径 B（七字段全齐）：仅补资料卡文件仍为 **${report.projection.fullyComplete.afterProfileOnly}**——作者与标签在全部 59 站无数据源，最短板不提升。`);
  lines.push(`- 口径 B 理论最优（外推）：若新增作者/标签数据源并补齐资料卡，按现有 ${report.projection.fullyComplete.assumptions.schoolRate} 学校、${report.projection.fullyComplete.assumptions.demoRate} 演示链接可提取率外推，上限约 **${report.projection.fullyComplete.theoretical}**（${percent(theoreticalRatio(report))}），需逐站实测确认。`);
  lines.push("");
  return lines.join("\n");
}

function theoreticalRatio(report) {
  const [present, total] = report.projection.fullyComplete.theoretical.split("/").map(Number);
  return total ? present / total : 0;
}

function assertNoForbidden(text) {
  const hits = FORBIDDEN_TOKENS.filter((token) => text.includes(token));
  if (hits.length > 0) throw new Error(`产物中出现禁止占位词：${hits.join("、")}`);
}

export async function main({ rootDir = ROOT } = {}) {
  const report = await collectCoverage({ rootDir });
  const markdown = renderMarkdown(report);
  assertNoForbidden(markdown);
  const json = `${JSON.stringify(report, null, 2)}\n`;
  assertNoForbidden(json);
  await mkdir(path.join(rootDir, "docs"), { recursive: true });
  await mkdir(path.join(rootDir, "reports"), { recursive: true });
  await writeFile(path.join(rootDir, "docs/COVERAGE.md"), markdown, "utf8");
  await writeFile(path.join(rootDir, "reports/coverage.json"), json, "utf8");
  const fields = FIELDS.map((field) => `${field.label} ${report.fieldCoverage[field.key].present}/${report.totals.stations}`).join(" · ");
  console.log("资料卡完整度报告已生成：docs/COVERAGE.md / reports/coverage.json");
  console.log(`总站数 ${report.totals.stations} | 口径A 资料卡 ${report.totals.profileFilePresent}/${report.totals.stations} | 口径B 七字段全齐 ${report.totals.fullyComplete}/${report.totals.stations}`);
  console.log(`字段覆盖：${fields}`);
  console.log(`补齐测算：口径A ${report.projection.filePresence.current} → ${report.projection.filePresence.projected}；口径B 仅补资料卡 ${report.projection.fullyComplete.afterProfileOnly}，新增作者/标签源后理论上限 ${report.projection.fullyComplete.theoretical}（外推）`);
  return report;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((error) => {
    console.error(`资料卡完整度统计失败：${error.message}`);
    process.exitCode = 1;
  });
}