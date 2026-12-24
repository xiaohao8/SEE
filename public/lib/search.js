/**
 * SEE 站点搜索纯逻辑模块。
 * 提供「中文子串 + 标签」双通道匹配、字段过滤语法、评分排序与拼写建议；
 * 所有函数均为纯函数，不绑定 DOM、不修改入参，便于 app.js 与单元测试复用。
 */

export const SEARCH_FIELD_WEIGHTS = Object.freeze({ title: 100, tags: 10, summary: 1 });
export const SUGGESTION_MAX_DISTANCE = 2;
export const MAX_SUGGESTIONS = 5;

const TAG_FILTER_PATTERN = /(?:标签|tag)\s*[:：]\s*([^\s]+)/gi;
const TITLE_SEGMENT_PATTERN = /[\s|｜/／·・【】《》〈〉()（）\[\]{}<>「」『』、，,。.：:；;！!？?—–_-]+/u;

function textOf(value) {
  return typeof value === "string" ? value.toLowerCase() : "";
}

function normalizeStationTags(value) {
  if (Array.isArray(value)) {
    return value
      .filter((tag) => typeof tag === "string")
      .map((tag) => tag.trim().toLowerCase())
      .filter(Boolean);
  }
  if (typeof value === "string") {
    return value
      .split(/[,，、;；|｜·]+/)
      .map((tag) => tag.trim().toLowerCase())
      .filter(Boolean);
  }
  return [];
}

function splitKeywords(text) {
  return text.toLowerCase().split(/\s+/).filter(Boolean);
}

function seqRank(seq) {
  return Number.isInteger(seq) ? seq : Number.MAX_SAFE_INTEGER;
}

function idRank(topicId) {
  return Number.isSafeInteger(topicId) ? topicId : Number.MAX_SAFE_INTEGER;
}

/**
 * 解析字段过滤语法：
 * - `标签:学习科研` / `标签：学习科研` / `tag:学习科研` 视为标签过滤条件；
 * - 连续多个标签条件取 AND 关系，重复条件只保留一份；
 * - 其余文本按空白拼回关键词，供双通道匹配。
 */
export function parseSearchQuery(raw) {
  const source = typeof raw === "string" ? raw : "";
  const tags = [];
  const text = source
    .replace(TAG_FILTER_PATTERN, (_, value) => {
      const tag = value.trim();
      if (tag && !tags.includes(tag)) tags.push(tag);
      return " ";
    })
    .replace(/\s+/g, " ")
    .trim();
  return { text, tags };
}

/** 按 Unicode 码点计算两个字符串的编辑距离（先忽略大小写与空白）。 */
export function editDistance(left, right) {
  const a = Array.from(String(left ?? "").toLowerCase().replace(/\s+/g, ""));
  const b = Array.from(String(right ?? "").toLowerCase().replace(/\s+/g, ""));
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i += 1) {
    const current = [i];
    for (let j = 1; j <= b.length; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      current[j] = Math.min(previous[j] + 1, current[j - 1] + 1, previous[j - 1] + cost);
    }
    previous = current;
  }
  return previous[b.length];
}

/** 标题距离：取整标题与按分隔符切出的标题片段中的最小编辑距离。 */
function titleDistance(query, title) {
  const normalizedTitle = String(title ?? "").toLowerCase().replace(/\s+/g, "");
  if (!normalizedTitle) return Number.POSITIVE_INFINITY;
  let best = editDistance(query, normalizedTitle);
  for (const segment of String(title ?? "").split(TITLE_SEGMENT_PATTERN)) {
    const normalized = segment.toLowerCase().replace(/\s+/g, "");
    if (!normalized) continue;
    const distance = editDistance(query, normalized);
    if (distance < best) best = distance;
  }
  return best;
}

/**
 * 无结果时的标题建议：标题（或标题片段）与查询的编辑距离 ≤ maxDistance。
 * 按距离升序 → seq 升序 → topicId 升序，最多返回 MAX_SUGGESTIONS 条。
 */
