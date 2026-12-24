import test from "node:test";
import assert from "node:assert/strict";
import { buildDegradedSnapshot, buildSnapshot } from "../scripts/lib/snapshot.mjs";
import {
  cleanText,
  decodeHtmlEntities,
  normalizeForumTopic
} from "../scripts/lib/normalize.mjs";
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
const SITE_URL = "https://see.example/";

function makeTopic(id, overrides = {}) {
  return {
    id,
    slug: "topic",
    title: `作品 ${id}`,
    excerpt: `摘要 ${id}`,
    created_at: "2026-12-01T00:00:00.000Z",
    tags: ["校园生活"],
    ...overrides
  };
}

function assertValid(snapshot, seedTopicId = 616505) {
  const result = validateSnapshot(snapshot, { seedTopicId });
  assert.equal(result.ok, true, result.errors.join("\n"));
  return result;
}

test("buildSnapshot：seed 固定 0 号位、帖子去重且稳定排序", () => {
  const snapshot = buildSnapshot({
    config: CONFIG,
    seedStations: SEEDS,
    forumTopics: [
      makeTopic(616505, { title: "重复的安家帖" }),
      makeTopic(102, { created_at: "2026-12-02T00:00:00.000Z" }),
      makeTopic(103, { created_at: "2026-12-05T00:00:00.000Z" }),
      makeTopic(104, { created_at: "2026-12-05T00:00:00.000Z" }),
      makeTopic(101, { created_at: "not-a-date" })
    ],
    connectedEntries: [],
    now: NOW,
    pagesFetched: 2
  });

  assert.equal(snapshot.schemaVersion, 1);
  assert.equal(snapshot.generatedAt, NOW);
  assert.equal(snapshot.fallbackUrl, FALLBACK_URL);
  assert.equal(snapshot.degraded, false);
  assert.equal(snapshot.degradedReason, null);
  assert.equal(snapshot.source.ok, true);
  assert.equal(snapshot.source.pagesFetched, 2);
  assert.deepEqual(snapshot.stations.map((station) => station.topicId), [616505, 103, 104, 102, 101]);
  assert.deepEqual(snapshot.stations.map((station) => station.seq), [0, 1, 2, 3, 4]);

  const seed = snapshot.stations[0];
  assert.equal(seed.source, "seed");
  assert.equal(seed.title, SEEDS[0].title);
  assert.equal(seed.check.state, "unverified");
  assert.equal(seed.connection, null);
  assert.equal(seed.indexStatus, "indexed");
  assert.equal(seed.connectionStatus, "unverified");

  const forumStation = snapshot.stations[1];
  assert.equal(forumStation.source, "forum-index");
  assert.equal(forumStation.url, "https://forum.trae.cn/t/topic/103");
  assert.equal(forumStation.check.state, "unverified");
  assert.ok(forumStation.check.reason.length > 0);
  assert.equal(forumStation.connection, null);
  assert.equal(snapshot.stations[4].publishedAt, null);

  assert.deepEqual(snapshot.stats, { total: 5, indexed: 5, connected: 0, linkOk: 0, linkBad: 0 });
  assert.deepEqual(snapshot.diagnostics, {
    connectionPending: [],
    connectionDowngraded: [],
    patrolFailures: [],
    skippedIndexEntries: 0,
    skippedConnectionEntries: 0
  });
  assertValid(snapshot);
});

test("文本清洗：去标签、解码实体并截断到 120 字", () => {
  assert.equal(decodeHtmlEntities("&lt;A&gt; &amp; &#x4F60;&#22909;"), "<A> & 你好");
  assert.equal(cleanText("<p>你好&nbsp;&amp;&nbsp;<b>世界</b></p>"), "你好 & 世界");
  assert.equal(cleanText(null), "");

  const truncated = cleanText("字".repeat(200));
  assert.equal(Array.from(truncated).length, 120);
  assert.ok(truncated.endsWith("…"));
});

