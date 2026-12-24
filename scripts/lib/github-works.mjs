/**
 * GitHub 作品投稿的纯数据处理。
 * 不访问网络、不读文件系统；CI 同步脚本与审计脚本共用同一套字段口径。
 */

export const GITHUB_WORK_SCHEMA_VERSION = 1;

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

function parseTags(raw) {
  const list = Array.isArray(raw) ? raw : String(raw ?? "").split(/[、,，;；\s]+/);
  return [...new Set(list.map((tag) => String(tag ?? "").trim()).filter(Boolean))].slice(0, 8);
}

/** 解析 GitHub Issue 表单正文里的 ### 小节；重复小节保留首次值。 */
export function parseIssueSections(body) {
  const sections = new Map();
  let current = null;
  for (const line of String(body ?? "").split(/\r?\n/)) {
    const heading = line.match(/^###\s+(.+?)\s*$/);
    if (heading) {
      current = heading[1].trim();
      if (!sections.has(current)) sections.set(current, "");
      continue;
    }
    if (current) sections.set(current, `${sections.get(current)}${line}\n`);
  }
  return Object.fromEntries([...sections].map(([key, value]) => [key, value.trim()]));
}

function isGithubIssueUrl(raw, repository) {
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" || url.hostname !== "github.com") return false;
    const parts = url.pathname.split("/").filter(Boolean);
    if (parts.length !== 4 || parts[2].toLowerCase() !== "issues") return false;
    if (repository && `${parts[0]}/${parts[1]}`.toLowerCase() !== repository.toLowerCase()) return false;
    return /^\d+$/.test(parts[3]);
  } catch {
    return false;
  }
}

/** 将 GitHub Issue 归一为作品记录；problems 保留全部可审计原因。 */
export function normalizeGitHubWork(issue, { repository = "" } = {}) {
  const source = issue && typeof issue === "object" ? issue : {};
  const number = Number(source.number);
  const sections = parseIssueSections(source.body);
  const issues = [];
  const addIssue = (code, message) => issues.push({ code, message });

  if (!Number.isSafeInteger(number) || number <= 0) addIssue("ISSUE_NUMBER", "Issue 编号必须是正整数");
  const title = String(sections["作品标题"] || String(source.title || "").replace(/^\[作品\]\s*/i, "")).trim();
  const summary = String(sections["一句话简介"] || "").trim();
  const author = String(sections["作者"] || source.user?.login || "").trim();
  const sourceUrl = safeHttpUrl(sections["原帖或体验入口"]);
  const demoUrl = safeHttpUrl(sections["体验入口"]) || "";
  const tags = parseTags(sections["标签"]);
  const state = source.state === "closed" ? "closed" : "open";
  const issueUrl = safeHttpUrl(source.html_url);
  const labels = Array.isArray(source.labels)
    ? source.labels.map((label) => (typeof label === "string" ? label : label?.name)).filter(Boolean)
    : [];

  if (!title || title.length < 2 || title.length > 120) addIssue("TITLE", "作品标题必须在 2-120 字");
  if (!summary) addIssue("SUMMARY", "一句话简介缺失");
  if (!author) addIssue("AUTHOR", "作者缺失");
  if (!sourceUrl) addIssue("SOURCE_URL", "原帖或体验入口缺失或非法");
  if (!issueUrl) addIssue("ISSUE_URL", "GitHub Issue 链接缺失或非法");
  else if (!isGithubIssueUrl(issueUrl, repository)) addIssue("ISSUE_URL", "GitHub Issue 链接与当前仓库不一致");
  if (state !== "open") addIssue("ISSUE_CLOSED", "GitHub Issue 已关闭，公开索引暂不消费");

  const work = {
    number: Number.isSafeInteger(number) ? number : null,
    title,
    summary,
    author,
    tags,
    sourceUrl,
    demoUrl,
    issueUrl,
    html_url: issueUrl,
    source: "github-issue",
    status: state,
    labels,
    created_at: source.created_at || null,
    updated_at: source.updated_at || null,
    valid: issues.length === 0,
    issues
  };
  return work;
}

/** 同一仓库内按 Issue 编号 / 源链接去重；重复项保留原始顺序并打标记。 */
export function dedupeGitHubWorks(works, stations = []) {
  const byNumber = new Map();
  const bySourceUrl = new Map();
  const stationUrls = new Map();
  for (const station of Array.isArray(stations) ? stations : []) {
    const url = safeHttpUrl(station?.url);
    if (url) stationUrls.set(url, Number(station.topicId));
  }

  return (Array.isArray(works) ? works : []).map((work) => {
    const issues = Array.isArray(work?.issues) ? [...work.issues] : [];
    const number = Number(work?.number);
    const sourceUrl = safeHttpUrl(work?.sourceUrl);

    if (Number.isSafeInteger(number) && byNumber.has(number)) {
      issues.push({ code: "DUPLICATE_ISSUE", message: `Issue 编号重复：#${number}` });
    }
    if (sourceUrl && bySourceUrl.has(sourceUrl)) {
      issues.push({ code: "DUPLICATE_SOURCE_URL", message: `源链接重复：${sourceUrl}` });
    }
    if (sourceUrl && stationUrls.has(sourceUrl)) {
      issues.push({ code: "SNAPSHOT_URL_OVERLAP", message: `源链接已在公开快照中：${sourceUrl}` });
    }

    if (Number.isSafeInteger(number) && !byNumber.has(number)) byNumber.set(number, work);
    if (sourceUrl && !bySourceUrl.has(sourceUrl)) bySourceUrl.set(sourceUrl, work);

    return { ...work, issues, valid: issues.length === 0 && work?.valid !== false };
  });
}

/** 汇总 GitHub 数据完整性；为审计与前端大数字提供同一口径。 */
export function summarizeGitHubWorks(works, stations = []) {
  const list = Array.isArray(works) ? works : [];
  const valid = list.filter((work) => work?.valid !== false && !(work?.issues || []).length);
  const invalid = list.length - valid.length;
  const byOrigin = (station) => {
    if (station?.origin === "github-issue") return "github-issue";
    if (station?.origin === "self") return "self";
    if (station?.source === "seed") return "seed";
    return "forum";
  };
  const sourceCounts = (Array.isArray(stations) ? stations : []).reduce((counts, station) => {
    const key = byOrigin(station);
    counts[key] = (counts[key] || 0) + 1;
    return counts;
  }, {});
  return {
    issues: list.length,
    valid: valid.length,
    invalid,
    duplicateIssues: list.filter((work) => (work?.issues || []).some((issue) => issue.code === "DUPLICATE_ISSUE")).length,
    duplicateSourceUrls: list.filter((work) => (work?.issues || []).some((issue) => issue.code === "DUPLICATE_SOURCE_URL")).length,
    snapshotUrlOverlaps: list.filter((work) => (work?.issues || []).some((issue) => issue.code === "SNAPSHOT_URL_OVERLAP")).length,
    stationSourceCounts: sourceCounts,
    githubIssueStations: sourceCounts["github-issue"] || 0
  };
}