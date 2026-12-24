import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { EXTRACTED_FIELD_KEYS } from "./collect-profiles.mjs";

/**
 * 生成 docs/PROFILE_GAPS.md：每站四个字段写了没写、置信度多少、抽不到的为什么抽不到。
 *
 * 「抽不到」的原因不是脚本猜的，是抽取时的记录（原帖已被删除、纯更新日志、模板草稿、
 * 原文没有面向对象/没有技术名词等）。改口径就改这里，重跑一次文档即同步。
 *
 * 用法：node scripts/profile-gaps.mjs
 */

const LABELS = {
  problem: "解决的问题",
  audience: "面向对象",
  interaction: "交互形态",
  technology: "技术与部署",
  barrier: "使用门槛",
  boundary: "功能边界"
};

const CONFIDENCE_LABELS = { strong: "强", medium: "中", weak: "弱" };

// 抽不到的格子：原因来自逐站抽取时的核对记录，不是事后补的推测。
const MISSING_REASONS = {
  "617103:problem": "首帖是 v1.4.0 版本更新日志（「这次更新了什么」），通篇列更新点，没有陈述要解决的场景问题",
  "617103:audience": "未写明面向谁，只描述了「拉同桌一起进来」的使用方式",
  "617082:technology": "只说是「网页求职手账」，正文没有出现框架 / 模型 / 硬件 / 部署方式名词",
  "617056:audience": "英文短帖，只写了作者自己生物测验前反复重读同一章的经历，没有写给谁用",
  "617056:interaction": "没有描述用户实际操作路径，只描述了作者的复习困境",
  "617056:technology": "没有出现框架 / 模型 / 硬件 / 部署方式名词（TRAE 只出现在 session id 串里，不算技术描述）",
  "617052:audience": "未写面向对象；只有作者「数字经济专业学生」的身份与身边同学侧写，作者身份按规则不收录",
  "617052:technology": "正文没有出现任何框架、模型、硬件或部署方式名词",
  "617040:problem": "只罗列录入菜品、推荐菜品、转盘随机吃、拍照功能，没有陈述具体场景痛点",
  "617038:problem": "官方模板草稿（含「【你来填】」占位），只有「想送朋友一个能点开的圣诞礼物」的灵感说明，没有具体问题陈述",
  "617017:technology": "只称「森林绘本风 3D 校园生活陪伴 App」，没有写明框架 / 模型 / 硬件 / 部署方式",
  "617010:audience": "未写明确使用者或受益者，只提到期待在赛场交流；作者团队身份不算面向对象",
  "616996:problem": "原帖已被作者删除（正文只剩「话题已被作者删除」）",
  "616996:audience": "原帖已被作者删除（正文只剩「话题已被作者删除」）",
  "616996:interaction": "原帖已被作者删除（正文只剩「话题已被作者删除」）",
  "616996:technology": "原帖已被作者删除（正文只剩「话题已被作者删除」）"
};

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function readJson(filePath) {
  return JSON.parse(await readFile(filePath, "utf8"));
}

const cell = (value) => String(value ?? "").replace(/\|/g, "\\|");

export async function buildGaps({ rootDir = ROOT } = {}) {
  const snapshot = await readJson(path.join(rootDir, "public/data/stations.json"));
  const stations = [...snapshot.stations].sort((a, b) => a.seq - b.seq);
  const rows = [];
  const counts = Object.fromEntries(EXTRACTED_FIELD_KEYS.map((key) => [key, { strong: 0, medium: 0, weak: 0, missing: 0 }]));
  const missing = [];

  for (const station of stations) {
    let profile = null;
    try {
      profile = await readJson(path.join(rootDir, "public/data/profiles", `topic-${station.topicId}.json`));
    } catch { /* 缺文件按全部缺失记 */ }
    const cells = {};
    for (const key of EXTRACTED_FIELD_KEYS) {
      const value = typeof profile?.[key] === "string" ? profile[key].trim() : "";
      const confidence = profile?.extraction?.[key]?.confidence;
      if (value && confidence) {
        cells[key] = CONFIDENCE_LABELS[confidence] || confidence;
        counts[key][confidence] = (counts[key][confidence] || 0) + 1;
      } else {
        cells[key] = "—";
        counts[key].missing += 1;
        missing.push({ topicId: station.topicId, seq: station.seq, title: station.title, key, reason: MISSING_REASONS[`${station.topicId}:${key}`] || (key === "barrier" ? "原帖没有可直接引用的「使用门槛」陈述，未做推断" : key === "boundary" ? "原帖没有可直接引用的「功能边界」陈述，未做推断" : "原帖没有可直接引用的陈述") });
      }
    }
    rows.push({ station, cells });
  }

  const written = EXTRACTED_FIELD_KEYS.reduce((sum, key) => sum + counts[key].strong + counts[key].medium + counts[key].weak, 0);
  const total = stations.length * EXTRACTED_FIELD_KEYS.length;
  return { rows, counts, missing, written, total, stations: stations.length };
}

