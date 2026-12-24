import test from "node:test";
import assert from "node:assert/strict";
import {
  buildExport,
  commitSubmissions,
  mergeIntake,
  parseBatchText,
  validateEntry
} from "../public/lib/intake.js";

const valid = (overrides = {}) => ({
  title: "学习科研｜测试作品",
  url: "https://forum.trae.cn/t/topic/900001",
  summary: "一句简介",
  tags: ["学习科研"],
  author: "测试作者",
  demoUrl: "https://example.com/demo",
  ...overrides
});

test("validateEntry：标题 1 字与 121 字均拒绝", () => {
  const short = validateEntry(valid({ title: "短" }));
  assert.equal(short.ok, false);
  assert.ok(short.problems.some((message) => message.includes("标题")));
  const long = validateEntry(valid({ title: "长".repeat(121) }));
  assert.equal(long.ok, false);
  assert.ok(long.problems.some((message) => message.includes("标题")));
});

test("validateEntry：非 http(s) URL 与带账号密码 URL 均拒绝", () => {
  const ftp = validateEntry(valid({ url: "ftp://example.com/topic" }));
  assert.equal(ftp.ok, false);
  assert.ok(ftp.problems.some((message) => message.includes("http(s)")));
  const auth = validateEntry(valid({ url: "https://user:pass@example.com/topic" }));
  assert.equal(auth.ok, false);
});

test("validateEntry：简介 401 字拒绝", () => {
  const result = validateEntry(valid({ summary: "简".repeat(401) }));
  assert.equal(result.ok, false);
  assert.ok(result.problems.some((message) => message.includes("简介")));
});

test("validateEntry：标签 9 个与单个标签超 16 字均拒绝", () => {
  const nine = validateEntry(valid({ tags: Array.from({ length: 9 }, (_, index) => `标签${index}`) }));
  assert.equal(nine.ok, false);
  assert.ok(nine.problems.some((message) => message.includes("标签")));
  const longTag = validateEntry(valid({ tags: ["这是一个明显超过十六个字符的标签名称"] }));
  assert.equal(longTag.ok, false);
  assert.ok(longTag.problems.some((message) => message.includes("标签")));
});

test("validateEntry：demoUrl 非法时拒绝", () => {
  const result = validateEntry(valid({ demoUrl: "not-a-url" }));
  assert.equal(result.ok, false);
  assert.ok(result.problems.some((message) => message.includes("体验入口")));
});

test("parseBatchText：JSON 数组与 {stations:[]} / {entries:[]} 三种形态", () => {
  const array = parseBatchText(JSON.stringify([valid(), valid({ url: "https://forum.trae.cn/t/topic/900002" })]));
  assert.equal(array.entries.length, 2);
  assert.deepEqual(array.problems, []);

  const stationsShape = parseBatchText(JSON.stringify({ stations: [valid()] }));
  assert.equal(stationsShape.entries.length, 1);
  const entriesShape = parseBatchText(JSON.stringify({ entries: [valid()] }));
  assert.equal(entriesShape.entries.length, 1);
  assert.deepEqual(parseBatchText(JSON.stringify({ stations: [] })).entries, []);
  assert.deepEqual(parseBatchText(JSON.stringify({ entries: [] })).entries, []);
});

test("parseBatchText：坏 JSON 返回问题而不抛异常", () => {
  const result = parseBatchText("[{bad json");
  assert.deepEqual(result.entries, []);
  assert.ok(result.problems.some((message) => message.includes("JSON")));
});

test("parseBatchText：每行管道格式、# 注释与空行", () => {
  const text = [
    "# 这是注释",
    "",
    "学习科研｜A | https://forum.trae.cn/t/topic/900001 | 简介A | 学习科研、AI硬件",
    "学习科研｜B | https://forum.trae.cn/t/topic/900002 |  | 校园生活"
  ].join("\n");
  const result = parseBatchText(text);
  assert.equal(result.entries.length, 2);
  assert.equal(result.entries[0].title, "学习科研｜A");
  assert.deepEqual(result.entries[0].tags, ["学习科研", "AI硬件"]);
  assert.equal(result.entries[1].summary, "");
});

test("mergeIntake：按 URL 去重、seq 接续、topicId 从 900001 递增", () => {
  const stations = [
    { topicId: 1, seq: 4, title: "旧站", url: "https://forum.trae.cn/t/topic/1" }
  ];
  const submissions = [
    valid({ url: "https://forum.trae.cn/t/topic/900001" }),
    valid({ url: "https://forum.trae.cn/t/topic/1" }),
    valid({ url: "https://forum.trae.cn/t/topic/900002" })
  ];
  const result = mergeIntake(stations, submissions);
  assert.equal(result.added.length, 2);
  assert.equal(result.added[0].topicId, 900001);
  assert.equal(result.added[0].seq, 5);
  assert.equal(result.added[1].topicId, 900002);
  assert.equal(result.added[1].seq, 6);
});

test("mergeIntake：已有 topicId 冲突时重新分配", () => {
  const stations = [
    { topicId: 900001, seq: 1, title: "已有", url: "https://forum.trae.cn/t/topic/old" }
  ];
  const result = mergeIntake(stations, [
    valid({ topicId: 900001, url: "https://forum.trae.cn/t/topic/900001" })
  ]);
  assert.equal(result.added.length, 1);
  assert.notEqual(result.added[0].topicId, 900001);
  assert.equal(result.added[0].topicId, 900002);
});

test("commitSubmissions：重复 URL 不追加并返回 added", () => {
  const existing = [{ ...valid({ topicId: 900001 }), topicId: 900001 }];
  const incoming = [
    valid({ url: existing[0].url }),
    valid({ url: "https://forum.trae.cn/t/topic/900002" })
  ];
  const result = commitSubmissions(existing, incoming);
  assert.equal(result.list.length, 2);
  assert.equal(result.added.length, 1);
  assert.equal(result.added[0].topicId, 900002);
});

test("buildExport：schemaVersion 与 count 和 submissions 长度一致", () => {
  const submissions = [
    { ...valid(), topicId: 900001 },
    { ...valid({ url: "https://forum.trae.cn/t/topic/900002" }), topicId: 900002 }
  ];
  const payload = buildExport(submissions, [
    { origin: "self", topicId: 900001, seq: 1, title: "A", url: "https://forum.trae.cn/t/topic/900001" }
  ]);
  assert.equal(payload.schemaVersion, "see-intake-1");
  assert.equal(payload.count, submissions.length);
  assert.equal(payload.submissions.length, submissions.length);
  assert.equal(payload.stations.length, 1);
  assert.equal(payload.stations[0].topicId, 900001);
});