test("normalizeForumTopic：非法 id 返回 null，脏标题与标签被清洗", () => {
  assert.equal(normalizeForumTopic({ id: "abc" }, { track: "校园生活", now: NOW }), null);
  assert.equal(normalizeForumTopic({ id: 0 }, { track: "校园生活", now: NOW }), null);
  assert.equal(normalizeForumTopic(null, { track: "校园生活", now: NOW }), null);

  const station = normalizeForumTopic(
    makeTopic(301, {
      slug: "my-work",
      title: "<b>我的</b>作品",
      excerpt: `<p>${"长".repeat(150)}</p>`,
      created_at: "bad-date",
      tags: ["校园生活", "校园生活", "  ", 123, "A&B"]
    }),
    { track: "校园生活", now: NOW }
  );

  assert.equal(station.id, "topic-301");
  assert.equal(station.url, "https://forum.trae.cn/t/my-work/301");
  assert.equal(station.title, "我的 作品");
  assert.equal(Array.from(station.summary).length, 120);
  assert.equal(station.publishedAt, null);
  assert.deepEqual(station.tags, ["校园生活", "A&B"]);
  assert.equal(station.author, null);
  assert.equal(station.status, "indexed");
  assert.equal(station.connection, null);
});

test("置顶公告与非法条目被跳过并计入 skippedIndexEntries", () => {
  const snapshot = buildSnapshot({
    config: CONFIG,
    seedStations: SEEDS,
    forumTopics: [makeTopic(401), makeTopic(402, { pinned: true }), { id: "oops" }, null],
    now: NOW
  });

  assert.deepEqual(snapshot.stations.map((station) => station.topicId), [616505, 401]);
  assert.equal(snapshot.diagnostics.skippedIndexEntries, 3);
  assertValid(snapshot);
});

test("connected 登记在本步只进入待核验或降级诊断，不写入 connection", () => {
  const snapshot = buildSnapshot({
    config: CONFIG,
    seedStations: SEEDS,
    forumTopics: [makeTopic(201), makeTopic(202), makeTopic(203), makeTopic(204)],
    connectedEntries: [
      {
        topicId: 201,
        evidenceUrl: "https://example.com/badge",
        markerText: "TRAE 换乘环线",
        backLink: SITE_URL
      },
      {
        topicId: 202,
        evidenceUrl: "javascript:alert(1)",
        markerText: "TRAE 换乘环线",
        backLink: SITE_URL
      },
      {
        topicId: 203,
        evidenceUrl: "https://example.com/badge",
        markerText: "  ",
        backLink: SITE_URL
      },
      {
        topicId: 204,
        evidenceUrl: "https://example.com/badge",
        markerText: "TRAE 换乘环线",
        backLink: "//evil"
      },
      {
        topicId: 999,
        evidenceUrl: "https://example.com/badge",
        markerText: "TRAE 换乘环线",
        backLink: SITE_URL
      },
      { evidenceUrl: "https://example.com/badge" }
    ],
    now: NOW
  });

  assert.equal(snapshot.stats.connected, 0);
  assert.ok(snapshot.stations.every((station) => station.status === "indexed"));
  assert.ok(snapshot.stations.every((station) => station.connection === null));
  assert.deepEqual(snapshot.diagnostics.connectionPending, [
    { topicId: 201, reason: "等待巡检核验公开徽章证据" }
  ]);
  assert.deepEqual(
    snapshot.diagnostics.connectionDowngraded.map((item) => item.topicId).sort((a, b) => a - b),
    [202, 203, 204, 999]
  );
  assert.ok(snapshot.diagnostics.connectionDowngraded.every((item) => item.reason.length > 0));
  assert.equal(snapshot.diagnostics.skippedConnectionEntries, 1);
  assertValid(snapshot);
});

test("相同输入重复构建结果完全一致", () => {
  const args = {
    config: CONFIG,
    seedStations: SEEDS,
    forumTopics: [makeTopic(501), makeTopic(502), makeTopic(503)],
    connectedEntries: [
      {
        topicId: 502,
        evidenceUrl: "https://example.com/badge",
        markerText: "TRAE 换乘环线",
        backLink: SITE_URL
      }
    ],
    now: NOW,
    pagesFetched: 1
  };

  const first = buildSnapshot(args);
  const second = buildSnapshot(args);
  assert.deepEqual(first, second);
  assert.equal(JSON.stringify(first), JSON.stringify(second));
});

