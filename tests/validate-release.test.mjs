import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  RED_LINES,
  collectNotStatedHits,
  main,
  validatePublishedData
} from "../scripts/validate.mjs";

const ISO = "2026-12-23T14:46:43.262Z";

function makeStations(count = RED_LINES.STATION_COUNT) {
  return {
    stations: Array.from({ length: count }, (_, index) => ({
      topicId: 600000 + index,
      seq: index,
      status: "indexed",
      url: `https://forum.trae.cn/t/topic/${600000 + index}`,
      check: { state: "ok" },
      summary: `公开摘要 ${index}`
    })),
    stats: { total: count, indexed: count, connected: 0, linkOk: count, linkBad: 0 }
  };
}

function makeRelations(count = RED_LINES.EDGE_COUNT) {
  return {
    stats: { uniqueEdges: count, candidateLinks: count, evidenceEdges: count },
    entries: Array.from({ length: count }, (_, index) => ({
      reviewStatus: "candidate",
      fromTopicId: 600000 + (index % RED_LINES.STATION_COUNT),
      toTopicId: 600000 + ((index + 1) % RED_LINES.STATION_COUNT)
    })),
    generatedAt: ISO,
    snapshotGeneratedAt: ISO
  };
}

function makeDiff() {
  return {
    generatedAt: ISO,
    currentGeneratedAt: ISO,
    previousGeneratedAt: ISO
  };
}

function run(overrides = {}) {
  return validatePublishedData({
    stations: overrides.stations ?? makeStations(),
    relations: overrides.relations ?? makeRelations(),
    diff: Object.hasOwn(overrides, "diff") ? overrides.diff : makeDiff()
  });
}

test(`正例：${RED_LINES.STATION_COUNT} 站 / ${RED_LINES.EDGE_COUNT} 边 / 0 人工核验 / 0 connected / 无“未说明” / 时间合法 → ok=true`, () => {
  const result = run();
  assert.equal(result.ok, true);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.info, []);
});

test("M1：候选边 uniqueEdges 少 1 时非 0 退出语义（errors 含具体原因）", () => {
  const relations = makeRelations();
  const invalidCount = RED_LINES.EDGE_COUNT - 1;
  relations.stats.uniqueEdges = invalidCount;
  const result = run({ relations });
  assert.equal(result.ok, false);
  assert.ok(result.errors.includes(`候选边数量必须为 ${RED_LINES.EDGE_COUNT}（relations.stats.uniqueEdges），实际为 ${invalidCount}`));
});

test("M2：relations.entries 长度少 1 时判失败", () => {
  const invalidCount = RED_LINES.EDGE_COUNT - 1;
  const relations = makeRelations(invalidCount);
  const result = run({ relations });
  assert.equal(result.ok, false);
  assert.ok(result.errors.includes(`候选关系条目数必须为 ${RED_LINES.EDGE_COUNT}（relations.entries.length），实际为 ${invalidCount}`));
});

test("M3：任一条 reviewStatus 非 candidate 时判失败并给首个命中位置", () => {
  const relations = makeRelations();
  relations.entries[37] = { reviewStatus: "reviewed", fromTopicId: 600037, toTopicId: 600038 };
  const result = run({ relations });
  assert.equal(result.ok, false);
  assert.ok(
    result.errors.some((message) =>
      message === "人工核验候选边必须为 0（relations.entries 中 reviewStatus !== \"candidate\" 的条数），实际为 1（首个命中：entries[37].reviewStatus = \"reviewed\"）"
    )
  );
});

test("M4：stats.connected=1 且存在 status=connected 站记录时两条错误同时出现", () => {
  const stations = makeStations();
  stations.stats.connected = 1;
  stations.stations[3] = { ...stations.stations[3], status: "connected" };
  const result = run({ stations });
  assert.equal(result.ok, false);
  assert.ok(result.errors.includes("connected 必须为 0（stations.stats.connected），实际为 1"));
  assert.ok(result.errors.includes("状态为 connected 的站记录必须为 0（stations[*].status === \"connected\"），实际为 1"));
});

test("M5：站点数少 1 且 stats.total 同步少 1 时两条错误同时出现", () => {
  const invalidCount = RED_LINES.STATION_COUNT - 1;
  const stations = makeStations(invalidCount);
  const result = run({ stations });
  assert.equal(result.ok, false);
  assert.ok(result.errors.includes(`站点数必须为 ${RED_LINES.STATION_COUNT}（stations.stations.length），实际为 ${invalidCount}`));
  assert.ok(result.errors.includes(`站点总数必须为 ${RED_LINES.STATION_COUNT}（stations.stats.total），实际为 ${invalidCount}`));
});

test("M6：站记录任意字符串含“未说明”时判失败并给出路径", () => {
  const stations = makeStations();
  stations.stations[12] = { ...stations.stations[12], summary: "原帖未说明，SEE 不推断。" };
  const result = run({ stations });
  assert.equal(result.ok, false);
  assert.ok(
    result.errors.some((message) =>
      message.startsWith("站记录禁止出现「未说明」：stations[12].summary 命中（值：")
    )
  );
});

test("M6 补充：嵌套对象/数组中的“未说明”也能被扫描到", () => {
  const stations = makeStations();
  stations.stations[7] = {
    ...stations.stations[7],
    tags: ["正常", "这里未说明"],
    sourceEvidence: { markerText: "未说明" }
  };
  const hits = collectNotStatedHits(stations.stations);
  assert.ok(hits.some((hit) => hit.path === "stations[7].tags[1]"));
  assert.ok(hits.some((hit) => hit.path === "stations[7].sourceEvidence.markerText"));
});

