#!/usr/bin/env node
// SEE 原帖链接离线审计：只做 URL 格式、topicId 一致性与重复 URL 检查。
// 不发起任何网络请求，不验证链接可达性或页面内容。
// 用法：node scripts/link-audit.mjs
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EXPECTED_STATIONS = 100;
const ORIGINAL_URL_PATTERN = /^https:\/\/forum\.trae\.cn\/t\/topic\/([1-9]\d*)$/;

const ISSUE_LABELS = {
  URL_MISSING: "缺少 URL",
  URL_FORMAT: "URL 格式",
  TOPIC_ID_INVALID: "topicId 非法",
  TOPIC_ID_MISMATCH: "ID 不一致",
  DUPLICATE_URL: "URL 重复",
  STATION_COUNT: "站点数异常"
};

function cell(value) {
  return String(value ?? "")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, " ")
    .trim();
}

function issueLabels(issues) {
  return issues.length ? issues.map((issue) => ISSUE_LABELS[issue.type] || issue.type).join("；") : "无";
}

/**
 * 离线审计站点原帖链接。
 * 规则：URL 必须严格匹配 https://forum.trae.cn/t/topic/<数字>；
 * URL 数字必须与 topicId 一致；同一 URL 被多站引用时全部标记重复。
 */
export function auditStations(stations, {
  generatedAt = new Date().toISOString(),
  sourcePath = "public/data/stations.json",
  expectedStations = EXPECTED_STATIONS
} = {}) {
  const list = Array.isArray(stations) ? stations : [];
  const entries = list.map((station, index) => {
    const value = station && typeof station === "object" && !Array.isArray(station) ? station : {};
    const seq = Number.isInteger(value.seq) ? value.seq : index;
    const rawTopicId = value.topicId;
    const topicId = Number(rawTopicId);
    const topicIdOk = Number.isSafeInteger(topicId) && topicId > 0;
    const rawUrl = typeof value.url === "string" ? value.url.trim() : "";
    const match = ORIGINAL_URL_PATTERN.exec(rawUrl);
    const formatOk = Boolean(match);
    const urlTopicId = match ? Number(match[1]) : null;
    const idMatch = formatOk && topicIdOk && urlTopicId === topicId;
    const issues = [];

    if (!rawUrl) issues.push({ type: "URL_MISSING", message: "缺少 url" });
    else if (!formatOk) {
      issues.push({
        type: "URL_FORMAT",
        message: `url 不符合 https://forum.trae.cn/t/topic/<数字>：${rawUrl}`
      });
    }
    if (!topicIdOk) {
      issues.push({ type: "TOPIC_ID_INVALID", message: `topicId 不是正整数：${String(rawTopicId ?? "缺")}` });
    } else if (formatOk && urlTopicId !== topicId) {
      issues.push({
        type: "TOPIC_ID_MISMATCH",
        message: `topicId ${topicId} 与 URL 数字 ${urlTopicId} 不一致`
      });
    }

    return {
      seq,
      topicId: topicIdOk ? topicId : null,
      rawTopicId: topicIdOk ? String(topicId) : String(rawTopicId ?? "缺"),
      title: typeof value.title === "string" ? value.title : "",
      url: rawUrl,
      formatOk,
      idMatch,
      duplicate: false,
      duplicateCount: 1,
      issues
    };
  });
  entries.sort((a, b) => a.seq - b.seq);

  const byUrl = new Map();
  for (const entry of entries) {
    if (!entry.url) continue;
    if (!byUrl.has(entry.url)) byUrl.set(entry.url, []);
    byUrl.get(entry.url).push(entry);
  }
  const duplicates = [];
  for (const [url, group] of byUrl) {
    if (group.length < 2) continue;
    duplicates.push({
      url,
      count: group.length,
      topicIds: group.map((entry) => entry.topicId ?? entry.rawTopicId)
    });
    for (const entry of group) {
      entry.duplicate = true;
      entry.duplicateCount = group.length;
      entry.issues.push({
        type: "DUPLICATE_URL",
        message: `重复 URL：${group.length} 站共用 ${url}`
      });
    }
  }

  const issues = [];
  for (const entry of entries) {
    for (const issue of entry.issues) {
      issues.push({
        seq: entry.seq,
        topicId: entry.rawTopicId,
        type: issue.type,
        message: issue.message
      });
    }
  }
  if (entries.length !== expectedStations) {
    issues.push({
      seq: null,
      topicId: null,
      type: "STATION_COUNT",
      message: `站点总数为 ${entries.length}，期望 ${expectedStations}`
    });
  }

  const passed = entries.filter((entry) => entry.issues.length === 0).length;
  const formatPassed = entries.filter((entry) => entry.formatOk).length;
  const idMatched = entries.filter((entry) => entry.idMatch).length;

  return {
    schemaVersion: 1,
    kind: "see-link-audit",
    generatedAt,
    sourcePath,
    expectedStations,
    networkRequests: false,
    policy: "严格匹配 https://forum.trae.cn/t/topic/<数字>；topicId 与 URL 数字一致；重复 URL 报警",
    ok: issues.length === 0,
    totals: {
      stations: entries.length,
      passed,
      failed: entries.length - passed,
      formatPassed,
      idMatched,
      duplicateGroups: duplicates.length,
      issueCount: issues.length
    },
    stations: entries,
    duplicates,
    issues
  };
}

