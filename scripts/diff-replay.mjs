import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { computeDiff } from "./lib/diff.mjs";

const USAGE = "用法：node scripts/diff-replay.mjs <previous.json> <current.json> [<previousRelations.json> <currentRelations.json>]";

const STATION_LABELS = {
  baseline: "基线",
  added: "新增站",
  removed: "移除站",
  changed: "字段变化",
  "status-changed": "状态变化",
  downgraded: "降级",
  unknown: "巡检未知"
};

const RELATION_LABELS = {
  "relation-added": "关系新增",
  "relation-changed": "关系变化",
  "relation-removed": "关系移除"
};

async function readJson(filePath) {
  try {
    return JSON.parse(await readFile(filePath, "utf8"));
  } catch (error) {
    throw new Error(`无法读取 ${filePath}：${error.message}`);
  }
}

function embeddedRelations(snapshot) {
  const value = snapshot?.relations;
  if (!value) return null;
  if (Array.isArray(value)) return { entries: value };
  return value;
}

function changedKeys(before, after) {
  const keys = new Set([...Object.keys(before || {}), ...Object.keys(after || {})]);
  return [...keys].filter((key) => JSON.stringify(before?.[key]) !== JSON.stringify(after?.[key]));
}

export function renderDiffText(diff) {
  const lines = [];
  lines.push("SEE 快照差异回放");
  lines.push(`上一版生成时间：${diff.previousGeneratedAt || "无快照时间"}`);
  lines.push(`当前版生成时间：${diff.currentGeneratedAt || "无快照时间"}`);
  lines.push("");
  const summary = diff.summary;
  lines.push(
    `站点差异：基线 ${summary.baseline} · 新增 ${summary.added} · 字段变化 ${summary.changed} · 移除 ${summary.removed} · 状态变化 ${summary.statusChanged} · 巡检未知 ${summary.unknown}`
  );
  if (diff.relations) {
    const relation = diff.relations.summary;
    lines.push(`关系差异：新增 ${relation.added} · 变化 ${relation.changed} · 移除 ${relation.removed}`);
  }

  lines.push("");
  if (!diff.entries || diff.entries.length === 0) {
    lines.push("站点：无差异。");
  } else {
    lines.push("站点差异明细：");
    for (const entry of diff.entries) {
      const station = entry.after || entry.before || {};
      const label = STATION_LABELS[entry.type] || entry.type;
      const fields = Array.isArray(entry.fields) && entry.fields.length ? ` · 字段：${entry.fields.join("、")}` : "";
      const reason = entry.reason ? ` · 原因：${entry.reason}` : "";
      lines.push(`- [${label}] topicId ${entry.topicId} · ${station.title || `topic-${entry.topicId}`}${fields}${reason}`);
    }
  }

  if (diff.relations) {
    lines.push("");
    if (!diff.relations.entries || diff.relations.entries.length === 0) {
      lines.push("关系：无差异。");
    } else {
      lines.push("关系差异明细：");
      for (const entry of diff.relations.entries) {
        const label = RELATION_LABELS[entry.type] || entry.type;
        if (entry.type === "relation-changed") {
          const fields = changedKeys(entry.before, entry.after);
          lines.push(
            `- [${label}] ${entry.after.fromTopicId} → ${entry.after.toTopicId} · ${entry.after.kind || "未标注类型"} · 字段：${fields.join("、") || "无"}`
          );
          continue;
        }
        const relation = entry.relation;
        lines.push(`- [${label}] ${relation.fromTopicId} → ${relation.toTopicId} · ${relation.kind || "未标注类型"}`);
      }
    }
  }
  return lines.join("\n");
}

export async function main(argv = process.argv) {
  const args = argv.slice(2);
  if (args.length < 2 || args.length === 3 || args.length > 4) {
    console.error(USAGE);
    return 1;
  }
  let previousSnapshot;
  let currentSnapshot;
  try {
    previousSnapshot = await readJson(args[0]);
    currentSnapshot = await readJson(args[1]);
  } catch (error) {
    console.error(error.message);
    return 1;
  }

  let previousRelations = null;
  let currentRelations = null;
  if (args.length === 4) {
    try {
      previousRelations = await readJson(args[2]);
      currentRelations = await readJson(args[3]);
    } catch (error) {
      console.error(error.message);
      return 1;
    }
  } else {
    previousRelations = embeddedRelations(previousSnapshot);
    currentRelations = embeddedRelations(currentSnapshot);
  }

  const diff = computeDiff(previousSnapshot, currentSnapshot, { previousRelations, currentRelations });
  console.log(renderDiffText(diff));
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main()
    .then((code) => {
      process.exitCode = code;
    })
    .catch((error) => {
      console.error(`差异回放失败：${error.message}`);
      process.exitCode = 1;
    });
}