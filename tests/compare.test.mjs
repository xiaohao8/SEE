import test from "node:test";
import assert from "node:assert/strict";
import { MAX_COMPARE_STATIONS, MIN_COMPARE_STATIONS, buildComparison } from "../public/lib/compare.js";

const labels = (result) => result.rows.map((row) => row.label);

test("两站自动求公共字段交集：非公共字段不出现", () => {
  const stations = [
    { topicId: 101, seq: 1, title: "甲", status: "indexed", extra: "仅甲有" },
    { topicId: 102, seq: 2, title: "乙", status: "indexed" }
  ];
  const result = buildComparison(stations);
  assert.equal(result.ok, true);
  assert.equal(result.stationCount, 2);
  assert.deepEqual(result.topicIds, [101, 102]);
  assert.deepEqual(labels(result), ["topicId", "seq", "title", "status"]);
  assert.deepEqual(result.rows.map((row) => row.values), [
    ["101", "102"],
    ["1", "2"],
    ["甲", "乙"],
    ["indexed", "indexed"]
  ]);
  assert.deepEqual(result.rows.map((row) => row.state), ["diff", "diff", "diff", "same"]);
  assert.deepEqual(result.rows.map((row) => row.same), [false, false, false, true]);
});

test("三至四站仍按所有站点共同字段求交集", () => {
  const stations = Array.from({ length: MAX_COMPARE_STATIONS }, (_, index) => ({
    topicId: index + 1,
    title: `站${index + 1}`,
    shared: `值${index + 1}`
  }));
  stations[0].onlyFirst = "仅第一站";
  stations[1].onlySecond = "仅第二站";
  const result = buildComparison(stations);
  assert.equal(result.ok, true);
  assert.equal(result.stationCount, MAX_COMPARE_STATIONS);
  assert.deepEqual(labels(result), ["topicId", "title", "shared"]);
});

test("缺失值整行不出现，也不补任何占位", () => {
  const stations = [
    { topicId: 1, title: "甲", summary: "有摘要" },
    { topicId: 2, title: "乙", summary: "   " },
    { topicId: 3, title: "丙", summary: null }
  ];
  const result = buildComparison(stations);
  assert.deepEqual(labels(result), ["topicId", "title"]);
  for (const row of result.rows) {
    assert.equal(row.values.length, stations.length);
    assert.ok(row.values.every((value) => value !== "" && value !== null && value !== "未说明" && value !== "—"));
  }
});

test("显式对象字段定义：只输出全部站点都有值的字段", () => {
  const stations = [
    { topicId: 1, title: "甲", summary: "甲的摘要" },
    { topicId: 2, title: "乙" }
  ];
  const result = buildComparison(stations, [
    { key: "title", label: "标题" },
    { key: "summary", label: "简介" }
  ]);
  assert.deepEqual(labels(result), ["标题"]);
  assert.deepEqual(result.rows[0].values, ["甲", "乙"]);
  assert.equal(result.rows[0].state, "diff");
});

test("数组形式字段定义 [label, key] 与对象形式等价", () => {
  const stations = [
    { title: "甲", summary: "甲的摘要" },
    { title: "乙" }
  ];
  const result = buildComparison(stations, [
    ["标题", "title"],
    ["不存在的字段", "missing"]
  ]);
  assert.deepEqual(labels(result), ["标题"]);
  assert.deepEqual(result.rows[0].values, ["甲", "乙"]);
});

test("getValue 计算字段：全部有值才成行，任一缺失则省略", () => {
  const stations = [
    { topicId: 1, profile: { problem: "作业太多" } },
    { topicId: 2, profile: { problem: "论文难写" } }
  ];
  const fields = [{ label: "解决的问题", getValue: (station) => station.profile?.problem }];
  const result = buildComparison(stations, fields);
  assert.deepEqual(labels(result), ["解决的问题"]);
  assert.deepEqual(result.rows[0].values, ["作业太多", "论文难写"]);

  const incomplete = buildComparison([stations[0], { topicId: 3, profile: {} }], fields);
  assert.equal(incomplete.ok, true);
  assert.deepEqual(incomplete.rows, []);

  const keyed = buildComparison(
    [{ title: "甲" }, { title: "乙" }],
    [{ key: "title", getValue: (station) => station.title }]
  );
  assert.deepEqual(labels(keyed), ["title"]);
});

test("same / diff 标记：全部值相同为 same，否则为 diff", () => {
  const fields = [{ key: "track", label: "赛道" }];
  const same = buildComparison([{ track: "校园生活" }, { track: "校园生活" }], fields);
  assert.equal(same.rows[0].state, "same");
  const different = buildComparison([{ track: "校园生活" }, { track: "学习科研" }], fields);
  assert.equal(different.rows[0].state, "diff");
});