export function renderMarkdown(report) {
  const lines = [];
  lines.push("# 档案字段缺口表（PROFILE_GAPS）");
  lines.push("");
  lines.push(`> 由 \`node scripts/profile-gaps.mjs\` 从 \`public/data/profiles/*.json\` 生成，不要手改。共 ${report.stations} 站 × ${EXTRACTED_FIELD_KEYS.length} 字段 = ${report.total} 格，**写入 ${report.written} 格，留空 ${report.total - report.written} 格**。`);
  lines.push("> 留空的格子不是失败：原帖没写就不写，档案里不会出现「未说明」占位。强的判定、引文出处见各档案的 `extraction` 字段。");
  lines.push("");
  lines.push("## 字段覆盖");
  lines.push("");
  lines.push("| 字段 | 强 | 中 | 弱 | 留空 | 写入合计 |");
  lines.push("| --- | ---: | ---: | ---: | ---: | ---: |");
  for (const key of EXTRACTED_FIELD_KEYS) {
    const row = report.counts[key];
    const sum = row.strong + row.medium + row.weak;
    lines.push(`| ${LABELS[key]} | ${row.strong} | ${row.medium} | ${row.weak} | ${row.missing} | ${sum} |`);
  }
  lines.push("");
  lines.push("## 逐站字段（强 / 中 / 弱，「—」= 原帖无依据，未写入）");
  lines.push("");
  lines.push("| NO. | topicId | 作品 | 解决的问题 | 面向对象 | 交互形态 | 技术与部署 | 使用门槛 | 功能边界 |");
  lines.push("| ---: | --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const { station, cells } of report.rows) {
    lines.push(`| ${station.seq} | ${station.topicId} | ${cell(station.title)} | ${cells.problem} | ${cells.audience} | ${cells.interaction} | ${cells.technology} | ${cells.barrier} | ${cells.boundary} |`);
  }
  lines.push("");
  lines.push(`## 留空的 ${report.missing.length} 格及原因`);
  lines.push("");
  if (report.missing.length === 0) {
    lines.push("无。");
  } else {
    lines.push("| topicId | 作品 | 字段 | 为什么留空 |");
    lines.push("| --- | --- | --- | --- |");
    for (const row of report.missing) {
      lines.push(`| ${row.topicId} | ${cell(row.title)} | ${LABELS[row.key]} | ${cell(row.reason)} |`);
    }
  }
  lines.push("");
  lines.push("## 复核方式");
  lines.push("");
  lines.push("1. `npm run profiles:audit` —— 逐条回查每个字段的 `extraction.evidence` 是否在首帖正文里逐字出现，并拦截占位词；任一不合规退出码 1。");
  lines.push("2. 点开 `public/data/profiles/topic-<id>.json` 的 `extraction`，能看到该字段的置信度与原文片段。");
  lines.push("3. 想推回原帖：`sourceUrl` 就是首帖地址；`content.text` 是抓取时的首帖纯文本。");
  lines.push("");
  return lines.join("\n");
}

export async function main({ rootDir = ROOT } = {}) {
  const report = await buildGaps({ rootDir });
  const markdown = renderMarkdown(report);
  await writeFile(path.join(rootDir, "docs/PROFILE_GAPS.md"), markdown, "utf8");
  console.log(`已生成 docs/PROFILE_GAPS.md：写入 ${report.written}/${report.total} 格，留空 ${report.missing.length} 格`);
  return report;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}