export function renderMarkdown(report) {
  const lines = [];
  lines.push("# SEE 原帖链接离线审计报告");
  lines.push("");
  lines.push(`- 生成时间：${report.generatedAt}`);
  lines.push(`- 数据源：${report.sourcePath}（${report.totals.stations} 站，期望 ${report.expectedStations} 站）`);
  lines.push("- 复跑命令：`node scripts/link-audit.mjs`");
  lines.push("- 核查口径：URL 必须严格匹配 `https://forum.trae.cn/t/topic/<数字>`；topicId 必须与 URL 数字一致；重复 URL 报警。");
  lines.push("- 网络请求：无。本报告只做离线格式与一致性核查，不验证链接可达性或页面内容。");
  lines.push(`- 总结论：**${report.ok ? "通过" : "不通过"}**`);
  lines.push("");
  lines.push("## 汇总");
  lines.push("");
  lines.push("| 指标 | 数值 |");
  lines.push("| --- | ---: |");
  lines.push(`| 站点总数 | ${report.totals.stations} |`);
  lines.push(`| 通过 | ${report.totals.passed} |`);
  lines.push(`| 不通过 | ${report.totals.failed} |`);
  lines.push(`| URL 格式通过 | ${report.totals.formatPassed}/${report.totals.stations} |`);
  lines.push(`| topicId 与 URL 一致 | ${report.totals.idMatched}/${report.totals.stations} |`);
  lines.push(`| 重复 URL 组 | ${report.totals.duplicateGroups} |`);
  lines.push(`| 问题总数 | ${report.totals.issueCount} |`);
  lines.push("");
  lines.push("## 逐站明细");
  lines.push("");
  lines.push("| 序号 | topicId | 标题 | URL | 格式 | ID 一致 | URL 重复 | 判定 | 问题 |");
  lines.push("| ---: | ---: | --- | --- | --- | --- | --- | --- | --- |");
  for (const entry of report.stations) {
    const formatText = entry.formatOk ? "通过" : "不通过";
    const idText = entry.idMatch ? "通过" : "不通过";
    const duplicateText = entry.duplicate ? `是（${entry.duplicateCount} 站）` : "否";
    const verdict = entry.issues.length === 0 ? "通过" : "不通过";
    const row = [
      entry.seq,
      entry.topicId ?? "缺",
      cell(entry.title),
      cell(entry.url || "缺"),
      formatText,
      idText,
      duplicateText,
      verdict,
      cell(issueLabels(entry.issues))
    ];
    lines.push(`| ${row.join(" | ")} |`);
  }
  lines.push("");
  lines.push("## 问题清单");
  lines.push("");
  if (!report.issues.length) {
    lines.push("无：所有站点均通过 URL 格式、topicId 一致性与重复 URL 检查。");
  } else {
    for (const issue of report.issues) {
      lines.push(`- 序号 ${issue.seq ?? "—"} / topicId ${issue.topicId ?? "—"}：${issue.message}`);
    }
  }
  lines.push("");
  lines.push("## 口径说明");
  lines.push("");
  lines.push("- 格式：仅接受 `https://forum.trae.cn/t/topic/<数字>`，不接受 http、其他域名、查询参数、尾斜杠或其他路径。");
  lines.push("- 一致性：URL 路径中的数字必须与站点 `topicId` 完全相等。");
  lines.push("- 重复：同一 URL 被多站引用时，所有相关站点均标记报警。");
  lines.push("- 本脚本不发起网络请求，不检查 HTTP 状态、页面内容或重定向。");
  lines.push("");
  return lines.join("\n");
}

export async function main({ rootDir = ROOT } = {}) {
  const filePath = path.join(rootDir, "public/data/stations.json");
  const doc = JSON.parse(await readFile(filePath, "utf8"));
  if (!Array.isArray(doc?.stations)) throw new Error("public/data/stations.json 缺少 stations 数组");

  const report = auditStations(doc.stations, {
    generatedAt: new Date().toISOString(),
    expectedStations: EXPECTED_STATIONS
  });
  const markdown = renderMarkdown(report);
  await mkdir(path.join(rootDir, "docs"), { recursive: true });
  await writeFile(path.join(rootDir, "docs/LINK_AUDIT.md"), markdown, "utf8");

  console.log("链接离线审计完成：docs/LINK_AUDIT.md");
  console.log(
    `${report.totals.stations} 站 | 通过 ${report.totals.passed} | 不通过 ${report.totals.failed} | ` +
      `URL 格式 ${report.totals.formatPassed}/${report.totals.stations} | ` +
      `ID 一致 ${report.totals.idMatched}/${report.totals.stations} | ` +
      `重复 URL ${report.totals.duplicateGroups} 组`
  );
  if (!report.ok) {
    console.error("发现链接问题：");
    for (const issue of report.issues) console.error(`- ${issue.message}`);
  }
  return report;
}

const isCli = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isCli) {
  main()
    .then((report) => {
      process.exitCode = report.ok ? 0 : 1;
    })
    .catch((error) => {
      console.error(`链接离线审计失败：${error.message}`);
      process.exitCode = 1;
    });
}