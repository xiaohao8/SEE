import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { isSafeHttpUrl, topicIdFromUrl } from "../scripts/lib/url.mjs";
import { validateSnapshot } from "../scripts/validate.mjs";

async function loadJson(relativePath) {
  return JSON.parse(await readFile(new URL("../" + relativePath, import.meta.url), "utf8"));
}

test("正式快照：100 站来源、状态和巡检记录可复核", async () => {
  const snapshot = await loadJson("public/data/stations.json");
  const validation = validateSnapshot(snapshot, { siteUrl: "" });
  assert.equal(validation.ok, true, validation.errors.join("\n"));
  assert.equal(snapshot.stations.length, 100);
  assert.deepEqual(snapshot.stats, { total: 100, indexed: 100, connected: 0, linkOk: 100, linkBad: 0 });
  assert.equal(snapshot.stations.filter((station) => station.status === "indexed").length, 100);
  assert.equal(snapshot.stations.filter((station) => station.status === "connected").length, 0);
  assert.equal(snapshot.stations.filter((station) => station.check?.state === "ok").length, 100);
  assert.equal(snapshot.stations.filter((station) => station.lastCheckedAt).length, 100);
  const ids = new Set(snapshot.stations.map((station) => station.topicId));
  for (const station of snapshot.stations) {
    assert.equal(isSafeHttpUrl(station.url), true);
    assert.equal(topicIdFromUrl(station.url), station.topicId);
    for (const relatedId of station.similarity.relatedTopicIds) {
      assert.equal(ids.has(relatedId), true);
      assert.notEqual(relatedId, station.topicId);
    }
  }
});

test("正式快照、离线快照和差异报告版本一致", async () => {
  const snapshot = await loadJson("public/data/stations.json");
  const diff = await loadJson("public/data/diff.json");
  const inlineText = await readFile(new URL("../public/data/stations-inline.js", import.meta.url), "utf8");
  const inlineMatch = inlineText.match(/window\.SEE_INLINE_SNAPSHOT = (\{[\s\S]*\});/);
  assert.ok(inlineMatch);
  const inline = JSON.parse(inlineMatch[1]);
  assert.equal(inline.generatedAt, snapshot.generatedAt);
  assert.deepEqual(inline.stations.map((station) => station.topicId), snapshot.stations.map((station) => station.topicId));
  assert.equal(diff.currentGeneratedAt, snapshot.generatedAt);
  assert.equal(diff.entries.every((entry) => entry.topicId > 0), true);
});

test("双向证据为空时不会伪造 connected", async () => {
  const snapshot = await loadJson("public/data/stations.json");
  const connected = await loadJson("data/connected.json");
  const config = await loadJson("config/site.json");
  const siteUrl = String(config.siteUrl || "").trim();
  assert.deepEqual(connected.entries, []);
  if (siteUrl) assert.match(siteUrl, /^https:\/\/[^/]+\/$/);
  assert.equal(snapshot.stats.connected, 0);
  assert.equal(snapshot.stations.every((station) => station.status === "indexed" && station.connection === null), true);
});