test("values 顺序严格跟随站点输入顺序", () => {
  const result = buildComparison([{ title: "乙" }, { title: "甲" }, { title: "丙" }], [
    { key: "title", label: "标题" }
  ]);
  assert.deepEqual(result.rows[0].values, ["乙", "甲", "丙"]);
  assert.equal(result.rows[0].state, "diff");
});

test("空选返回结构化错误而非抛异常", () => {
  const inputs = [[], [null, undefined], null, undefined, "not-an-array", 42, {}];
  for (const input of inputs) {
    let result;
    assert.doesNotThrow(() => {
      result = buildComparison(input);
    });
    assert.equal(result.ok, false);
    assert.equal(result.error.code, "EMPTY_SELECTION");
    assert.match(result.error.message, /2-4 站/);
    assert.deepEqual(result.rows, []);
    assert.equal(result.stationCount, 0);
  }
});

test("单站返回结构化错误而非抛异常", () => {
  const result = buildComparison([{ topicId: 1, title: "甲" }]);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "SINGLE_STATION");
  assert.match(result.error.message, /至少需要 2 站/);
  assert.deepEqual(result.rows, []);
  assert.equal(result.stationCount, 1);
});

test("超过四站返回结构化错误", () => {
  const stations = Array.from({ length: MAX_COMPARE_STATIONS + 1 }, (_, index) => ({
    topicId: index + 1,
    title: `站${index}`
  }));
  const result = buildComparison(stations);
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "TOO_MANY_STATIONS");
  assert.match(result.error.message, /最多支持 4 站/);
  assert.deepEqual(result.rows, []);
  assert.equal(result.stationCount, MAX_COMPARE_STATIONS + 1);
});

test("混入无效项时按有效站点数判定", () => {
  const result = buildComparison([
    null,
    { topicId: 1, title: "甲" },
    0,
    { topicId: 2, title: "乙" }
  ]);
  assert.equal(result.ok, true);
  assert.equal(result.stationCount, 2);
  assert.deepEqual(result.topicIds, [1, 2]);
  assert.deepEqual(labels(result), ["topicId", "title"]);

  assert.equal(buildComparison([null, { topicId: 1 }]).error.code, "SINGLE_STATION");
  assert.equal(buildComparison([null, 0]).error.code, "EMPTY_SELECTION");
});

test("没有任何公共字段时返回成功但 rows 为空", () => {
  const result = buildComparison([{ a: 1 }, { b: 2 }]);
  assert.equal(result.ok, true);
  assert.equal(result.stationCount, 2);
  assert.deepEqual(result.rows, []);
});

test("数字 0 与布尔 false 是有效值，不当作缺失", () => {
  const result = buildComparison([
    { score: 0, flag: false, name: "甲" },
    { score: 0, flag: false, name: "乙" }
  ]);
  assert.deepEqual(labels(result), ["score", "flag", "name"]);
  assert.deepEqual(result.rows.map((row) => row.values), [
    ["0", "0"],
    ["false", "false"],
    ["甲", "乙"]
  ]);
  assert.deepEqual(result.rows.map((row) => row.state), ["same", "same", "diff"]);
});

test("空字符串、纯空白、null 与 undefined 均视为缺失", () => {
  const result = buildComparison(
    [
      { topicId: 1, note: "" },
      { topicId: 2, note: null }
    ],
    [{ key: "note", label: "备注" }]
  );
  assert.equal(result.ok, true);
  assert.deepEqual(result.rows, []);
});

test("字段读取抛异常时跳过该行且不向外抛", () => {
  const result = buildComparison([{ id: 1 }, { id: 2 }], [
    {
      label: "坏字段",
      getValue: () => {
        throw new Error("boom");
      }
    },
    { label: "站点", getValue: (station) => station.id }
  ]);
  assert.equal(result.ok, true);
  assert.deepEqual(labels(result), ["站点"]);
  assert.deepEqual(result.rows[0].values, ["1", "2"]);
});

test("非法字段定义返回结构化错误", () => {
  const result = buildComparison([{ title: "甲" }, { title: "乙" }], "title");
  assert.equal(result.ok, false);
  assert.equal(result.error.code, "INVALID_FIELDS");
  assert.deepEqual(result.rows, []);
  assert.equal(result.stationCount, 2);
});

test("空字段定义返回成功但 rows 为空", () => {
  const result = buildComparison([{ title: "甲" }, { title: "乙" }], []);
  assert.equal(result.ok, true);
  assert.deepEqual(result.rows, []);
});

test("最小站点数常量为 2，且纯函数不修改入参", () => {
  assert.equal(MIN_COMPARE_STATIONS, 2);
  const stations = [
    { topicId: 1, title: "甲", profile: { problem: "作业太多" } },
    { topicId: 2, title: "乙", profile: { problem: "论文难写" } }
  ];
  const original = structuredClone(stations);
  buildComparison(stations);
  buildComparison(stations, [{ label: "问题", getValue: (station) => station.profile.problem }]);
  assert.deepEqual(stations, original);
});