export function suggestTitles(stations, rawQuery, maxDistance = SUGGESTION_MAX_DISTANCE) {
  const query = typeof rawQuery === "string" ? rawQuery.trim() : "";
  if (!query || !Array.isArray(stations)) return [];
  const limit = Number.isInteger(maxDistance) && maxDistance >= 0 ? maxDistance : SUGGESTION_MAX_DISTANCE;
  const suggestions = [];
  for (const station of stations) {
    if (!station || typeof station !== "object") continue;
    const title = typeof station.title === "string" ? station.title : "";
    if (!title) continue;
    const distance = titleDistance(query, title);
    if (distance > limit) continue;
    suggestions.push({
      topicId: Number.isSafeInteger(station.topicId) ? station.topicId : null,
      title,
      seq: Number.isInteger(station.seq) ? station.seq : null,
      distance
    });
  }
  return suggestions
    .sort((a, b) => a.distance - b.distance || seqRank(a.seq) - seqRank(b.seq) || idRank(a.topicId) - idRank(b.topicId))
    .slice(0, MAX_SUGGESTIONS);
}

/**
 * 站点搜索入口。
 * 匹配通道：
 * - 关键词（空白分词后 AND）在标题 / 标签 / 简介任一字段做不区分大小写的子串匹配；
 * - `标签:学习科研` 等过滤条件要求站点的 tags 同时包含全部指定标签。
 * 评分：标题命中 100 > 标签命中 10 > 简介命中 1，多字段可累加；
 * 同分按 seq 升序、topicId 升序稳定排序。
 * 无结果且存在关键词时返回标题编辑距离 ≤2 的 suggestions。
 */
export function searchStations(stations, rawQuery) {
  const parsed = parseSearchQuery(rawQuery);
  const keywords = splitKeywords(parsed.text);
  const tagFilters = parsed.tags.map((tag) => tag.toLowerCase());
  const output = {
    query: typeof rawQuery === "string" ? rawQuery.trim() : "",
    text: parsed.text,
    keywords,
    tagFilters: parsed.tags,
    results: [],
    suggestions: []
  };
  if (!Array.isArray(stations) || (!keywords.length && !tagFilters.length)) return output;

  const matched = [];
  for (const station of stations) {
    if (!station || typeof station !== "object") continue;
    const title = textOf(station.title);
    const summary = textOf(station.summary ?? station.intro);
    const tags = normalizeStationTags(station.tags);
    if (tagFilters.some((filter) => !tags.some((tag) => tag.includes(filter)))) continue;

    let score = 0;
    const matchedFields = [];
    let keywordMatched = true;
    for (const keyword of keywords) {
      const titleHit = title.includes(keyword);
      const tagHit = tags.some((tag) => tag.includes(keyword));
      const summaryHit = summary.includes(keyword);
      if (!titleHit && !tagHit && !summaryHit) {
        keywordMatched = false;
        break;
      }
      if (titleHit && !matchedFields.includes("title")) {
        score += SEARCH_FIELD_WEIGHTS.title;
        matchedFields.push("title");
      }
      if (tagHit && !matchedFields.includes("tags")) {
        score += SEARCH_FIELD_WEIGHTS.tags;
        matchedFields.push("tags");
      }
      if (summaryHit && !matchedFields.includes("summary")) {
        score += SEARCH_FIELD_WEIGHTS.summary;
        matchedFields.push("summary");
      }
    }
    if (!keywordMatched) continue;

    matched.push({
      topicId: Number.isSafeInteger(station.topicId) ? station.topicId : null,
      title: typeof station.title === "string" ? station.title : "",
      seq: Number.isInteger(station.seq) ? station.seq : null,
      score,
      matchedFields,
      station
    });
  }

  matched.sort(
    (a, b) =>
      b.score - a.score ||
      seqRank(a.seq) - seqRank(b.seq) ||
      idRank(a.topicId) - idRank(b.topicId)
  );
  output.results = matched;
  if (!matched.length && keywords.length) output.suggestions = suggestTitles(stations, parsed.text);
  return output;
}