test("已有快照的巡检状态与发现时间被沿用，非法旧状态回落为未巡检", () => {
  const first = buildSnapshot({
    config: CONFIG,
    seedStations: SEEDS,
    forumTopics: [makeTopic(601)],
    now: NOW
  });
  const previous = structuredClone(first);
  previous.stations[0].check = { state: "ok", httpStatus: 200, reason: null };
  previous.stations[0].lastCheckedAt = "2026-12-23T09:00:00.000Z";
  previous.stations[1].check = { state: "weird", httpStatus: null, reason: "坏数据" };
  previous.stations[1].lastCheckedAt = "not-a-date";

  const second = buildSnapshot({
    config: CONFIG,
    seedStations: SEEDS,
    forumTopics: [makeTopic(601), makeTopic(602)],
    previousSnapshot: previous,
    now: "2026-12-24T08:00:00.000Z"
  });

  const seed = second.stations.find((station) => station.topicId === 616505);
  assert.deepEqual(seed.check, { state: "ok", httpStatus: 200, reason: null });
  assert.equal(seed.lastCheckedAt, "2026-12-23T09:00:00.000Z");
  assert.equal(seed.discoveredAt, NOW);

  const carried = second.stations.find((station) => station.topicId === 601);
  assert.equal(carried.check.state, "unverified");
  assert.equal(carried.lastCheckedAt, null);
  assert.equal(carried.discoveredAt, NOW);

  const fresh = second.stations.find((station) => station.topicId === 602);
  assert.equal(fresh.discoveredAt, "2026-12-24T08:00:00.000Z");
  assertValid(second);
});

test("同一 topicId 的 URL 变化时不沿用旧巡检状态", () => {
  const first = buildSnapshot({
    config: CONFIG, seedStations: SEEDS, forumTopics: [makeTopic(901, { slug: "old" })], now: NOW
  });
  const previous = structuredClone(first);
  previous.stations.find((station) => station.topicId === 901).check = { state: "ok", httpStatus: 200, reason: null };
  previous.stations.find((station) => station.topicId === 901).lastCheckedAt = "2026-12-23T09:00:00.000Z";
  const second = buildSnapshot({
    config: CONFIG, seedStations: SEEDS, forumTopics: [makeTopic(901, { slug: "new" })], previousSnapshot: previous, now: "2026-12-24T08:00:00.000Z"
  });
  const station = second.stations.find((item) => item.topicId === 901);
  assert.equal(station.url, "https://forum.trae.cn/t/new/901");
  assert.equal(station.check.state, "unverified");
  assert.equal(station.lastCheckedAt, null);
});

test("降级快照：无历史时只保留 0 号站并标明失败原因", () => {
  const snapshot = buildDegradedSnapshot({
    config: CONFIG,
    seedStations: SEEDS,
    connectedEntries: [],
    previousSnapshot: null,
    now: NOW,
    reason: "采集失败：请求超时（8000ms）"
  });

  assert.equal(snapshot.degraded, true);
  assert.equal(snapshot.degradedReason, "采集失败：请求超时（8000ms）");
  assert.equal(snapshot.source.ok, false);
  assert.equal(snapshot.source.error, "采集失败：请求超时（8000ms）");
  assert.equal(snapshot.source.pagesFetched, 0);
  assert.deepEqual(snapshot.stations.map((station) => station.topicId), [616505]);
  assert.deepEqual(snapshot.stats, { total: 1, indexed: 1, connected: 0, linkOk: 0, linkBad: 0 });
  assertValid(snapshot);
});

