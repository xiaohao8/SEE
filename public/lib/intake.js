/* ============================================================
   SEE · 投稿与批量导入（浏览器内直接处理，不依赖构建脚本）
   - 单条投稿 / 批量粘贴 / 本地 JSON 文件，都在页面里解析、校验、入库
   - 只存在本机浏览器存储（由调用方注入），导出的 JSON 由维护者决定是否并入公开快照
   - 自荐条目带 origin="self"，展示时明确标注，不伪装成论坛快照收录
   ============================================================ */

const STORAGE_KEY = "see.intake.v1";
const TITLE_MAX = 120;
const SUMMARY_MAX = 400;
const TAG_MAX = 8;
const TAG_LEN_MAX = 16;
const SELF_ID_BASE = 900000;

export function loadSubmissions(storage) {
  try {
    const raw = JSON.parse(storage?.getItem(STORAGE_KEY) || "[]");
    if (!Array.isArray(raw)) return [];
    return raw.filter((item) => item && typeof item === "object").map((item) => ({ ...item }));
  } catch {
    return [];
  }
}

export function saveSubmissions(storage, list) {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

export function safeHttpUrl(raw) {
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

function rawTagList(raw) {
  return Array.isArray(raw) ? raw : String(raw ?? "").split(/[、,，;；\s]+/);
}

export function normalizeTags(raw) {
  const list = rawTagList(raw);
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const tag = String(item ?? "").trim().slice(0, TAG_LEN_MAX);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    out.push(tag);
    if (out.length >= TAG_MAX) break;
  }
  return out;
}

/** 校验单条投稿；返回 { ok, entry, problems } */
export function validateEntry(raw, index = 0) {
  const problems = [];
  if (!raw || typeof raw !== "object") {
    return { ok: false, entry: null, problems: [`第 ${index + 1} 条不是对象`] };
  }
  const title = String(raw.title ?? "").trim();
  if (title.length < 2) problems.push("标题至少 2 字");
  if (title.length > TITLE_MAX) problems.push(`标题超过 ${TITLE_MAX} 字`);

  const url = safeHttpUrl(raw.url ?? raw.link ?? raw.sourceUrl);
  if (!url) problems.push("原帖链接必须是可访问的 http(s) 地址");

  const summary = String(raw.summary ?? raw.desc ?? "").trim();
  if (summary.length > SUMMARY_MAX) problems.push(`简介超过 ${SUMMARY_MAX} 字`);

  const tagItems = rawTagList(raw.tags).map((item) => String(item ?? "").trim()).filter(Boolean);
  if (tagItems.length > TAG_MAX) problems.push(`标签最多 ${TAG_MAX} 个`);
  for (const tag of tagItems) {
    if (tag.length > TAG_LEN_MAX) problems.push(`标签「${tag}」超过 ${TAG_LEN_MAX} 字`);
  }

  const demoUrl = raw.demoUrl || raw.demo ? safeHttpUrl(raw.demoUrl ?? raw.demo) : null;
  if ((raw.demoUrl || raw.demo) && !demoUrl) problems.push("体验入口不是合法的 http(s) 地址");

  const entry = problems.length
    ? null
    : {
        title,
        url,
        summary,
        tags: normalizeTags(raw.tags),
        author: String(raw.author ?? "").trim().slice(0, 40),
        demoUrl: demoUrl || "",
        submittedAt: raw.submittedAt || new Date().toISOString()
      };
  return { ok: problems.length === 0, entry, problems };
}

/** 批量文本：先按 JSON 解析，失败再按「标题 | 链接 | 简介 | 标签」逐行解析 */
export function parseBatchText(text) {
  const source = String(text ?? "").trim();
  if (!source) return { entries: [], problems: ["没有可解析的内容"] };

  if (/^[[{]/.test(source)) {
    let data;
    try {
      data = JSON.parse(source);
    } catch (error) {
      return { entries: [], problems: [`JSON 解析失败：${error.message}`] };
    }
    const list = Array.isArray(data) ? data : Array.isArray(data?.stations) ? data.stations : Array.isArray(data?.entries) ? data.entries : null;
    if (!list) return { entries: [], problems: ["JSON 需要是数组，或含 stations / entries 数组的对象"] };
    const entries = [];
    const problems = [];
    list.forEach((item, index) => {
      const result = validateEntry(item, index);
      if (result.ok) entries.push(result.entry);
      else problems.push(`第 ${index + 1} 条：${result.problems.join("；")}`);
    });
    return { entries, problems };
  }

  const entries = [];
  const problems = [];
  source.split(/\r?\n/).forEach((line, index) => {
    const row = line.trim();
    if (!row || row.startsWith("#")) return;
    const cells = row.split("|").map((cell) => cell.trim());
    const result = validateEntry(
      { title: cells[0], url: cells[1], summary: cells[2] || "", tags: cells[3] || "" },
      index
    );
    if (result.ok) entries.push(result.entry);
    else problems.push(`第 ${index + 1} 行：${result.problems.join("；")}`);
  });
  return { entries, problems };
}

function nextSelfId(used) {
  let max = SELF_ID_BASE;
  for (const id of used) {
    const num = Number(id);
    if (Number.isSafeInteger(num) && num > max) max = num;
  }
  return max + 1;
}

/** 把自荐条目转成与快照站点同构的记录 */
export function toStation(entry, { topicId, seq }) {
  return {
    topicId,
    seq,
    title: entry.title,
    summary: entry.summary || "",
    url: entry.url,
    source: "self-submitted",
    origin: "self",
    tags: Array.isArray(entry.tags) ? entry.tags : [],
    author: entry.author || "",
    experienceUrl: entry.demoUrl || "",
    publishedAt: entry.submittedAt || null,
    lastCheckedAt: null,
    check: { state: "unverified" },
    indexStatus: "indexed",
    track: "自荐投稿",
    officialTrack: "",
    detailAvailable: false,
    profilePath: null
  };
}

/** 合并：不重复、seq 接着快照往后排、topicId 从 900001 起 */
export function mergeIntake(stations, submissions) {
  const base = Array.isArray(stations) ? [...stations] : [];
  const entries = Array.isArray(submissions) ? submissions : [];
  const byUrl = new Map(base.map((station) => [safeHttpUrl(station.url) || String(station.url || ""), station]));
  const usedIds = new Set(base.map((station) => Number(station.topicId)));
  const usedSeqs = base.map((station) => Number(station.seq)).filter(Number.isFinite);
  let seq = usedSeqs.length ? Math.max(...usedSeqs) + 1 : 0;
  const added = [];

  for (const entry of entries) {
    const key = safeHttpUrl(entry.url) || String(entry.url || "");
    if (!key || byUrl.has(key)) continue;
    const topicId = Number.isSafeInteger(Number(entry.topicId)) && !usedIds.has(Number(entry.topicId))
      ? Number(entry.topicId)
      : nextSelfId(usedIds);
    const station = toStation(entry, { topicId, seq });
    base.push(station);
    added.push(station);
    usedIds.add(topicId);
    byUrl.set(key, station);
    seq += 1;
  }
  return { stations: base, added };
}

/** 提交/导入后写回：合并去重 + 补齐 topicId，供下次启动复用同一编号 */
export function commitSubmissions(existing, incoming) {
  const list = Array.isArray(existing) ? [...existing] : [];
  const byUrl = new Map(list.map((item) => [safeHttpUrl(item.url) || String(item.url || ""), item]));
  const usedIds = new Set(list.map((item) => Number(item.topicId)).filter(Number.isSafeInteger));
  const added = [];
  for (const entry of incoming) {
    const key = safeHttpUrl(entry.url) || String(entry.url || "");
    if (!key || byUrl.has(key)) continue;
    const topicId = nextSelfId(usedIds);
    const record = { ...entry, topicId };
    list.push(record);
    usedIds.add(topicId);
    byUrl.set(key, record);
    added.push(record);
  }
  return { list, added };
}

export function buildExport(submissions, stations) {
  const list = Array.isArray(submissions) ? submissions : [];
  return {
    schemaVersion: "see-intake-1",
    exportedAt: new Date().toISOString(),
    count: list.length,
    submissions: list.map((item) => ({
      title: item.title,
      url: item.url,
      summary: item.summary || "",
      tags: Array.isArray(item.tags) ? item.tags : [],
      author: item.author || "",
      demoUrl: item.demoUrl || "",
      submittedAt: item.submittedAt || null
    })),
    stations: (Array.isArray(stations) ? stations : [])
      .filter((station) => station.origin === "self")
      .map((station) => ({
        topicId: station.topicId,
        seq: station.seq,
        title: station.title,
        summary: station.summary || "",
        url: station.url,
        tags: station.tags || [],
        author: station.author || "",
        experienceUrl: station.experienceUrl || ""
      }))
  };
}