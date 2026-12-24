import test from "node:test";
import assert from "node:assert/strict";
import {
  MAX_SUGGESTIONS,
  SEARCH_FIELD_WEIGHTS,
  editDistance,
  parseSearchQuery,
  searchStations,
  suggestTitles
} from "../public/lib/search.js";

const ids = (result) => result.results.map((entry) => entry.topicId);

test("中文子串命中标题：返回标题权重与命中字段", () => {
  const stations = [
    { topicId: 1, seq: 1, title: "校园导航助手", summary: "地图工具", tags: ["工具"] },
    { topicId: 2, seq: 2, title: "旧书交换站", summary: "书籍流转", tags: ["校园生活"] }
  ];
  const result = searchStations(stations, "导航");
  assert.deepEqual(ids(result), [1]);
  assert.equal(result.results[0].score, SEARCH_FIELD_WEIGHTS.title);
  assert.deepEqual(result.results[0].matchedFields, ["title"]);
});

test("标签通道命中：关键词不在标题或简介中也能命中", () => {
  const stations = [
    { topicId: 1, seq: 1, title: "效率工具", summary: "整理桌面", tags: ["学习科研"] }
  ];
  const result = searchStations(stations, "科研");
  assert.deepEqual(ids(result), [1]);
  assert.equal(result.results[0].score, SEARCH_FIELD_WEIGHTS.tags);
  assert.deepEqual(result.results[0].matchedFields, ["tags"]);
});

test("简介通道命中：关键词只出现在 summary 时给最低权重", () => {
  const stations = [
    { topicId: 1, seq: 1, title: "效率工具", summary: "记录学习科研过程", tags: ["工具"] }
  ];
  const result = searchStations(stations, "学习科研");
  assert.deepEqual(ids(result), [1]);
  assert.equal(result.results[0].score, SEARCH_FIELD_WEIGHTS.summary);
  assert.deepEqual(result.results[0].matchedFields, ["summary"]);
});

test("评分排序：标题命中 > 标签命中 > 简介命中", () => {
  const stations = [
    { topicId: 1, seq: 1, title: "效率工具", summary: "桌面整理", tags: ["学习科研"] },
    { topicId: 2, seq: 2, title: "学习科研工作台", summary: "", tags: [] },
    { topicId: 3, seq: 3, title: "效率工具", summary: "记录学习科研过程", tags: [] }
  ];
  const result = searchStations(stations, "学习科研");
  assert.deepEqual(ids(result), [2, 1, 3]);
  assert.deepEqual(result.results.map((entry) => entry.score), [100, 10, 1]);
});

test("多字段同时命中时权重累加", () => {
  const stations = [
    {
      topicId: 1,
      seq: 1,
      title: "学习科研工作台",
      summary: "学习科研的记录",
      tags: ["学习科研"]
    }
  ];
  const result = searchStations(stations, "学习科研");
  assert.equal(result.results[0].score, SEARCH_FIELD_WEIGHTS.title + SEARCH_FIELD_WEIGHTS.tags + SEARCH_FIELD_WEIGHTS.summary);
  assert.deepEqual(result.results[0].matchedFields, ["title", "tags", "summary"]);
});

test("同分按 seq 升序，与输入顺序无关", () => {
  const stations = [
    { topicId: 9, seq: 9, title: "校园地图" },
    { topicId: 3, seq: 3, title: "校园日历" },
    { topicId: 7, seq: 7, title: "校园电台" }
  ];
  const result = searchStations(stations, "校园");
  assert.deepEqual(ids(result), [3, 7, 9]);
});

test("标签字段过滤语法：只保留标签匹配的站点", () => {
  const stations = [
    { topicId: 1, seq: 2, title: "甲", tags: ["学习科研"] },
    { topicId: 2, seq: 1, title: "乙", tags: ["校园生活"] },
    { topicId: 3, seq: 3, title: "丙", tags: ["学习科研", "AI硬件"] }
  ];
  const result = searchStations(stations, "标签:学习科研");
  assert.deepEqual(ids(result), [1, 3]);
  assert.equal(result.text, "");
  assert.deepEqual(result.tagFilters, ["学习科研"]);
  assert.ok(result.results.every((entry) => entry.score === 0 && entry.matchedFields.length === 0));
});

test("标签字段过滤语法支持全角冒号与前后空格", () => {
  const stations = [
    { topicId: 1, seq: 1, title: "甲", tags: ["学习科研"] },
    { topicId: 2, seq: 2, title: "乙", tags: ["校园生活"] }
  ];
  assert.deepEqual(ids(searchStations(stations, "标签： 学习科研")), [1]);
});

test("多个标签过滤条件按 AND 关系收窄", () => {
  const stations = [
    { topicId: 1, seq: 1, title: "甲", tags: ["学习科研", "AI硬件"] },
    { topicId: 2, seq: 2, title: "乙", tags: ["学习科研"] },
    { topicId: 3, seq: 3, title: "丙", tags: ["学习科研", "AI硬件", "校园生活"] }
  ];
  assert.deepEqual(ids(searchStations(stations, "标签:学习科研 标签:AI硬件")), [1, 3]);
});

