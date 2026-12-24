
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runRefresh } from "./scripts/refresh.mjs";
import { main as collectMain } from "./scripts/collect.mjs";
import { validateSnapshot } from "./scripts/validate.mjs";

const FALLBACK = "https://forum.trae.cn/c/45-category/45";
const NOW1 = "2026-12-23T08:00:00.000Z";
const NOW2 = "2026-12-24T08:00:00.000Z";

function htmlResponse(url, status = 200, text = "公开页面") {
  return { ok: status >= 200 && status < 300, status, url, text: async () => text };
}
function jsonResponse(payload, status = 200, url = FALLBACK + ".json") {
  return { ok: status >= 200 && status < 300, status, url, json: async () => payload, text: async () => JSON.stringify(payload) };
}
async function makeRoot() {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), "see-probe-"));
  await mkdir(path.join(rootDir, "config"), { recursive: true });
  await mkdir(path.join(rootDir, "data"), { recursive: true });
  await mkdir(path.join(rootDir, "public/data"), { recursive: true });
  await writeFile(path.join(rootDir, "config/site.json"), JSON.stringify({ categoryUrl: FALLBACK, fallbackUrl: FALLBACK, siteUrl: "", badgeMarker: "TRAE 换乘环线", track: "校园生活" }));
  await writeFile(path.join(rootDir, "data/seed-stations.json"), JSON.stringify({ schemaVersion: 1, stations: [{ seq: 0, topicId: 616505, title: "安家", url: "https://forum.trae.cn/t/topic/616505", track: "校园生活" }] }));
  await writeFile(path.join(rootDir, "data/connected.json"), JSON.stringify({ schemaVersion: 1, entries: [] }));
  return rootDir;
}
const TOPICS = [{ id: 700, slug: "topic", title: "作品 700", excerpt: "公开摘要", created_at: NOW1, tags: ["校园"] }];

function collectFetch() {
  return async (url) => {
    if (url.endsWith(".json")) return jsonResponse({ topic_list: { topics: TOPICS, more_topics_url: null } }, 200, url);
    return htmlResponse(url);
  };
}

// --- Probe 1: partial patrol failure overwrites valid snapshot? ---
const root = await makeRoot();
try {
  const r1 = await runRefresh({ rootDir: root, fetchImpl: collectFetch(), now: NOW1, patrolOptions: { delayMs: 0 } });
  console.log("[P1] first ok =", r1.ok, "stats =", JSON.stringify(r1.snapshot.stats));
  const stationPath = path.join(root, "public/data/stations.json");
  const diffPath = path.join(root, "public/data/diff.json");
  const before = JSON.parse(await readFile(stationPath, "utf8"));
  console.log("[P1] before check states:", before.stations.map(s => s.topicId + "=" + s.check.state).join(", "));

  // Second run: collection OK, but station 616505 times out, 700 unreachable.
  const partialFetch = async (url) => {
    if (url.endsWith(".json")) return jsonResponse({ topic_list: { topics: TOPICS, more_topics_url: null } }, 200, url);
    if (url.endsWith("616505")) { const e = new Error("aborted"); e.name = "AbortError"; throw e; }
    return htmlResponse(url, 503);
  };
  const r2 = await runRefresh({ rootDir: root, fetchImpl: partialFetch, now: NOW2, patrolOptions: { delayMs: 0 } });
  console.log("[P1] second ok =", r2.ok, "stage =", r2.stage, "degraded =", r2.snapshot?.degraded, "stats =", JSON.stringify(r2.snapshot?.stats));
  const after = JSON.parse(await readFile(stationPath, "utf8"));
  console.log("[P1] after check states:", after.stations.map(s => s.topicId + "=" + s.check.state).join(", "));
  console.log("[P1] overwritten old ok state? ", JSON.stringify(before.stations.map(s=>s.check.state)) !== JSON.stringify(after.stations.map(s=>s.check.state)));
  const diff = JSON.parse(await readFile(diffPath, "utf8"));
  console.log("[P1] diff summary:", JSON.stringify(diff.summary), "entries:", diff.entries.length);
} finally { await rm(root, { recursive: true, force: true }); }

// --- Probe 2: collect.mjs standalone writes a degraded snapshot over valid data ---
const root2 = await makeRoot();
try {
  await runRefresh({ rootDir: root2, fetchImpl: collectFetch(), now: NOW1, patrolOptions: { delayMs: 0 } });
  const stationPath = path.join(root2, "public/data/stations.json");
  const before = await readFile(stationPath, "utf8");
  const failFetch = async (url) => {
    if (url.endsWith(".json")) return jsonResponse({}, 502, url);
    return htmlResponse(url);
  };
  const res = await collectMain({ rootDir: root2, fetchImpl: failFetch });
  console.log("[P2] collect.main ok =", res.ok, "degraded =", res.snapshot?.degraded);
  const after = await readFile(stationPath, "utf8");
  console.log("[P2] stations.json overwritten by degraded snapshot? ", before !== after);
  const parsed = JSON.parse(after);
  console.log("[P2] new snapshot degraded =", parsed.degraded, "source.ok =", parsed.source?.ok, "total =", parsed.stats.total);
} finally { await rm(root2, { recursive: true, force: true }); }

// --- Probe 3: validate CLI omits strict siteUrl / connected contract ---
const forged = {
  schemaVersion: 1, generatedAt: NOW1, fallbackUrl: FALLBACK, track: "校园生活", seeTheme: "校园生活", officialTrack: null,
  source: { kind: "discourse-json", categoryUrl: FALLBACK, fetchedAt: NOW1, pagesFetched: 1, ok: true, error: null },
  degraded: false, degradedReason: null,
  diagnostics: { connectionPending: [], connectionDowngraded: [], skippedIndexEntries: 0, skippedConnectionEntries: 0 },
  stats: { total: 1, indexed: 1, connected: 0, linkOk: 1, linkBad: 0 },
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
console.log("[P3] CLI-style validate (no siteUrl) ok =", loose.ok, "errors =", JSON.stringify(loose.errors));
console.log("[P3] strict validate (siteUrl empty) ok =", strict.ok, "errors =", JSON.stringify(strict.errors));
