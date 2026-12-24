#!/usr/bin/env node
// GitHub / 快照数据收尾审计：只做本地静态校验，不发网络请求。
// 输出：docs/DATA_FINAL.md + data/final-data-audit.json。
// 口径：indexed 只是进入公开快照；connected=0；相似边只是文本候选。
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const CHECK_STATES = new Set(["ok", "unverified", "unreachable", "timeout", "invalid"]);
const FAILED_CHECK_STATES = new Set(["unreachable", "timeout", "invalid"]);
const STATION_SOURCES = new Set(["seed", "forum-index", "github-issue", "self-submitted", "manual"]);
const TITLE_TRACK_KEYS = ["AI硬件", "学习科研", "校园生活", "社会公益"];

function safeHttpUrl(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

function titlePrefixBucket(title) {
  const head = String(title || "").replace(/^[\s【\[（(《]+/, "").slice(0, 30);
  const beforeSeparator = head.split(/[|｜:：]/)[0];
  const text = beforeSeparator.length >= 2 ? beforeSeparator : head;
  if (/AI\s*硬件/.test(text)) return "AI硬件";
  if (text.includes("学习科研")) return "学习科研";
  if (text.includes("校园生活")) return "校园生活";
  if (text.includes("社会公益")) return "社会公益";
  return "";
}

function sourceKey(station) {
  if (station?.origin === "github-issue") return "github-issue";
  if (station?.origin === "self") return "self";
  if (station?.source === "seed") return "seed";
  return "forum-index";
}

function isForumTopicUrl(raw) {
  return /^https:\/\/forum\.trae\.cn\/t\/topic\/([1-9]\d*)$/.test(String(raw || "").trim());
}

function countBy(items, selector) {
  return [...items].reduce((counts, item) => {
    const key = selector(item);
    counts[key] = (counts[key] || 0) + 1;
    return counts;
  }, {});
}

function md(value) {
  return String(value ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}

function readJsonIfExists(filePath) {
  if (!existsSync(filePath)) return null;
  try {
    return JSON.parse(readFileSync(filePath, "utf8"));
  } catch (error) {
    throw new Error(`JSON 解析失败：${filePath}：${error.message}`);
  }
}

function hasUrlIssue(url, expected) {
  const safe = safeHttpUrl(url);
  if (!safe) return { code: "URL_INVALID", message: `URL 缺失或不是安全 http/https 地址：${String(url ?? "缺")}` };
  if (expected === "forum" && !isForumTopicUrl(safe)) {
    return { code: "URL_FORMAT", message: `URL 不是论坛原帖格式：${safe}` };
  }
  if (expected === "github-issue" && !/^https:\/\/github\.com\/[^/]+\/[^/]+\/issues\/\d+$/.test(safe)) {
    return { code: "URL_FORMAT", message: `URL 不是 GitHub Issue 格式：${safe}` };
  }
  return null;
}

function auditSnapshotField(station, index) {
  const issues = [];
  const requireField = (field, valid) => {
    if (!valid(station?.[field])) {
      issues.push({ code: `FIELD_${field.toUpperCase()}`, message: `${field} 缺失或非法` });
    }
  };
  requireField("topicId", (value) => Number.isSafeInteger(Number(value)) && Number(value) > 0);
  requireField("seq", (value) => Number.isSafeInteger(Number(value)) && Number(value) >= 0);
  requireField("title", (value) => typeof value === "string" && value.trim().length > 0);
  requireField("url", (value) => typeof value === "string" && value.trim().length > 0);
  requireField("source", (value) => typeof value === "string" && STATION_SOURCES.has(value));
  requireField("status", (value) => ["indexed", "connected"].includes(value));
  requireField("indexStatus", (value) => value === "indexed" || value === "connected");
  requireField("check", (value) => {
    if (!value || typeof value !== "object") return false;
    return CHECK_STATES.has(value.state);
  });
  requireField("tags", (value) => Array.isArray(value));
  if (!Array.isArray(station?.similarity?.relatedTopicIds)) {
    issues.push({ code: "FIELD_SIMILARITY", message: "similarity.relatedTopicIds 缺失或非法" });
  }
  if (station?.url && typeof station.url === "string") {
    const issue = hasUrlIssue(station.url, sourceKey(station) === "github-issue" ? "github-issue" : "forum");
    if (issue) issues.push(issue);
  }
  return issues.map((issue) => ({ ...issue, topicId: station?.topicId ?? null, seq: station?.seq ?? index + 1 }));
}

function auditStations(stations) {
  const list = Array.isArray(stations) ? stations : [];
  const issues = [];
  const fieldIssueCounts = {};
  list.forEach((station, index) => {
    for (const issue of auditSnapshotField(station, index)) {
      fieldIssueCounts[issue.code] = (fieldIssueCounts[issue.code] || 0) + 1;
      issues.push(issue);
    }
  });
  const topicIds = list.map((station) => Number(station?.topicId)).filter(Number.isSafeInteger);
  const urls = list.map((station) => safeHttpUrl(station?.url)).filter(Boolean);
  const duplicateTopicIds = topicIds.filter((id, index) => topicIds.indexOf(id) !== index);
  const duplicateUrls = urls.filter((url, index) => urls.indexOf(url) !== index);
  if (duplicateTopicIds.length) {
    issues.push({ code: "DUPLICATE_TOPIC_ID", message: `重复 topicId：${[...new Set(duplicateTopicIds)].join("、")}` });
  }
  if (duplicateUrls.length) {
    issues.push({ code: "DUPLICATE_URL", message: `重复 URL：${[...new Set(duplicateUrls)].join("、")}` });
  }

  const checks = countBy(list, (station) => station?.check?.state || "unverified");
  const failedChecks = [...FAILED_CHECK_STATES].reduce((sum, key) => sum + (checks[key] || 0), 0);
  const unverified = checks.unverified || 0;
  const sourceCounts = countBy(list, sourceKey);
  const trackCounts = countBy(list.map((station) => titlePrefixBucket(station.title)), (key) => key || "未识别");
  const edgeCounts = countBy(list, (station) => ((station?.similarity?.relatedTopicIds || []).length ? "has" : "none"));
  const formatPassed = list.filter((station) => !hasUrlIssue(station?.url, sourceKey(station) === "github-issue" ? "github-issue" : "forum")).length;
  const idMatched = list.filter((station) => {
    const match = /^https:\/\/forum\.trae\.cn\/t\/topic\/([1-9]\d*)$/.exec(String(station?.url || ""));
    if (match) return Number(match[1]) === Number(station?.topicId);
    return sourceKey(station) === "github-issue" &&
      /^https:\/\/github\.com\/[^/]+\/[^/]+\/issues\/\d+$/.test(String(station?.url || ""));
  }).length;
  return {
    stations: list.length,
    uniqueTopicIds: new Set(topicIds).size,
    uniqueUrls: new Set(urls).size,
    formatPassed,
    idMatched,
    duplicateTopicIds: [...new Set(duplicateTopicIds)],
    duplicateUrls: [...new Set(duplicateUrls)],
    checks,
    failedChecks,
    unverifiedChecks: unverified,
    sourceCounts,
    trackCounts,
    edgeCounts,
    fieldIssueCounts,
    issues
  };
}

function normalizeGitHubAuditWork(work) {
  const required = ["number", "title", "summary", "author", "sourceUrl", "issueUrl"];
  const missing = required.filter((field) => {
    const value = work?.[field];
    if (field === "number") return !Number.isSafeInteger(Number(value)) || Number(value) <= 0;
    if (field === "summary" || field === "title" || field === "author") {
      return typeof value !== "string" || !value.trim();
    }
    return !safeHttpUrl(value);
  });
  const urlIssue = [
    hasUrlIssue(work?.issueUrl, "github-issue"),
    hasUrlIssue(work?.sourceUrl)
  ].filter(Boolean);
  const tags = Array.isArray(work?.tags) ? work.tags : [];
  const issues = [
    ...missing.map((field) => ({ code: `MISSING_${field.toUpperCase()}`, message: `缺少字段 ${field}` })),
    ...urlIssue,
    ...(Array.isArray(work?.issues) ? work.issues : [])
  ];
  return {
    number: Number(work?.number) || null,
    title: work?.title || "",
    sourceUrl: safeHttpUrl(work?.sourceUrl) || "",
    issueUrl: safeHttpUrl(work?.issueUrl) || "",
    status: work?.status || "unknown",
    tags: tags.length,
    issues,
    valid: issues.length === 0
  };
}

function auditGitHubWorks(doc, stations, generatedAtFallback) {
  const worksDoc = doc && typeof doc === "object" ? doc : {};
  const rawWorks = Array.isArray(worksDoc.works) ? worksDoc.works : [];
  const works = rawWorks.map(normalizeGitHubAuditWork);
  const issueNumbers = works.map((work) => work.number).filter(Number.isSafeInteger);
  const sourceUrls = works.map((work) => work.sourceUrl).filter(Boolean);
  const stationUrls = new Set(stations.map((station) => safeHttpUrl(station?.url)).filter(Boolean));
  const duplicateIssueNumbers = issueNumbers.filter((value, index) => issueNumbers.indexOf(value) !== index);
  const duplicateSourceUrls = sourceUrls.filter((value, index) => sourceUrls.indexOf(value) !== index);
  const snapshotOverlaps = sourceUrls.filter((url) => stationUrls.has(url));
  const issues = [];
  if (duplicateIssueNumbers.length) {
    issues.push({ code: "DUPLICATE_ISSUE", message: `GitHub Issue 编号重复：${[...new Set(duplicateIssueNumbers)].join("、")}` });
  }
  if (duplicateSourceUrls.length) {
    issues.push({ code: "DUPLICATE_SOURCE_URL", message: `GitHub 源链接重复：${[...new Set(duplicateSourceUrls)].join("、")}` });
  }
  if (snapshotOverlaps.length) {
    issues.push({ code: "SNAPSHOT_URL_OVERLAP", message: `GitHub 源链接与公开快照重复：${snapshotOverlaps.join("、")}` });
  }
  for (const work of works) {
    for (const issue of work.issues) {
      issues.push({ ...issue, topicId: `issue-${work.number}`, title: work.title });
    }
  }
  const closed = works.filter((work) => work.status === "closed").length;
  const githubIssueStations = stations.filter((station) => station.origin === "github-issue").length;
  return {
    documentPresent: Boolean(doc),
    generatedAt: worksDoc.generatedAt || null,
    repository: worksDoc.repository || null,
    works: works.length,
    valid: works.filter((work) => work.valid).length,
    invalid: works.filter((work) => !work.valid).length,
    closed,
    duplicateIssueNumbers: [...new Set(duplicateIssueNumbers)],
    duplicateSourceUrls: [...new Set(duplicateSourceUrls)],
    snapshotOverlaps,
    githubIssueStations,
    issues
  };
}

function computeFilterData(stations, profilesByTopicId) {
  const sourceCounts = countBy(stations, sourceKey);
  const trackCounts = countBy(stations.map((station) => titlePrefixBucket(station.title)), (key) => key || "未识别");
  const checkCounts = countBy(stations, (station) => station?.check?.state || "unverified");
  const edgeCounts = countBy(stations, (station) => ((station?.similarity?.relatedTopicIds || []).length ? "has" : "none"));
  const experienceCounts = countBy(stations, (station) => {
    const profile = profilesByTopicId.get(Number(station?.topicId));
    if (!profile || profile.collectionStatus !== "ok") return "unknown";
    const links = [
      ...(Array.isArray(profile?.media?.experienceLinks) ? profile.media.experienceLinks : []),
      ...(Array.isArray(profile?.media?.sourceLinks) ? profile.media.sourceLinks : [])
    ];
    return links.some((link) => safeHttpUrl(link)) ? "has" : "none";
  });
  return { sourceCounts, trackCounts, checkCounts, edgeCounts, experienceCounts };
}

function dashboardConsistency(snapshot, stations, relations, githubAudit) {
  const recomputed = {
    total: stations.length,
    indexed: stations.filter((station) => station.indexStatus === "indexed").length,
    connected: stations.filter((station) => station.status === "connected" || station.connectionStatus === "connected").length,
    linkOk: stations.filter((station) => station?.check?.state === "ok").length,
    linkBad: stations.filter((station) => FAILED_CHECK_STATES.has(station?.check?.state)).length
  };
  const stats = snapshot?.stats || {};
  const relationsEntries = Array.isArray(relations?.entries) ? relations.entries : [];
  const reviewed = relationsEntries.filter((entry) => entry?.reviewStatus && entry.reviewStatus !== "candidate").length;
  const checks = [
    ["total", Number(stats.total), recomputed.total],
    ["indexed", Number(stats.indexed), recomputed.indexed],
    ["connected", Number(stats.connected), recomputed.connected],
    ["linkOk", Number(stats.linkOk), recomputed.linkOk],
    ["linkBad", Number(stats.linkBad), recomputed.linkBad]
  ];
  const mismatches = checks
    .filter(([, expected, actual]) => Number(expected) !== Number(actual))
    .map(([field, expected, actual]) => `${field}: 数据=${expected}，重算=${actual}`);
  const relationMismatches = [];
  if (Number(relations?.stats?.uniqueEdges) !== relationsEntries.length) {
    relationMismatches.push(`uniqueEdges=${relations?.stats?.uniqueEdges}，entries=${relationsEntries.length}`);
  }
  if (reviewed !== 0) relationMismatches.push(`人工核验候选边=${reviewed}`);
  const sourceCounts = countBy(stations, sourceKey);
  const githubIssueStations = sourceCounts["github-issue"] || 0;
  if (githubIssueStations !== githubAudit.githubIssueStations) {
    relationMismatches.push(`GitHub 前端站数=${githubIssueStations}，GitHub 索引有效站数=${githubAudit.githubIssueStations}`);
  }
  return {
    snapshotStats: stats,
    recomputed,
    matches: mismatches.length === 0,
    mismatches,
    relations: {
      stats: relations?.stats || null,
      entries: relationsEntries.length,
      reviewed,
      matches: relationMismatches.length === 0,
      mismatches: relationMismatches
    },
    githubIssueStations
  };
}

function baselineAudit(stations, addedIds) {
  const baseline = stations.filter((station) => !addedIds.has(Number(station?.topicId)));
  const audit = auditStations(baseline);
  return {
    total: baseline.length,
    uniqueTopicIds: audit.uniqueTopicIds,
    uniqueUrls: audit.uniqueUrls,
    formatPassed: audit.formatPassed,
    idMatched: audit.idMatched,
    checks: audit.checks,
    failedChecks: audit.failedChecks,
    unverifiedChecks: audit.unverifiedChecks,
    sourceCounts: audit.sourceCounts,
    duplicates: {
      topicIds: audit.duplicateTopicIds,
      urls: audit.duplicateUrls
    },
    fieldIssues: audit.fieldIssueCounts,
    issues: audit.issues
  };
}

function renderMarkdown(report) {
  const lines = [];
  lines.push("# GitHub / 快照数据收尾审计");
  lines.push("");
  lines.push(`- 生成时间：${report.generatedAt}`);
  lines.push("- 复跑命令：`node scripts/final-data-audit.mjs`");
  lines.push("- 网络请求：无。巡检结果读取快照中的已有状态，不在审计时重新请求外网。");
  lines.push(`- 总结论：**${report.ok ? "通过" : "不通过"}**（阻塞问题 ${report.blockers.length} 条）`);
  lines.push("- 诚实口径：`indexed` 只是进入公开快照，不代表授权、推荐或背书；`connected=0` 表示没有已核验双向互链；相似边只是文本候选，不代表合作。");
  lines.push("");
  lines.push("## 范围与基线");
  lines.push("");
  lines.push("| 指标 | 数值 |");
  lines.push("| --- | ---: |");
  lines.push(`| 当前快照站点 | ${report.snapshot.stations} |`);
  lines.push(`| 基线站点（扩展前） | ${report.baseline.total} |`);
  lines.push(`| 基线唯一 topicId | ${report.baseline.uniqueTopicIds} |`);
  lines.push(`| 基线唯一 URL | ${report.baseline.uniqueUrls} |`);
  lines.push("");
  lines.push("## 链接与数据完整性");
  lines.push("");
  lines.push("| 范围 | URL 格式通过 | topicId/URL 一致 | 失效巡检 | 未巡检 | 重复 topicId | 重复 URL |");
  lines.push("| --- | ---: | ---: | ---: | ---: | ---: | ---: |");
  lines.push(`| 基线 ${report.baseline.total} 站 | ${report.baseline.formatPassed} | ${report.baseline.idMatched} | ${report.baseline.failedChecks} | ${report.baseline.unverifiedChecks} | ${report.baseline.duplicates.topicIds.length} | ${report.baseline.duplicates.urls.length} |`);
  lines.push(`| 当前 ${report.snapshot.stations} 站 | ${report.snapshot.formatPassed} | ${report.snapshot.idMatched} | ${report.snapshot.failedChecks} | ${report.snapshot.unverifiedChecks} | ${report.snapshot.duplicateTopicIds.length} | ${report.snapshot.duplicateUrls.length} |`);
  lines.push("");
  lines.push("## GitHub 投稿数据");
  lines.push("");
  lines.push("| 指标 | 数值 |");
  lines.push("| --- | ---: |");
  lines.push(`| GitHub 索引文档 | ${report.github.documentPresent ? "存在" : "不存在"} |`);
  lines.push(`| Issue 投稿记录 | ${report.github.works} |`);
  lines.push(`| 有效记录 | ${report.github.valid} |`);
  lines.push(`| 无效记录 | ${report.github.invalid} |`);
  lines.push(`| 已关闭 Issue | ${report.github.closed} |`);
  lines.push(`| 重复 Issue 编号 | ${report.github.duplicateIssueNumbers.length} |`);
  lines.push(`| 重复源链接 | ${report.github.duplicateSourceUrls.length} |`);
  lines.push(`| 与快照源链接重叠 | ${report.github.snapshotOverlaps.length} |`);
  lines.push(`| 已进入前端地图的 GitHub 站 | ${report.github.githubIssueStations} |`);
  lines.push("");
  lines.push("## 筛选与图表口径");
  lines.push("");
  lines.push("### 数据来源");
  lines.push("");
  lines.push("| 来源 | 站数 |");
  lines.push("| --- | ---: |");
  for (const [key, count] of Object.entries(report.filters.sourceCounts)) {
    lines.push(`| ${md(key)} | ${count} |`);
  }
  lines.push("");
  lines.push("### 巡检状态");
  lines.push("");
  lines.push("| 状态 | 站数 |");
  lines.push("| --- | ---: |");
  for (const [key, count] of Object.entries(report.filters.checkCounts)) {
    lines.push(`| ${md(key)} | ${count} |`);
  }
  lines.push("");
  lines.push("### 候选边");
  lines.push("");
  lines.push("| 类型 | 站数 |");
  lines.push("| --- | ---: |");
  for (const [key, count] of Object.entries(report.filters.edgeCounts)) {
    lines.push(`| ${md(key)} | ${count} |`);
  }
  lines.push("");
  lines.push("## 大数字与图表一致性");
  lines.push("");
  lines.push("| 字段 | 快照数据 | 重算 | 一致 |");
  lines.push("| --- | ---: | ---: | --- |");
  for (const [field, expected, actual] of [
    ["total", report.dashboard.snapshotStats.total, report.dashboard.recomputed.total],
    ["indexed", report.dashboard.snapshotStats.indexed, report.dashboard.recomputed.indexed],
    ["connected", report.dashboard.snapshotStats.connected, report.dashboard.recomputed.connected],
    ["linkOk", report.dashboard.snapshotStats.linkOk, report.dashboard.recomputed.linkOk],
    ["linkBad", report.dashboard.snapshotStats.linkBad, report.dashboard.recomputed.linkBad]
  ]) {
    lines.push(`| ${field} | ${Number(expected ?? 0)} | ${Number(actual ?? 0)} | ${Number(expected) === Number(actual) ? "✅" : "❌"} |`);
  }
  lines.push(`| relations.entries | ${report.dashboard.relations.entries} | ${report.dashboard.relations.stats?.uniqueEdges ?? "—"} | ${report.dashboard.relations.matches ? "✅" : "❌"} |`);
  lines.push(`| GitHub 前端站数 | ${report.dashboard.githubIssueStations} | ${report.github.githubIssueStations} | ${report.dashboard.githubIssueStations === report.github.githubIssueStations ? "✅" : "❌"} |`);
  lines.push("");
  lines.push("## 结论与边界");
  lines.push("");
  if (!report.issues.length) {
    lines.push("- 未发现阻塞级数据问题。");
  } else {
    lines.push("- 阻塞问题：");
    for (const issue of report.issues) {
      lines.push(`  - ${issue.code}: ${issue.message}`);
    }
  }
  if (report.warnings.length) {
    lines.push("- 提示：");
    for (const warning of report.warnings) {
      lines.push(`  - ${warning.code}: ${warning.message}`);
    }
  }
  lines.push("- `indexed` 不代表作者授权、推荐或背书。");
  lines.push("- `connected=0` 表示没有完成双向公开证据核验，不表示现实中没有联系。");
  lines.push("- 相似边来自公开文本的算法观察，未人工核验，不代表合作。");
  lines.push("");
  return lines.join("\n");
}

export function auditFinalData({ snapshot, relations, githubWorks, expansionPlan, profiles = {}, now = new Date().toISOString() } = {}) {
  const stations = Array.isArray(snapshot?.stations) ? snapshot.stations : [];
  if (!stations.length) throw new Error("公开快照缺少 stations");
  const addedIds = new Set(
    (Array.isArray(expansionPlan?.added) ? expansionPlan.added : [])
      .map((item) => Number(item.topicId))
      .filter(Number.isSafeInteger)
  );
  const githubAudit = auditGitHubWorks(githubWorks, stations, githubWorks?.generatedAt);
  const snapshotAudit = auditStations(stations);
  const filters = computeFilterData(stations, profiles);
  const dashboard = dashboardConsistency(snapshot, stations, relations, githubAudit);
  const baseline = baselineAudit(stations, addedIds);
  const issues = [...snapshotAudit.issues, ...githubAudit.issues, ...dashboard.mismatches.map((message) => ({ code: "DASHBOARD_MISMATCH", message })), ...dashboard.relations.mismatches.map((message) => ({ code: "RELATIONS_MISMATCH", message }))];
  const warnings = [];
  if (baseline.unverifiedChecks) warnings.push({ code: "BASELINE_UNVERIFIED", message: `基线 ${baseline.unverifiedChecks} 站未巡检，不算失效，但不计入可达大数字` });
  if (snapshotAudit.unverifiedChecks) warnings.push({ code: "SNAPSHOT_UNVERIFIED", message: `当前快照 ${snapshotAudit.unverifiedChecks} 站未巡检` });
  if (githubAudit.closed) warnings.push({ code: "GITHUB_CLOSED", message: `GitHub 索引包含 ${githubAudit.closed} 条已关闭 Issue，已按未消费处理` });
  const blockers = issues.filter((issue) => !["ISSUE_CLOSED"].includes(issue.code));
  const formatPassed = stations.filter((station) => !hasUrlIssue(station?.url, sourceKey(station) === "github-issue" ? "github-issue" : "forum")).length;
  const idMatched = stations.filter((station) => {
    const match = /^https:\/\/forum\.trae\.cn\/t\/topic\/([1-9]\d*)$/.exec(String(station?.url || ""));
    return match ? Number(match[1]) === Number(station?.topicId) : sourceKey(station) === "github-issue";
  }).length;
  const report = {
    schemaVersion: 1,
    kind: "see-final-data-audit",
    generatedAt: now,
    scope: {
      stationLimit: Number(snapshot?.source?.stationLimit) || null,
      pagesFetched: Number(snapshot?.source?.pagesFetched) || null,
      expansionPlan: expansionPlan ? {
        previousTotal: expansionPlan.previousTotal,
        targetTotal: expansionPlan.targetTotal,
        pagesFetched: expansionPlan.pagesFetched,
        addedCount: Array.isArray(expansionPlan.added) ? expansionPlan.added.length : 0
      } : null
    },
    snapshot: {
      stations: stations.length,
      uniqueTopicIds: snapshotAudit.uniqueTopicIds,
      uniqueUrls: snapshotAudit.uniqueUrls,
      formatPassed,
      idMatched,
      checks: snapshotAudit.checks,
      failedChecks: snapshotAudit.failedChecks,
      unverifiedChecks: snapshotAudit.unverifiedChecks,
      duplicateTopicIds: snapshotAudit.duplicateTopicIds,
      duplicateUrls: snapshotAudit.duplicateUrls,
      fieldIssueCounts: snapshotAudit.fieldIssueCounts
    },
    baseline,
    github: githubAudit,
    filters,
    dashboard,
    issues,
    warnings,
    blockers,
    ok: blockers.length === 0
  };
  return report;
}

export async function main({ rootDir = ROOT, now = new Date().toISOString() } = {}) {
  const snapshot = JSON.parse(await readFile(path.join(rootDir, "public/data/stations.json"), "utf8"));
  const relations = JSON.parse(await readFile(path.join(rootDir, "public/data/relations.json"), "utf8"));
  const githubWorks = readJsonIfExists(path.join(rootDir, "public/data/github-works.json"));
  const expansionPlan = readJsonIfExists(path.join(rootDir, "data/expansion-plan.json"));
  const profilesByTopicId = new Map();
  const profileDir = path.join(rootDir, "public/data/profiles");
  if (existsSync(profileDir)) {
    for (const file of readdirSync(profileDir)) {
      if (!file.endsWith(".json")) continue;
      try {
        const profile = JSON.parse(readFileSync(path.join(profileDir, file), "utf8"));
        const topicId = Number(profile?.topicId);
        if (Number.isSafeInteger(topicId)) profilesByTopicId.set(topicId, profile);
      } catch {
        // 损坏档案由 profiles:audit 负责；这里不伪造体验入口统计。
      }
    }
  }

  const report = auditFinalData({ snapshot, relations, githubWorks, expansionPlan, profiles: profilesByTopicId, now });
  mkdirSync(path.join(rootDir, "docs"), { recursive: true });
  mkdirSync(path.join(rootDir, "data"), { recursive: true });
  await writeFile(path.join(rootDir, "docs/DATA_FINAL.md"), renderMarkdown(report), "utf8");
  await writeFile(path.join(rootDir, "data/final-data-audit.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
  console.log(`数据收尾审计完成：${report.snapshot.stations} 站，基线 ${report.baseline.total} 站，GitHub 有效 ${report.github.valid} 条`);
  console.log(`结论：${report.ok ? "通过" : "不通过"}；阻塞 ${report.blockers.length} 条，提示 ${report.warnings.length} 条`);
  if (!report.ok) process.exitCode = 1;
  return report;
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isCli) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}