
import { validateSnapshot } from "./scripts/validate.mjs";
const FALLBACK = "https://forum.trae.cn/c/45-category/45";
const NOW1 = "2026-12-23T08:00:00.000Z";
const forged = {
  schemaVersion: 1, generatedAt: NOW1, fallbackUrl: FALLBACK, track: "校园生活", seeTheme: "校园生活", officialTrack: null,
  source: { kind: "discourse-json", categoryUrl: FALLBACK, fetchedAt: NOW1, pagesFetched: 1, ok: true, error: null },
  degraded: false, degradedReason: null,
  diagnostics: { connectionPending: [], connectionDowngraded: [], skippedIndexEntries: 0, skippedConnectionEntries: 0 },
  stats: { total: 1, indexed: 0, connected: 1, linkOk: 1, linkBad: 0 },
  stations: [{
    id: "topic-616505", topicId: 616505, title: "安家", url: "https://forum.trae.cn/t/topic/616505", source: "seed",
    status: "connected", indexStatus: "indexed", connectionStatus: "connected", track: "校园生活", officialTrack: null,
    seeTheme: "校园生活", profilePath: "./data/profiles/topic-616505.json", detailAvailable: false, summary: "摘要", author: null,
    publishedAt: null, tags: [], discoveredAt: NOW1, lastCheckedAt: NOW1, sourceEvidence: null,
    check: { state: "ok", httpStatus: 200, reason: null },
    connection: { evidenceUrl: "https://example.com/evidence", markerText: "SEE", verifiedAt: NOW1 },
    seq: 0, similarity: { relatedTopicIds: [] }, visibilityScore: 0, heterogeneous: []
  }]
};
const loose = validateSnapshot(forged, { seedTopicId: 616505 });
const strict = validateSnapshot(forged, { seedTopicId: 616505, siteUrl: "" });
console.log("[P3] CLI-style (no siteUrl) ok =", loose.ok, "errors =", JSON.stringify(loose.errors));
console.log("[P3] strict (siteUrl empty) ok =", strict.ok, "errors =", JSON.stringify(strict.errors));
