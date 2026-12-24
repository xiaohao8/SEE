import test from "node:test";
import assert from "node:assert/strict";
import { buildRouteExport, parseRoute, routeLabel } from "../public/lib/route.js";

test("route 只接受已收录的正整数 topicId，去重并限制三站", () => {
  const known = new Set([616505, 101, 102, 103]);
  assert.deepEqual(parseRoute("?route=101, 102,101,999,103,616505", known), [101, 102, 103]);
  assert.deepEqual(parseRoute("?route=javascript:1,abc,-1", known), []);
  assert.deepEqual(parseRoute("", known), []);
});

test("routeLabel 按分享顺序生成可读标题", () => {
  const map = new Map([
    [101, { title: "一站" }],
    [102, { title: "二站" }]
  ]);
  assert.equal(routeLabel([101, 102], map), "一站 → 二站");
});

test("buildRouteExport 导出所选站点、来源、快照和仅路线内部关系", () => {
  const stations = [
    { topicId: 101, seq: 1, title: "一站", url: "https://example.test/101", check: { state: "ok" } },
    { topicId: 102, seq: 2, title: "二站", url: "https://example.test/102" },
    { topicId: 103, seq: 3, title: "三站", url: "https://example.test/103" },
    { topicId: 104, seq: 4, title: "未选", url: "https://example.test/104" }
  ];
  const relations = [
    { fromTopicId: 101, toTopicId: 102, evidence: ["公开摘要词"] },
    { fromTopicId: 101, toTopicId: 104, evidence: ["不应进入路线导出"] }
  ];
  const result = buildRouteExport({ route: [101, 102, 999, 101, 103, 104], stations, snapshotGeneratedAt: "2026-12-23T00:00:00.000Z", relations, generatedAt: "2026-12-23T01:00:00.000Z" });
  assert.equal(result.kind, "see-route-export");
  assert.deepEqual(result.topicIds, [101, 102, 103]);
  assert.equal(result.snapshotGeneratedAt, "2026-12-23T00:00:00.000Z");
  assert.deepEqual(result.stations.map((station) => station.sourceUrl), ["https://example.test/101", "https://example.test/102", "https://example.test/103"]);
  assert.deepEqual(result.relations, [relations[0]]);
  assert.match(result.disclaimer, /不代表作者合作/);
});
