import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { runRefresh } from "../scripts/refresh.mjs";
import { validateSnapshot } from "../scripts/validate.mjs";

const FALLBACK = "https://forum.trae.cn/c/45-category/45";
const NOW = "2026-12-23T08:00:00.000Z";

function htmlResponse(url, status = 200, text = "公开页面") {
  return { ok: status >= 200 && status < 300, status, url, text: async () => text };
}

function jsonResponse(payload, status = 200, url = `${FALLBACK}.json`) {
  return { ok: status >= 200 && status < 300, status, url, json: async () => payload, text: async () => JSON.stringify(payload) };
}

async function makeRoot() {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), "see-refresh-"));
  await mkdir(path.join(rootDir, "config"), { recursive: true });
  await mkdir(path.join(rootDir, "data"), { recursive: true });
  await mkdir(path.join(rootDir, "public/data"), { recursive: true });
  await writeFile(path.join(rootDir, "config/site.json"), JSON.stringify({ categoryUrl: FALLBACK, fallbackUrl: FALLBACK, siteUrl: "", badgeMarker: "TRAE 换乘环线", track: "校园生活" }));
  await writeFile(path.join(rootDir, "data/seed-stations.json"), JSON.stringify({ schemaVersion: 1, stations: [{ seq: 0, topicId: 616505, title: "安家", url: "https://forum.trae.cn/t/topic/616505", track: "校园生活" }] }));
  await writeFile(path.join(rootDir, "data/connected.json"), JSON.stringify({ schemaVersion: 1, entries: [] }));
  return rootDir;
}

function fetchFor({ fail = false } = {}) {
  return async (url) => {
    if (url.endsWith(".json")) {
      if (fail) return jsonResponse({}, 502, url);
      return jsonResponse({ topic_list: { topics: [{ id: 700, slug: "topic", title: "作品 700", excerpt: "公开摘要", created_at: NOW, tags: ["校园"] }], more_topics_url: null } }, 200, url);
    }
    return htmlResponse(url);
  };
}

test("runRefresh 成功发布 stations 与同批 diff", async () => {
  const rootDir = await makeRoot();
  try {
    const result = await runRefresh({ rootDir, fetchImpl: fetchFor(), now: NOW, patrolOptions: { delayMs: 0 } });
    assert.equal(result.ok, true, result.validation?.errors?.join("\n"));
    const snapshot = JSON.parse(await readFile(path.join(rootDir, "public/data/stations.json"), "utf8"));
    const diff = JSON.parse(await readFile(path.join(rootDir, "public/data/diff.json"), "utf8"));
    const preview = JSON.parse(await readFile(path.join(rootDir, "public/data/preview.json"), "utf8"));
    const history = JSON.parse(await readFile(path.join(rootDir, "public/data/patrol-history.json"), "utf8"));
    assert.equal(validateSnapshot(snapshot).ok, true);
    assert.equal(preview.schemaVersion, 1);
    assert.ok(Array.isArray(preview.stations));
    assert.equal(history.entries.length, 1);
    assert.ok(snapshot.stations.every((station) => station.indexStatus === "indexed"));
    assert.ok(snapshot.stations.every((station) => station.connectionStatus === "unverified"));
    assert.equal(snapshot.stats.total, 2);
    assert.equal(diff.summary.baseline, 2);
    assert.equal(diff.currentGeneratedAt, NOW);
  } finally {
    await rm(rootDir, { recursive: true, force: true });
  }
});

test("runRefresh 采集降级时保留既有 stations 与 diff", async () => {
  const rootDir = await makeRoot();
  try {
    const first = await runRefresh({ rootDir, fetchImpl: fetchFor(), now: NOW, patrolOptions: { delayMs: 0 } });
    assert.equal(first.ok, true);
    const stationPath = path.join(rootDir, "public/data/stations.json");
    const diffPath = path.join(rootDir, "public/data/diff.json");
    const beforeStation = await readFile(stationPath);
    const beforeDiff = await readFile(diffPath);
    const failed = await runRefresh({ rootDir, fetchImpl: fetchFor({ fail: true }), now: "2026-12-24T08:00:00.000Z", patrolOptions: { delayMs: 0 } });
    assert.equal(failed.ok, false);
    assert.equal(failed.stage, "collect");
    assert.deepEqual(await readFile(stationPath), beforeStation);
    assert.deepEqual(await readFile(diffPath), beforeDiff);
  } finally {
    await rm(rootDir, { recursive: true, force: true });
  }
});

test("runRefresh 部分巡检失败时发布快照并保留 durable 失败记录", async () => {
  const rootDir = await makeRoot();
  try {
    const first = await runRefresh({ rootDir, fetchImpl: fetchFor(), now: NOW, patrolOptions: { delayMs: 0 } });
    assert.equal(first.ok, true, first.validation?.errors?.join("\n"));
    const stationPath = path.join(rootDir, "public/data/stations.json");
    const before = JSON.parse(await readFile(stationPath, "utf8"));
    assert.equal(before.stations.find((s) => s.topicId === 616505).check.state, "ok");

    const partial = async (url) => {
      if (url.endsWith(".json")) {
        return jsonResponse({ topic_list: { topics: [{ id: 700, slug: "topic", title: "作品 700", excerpt: "公开摘要", created_at: NOW, tags: ["校园"] }], more_topics_url: null } }, 200, url);
      }
      if (url.endsWith("616505")) {
        const error = new Error("aborted");
        error.name = "AbortError";
        throw error;
      }
      return htmlResponse(url);
    };
    const second = await runRefresh({ rootDir, fetchImpl: partial, now: "2026-12-24T08:00:00.000Z", patrolOptions: { delayMs: 0 } });
    assert.equal(second.ok, true, second.validation?.errors?.join("\n"));
    const after = JSON.parse(await readFile(stationPath, "utf8"));
    assert.equal(after.degraded, false);
    const failed = after.stations.find((s) => s.topicId === 616505);
    assert.equal(failed.check.state, "timeout");
    assert.equal(failed.patrolFailure.state, "timeout");
    assert.ok(after.diagnostics.patrolFailures.some((item) => item.topicId === 616505));
    const ok = after.stations.find((s) => s.topicId === 700);
    assert.equal(ok.check.state, "ok");
    const history = JSON.parse(await readFile(path.join(rootDir, "public/data/patrol-history.json"), "utf8"));
    assert.equal(history.entries.at(-1).patrolFailures, 1);
    assert.equal(validateSnapshot(after).ok, true);
  } finally {
    await rm(rootDir, { recursive: true, force: true });
  }
});
