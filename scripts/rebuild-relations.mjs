#!/usr/bin/env node
/**
 * 只重建 relations.json（离线，不抓网络）。
 * 依据：public/data/stations.json 里的 similarity.relatedTopicIds + 原帖文本。
 * 用途：改了关系算法（比如筛掉论坛固定用语）之后，不必重跑整条采集管线。
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { buildRelationEvidence } from "./lib/relations.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");
const snapshot = JSON.parse(await readFile(path.join(ROOT, "public/data/stations.json"), "utf8"));
const previous = JSON.parse(await readFile(path.join(ROOT, "public/data/relations.json"), "utf8"));

/* 证据词取自原帖正文（public/data/profiles/*.json 里的 content.text），
   不再用标题+摘要里的模板句——那里面全是「个人介绍 / 学校 / 专业」。 */
const bodyTexts = new Map();
for (const station of snapshot.stations) {
  try {
    const profile = JSON.parse(await readFile(path.join(ROOT, `public/data/profiles/topic-${station.topicId}.json`), "utf8"));
    const text = profile?.content?.text;
    if (typeof text === "string" && text.trim()) bodyTexts.set(station.topicId, text);
  } catch {
    /* 没有档案的站不参与证据词抽取，也不伪造 */
  }
}

const relations = buildRelationEvidence(snapshot, { computedAt: snapshot.generatedAt, bodyTexts });

const before = previous.entries.length;
const after = relations.entries.length;
const explainable = relations.entries.filter((entry) => (entry.sharedTerms?.length ?? 0) > 0).length;

await writeFile(path.join(ROOT, "public/data/relations.json"), `${JSON.stringify(relations, null, 2)}\n`, "utf8");

console.log(`relations: ${before} → ${after} 条候选边`);
console.log(`能说出共同实词的边：${explainable}（其余按弱候选处理，画细线）`);
console.log(`平均每条边证据词：${(relations.entries.reduce((sum, e) => sum + (e.sharedTerms?.length ?? 0), 0) / Math.max(1, after)).toFixed(2)}`);
if (before !== after) {
  console.warn("注意：边数发生变化，需要同步 validate 与测试里的预期值");
  process.exitCode = 1;
}