import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { main, runCollect } from "../scripts/collect.mjs";
import { validateSnapshot } from "../scripts/validate.mjs";
import { FALLBACK_URL } from "../scripts/lib/url.mjs";

const NOW = "2026-12-23T08:00:00.000Z";
const CONFIG = {
  categoryUrl: "https://forum.trae.cn/c/45-category/45",
  fallbackUrl: FALLBACK_URL,
  track: "校园生活"
};
const SEEDS = [
  {
    seq: 0,
    topicId: 616505,
    title: "社会公益|安家 · 基于AIGC与Three.js及3D建模的居家适老化设计改造工具",
    url: "https://forum.trae.cn/t/topic/616505",
    track: "校园生活"
  }
];

function makeTopic(id) {
  return {
    id,
    slug: "topic",
    title: `作品 ${id}`,
    excerpt: `摘要 ${id}`,
    created_at: "2026-12-01T00:00:00.000Z",
    tags: []
  };
}

function jsonResponse(payload, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload
  };
}

test("采集分页、去重并生成通过契约校验的快照", async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (!url.includes("page=")) {
      return jsonResponse({
        topic_list: {
          topics: [makeTopic(301), makeTopic(302)],
          more_topics_url: "/c/45-category/45?page=1"
        }
      });
    }
    return jsonResponse({
      topic_list: { topics: [makeTopic(302), makeTopic(303)], more_topics_url: null }
    });
  };

  const { snapshot, validation } = await runCollect({
    config: CONFIG,
    seedStations: SEEDS,
    connectedEntries: [],
    previousSnapshot: null,
    fetchImpl,
    now: NOW
  });

  assert.equal(validation.ok, true, validation.errors.join("\n"));
  assert.deepEqual(calls, [
    "https://forum.trae.cn/c/45-category/45.json",
    "https://forum.trae.cn/c/45-category/45.json?page=1"
  ]);
  assert.equal(snapshot.source.pagesFetched, 2);
  assert.equal(snapshot.degraded, false);
  assert.deepEqual(snapshot.stations.map((station) => station.topicId), [616505, 301, 302, 303]);
});

test("超过最大页数时停止翻页", async () => {
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    return jsonResponse({
      topic_list: {
        topics: [makeTopic(400 + calls.length)],
        more_topics_url: "/c/45-category/45?page=next"
      }
    });
  };

  const { snapshot } = await runCollect({
    config: CONFIG,
    seedStations: SEEDS,
    fetchImpl,
    now: NOW,
    maxPages: 2
  });

  assert.equal(calls.length, 2);
  assert.equal(snapshot.source.pagesFetched, 2);
  assert.equal(snapshot.stations.length, 3);
});

test("采集 HTTP 失败且无历史时降级为仅含 0 号站", async () => {
  const fetchImpl = async () => jsonResponse({}, 503);
  const { snapshot, validation } = await runCollect({
    config: CONFIG,
    seedStations: SEEDS,
    fetchImpl,
    now: NOW
  });

  assert.equal(validation.ok, true, validation.errors.join("\n"));
  assert.equal(snapshot.degraded, true);
  assert.equal(snapshot.source.ok, false);
  assert.match(snapshot.source.error, /HTTP 503/);
  assert.deepEqual(snapshot.stations.map((station) => station.topicId), [616505]);
});

test("采集超时或网络异常明确记录原因", async () => {
  const abortImpl = async () => {
    const error = new Error("aborted");
    error.name = "AbortError";
    throw error;
  };
  const timed = await runCollect({
    config: CONFIG,
    seedStations: SEEDS,
    fetchImpl: abortImpl,
    now: NOW
  });
  assert.equal(timed.snapshot.degraded, true);
  assert.match(timed.snapshot.degradedReason, /请求超时/);

  const netImpl = async () => {
    throw new Error("connect ECONNREFUSED");
  };
  const net = await runCollect({
    config: CONFIG,
    seedStations: SEEDS,
    fetchImpl: netImpl,
    now: NOW
  });
  assert.equal(net.snapshot.degraded, true);
  assert.match(net.snapshot.degradedReason, /ECONNREFUSED/);
});

test("分类页返回空列表时按空池降级", async () => {
  const fetchImpl = async () =>
    jsonResponse({ topic_list: { topics: [], more_topics_url: null } });
  const { snapshot, validation } = await runCollect({
    config: CONFIG,
    seedStations: SEEDS,
    fetchImpl,
    now: NOW
  });

  assert.equal(validation.ok, true, validation.errors.join("\n"));
  assert.equal(snapshot.degraded, true);
  assert.match(snapshot.degradedReason, /空列表/);
  assert.equal(snapshot.stations.length, 1);
});

