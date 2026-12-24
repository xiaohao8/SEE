import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  VISIT_COUNTER_KINDS,
  emptyVisitCounterStore,
  normalizeVisitApiUrl,
  normalizeVisitCounterStore,
  recordVisitEvent,
  visitBenefitFor,
  visitCountFor,
  visitWarmthLevel,
  withVisitCountEntry
} from "../public/lib/visit-counter.js";
import { createVisitCounterServer } from "../scripts/visit-counter-server.mjs";

const ROOT = fileURLToPath(new URL("../", import.meta.url));

function listen(server) {
  return new Promise((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(0, "127.0.0.1", () => {
      resolveListen(`http://127.0.0.1:${server.address().port}`);
    });
  });
}

function closeServer(server) {
  return new Promise((resolveClose) => server.close(() => resolveClose()));
}

test("visit-counter 纯函数：计数不可变更新、字段清洗与两种 kind 独立累计", () => {
  const base = emptyVisitCounterStore();
  const one = recordVisitEvent(base, 101, VISIT_COUNTER_KINDS.VIEW, "2026-12-24T10:00:00.000Z");
  assert.equal(visitCountFor(base, 101).view, 0, "原 store 不应被原地修改");
  assert.equal(visitCountFor(one, 101).view, 1);
  const two = recordVisitEvent(one, "101", VISIT_COUNTER_KINDS.OUTBOUND, "2026-12-24T10:01:00.000Z");
  assert.deepEqual(visitCountFor(two, 101), {
    view: 1,
    outbound: 1,
    lastViewAt: "2026-12-24T10:00:00.000Z",
    lastOutboundAt: "2026-12-24T10:01:00.000Z"
  });
  assert.throws(() => recordVisitEvent(two, 101, "click"), /view 或 outbound/);

  const dirty = normalizeVisitCounterStore({
    updatedAt: "2026-12-24T10:00:00Z",
    stations: { "101": { view: -3, outbound: "4.7" }, bad: { view: 99 }, "0": { view: 5 } }
  });
  assert.deepEqual(dirty.stations, { "101": { view: 0, outbound: 4, lastViewAt: null, lastOutboundAt: null } });

  const replaced = withVisitCountEntry(two, 101, { view: 9, outbound: 2 });
  assert.equal(visitCountFor(replaced, 101).view, 9);
  assert.equal(visitCountFor(two, 101).view, 1);
});

test("visit-counter 情怀红线：暖光对数饱和、不改变作品等级特权、0 次也不被贬低", () => {
  const w0 = visitWarmthLevel(0);
  const w1 = visitWarmthLevel(1);
  const w11 = visitWarmthLevel(11);
  const wBig = visitWarmthLevel(500);
  assert.equal(w0.tier, 0);
  assert.equal(w0.warmth, 0);
  assert.ok(w1.warmth > 0 && w1.warmth < w11.warmth);
  assert.equal(wBig.warmth, 1, "高访问暖光必须饱和封顶，不能无限放大");
  assert.ok(w11.warmth <= 1);
  for (const n of [0, 1, 2, 3, 6, 11, 9999]) {
    const w = visitWarmthLevel(n);
    assert.ok(/^visit-warm-[0-4]$/.test(w.className));
    assert.ok(w.note.length > 0);
  }
  const zeroBenefit = visitBenefitFor(emptyVisitCounterStore(), 777);
  assert.match(zeroBenefit.note, /不等于没人需要它|开一次盲盒/);

  const apiOk = normalizeVisitApiUrl("http://127.0.0.1:8787/");
  assert.equal(apiOk, "http://127.0.0.1:8787");
  assert.equal(normalizeVisitApiUrl("https://counter.example.com/api-root///"), "https://counter.example.com/api-root");
  assert.equal(normalizeVisitApiUrl("/counter-api/"), "/counter-api");
  assert.equal(normalizeVisitApiUrl("javascript:alert(1)"), "");
  assert.equal(normalizeVisitApiUrl("//evil.example.com"), "");
});

test("visit-counter HTTP 接口：计数、CORS、参数校验、去重防刷与落盘重载", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "see-counter-"));
  const dataFile = path.join(dir, "counts.json");
  let clock = 1_800_000_000_000;
  const server = createVisitCounterServer({ dataFile, dedupeMs: 60_000, nowFn: () => clock });
  let server2 = null;
  try {
    const base = await listen(server);

    const preflight = await fetch(`${base}/api/visits`, { method: "OPTIONS" });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), "*");

    const badId = await fetch(`${base}/api/visits`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ topicId: -5, kind: "view" })
    });
    assert.equal(badId.status, 400);

    const badKind = await fetch(`${base}/api/visits`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ topicId: 12, kind: "hack" })
    });
    assert.equal(badKind.status, 400);

    const post = (topicId, kind) => fetch(`${base}/api/visits`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ topicId, kind })
    }).then((r) => r.json());

    const r1 = await post(12, "view");
    assert.equal(r1.counted, true);
    assert.equal(r1.view, 1);

    // 60s 防刷窗口内同 IP 重复上报同类型，不膨胀
    const dup = await post(12, "view");
    assert.equal(dup.counted, false);
    assert.equal(dup.deduped, true);
    assert.equal(dup.view, 1);

    // outbound（送出跳转给站长）独立计数，不受 view 去重键影响
    const out = await post(12, "outbound");
    assert.equal(out.outbound, 1);

    clock += 61_000;
    const afterWindow = await post(12, "view");
    assert.equal(afterWindow.counted, true);
    assert.equal(afterWindow.view, 2);

    const single = await fetch(`${base}/api/visits?topicId=12`).then((r) => r.json());
    assert.equal(single.view, 2);
    assert.equal(single.outbound, 1);
    assert.match(single.benefit.headline, /被看见 2 次/);

    assert.ok(existsSync(dataFile));
    const persistedRaw = JSON.parse(readFileSync(dataFile, "utf8"));
    assert.equal(persistedRaw.stations["12"].view, 2);

    // 重启服务后数据仍在
    await closeServer(server);
    server2 = createVisitCounterServer({ dataFile, dedupeMs: 60_000, nowFn: () => clock });
    const base2 = await listen(server2);
    const reloaded = await fetch(`${base2}/api/visits?topicId=12`).then((r) => r.json());
    assert.equal(reloaded.view, 2);
    assert.equal(reloaded.outbound, 1);
  } finally {
    if (server.listening) await closeServer(server);
    if (server2 && server2.listening) await closeServer(server2);
    rmSync(dir, { recursive: true, force: true });
  }
});

test("index.html 结构约束：开盲盒面板位于岛屿地图正上方（DOM 顺序先于 #line-map）", () => {
  const html = readFileSync(path.join(ROOT, "public/index.html"), "utf8");
  const bbIdx = html.indexOf('id="blindbox-panel"');
  const mapPanelIdx = html.indexOf('class="line-map-panel');
  const mapIdx = html.indexOf('id="line-map"');
  assert.ok(bbIdx > 0, "缺少 #blindbox-panel");
  assert.ok(mapPanelIdx > bbIdx, "盲盒面板必须放在公开作品群岛地图面板上方");
  assert.ok(mapIdx > bbIdx);
});
