import test from "node:test";
import assert from "node:assert/strict";
import { patrolSnapshot } from "../scripts/patrol.mjs";
import { buildSnapshot } from "../scripts/lib/snapshot.mjs";
import { validateSnapshot } from "../scripts/validate.mjs";

const CONFIG = {
  categoryUrl: "https://forum.trae.cn/c/45-category/45",
  fallbackUrl: "https://forum.trae.cn/c/45-category/45",
  track: "校园生活"
};
const SEEDS = [
  {
    seq: 0,
    topicId: 616505,
    title: "安家",
    url: "https://forum.trae.cn/t/topic/616505",
    track: "校园生活"
  }
];
const TOPIC = {
  id: 700,
  slug: "topic",
  title: "校园作品",
  excerpt: "作品摘要",
  created_at: "2026-12-01T00:00:00.000Z",
  tags: ["校园"]
};

function response(url, status = 200, text = "") {
  return {
    ok: status >= 200 && status < 300,
    status,
    url,
    text: async () => text
  };
}

function makeSnapshot() {
  return buildSnapshot({
    config: CONFIG,
    seedStations: SEEDS,
    forumTopics: [TOPIC],
    now: "2026-12-23T08:00:00.000Z"
  });
}

test("patrol 将公开可达站点更新为 ok", async () => {
  const snapshot = makeSnapshot();
  const result = await patrolSnapshot({
    snapshot,
    now: "2026-12-23T09:00:00.000Z",
    delayMs: 0,
    fetchImpl: async (url) => response(url)
  });
  assert.ok(result.stations.every((station) => station.check.state === "ok"));
  assert.ok(result.stations.every((station) => station.lastCheckedAt === "2026-12-23T09:00:00.000Z"));
  assert.equal(result.stats.linkOk, 2);
  assert.equal(validateSnapshot(result).ok, true);
});

test("patrol 记录超时、连接失败和非法重定向", async () => {
  const snapshot = makeSnapshot();
  const fetchImpl = async (url) => {
    if (url.endsWith("616505")) {
      const error = new Error("aborted");
      error.name = "AbortError";
      throw error;
    }
    if (url.endsWith("/700")) return response("ftp://bad.example/", 200);
    throw new Error("ECONNREFUSED");
  };
  const result = await patrolSnapshot({ snapshot, delayMs: 0, fetchImpl });
  assert.equal(result.stations[0].check.state, "timeout");
  assert.equal(result.stations[1].check.state, "invalid");
  assert.equal(result.stats.linkBad, 2);
  assert.equal(validateSnapshot(result).ok, true);
});

test("公开证据同时包含徽章文案和回链才升级 connected", async () => {
  const snapshot = makeSnapshot();
  const connectedEntries = [
    {
      topicId: 700,
      evidenceUrl: "https://example.com/evidence",
      markerText: "TRAE 换乘环线",
      backLink: "https://see.example/"
    }
  ];
  const fetchImpl = async (url) => {
    if (url === "https://example.com/evidence") {
      return response(url, 200, '<a href="https://see.example/">TRAE 换乘环线</a>');
    }
    return response(url, 200);
  };
  const result = await patrolSnapshot({ snapshot, connectedEntries, delayMs: 0, fetchImpl });
  const station = result.stations.find((item) => item.topicId === 700);
  assert.equal(station.status, "connected");
  assert.deepEqual(station.connection, {
    evidenceUrl: "https://example.com/evidence",
    markerText: "TRAE 换乘环线",
    verifiedAt: station.lastCheckedAt
  });
  assert.ok(!result.diagnostics.connectionPending.some((item) => item.topicId === 700));
  assert.equal(validateSnapshot(result).ok, true);
});

test("证据页缺徽章或回链时保持 indexed 并写顶层诊断", async () => {
  const snapshot = makeSnapshot();
  const connectedEntries = [
    {
      topicId: 700,
      evidenceUrl: "https://example.com/evidence",
      markerText: "TRAE 换乘环线",
      backLink: "https://see.example/"
    }
  ];
  const result = await patrolSnapshot({
    snapshot,
    connectedEntries,
    delayMs: 0,
    fetchImpl: async (url) => response(url, 200, "公开页面但没有登记信息")
  });
  const station = result.stations.find((item) => item.topicId === 700);
  assert.equal(station.status, "indexed");
  assert.equal(station.connection, null);
  assert.ok(result.diagnostics.connectionDowngraded.some((item) => item.topicId === 700));
  assert.equal(validateSnapshot(result).ok, true);
});