test("降级快照：有历史时保留原站点池并更新降级标记", () => {
  const previous = buildSnapshot({
    config: CONFIG,
    seedStations: SEEDS,
    forumTopics: [makeTopic(701), makeTopic(702)],
    now: NOW
  });
  const snapshot = buildDegradedSnapshot({
    config: CONFIG,
    seedStations: SEEDS,
    connectedEntries: [],
    previousSnapshot: previous,
    now: "2026-12-24T08:00:00.000Z",
    reason: "采集失败：HTTP 503"
  });

  assert.equal(snapshot.generatedAt, "2026-12-24T08:00:00.000Z");
  assert.equal(snapshot.degraded, true);
  assert.equal(snapshot.source.ok, false);
  assert.equal(snapshot.source.error, "采集失败：HTTP 503");
  assert.deepEqual(snapshot.stations.map((station) => station.topicId), [616505, 701, 702]);
  assert.equal(snapshot.stats.total, 3);
  assertValid(snapshot);
});

test("契约校验捕获各类违规，包括把降级原因写错位置", () => {
  const base = buildSnapshot({
    config: CONFIG,
    seedStations: SEEDS,
    forumTopics: [makeTopic(801), makeTopic(802)],
    connectedEntries: [
      {
        topicId: 801,
        evidenceUrl: "https://example.com/badge",
        markerText: "TRAE 换乘环线",
        backLink: SITE_URL
      }
    ],
    now: NOW
  });
  assertValid(base);

  const expectError = (mutate, pattern) => {
    const clone = structuredClone(base);
    mutate(clone);
    const result = validateSnapshot(clone);
    assert.equal(result.ok, false, `应校验失败：${pattern}`);
    assert.ok(
      result.errors.some((error) => pattern.test(error)),
      `期望匹配 ${pattern}，实际：${result.errors.join(" | ")}`
    );
  };

  expectError((snapshot) => {
    snapshot.fallbackUrl = "https://evil.example/";
  }, /fallbackUrl/);
  expectError((snapshot) => {
    snapshot.generatedAt = "not-a-date";
  }, /generatedAt/);
  expectError((snapshot) => {
    snapshot.degraded = true;
    snapshot.source.ok = false;
    snapshot.source.error = "x";
    snapshot.degradedReason = null;
  }, /degradedReason/);
  expectError((snapshot) => {
    snapshot.degraded = true;
    snapshot.degradedReason = "x";
  }, /source\.ok/);
  expectError((snapshot) => {
    snapshot.diagnostics.connectionPending[0].reason = "";
  }, /reason/);
  expectError((snapshot) => {
    snapshot.diagnostics.connectionDowngraded.push({ topicId: 801, reason: "冲突" });
  }, /同时出现/);
  expectError((snapshot) => {
    snapshot.diagnostics.extra = 1;
  }, /diagnostics 存在未知字段/);

  expectError((snapshot) => {
    [snapshot.stations[0], snapshot.stations[1]] = [snapshot.stations[1], snapshot.stations[0]];
  }, /seq/);
  expectError((snapshot) => {
    snapshot.stations[1].topicId = 802;
    snapshot.stations[1].id = "topic-802";
  }, /topicId 重复/);
  expectError((snapshot) => {
    snapshot.stations[1].connection = { reason: "降级原因写错位置" };
  }, /connection 必须为 null/);
  expectError((snapshot) => {
    snapshot.stations[1].connectionDowngradeReason = "降级原因写错位置";
  }, /未知字段/);
  expectError((snapshot) => {
    snapshot.stations[1].check = { state: "ok", httpStatus: null, reason: null };
  }, /httpStatus/);
  expectError((snapshot) => {
    snapshot.stations[1].check = { state: "timeout", httpStatus: null, reason: "" };
  }, /reason/);
  expectError((snapshot) => {
    snapshot.stations[1].status = "connected";
  }, /connection 证据对象/);
  expectError((snapshot) => {
    snapshot.stations[1].status = "connected";
    snapshot.stations[1].connection = {
      evidenceUrl: "https://example.com/badge",
      markerText: "TRAE 换乘环线",
      verifiedAt: NOW,
      reason: "不能内嵌"
    };
  }, /不得内嵌降级原因/);
  expectError((snapshot) => {
    snapshot.stats.total = 99;
  }, /stats\.total/);
  expectError((snapshot) => {
    snapshot.source.ok = false;
    snapshot.source.error = null;
    snapshot.degraded = true;
    snapshot.degradedReason = "x";
  }, /source\.error/);
});