test("空数据不崩：validatePublishedData() 返回失败对象且不抛", () => {
  const result = validatePublishedData();
  assert.equal(result.ok, false);
  assert.ok(result.errors.length > 0);
});

test("空数据不崩：collectNotStatedHits 对 null/非数组返回空数组", () => {
  assert.deepEqual(collectNotStatedHits(null), []);
  assert.deepEqual(collectNotStatedHits(undefined), []);
  assert.deepEqual(collectNotStatedHits({}), []);
  assert.deepEqual(collectNotStatedHits([]), []);
});

test("循环引用防御：collectNotStatedHits 不因自引用死循环", () => {
  const node = { title: "未说明" };
  node.self = node;
  assert.doesNotThrow(() => collectNotStatedHits([node]));
  assert.equal(collectNotStatedHits([node]).length, 1);
});

test("时间格式：relations.generatedAt 非 ISO 时判失败", () => {
  const relations = makeRelations();
  relations.generatedAt = "2026-12-23 14:46:43";
  const result = run({ relations });
  assert.equal(result.ok, false);
  assert.ok(
    result.errors.includes('快照时间格式非法（relations.generatedAt），实际为 "2026-12-23 14:46:43"')
  );
});

test("时间格式：diff 时间非法时判失败，缺失时只记录 info 不阻断", () => {
  const badDiff = makeDiff();
  badDiff.generatedAt = "2026-12-23T14:46:43";
  const badResult = run({ diff: badDiff });
  assert.equal(badResult.ok, false);
  assert.ok(badResult.errors.includes('快照时间格式非法（diff.generatedAt），实际为 "2026-12-23T14:46:43"'));

  const missingResult = run({ diff: null });
  assert.equal(missingResult.ok, true);
  assert.ok(missingResult.info.some((message) => message.includes("diff.json 未找到")));
});

test("错误聚合顺序固定为 EDGE → REVIEW → CONN → STATION → NOTSTATED → TIME", () => {
  const stations = makeStations(RED_LINES.STATION_COUNT - 1);
  stations.stats.connected = 2;
  stations.stations[0] = { ...stations.stations[0], status: "connected", summary: "未说明" };
  const relations = makeRelations();
  relations.stats.uniqueEdges = RED_LINES.EDGE_COUNT - 1;
  relations.entries[0] = { reviewStatus: "reviewed", fromTopicId: 600000, toTopicId: 600001 };
  relations.generatedAt = "bad-time";
  const result = validatePublishedData({ stations, relations, diff: null });

  const indexOf = (prefix) => result.errors.findIndex((message) => message.startsWith(prefix));
  const edge = indexOf(`候选边数量必须为 ${RED_LINES.EDGE_COUNT}`);
  const review = indexOf("人工核验候选边必须为 0");
  const connected = indexOf("connected 必须为 0");
  const station = indexOf(`站点数必须为 ${RED_LINES.STATION_COUNT}`);
  const notStated = indexOf("站记录禁止出现「未说明」");
  const time = indexOf("快照时间格式非法（relations.generatedAt）");
  assert.ok(edge >= 0 && review > edge, "REVIEW 应在 EDGE 之后");
  assert.ok(connected > review, "CONN 应在 REVIEW 之后");
  assert.ok(station > connected, "STATION 应在 CONN 之后");
  assert.ok(notStated > station, "NOTSTATED 应在 STATION 之后");
  assert.ok(time > notStated, "TIME 应在 NOTSTATED 之后");
});

test("红线常量冻结，防止被测试或调用方改写", () => {
  assert.ok(Object.isFrozen(RED_LINES));
  assert.throws(() => {
    "use strict";
    RED_LINES.EDGE_COUNT = 1;
  });
});
function makeTempRoot({ withRelations = true } = {}) {
  const rootDir = mkdtempSync(path.join(tmpdir(), "see-validate-"));
  mkdirSync(path.join(rootDir, "public/data"), { recursive: true });
  mkdirSync(path.join(rootDir, "config"), { recursive: true });
  mkdirSync(path.join(rootDir, "data"), { recursive: true });
  writeFileSync(path.join(rootDir, "public/data/stations.json"), readFileSync("public/data/stations.json"));
  writeFileSync(path.join(rootDir, "public/data/diff.json"), readFileSync("public/data/diff.json"));
  writeFileSync(path.join(rootDir, "config/site.json"), readFileSync("config/site.json"));
  writeFileSync(path.join(rootDir, "data/seed-stations.json"), readFileSync("data/seed-stations.json"));
  if (withRelations) {
    const relations = JSON.parse(readFileSync("public/data/relations.json", "utf8"));
    relations.stats.uniqueEdges = RED_LINES.EDGE_COUNT - 1;
    writeFileSync(path.join(rootDir, "public/data/relations.json"), JSON.stringify(relations));
  }
  return rootDir;
}

test("main(rootDir) 链路：篡改 relations 后返回 ok=false 并聚合具体原因", async (t) => {
  t.mock.method(console, "error", () => {});
  const rootDir = makeTempRoot();
  try {
    const result = await main({ rootDir });
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((message) => message.includes(`候选边数量必须为 ${RED_LINES.EDGE_COUNT}（relations.stats.uniqueEdges），实际为 ${RED_LINES.EDGE_COUNT - 1}`)));
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});

test("main(rootDir) 链路：relations.json 缺失时不吞错，返回可读原因", async (t) => {
  t.mock.method(console, "error", () => {});
  const rootDir = makeTempRoot({ withRelations: false });
  try {
    const result = await main({ rootDir });
    assert.equal(result.ok, false);
    assert.ok(result.errors.some((message) => message.startsWith("无法读取 public/data/relations.json：")));
  } finally {
    rmSync(rootDir, { recursive: true, force: true });
  }
});