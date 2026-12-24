import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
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

test("patrol 为成功读取的原帖保存响应文本 SHA-256 证据", async () => {
  const snapshot = makeSnapshot();
  const bodyByUrl = new Map([
    [SEEDS[0].url, "seed original html"],
    ["https://forum.trae.cn/t/topic/700", "topic 700 original html"]
  ]);
  const result = await patrolSnapshot({
    snapshot,
    now: "2026-12-23T09:00:00.000Z",
    delayMs: 0,
    fetchImpl: async (url) => response(url, 200, bodyByUrl.get(url) || "")
  });
  for (const station of result.stations) {
    assert.deepEqual(station.sourceEvidence, {
      requestedUrl: station.url,
      finalUrl: station.url,
      fetchedAt: "2026-12-23T09:00:00.000Z",
      httpStatus: 200,
      textSha256: createHash("sha256")
        .update(bodyByUrl.get(station.url) || "", "utf8")
        .digest("hex")
    });
  }
  assert.equal(validateSnapshot(result).ok, true);
});

test("正文读取失败时保留 HTTP 巡检状态但不生成伪造证据", async () => {
  const snapshot = makeSnapshot();
  const result = await patrolSnapshot({
    snapshot,
    delayMs: 0,
    fetchImpl: async (url) => ({
      ok: true,
      status: 200,
      url,
      text: async () => { throw new Error("body unavailable"); }
    })
  });
  assert.ok(result.stations.every((station) => station.check.state === "ok"));
  assert.ok(result.stations.every((station) => station.sourceEvidence === null));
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

test("patrol 识别 HTML 转义回链并在临时限流后重试", async () => {
  const snapshot = makeSnapshot();
  const connectedEntries = [
    {
      topicId: 700,
      evidenceUrl: "https://example.com/evidence?a=1&b=2",
      markerText: "TRAE 换乘环线",
      backLink: "https://see.example/path?a=1&b=2"
    }
  ];
  const calls = [];
  const attempts = new Map();
  const fetchImpl = async (url) => {
    calls.push(url);
    const count = (attempts.get(url) ?? 0) + 1;
    attempts.set(url, count);
    if (url === "https://forum.trae.cn/t/topic/616505" && count === 1) {
      return response(url, 429);
    }
    if (url === "https://example.com/evidence?a=1&b=2") {
      return response(url, count === 1 ? 429 : 200, '<a href="https://see.example/path?a=1&amp;b=2">TRAE 换乘环线</a>');
    }
    return response(url, 200);
  };
  const result = await patrolSnapshot({
    snapshot,
    connectedEntries,
    delayMs: 0,
    retryDelayMs: 0,
    maxRetries: 1,
    fetchImpl
  });
  const station = result.stations.find((item) => item.topicId === 700);
  assert.equal(station.status, "connected");
  assert.equal(attempts.get("https://forum.trae.cn/t/topic/616505"), 2);
  assert.equal(attempts.get("https://example.com/evidence?a=1&b=2"), 2);
  assert.equal(validateSnapshot(result).ok, true);
  assert.ok(calls.length >= 4);
});

test("patrol 将证据限流、超时和非法重定向写入可解释诊断", async () => {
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
    fetchImpl: async (url) => {
      if (url.endsWith("/evidence")) return response(url, 429);
      return response(url, 200);
    }
  });
  const station = result.stations.find((item) => item.topicId === 700);
  assert.equal(station.status, "indexed");
  const diagnostic = result.diagnostics.connectionDowngraded.find((item) => item.topicId === 700);
  assert.match(diagnostic.reason, /限流/);
  assert.equal(validateSnapshot(result).ok, true);
});

test("证据页仅在 href 属性中包含回链且徽章位于可见文本时升级 connected", async () => {
  const snapshot = makeSnapshot();
  const connectedEntries = [{ topicId: 700, evidenceUrl: "https://example.com/evidence", markerText: "TRAE 换乘环线", backLink: "https://see.example/" }];
  const hidden = await patrolSnapshot({
    snapshot, connectedEntries, delayMs: 0,
    fetchImpl: async (url) => url.endsWith("/evidence")
      ? response(url, 200, "<script>TRAE 换乘环线 https://see.example/</script>")
      : response(url, 200)
  });
  assert.equal(hidden.stations.find((station) => station.topicId === 700).status, "indexed");
  const visible = await patrolSnapshot({
    snapshot, connectedEntries, delayMs: 0,
    fetchImpl: async (url) => url.endsWith("/evidence")
      ? response(url, 200, "<a href=\"https://see.example/\">TRAE 换乘环线</a>")
      : response(url, 200)
  });
  assert.equal(visible.stations.find((station) => station.topicId === 700).status, "connected");
});

test("空 siteUrl 时保留合法登记为 pending，不伪造 connected", async () => {
  const snapshot = makeSnapshot();
  const result = await patrolSnapshot({
    snapshot, config: { siteUrl: "" }, delayMs: 0,
    connectedEntries: [{ topicId: 700, evidenceUrl: "https://example.com/evidence", markerText: "TRAE 换乘环线", backLink: "https://see.example/" }],
    fetchImpl: async (url) => response(url, 200),
  });
  const station = result.stations.find((item) => item.topicId === 700);
  assert.equal(station.status, "indexed");
  assert.equal(station.connection, null);
  assert.ok(result.diagnostics.connectionPending.some((item) => item.topicId === 700));
  assert.equal(validateSnapshot(result).ok, true);
});

test("巡检失败写入 durable patrolFailure，成功站点不受影响", async () => {
  const snapshot = makeSnapshot();
  const result = await patrolSnapshot({
    snapshot,
    now: "2026-12-23T09:00:00.000Z",
    delayMs: 0,
    fetchImpl: async (url) => {
      if (url.endsWith("616505")) {
        const error = new Error("aborted");
        error.name = "AbortError";
        throw error;
      }
      return response(url, 200);
    }
  });
  const failed = result.stations.find((item) => item.topicId === 616505);
  assert.equal(failed.check.state, "timeout");
  assert.equal(failed.patrolFailure.state, "timeout");
  assert.match(failed.patrolFailure.reason, /超时/);
  assert.equal(failed.patrolFailure.httpStatus, null);
  assert.ok(result.diagnostics.patrolFailures.some((item) => item.topicId === 616505));
  const ok = result.stations.find((item) => item.topicId === 700);
  assert.equal(ok.check.state, "ok");
  assert.equal(ok.patrolFailure, null);
  assert.equal(validateSnapshot(result).ok, true);
});