test("标签过滤可与关键词组合：先过滤再匹配", () => {
  const stations = [
    { topicId: 1, seq: 1, title: "学习科研周报", tags: ["学习科研"] },
    { topicId: 2, seq: 2, title: "学习科研周报", tags: ["校园生活"] },
    { topicId: 3, seq: 3, title: "校园周报", tags: ["学习科研"] }
  ];
  const result = searchStations(stations, "标签:学习科研 周报");
  assert.deepEqual(ids(result), [1, 3]);
  assert.deepEqual(result.keywords, ["周报"]);
});

test("标签为字符串时按常见分隔符拆分匹配", () => {
  const stations = [
    { topicId: 1, seq: 1, title: "甲", tags: "学习科研，AI硬件" },
    { topicId: 2, seq: 2, title: "乙", tags: "校园生活" }
  ];
  assert.deepEqual(ids(searchStations(stations, "标签:AI硬件")), [1]);
  assert.deepEqual(ids(searchStations(stations, "学习科研")), [1]);
});

test("无结果时返回标题编辑距离 ≤2 的 suggestions", () => {
  const stations = [
    { topicId: 5, seq: 5, title: "学习利研" },
    { topicId: 2, seq: 2, title: "学习科验" },
    { topicId: 9, seq: 9, title: "校园导航" }
  ];
  const result = searchStations(stations, "学习科研");
  assert.deepEqual(ids(result), []);
  assert.deepEqual(result.suggestions.map((entry) => entry.topicId), [2, 5]);
  assert.deepEqual(result.suggestions.map((entry) => entry.distance), [1, 1]);
});

test("suggestions 排除编辑距离大于 2 的标题并保留边界值 2", () => {
  const stations = [
    { topicId: 1, seq: 1, title: "学习利研究" },
    { topicId: 2, seq: 2, title: "学习利研笔记" }
  ];
  const result = searchStations(stations, "学习科研");
  assert.deepEqual(ids(result), []);
  assert.deepEqual(result.suggestions.map((entry) => entry.topicId), [1]);
  assert.equal(result.suggestions[0].distance, 2);
  assert.deepEqual(suggestTitles(stations, "学习科研").map((entry) => entry.topicId), [1]);
});

test("suggestions 最多返回 MAX_SUGGESTIONS 条", () => {
  const stations = Array.from({ length: MAX_SUGGESTIONS + 3 }, (_, index) => ({
    topicId: index + 1,
    seq: index + 1,
    title: `学习利研${index}`
  }));
  assert.equal(suggestTitles(stations, "学习科研").length, MAX_SUGGESTIONS);
});

test("空查询与纯空白查询返回空结果，不产生 suggestions", () => {
  const stations = [{ topicId: 1, seq: 1, title: "校园导航" }];
  for (const query of ["", "   ", null, undefined]) {
    const result = searchStations(stations, query);
    assert.deepEqual(result.results, []);
    assert.deepEqual(result.suggestions, []);
  }
});

test("非法输入不抛异常，跳过无效站点并保留可搜索站点", () => {
  const stations = [null, undefined, 42, { title: "学习笔记" }];
  const result = searchStations(stations, "学习");
  assert.deepEqual(result.results.map((entry) => entry.topicId), [null]);
  assert.equal(result.results[0].title, "学习笔记");
  assert.deepEqual(searchStations(null, "学习").results, []);
  assert.deepEqual(searchStations("not-an-array", "学习").results, []);
});

test("纯函数：搜索与建议均不修改入参", () => {
  const stations = [
    { topicId: 1, seq: 1, title: "学习科研工作台", tags: ["学习科研"], summary: "记录" },
    { topicId: 2, seq: 2, title: "学习利研" }
  ];
  const original = structuredClone(stations);
  searchStations(stations, "学习");
  searchStations(stations, "标签:学习科研");
  suggestTitles(stations, "学习科研");
  assert.deepEqual(stations, original);
});

test("多关键词按空白分词后 AND 匹配", () => {
  const stations = [
    { topicId: 1, title: "校园书籍交换站", summary: "", tags: [] },
    { topicId: 2, title: "校园导航", summary: "地图工具", tags: [] },
    { topicId: 3, title: "书籍推荐", summary: "阅读清单", tags: [] }
  ];
  assert.deepEqual(ids(searchStations(stations, "校园 书籍")), [1]);
});

test("英文匹配不区分大小写", () => {
  const stations = [{ topicId: 1, title: "AI 学习助手", summary: "", tags: [] }];
  assert.deepEqual(ids(searchStations(stations, "ai")), [1]);
});

test("parseSearchQuery 提取并移除标签过滤语法", () => {
  assert.deepEqual(parseSearchQuery("  标签:学习科研 标签：校园生活  导航  "), {
    text: "导航",
    tags: ["学习科研", "校园生活"]
  });
  assert.deepEqual(parseSearchQuery("导航 tag:AI硬件"), { text: "导航", tags: ["AI硬件"] });
  assert.deepEqual(parseSearchQuery("标签:"), { text: "标签:", tags: [] });
  assert.deepEqual(parseSearchQuery(null), { text: "", tags: [] });
});

test("editDistance 按 Unicode 码点计算", () => {
  assert.equal(editDistance("学习科研", "学习利研"), 1);
  assert.equal(editDistance("😀", "😀😀"), 1);
  assert.equal(editDistance("", "校园"), 2);
});