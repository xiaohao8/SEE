// 盲盒抽签的纯逻辑：不重复、抽完重洗、空摘要不硬凑
import test from "node:test";
import assert from "node:assert/strict";
import { blindboxPool, pickNextBlindbox, blindboxSummary, blindboxProgress } from "../public/lib/blindbox.js";

const makeStations = (n) => Array.from({ length: n }, (_, i) => ({ topicId: 100 + i, seq: i + 1, title: `作品 ${i + 1}` }));

test("盲盒只收 topicId 合法的站", () => {
  const pool = blindboxPool([{ topicId: 1 }, { topicId: "2" }, { topicId: null }, { topicId: 3.5 }, {}]);
  assert.deepEqual(pool.map((s) => s.topicId), [1, "2"]);
});

test("盲盒第一抽：drawn 为空时抽出 1 件并记进本轮", () => {
  const stations = makeStations(5);
  const result = pickNextBlindbox(stations, [], () => 0);
  assert.equal(result.picked.topicId, 100);
  assert.deepEqual(result.drawn, [100]);
  assert.equal(result.restarted, false);
  assert.equal(result.total, 5);
});

test("盲盒不重复：抽过的不会再抽到", () => {
  const stations = makeStations(3);
  const first = pickNextBlindbox(stations, [], () => 0);
  const second = pickNextBlindbox(stations, first.drawn, () => 0);
  assert.equal(second.picked.topicId, 101);
  assert.deepEqual(second.drawn, [100, 101]);
  assert.equal(second.restarted, false);
});

test("盲盒抽完一轮后自动重洗，不卡死", () => {
  const stations = makeStations(3);
  const result = pickNextBlindbox(stations, [100, 101, 102], () => 0.99);
  assert.equal(result.restarted, true);
  assert.equal(result.picked.topicId, 102);
  assert.deepEqual(result.drawn, [102]);
});

test("盲盒会丢掉已不存在的站点 id，不会因此少一轮", () => {
  const stations = makeStations(2);
  const result = pickNextBlindbox(stations, [999, 100], () => 0);
  assert.equal(result.picked.topicId, 101);
  assert.deepEqual(result.drawn, [100, 101]);
});

test("盲盒空数据不抛错", () => {
  const result = pickNextBlindbox([], [1, 2], () => 0);
  assert.equal(result.picked, null);
  assert.equal(result.total, 0);
  assert.deepEqual(result.drawn, [1, 2]);
});

test("盲盒摘要：没摘要就说没摘要，不拿标题硬凑", () => {
  assert.equal(blindboxSummary({ title: "只有标题" }), "原帖没给摘要——点「打开原帖」看正文。");
  assert.equal(blindboxSummary({ summary: "  很短的摘要  " }), "很短的摘要");
  const long = "超".repeat(120);
  assert.equal(blindboxSummary({ summary: long }, 10), `${"超".repeat(10)}…`);
});

test("盲盒进度文案两端一致且不会超过总数", () => {
  assert.equal(blindboxProgress(0, 100), "本轮 0 / 100");
  assert.equal(blindboxProgress(3, 100), "本轮 3 / 100");
  assert.equal(blindboxProgress(120, 100), "本轮 100 / 100");
});