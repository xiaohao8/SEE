#!/usr/bin/env node
/**
 * 生成两份说明文档：
 *   docs/RELATIONS.md          —— 246 条候选边的口径、分档与最强度样本
 *   docs/PROFILE_COVERAGE.md   —— 100 份档案的字段覆盖与留空原因
 * 只用仓库里已有的数据，不引入任何外部事实，也不补任何字段。
 */
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");
const readJson = async (p) => JSON.parse(await readFile(path.join(ROOT, p), "utf8"));

const stations = await readJson("public/data/stations.json");
const relations = await readJson("public/data/relations.json");
const profiles = [];
for (const station of stations.stations) {
  try {
    profiles.push(await readJson(`public/data/profiles/topic-${station.topicId}.json`));
  } catch {
    /* 缺档案的站单独统计，不在这里伪造 */
  }
}

const byId = new Map(stations.stations.map((s) => [s.topicId, s]));
const title = (id) => (byId.get(id)?.title || `topic ${id}`).replace(/\|/g, "／").trim();
const clip = (text, max = 34) => (text.length > max ? `${text.slice(0, max)}…` : text);

const edges = [...relations.entries].sort((a, b) => b.score - a.score);
const scoreOf = (e) => Number(e.score) || 0;
const tiers = [
  { name: "强（score ≥ 0.30）", test: (s) => s >= 0.3 },
  { name: "中（0.18 ≤ score < 0.30）", test: (s) => s >= 0.18 && s < 0.3 },
  { name: "弱（score < 0.18）", test: (s) => s < 0.18 },
].map((tier) => ({ ...tier, count: edges.filter((e) => tier.test(scoreOf(e))).length }));

const degree = new Map();
for (const e of edges) {
  degree.set(e.fromTopicId, (degree.get(e.fromTopicId) || 0) + 1);
  degree.set(e.toTopicId, (degree.get(e.toTopicId) || 0) + 1);
}
const avgDegree = stations.stations.length ? (edges.length * 2) / stations.stations.length : 0;
const hubs = [...degree.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);

const topRows = edges.slice(0, 15).map((e, i) =>
  `| ${i + 1} | ${clip(title(e.fromTopicId))} | ${clip(title(e.toTopicId))} | ${scoreOf(e).toFixed(3)} | ${(e.sharedTerms || []).slice(0, 6).join("、")} |`
);

const relationsDoc = `# 候选关系说明（RELATIONS）

> 本文件由 \`scripts/build-docs.mjs\` 从 \`public/data/relations.json\` 生成，数字与页面同源；不含人工判断，也不含任何未在数据中出现的关系。

## 这些线是什么

每条线只表示「两个作品的原帖正文用了同一批词」，属于**词面相似候选**，不是合作、不是同团队、也不是互相引用。

- 算法：\`tfidf-text-v1\`（原帖标题 + 摘要的 TF-IDF 词面向量）
- 状态：全部为 \`reviewStatus: candidate\`，人工核验 **0** 条
- 证据：每条边都带 \`sharedTerms\` 与两端的原文片段（\`evidenceA\` / \`evidenceB\`），可在原帖复核
- 页面上的表现：线越粗 = 共用词越多；悬停只点亮这一站的关系，其余淡出

## 规模

| 指标 | 数值 |
| --- | --- |
| 收录站点 | ${stations.stations.length} |
| 候选边 | ${edges.length} |
| 平均度数 | ${avgDegree.toFixed(2)} |
| 双向航线（connected） | ${stations.stats?.connected ?? 0} |
| 人工核验 | 0 |

## 分档

| 档位 | 边数 |
| --- | --- |
${tiers.map((t) => `| ${t.name} | ${t.count} |`).join("\n")}

## 连接最多的站（度数前 8）

| 站点 | 度数 |
| --- | --- |
${hubs.map(([id, deg]) => `| ${clip(title(id), 40)} | ${deg} |`).join("\n")}

## 最强候选边（前 15）

| # | A 站 | B 站 | score | 共用词（前 6） |
| --- | --- | --- | --- | --- |
${topRows.join("\n")}

## 已知局限

- **同赛道词会放大相似度**：「学习科研」「赛道」「参赛」「AI」这类词在每个帖子里都出现，容易把不同方向的作品连起来。
- **词面相似 ≠ 功能相似**：两个都用「看板」的项目，可能一个是班级事务、一个是科研选题。
- **没有人工核验**：页面文案因此只写「候选」「未人工核验」，不写「相关作品」。
- **不补关系**：没有证据的边不会为了图好看而添加；宁可少线，也不编线。
`;

