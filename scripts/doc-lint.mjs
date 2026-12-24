#!/usr/bin/env node
// SEE 文档静态检查：扫描 docs/*.md 与根 README，检查占位词、唯一 H1 与表格列数。
// 用法：node scripts/doc-lint.mjs
import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// 占位词清单；英文词用单词边界，避免命中普通单词片段。
const PLACEHOLDER_PATTERNS = Object.freeze([
  { label: "未说明", pattern: /未说明/ },
  { label: "待补充", pattern: /待补充/ },
  { label: "待完善", pattern: /待完善/ },
  { label: "待填写", pattern: /待填写/ },
  { label: "TODO", pattern: /\bTODO\b/i },
  { label: "TBD", pattern: /\bTBD\b/i },
  { label: "FIXME", pattern: /\bFIXME\b/i },
  { label: "Lorem", pattern: /\bLorem\b/i }
]);

// 提交面文档必须零违规；历史证据文档（UI_REVIEW、JUDGE2 之类）只作为警告，
// 否则改一版界面就会让整套历史记录把检查刷成红的，噪音盖住真问题。
const STRICT_FILES = Object.freeze([
  /^docs\/SUBMISSION.*\.md$/,
  /^docs\/ONE_PAGER\.md$/,
  /^docs\/JUDGE_QA\.md$/,
  /^docs\/PITCH_60S\.md$/,
  /^docs\/DEPLOY_VERIFY\.md$/,
  /^README\.md?$/
]);

function isStrictFile(relativePath) {
  return STRICT_FILES.some((pattern) => pattern.test(relativePath));
}

function splitLines(content) {
  if (!content) return [];
  const lines = content.split(/\r?\n/);
  if (lines[lines.length - 1] === "") lines.pop();
  return lines;
}

function fencedFlags(lines) {
  const flags = new Array(lines.length).fill(false);
  let fence = null;
  lines.forEach((line, index) => {
    const match = line.match(/^\s*(`{3,}|~{3,})/);
    if (fence) {
      flags[index] = true;
      if (match && match[1][0] === fence) fence = null;
      return;
    }
    if (match) {
      fence = match[1][0];
      flags[index] = true;
    }
  });
  return flags;
}

function isTableRow(line) {
  const text = line.trim();
  return text.startsWith("|") && text.endsWith("|") && text.length >= 2;
}

function isTableSeparator(line) {
  return /^\|(?:\s*:?-{3,}:?\s*\|)+$/.test(line.trim());
}

function tableColumnCount(line) {
  const text = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  if (!text) return 1;
  return text.split(/(?<!\\)\|/).length;
}

function tableIssues(lines, fenced) {
  const issues = [];
  for (let index = 0; index < lines.length - 1; index += 1) {
    if (fenced[index] || !isTableRow(lines[index]) || !isTableSeparator(lines[index + 1])) continue;
    const headerColumns = tableColumnCount(lines[index]);
    let row = index + 1;
    while (row < lines.length && !fenced[row] && isTableRow(lines[row])) {
      const columns = tableColumnCount(lines[row]);
      if (columns !== headerColumns) {
        issues.push({
          line: row + 1,
          message: `表格列数为 ${columns}，与表头 ${headerColumns} 列不一致`
        });
      }
      row += 1;
    }
    index = row - 1;
  }
  return issues;
}

function h1Issues(lines, fenced) {
  const h1Lines = [];
  lines.forEach((line, index) => {
    if (!fenced[index] && /^\s{0,3}#\s+\S/.test(line)) h1Lines.push(index + 1);
  });
  if (h1Lines.length === 0) {
    return [{ line: 1, message: "缺少 H1（每份文档必须恰有 1 个一级标题）" }];
  }
  if (h1Lines.length > 1) {
    return h1Lines.slice(1).map((line) => ({ line, message: "重复 H1（每份文档必须恰有 1 个一级标题）" }));
  }
  return [];
}

/** 检查单份文档内容。 */
export function lintDocument(content, file) {
  const lines = splitLines(content);
  const fenced = fencedFlags(lines);
  const issues = [];

  lines.forEach((line, index) => {
    for (const { label, pattern } of PLACEHOLDER_PATTERNS) {
      if (pattern.test(line)) issues.push({ file, line: index + 1, message: `占位词「${label}」` });
    }
  });
  for (const issue of h1Issues(lines, fenced)) issues.push({ file, ...issue });
  for (const issue of tableIssues(lines, fenced)) issues.push({ file, ...issue });

  return { file, lineCount: lines.length, issues };
}

async function listDocuments(rootDir) {
  const documents = [];
  const docsDir = path.join(rootDir, "docs");
  if (existsSync(docsDir)) {
    const names = (await readdir(docsDir)).filter((name) => name.endsWith(".md")).sort();
    for (const name of names) documents.push(`docs/${name}`);
  }
  for (const name of ["README.md", "README"]) {
    const candidate = path.join(rootDir, name);
    if (existsSync(candidate)) {
      documents.push(name);
      break;
    }
  }
  return documents;
}

/** 扫描目录下全部文档并汇总。 */
export async function scanDocuments({ rootDir = ROOT } = {}) {
  const files = await listDocuments(rootDir);
  const docs = [];
  const issues = [];
  for (const relativePath of files) {
    const content = await readFile(path.join(rootDir, relativePath), "utf8");
    const result = lintDocument(content, relativePath);
    const strict = isStrictFile(relativePath);
    docs.push({ file: relativePath, lineCount: result.lineCount, strict });
    issues.push(...result.issues.map((issue) => ({ ...issue, strict })));
  }
  const strictIssues = issues.filter((issue) => issue.strict);
  return {
    documentCount: docs.length,
    totalLines: docs.reduce((sum, doc) => sum + doc.lineCount, 0),
    issueCount: issues.length,
    strictIssueCount: strictIssues.length,
    warningCount: issues.length - strictIssues.length,
    ok: strictIssues.length === 0,
    docs,
    issues
  };
}

export async function main({ rootDir = ROOT } = {}) {
  const report = await scanDocuments({ rootDir });
  if (report.ok) {
    console.log(`文档检查通过：${report.documentCount} 个文档，${report.totalLines} 行；历史文档警告 ${report.warningCount} 条`);
    return report;
  }
  console.error(`文档检查未通过：${report.documentCount} 个文档，${report.totalLines} 行，强制档问题 ${report.strictIssueCount} 个（另有历史文档警告 ${report.warningCount} 条）`);
  for (const issue of report.issues.filter((item) => item.strict)) {
    console.error(`- ${issue.file}:${issue.line} ${issue.message}`);
  }
  return report;
}

const isCli = process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1]);
if (isCli) {
  main()
    .then((report) => {
      process.exitCode = report.ok ? 0 : 1;
    })
    .catch((error) => {
      console.error(`文档检查失败：${error.message}`);
      process.exitCode = 1;
    });
}