test("响应不是合法 JSON 时降级", async () => {
  const fetchImpl = async () => ({
    ok: true,
    status: 200,
    json: async () => {
      throw new SyntaxError("Unexpected token");
    }
  });
  const { snapshot, validation } = await runCollect({
    config: CONFIG,
    seedStations: SEEDS,
    fetchImpl,
    now: NOW
  });

  assert.equal(validation.ok, true, validation.errors.join("\n"));
  assert.equal(snapshot.degraded, true);
  assert.match(snapshot.degradedReason, /合法 JSON/);
});

test("采集失败但有历史快照时保留原站点池并标记降级", async () => {
  const okFetch = async (url) =>
    jsonResponse({
      topic_list: {
        topics: url.includes("page=") ? [] : [makeTopic(501), makeTopic(502)],
        more_topics_url: url.includes("page=") ? null : "/c/45-category/45?page=1"
      }
    });
  const first = await runCollect({
    config: CONFIG,
    seedStations: SEEDS,
    fetchImpl: okFetch,
    now: NOW
  });
  assert.equal(first.validation.ok, true, first.validation.errors.join("\n"));

  const failFetch = async () => jsonResponse({}, 500);
  const second = await runCollect({
    config: CONFIG,
    seedStations: SEEDS,
    previousSnapshot: first.snapshot,
    fetchImpl: failFetch,
    now: "2026-12-24T08:00:00.000Z"
  });

  assert.equal(second.validation.ok, true, second.validation.errors.join("\n"));
  assert.equal(second.snapshot.degraded, true);
  assert.equal(second.snapshot.generatedAt, "2026-12-24T08:00:00.000Z");
  assert.deepEqual(
    second.snapshot.stations.map((station) => station.topicId),
    [616505, 501, 502]
  );
  assert.equal(second.snapshot.source.error, "采集失败：HTTP 500");
});

test("main 只在契约校验通过后原子写入 stations.json，失败路径保留历史池", async () => {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), "see-collect-"));
  try {
    await mkdir(path.join(rootDir, "config"), { recursive: true });
    await mkdir(path.join(rootDir, "data"), { recursive: true });
    await mkdir(path.join(rootDir, "public/data"), { recursive: true });
    await writeFile(path.join(rootDir, "config/site.json"), JSON.stringify(CONFIG), "utf8");
    await writeFile(
      path.join(rootDir, "data/seed-stations.json"),
      JSON.stringify({ schemaVersion: 1, stations: SEEDS }),
      "utf8"
    );

    const outputPath = path.join(rootDir, "public/data/stations.json");
    const fetchImpl = async () =>
      jsonResponse({ topic_list: { topics: [makeTopic(601)], more_topics_url: null } });
    const result = await main({ rootDir, fetchImpl });
    assert.equal(result.ok, true);

    const written = JSON.parse(await readFile(outputPath, "utf8"));
    assert.equal(validateSnapshot(written).ok, true);
    assert.deepEqual(written.stations.map((station) => station.topicId), [616505, 601]);

    const failed = await main({
      rootDir,
      fetchImpl: async () => jsonResponse({}, 502)
    });
    assert.equal(failed.ok, false);
    assert.equal(failed.degraded, true);

    // A failed scan must never replace the last valid station index.
    const preserved = JSON.parse(await readFile(outputPath, "utf8"));
    assert.equal(preserved.degraded, false);
    assert.equal(preserved.source.ok, true);
    assert.deepEqual(preserved.stations.map((station) => station.topicId), [616505, 601]);
  } finally {
    await rm(rootDir, { recursive: true, force: true });
  }
});

test("main 在无历史时写入带失败标记的降级快照，不伪装成成功", async () => {
  const rootDir = await mkdtemp(path.join(os.tmpdir(), "see-collect-first-"));
  try {
    await mkdir(path.join(rootDir, "config"), { recursive: true });
    await mkdir(path.join(rootDir, "data"), { recursive: true });
    await mkdir(path.join(rootDir, "public/data"), { recursive: true });
    await writeFile(path.join(rootDir, "config/site.json"), JSON.stringify(CONFIG), "utf8");
    await writeFile(
      path.join(rootDir, "data/seed-stations.json"),
      JSON.stringify({ schemaVersion: 1, stations: SEEDS }),
      "utf8"
    );

    const outputPath = path.join(rootDir, "public/data/stations.json");
    const result = await main({
      rootDir,
      fetchImpl: async () => jsonResponse({}, 502)
    });
    assert.equal(result.ok, true);
    assert.equal(result.degraded, true);

    const written = JSON.parse(await readFile(outputPath, "utf8"));
    assert.equal(written.degraded, true);
    assert.equal(written.source.ok, false);
    assert.match(written.degradedReason, /HTTP 502/);
    assert.deepEqual(written.stations.map((station) => station.topicId), [616505]);
  } finally {
    await rm(rootDir, { recursive: true, force: true });
  }
});
