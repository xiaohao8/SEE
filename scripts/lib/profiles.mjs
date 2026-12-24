import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { cleanText, decodeHtmlEntities, normalizeIsoDate } from "./normalize.mjs";
import { isSafeHttpUrl } from "./url.mjs";

export const PROFILE_SCHEMA_VERSION = 1;

function textFromHtml(html) {
  return cleanText(String(html)
    .replace(/<head[\s\S]*?<\/head>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<link\b[^>]*>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " "), 8000);
}

function attrValues(html, attribute) {
  const values = [];
  const pattern = new RegExp(`${attribute}\\s*=\\s*["']([^"']+)["']`, "gi");
  for (const match of String(html).matchAll(pattern)) values.push(decodeHtmlEntities(match[1]));
  return values;
}

function externalUrls(html) {
  return [...new Set(attrValues(html, "href").concat(attrValues(html, "src")))].filter((value) => {
    if (!isSafeHttpUrl(value)) return false;
    try {
      const url = new URL(value);
      return !url.hostname.endsWith("forum.trae.cn") && !/trae-forum-cdn|discourse\.org|fonts\.|google-analytics|favicon|emoji/i.test(value);
    } catch { return false; }
  });
}

function authorFromHtml(html) {
  const match = String(html).match(/<meta[^>]+(?:name|property)=["'](?:author|profile:username)["'][^>]+content=["']([^"']+)["']/i);
  return match ? cleanText(decodeHtmlEntities(match[1]), 120) : null;
}

function sourceLinks(html) {
  return [...new Set(attrValues(html, "href").concat(attrValues(html, "src")))].filter((value) => isSafeHttpUrl(value));
}

function hashContent(value) {
  return createHash("sha256").update(value).digest("hex");
}

function classifyLinks(links) {
  const images = links.filter((url) => /\.(?:png|jpe?g|gif|webp|svg)(?:\?|$)/i.test(url));
  const videos = links.filter((url) => /\.(?:mp4|webm|mov)(?:\?|$)|bilibili\.com|youtube\.com/i.test(url));
  const experienceLinks = links.filter((url) => {
    if (images.includes(url) || videos.includes(url)) return false;
    try {
      const hostname = new URL(url).hostname;
      return !hostname.endsWith("forum.trae.cn") && !/trae-forum-cdn|discourse\.org|my\.feishu\.cn|pan\.baidu\.com/i.test(url);
    } catch { return false; }
  });
  return { images, videos, experienceLinks };
}

export function parseProfileHtml({ station, topic = {}, html, collectedAt, previous = null }) {
  const text = textFromHtml(html);
  const links = sourceLinks(html);
  const media = classifyLinks(sourceLinks(html));
  const normalizedText = text || station.summary || "";
  const contentHash = hashContent(normalizedText + JSON.stringify(media));
  const changed = previous?.contentHash !== contentHash;
  const profile = {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    topicId: station.topicId,
    sourceUrl: station.url,
    sourceUpdatedAt: normalizeIsoDate(topic.updated_at || topic.last_posted_at || null),
    collectedAt,
    contentHash,
    previousVersion: changed && previous?.collectedAt ? previous.collectedAt : null,
    collectionStatus: "ok",
    author: authorFromHtml(html),
    mediaStatus: {
      images: media.images.length,
      videos: media.videos.length,
      experienceLinks: media.experienceLinks.length,
      sourceLinks: links.length
    },
    content: {
      text: normalizedText,
      excerpt: cleanText(normalizedText, 320),
      title: station.title
    },
    media,
    source: {
      url: station.url,
      collectedAt,
      method: "public-html"
    }
  };
  for (const key of ["problem", "audience", "interaction", "technology", "barrier", "boundary"]) {
    if (typeof previous?.[key] === "string" && previous[key].trim()) profile[key] = previous[key];
  }
  if (previous?.extraction && typeof previous.extraction === "object") profile.extraction = previous.extraction;
  return profile;
}

export function failedProfile({ station, collectedAt, previous = null, reason }) {
  return {
    schemaVersion: PROFILE_SCHEMA_VERSION,
    topicId: station.topicId,
    sourceUrl: station.url,
    sourceUpdatedAt: null,
    collectedAt,
    contentHash: previous?.contentHash || null,
    previousVersion: previous?.collectedAt || null,
    collectionStatus: "unreachable",
    author: previous?.author || null,
    collectionError: String(reason),
    mediaStatus: { images: 0, videos: 0, experienceLinks: 0, sourceLinks: 0 },
    content: { text: previous?.content?.text || "", excerpt: previous?.content?.excerpt || "", title: station.title },
    media: previous?.media || { images: [], videos: [], experienceLinks: [] },
    source: { url: station.url, collectedAt, method: "public-html" }
  };
}

export async function readPreviousProfile(filePath) {
  try { return JSON.parse(await readFile(filePath, "utf8")); } catch (error) {
    if (error?.code === "ENOENT") return null;
    throw error;
  }
}

export async function collectProfiles({ stations, topics = [], profileTopicIds = [], fetchImpl = fetch, collectedAt, profileDir }) {
  const topicMap = new Map(topics.map((topic) => [Number(topic.id), topic]));
  const selectedIds = new Set(profileTopicIds.length ? profileTopicIds : stations.map((station) => station.topicId));
  const profiles = [];
  for (const station of stations) {
    if (!selectedIds.has(station.topicId)) continue;
    const profilePath = `${profileDir}/topic-${station.topicId}.json`;
    const previous = await readPreviousProfile(profilePath);
    try {
      const response = await fetchImpl(station.url, { headers: { accept: "text/html" } });
      if (!response?.ok) throw new Error(`HTTP ${response?.status ?? "无响应"}`);
      const html = await response.text();
      profiles.push({ path: profilePath, data: parseProfileHtml({ station, topic: topicMap.get(station.topicId) || {}, html, collectedAt, previous }) });
    } catch (error) {
      profiles.push({ path: profilePath, data: failedProfile({ station, collectedAt, previous, reason: error instanceof Error ? error.message : error }) });
    }
  }
  return profiles;
}