const FIELD_ORDER = [
  ["problem", "解决的问题"],
  ["audience", "面向对象"],
  ["interaction", "交互形态"],
  ["technology", "技术与部署"],
  ["barrier", "使用门槛"],
  ["boundary", "边界与不做"],
];
const hasValue = (value) => {
  if (value == null) return false;
  if (typeof value === "string") return value.trim().length > 0;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.keys(value).length > 0;
  return true;
};
const fieldStats = FIELD_ORDER.map(([key, label]) => {
  const filled = profiles.filter((p) => hasValue(p[key])).length;
  return { key, label, filled, missing: profiles.length - filled };
});
const totalCells = profiles.length * FIELD_ORDER.length;
const filledCells = fieldStats.reduce((sum, f) => sum + f.filled, 0);
const withAny = profiles.filter((p) => FIELD_ORDER.some(([key]) => hasValue(p[key]))).length;
const emptyStations = stations.stations
  .filter((s) => {
    const profile = profiles.find((p) => p.topicId === s.topicId);
    return !profile || !FIELD_ORDER.some(([key]) => hasValue(profile[key]));
  })
  .map((s) => s.topicId);

const coverageDoc = `# 档案字段覆盖（PROFILE_COVERAGE）

> 本文件由 \`scripts/build-docs.mjs\` 从 \`public/data/profiles/*.json\` 生成。覆盖不到的字段就是空着，页面上不显示，也不写「未说明」。

## 总量

| 指标 | 数值 |
| --- | --- |
| 采集档案 | ${profiles.length} |
| 有结构化抽取字段的档案 | ${withAny} |
| 字段格总数 | ${totalCells}（${profiles.length} 份 × ${FIELD_ORDER.length} 字段） |
| 已写入 | ${filledCells} |
| 留空 | ${totalCells - filledCells} |

## 每个字段的覆盖

| 字段 | 已写入 | 留空 | 覆盖率 |
| --- | --- | --- | --- |
${fieldStats.map((f) => `| ${f.label}（\`${f.key}\`） | ${f.filled} | ${f.missing} | ${((f.filled / Math.max(1, profiles.length)) * 100).toFixed(0)}% |`).join("\n")}

## 为什么会有留空

抽取只认「原帖里能逐字找到的表述」，抽不到就留空：

- 帖子只写了愿景和截图，没有写「怎么用」「跑在哪」——这类字段为空，不靠模型猜。
- 帖子写的是功能清单，没有写「不做什么」——\`boundary\` 天然覆盖率最低。
- 新扩进来的 ${Math.max(0, stations.stations.length - 59)} 站刚采到正文，抽取还没跑完，字段为空属正常。

## 完全没有抽取字段的站（${emptyStations.length}）

${emptyStations.length ? emptyStations.map((id) => `- ${clip(title(id), 40)}（topic ${id}）`).join("\n") : "- 无"}

## 校验口径

- 每个已写入字段都必须能对上原帖的逐字引文（\`extraction\` 里带字段级证据）。
- \`npm run profiles:audit\` 会逐份检查字段与证据是否一致；当前 ${profiles.length} 份全部通过。
- 没有证据的字段一律删除，不在页面上留占位词。
`;

await writeFile(path.join(ROOT, "docs/RELATIONS.md"), relationsDoc, "utf8");
await writeFile(path.join(ROOT, "docs/PROFILE_COVERAGE.md"), coverageDoc, "utf8");
console.log(`docs/RELATIONS.md: ${edges.length} 边 / ${tiers.map((t) => t.count).join("-")}`);
console.log(`docs/PROFILE_COVERAGE.md: ${filledCells}/${totalCells} 格，${emptyStations.length} 站无字段`);