import { isSafeHttpUrl, topicIdFromUrl } from "./url.mjs";

const HTML_ENTITIES = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: "\"",
  apos: "'",
  nbsp: " ",
  hellip: "…",
  mdash: "—",
  ndash: "–",
  ldquo: "“",
  rdquo: "”",
  lsquo: "‘",
  rsquo: "’",
  middot: "·",
  copy: "©",
  reg: "®",
  trade: "™"
};

export function decodeHtmlEntities(text) {
  if (typeof text !== "string") return "";
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/gi, (match, code) => {
    if (code[0] === "#") {
      const isHex = code[1] === "x" || code[1] === "X";
      const value = Number.parseInt(code.slice(isHex ? 2 : 1), isHex ? 16 : 10);
      if (!Number.isInteger(value) || value <= 0 || value > 0x10ffff) return match;
      try {
        return String.fromCodePoint(value);
      } catch {
        return match;
      }
    }
    return HTML_ENTITIES[code.toLowerCase()] ?? match;
  });
}

export function cleanText(raw, maxLength = 120) {
  if (typeof raw !== "string") return "";
  const stripped = raw
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " ");
  const decoded = decodeHtmlEntities(stripped);
  const collapsed = decoded.replace(/\s+/g, " ").trim();
  const chars = Array.from(collapsed);
  if (chars.length <= maxLength) return collapsed;
  return chars.slice(0, Math.max(0, maxLength - 1)).join("").trimEnd() + "…";
}

export function normalizeIsoDate(raw) {
  if (typeof raw !== "string" || raw.trim().length === 0) return null;
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

export function normalizeTags(raw) {
  if (!Array.isArray(raw)) return [];
  const seen = new Set();
  const tags = [];
  for (const tag of raw) {
    if (typeof tag !== "string") continue;
    const cleaned = cleanText(tag, 24);
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    tags.push(cleaned);
    if (tags.length >= 8) break;
  }
  return tags;
}

export function normalizeForumTopic(topic, { track, officialTrack = null, seeTheme = track, detailAvailable = false, now }) {
  if (!topic || typeof topic !== "object" || Array.isArray(topic)) return null;

  const topicId = Number(topic.id);
  if (!Number.isSafeInteger(topicId) || topicId <= 0) return null;

  const slug = typeof topic.slug === "string" && topic.slug.trim() ? topic.slug.trim() : "topic";
  const url = `https://forum.trae.cn/t/${encodeURIComponent(slug)}/${topicId}`;
  if (!isSafeHttpUrl(url) || topicIdFromUrl(url) !== topicId) return null;

  return {
    id: `topic-${topicId}`,
    topicId,
    title: cleanText(topic.title, 200) || `帖子 ${topicId}`,
    url,
    source: "forum-index",
    status: "indexed",
    indexStatus: "indexed",
    connectionStatus: "unverified",
    officialTrack: typeof officialTrack === "string" && officialTrack.trim() ? officialTrack.trim() : null,
    seeTheme: seeTheme || "未标注主题",
    track: seeTheme || "未标注主题",
    profilePath: `./data/profiles/topic-${topicId}.json`,
    detailAvailable,
    summary: cleanText(topic.excerpt, 120),
    author: null,
    publishedAt: normalizeIsoDate(topic.created_at),
    tags: normalizeTags(topic.tags),
    discoveredAt: now,
    lastCheckedAt: null,
    check: { state: "unverified", httpStatus: null, reason: "尚未巡检" },
    connection: null
  };
}
