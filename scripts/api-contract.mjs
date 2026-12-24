#!/usr/bin/env node
// SEE public/lib API 契约扫描：静态提取 export，生成 docs/LIB_API.md。
// 缺少 JSDoc 或参数无名的导出会让脚本以非 0 退出。
// 用法：node scripts/api-contract.mjs
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const LIB_DIR = path.join(ROOT, "public/lib");

function cleanDocLine(line) {
  return line.replace(/^\s*\*\s?/, "").trim();
}

function parseJSDoc(block) {
  if (!block) return { firstLine: "", returnText: "未标注", hasJSDoc: false };
  const body = block.replace(/^\/\*\*/, "").replace(/\*\/$/, "");
  const lines = body.split(/\r?\n/).map(cleanDocLine);
  const firstLine = lines.find((line) => line && !line.startsWith("@")) || "";
  const returnIndex = lines.findIndex((line) => /^@returns?\b/.test(line));
  let returnText = "";
  if (returnIndex >= 0) {
    const inline = lines[returnIndex].replace(/^@returns?\s*/, "").trim();
    const continuation = [];
    for (let index = returnIndex + 1; index < lines.length; index += 1) {
      if (lines[index].startsWith("@")) break;
      if (lines[index]) continuation.push(lines[index]);
    }
    returnText = [inline, ...continuation].filter(Boolean).join(" ").replace(/\s+/g, " ").trim();
  }
  return { firstLine, returnText: returnText || "未标注", hasJSDoc: true };
}

function findJSDoc(source, exportIndex) {
  const end = source.lastIndexOf("*/", exportIndex);
  if (end < 0) return null;
  const gap = source.slice(end + 2, exportIndex);
  if (!/^\s*$/.test(gap)) return null;
  if ((gap.match(/\n/g) || []).length > 1) return null;
  const start = source.lastIndexOf("/**", end);
  if (start < 0) return null;
  return source.slice(start, end + 2);
}

function extractParentheses(source, openIndex) {
  let depth = 0;
  let quote = null;
  for (let index = openIndex; index < source.length; index += 1) {
    const ch = source[index];
    if (quote) {
      if (ch === "\\") index += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "(") depth += 1;
    if (ch === ")") {
      depth -= 1;
      if (depth === 0) return source.slice(openIndex + 1, index);
    }
  }
  return "";
}

function splitTopLevel(text, separator = ",") {
  const parts = [];
  let depth = 0;
  let quote = null;
  let start = 0;
  for (let index = 0; index < text.length; index += 1) {
    const ch = text[index];
    if (quote) {
      if (ch === "\\") index += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "(" || ch === "[" || ch === "{") depth += 1;
    else if (ch === ")" || ch === "]" || ch === "}") depth -= 1;
    else if (ch === separator && depth === 0) {
      parts.push(text.slice(start, index));
      start = index + 1;
    }
  }
  parts.push(text.slice(start));
  return parts.map((part) => part.trim()).filter(Boolean);
}

function findTopLevelChar(text, target) {
  let depth = 0;
  let quote = null;
  for (let index = 0; index < text.length; index += 1) {
    const ch = text[index];
    if (quote) {
      if (ch === "\\") index += 1;
      else if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") {
      quote = ch;
      continue;
    }
    if (ch === "(" || ch === "[" || ch === "{") depth += 1;
    else if (ch === ")" || ch === "]" || ch === "}") depth -= 1;
    else if (ch === target && depth === 0) return index;
  }
  return -1;
}

function describeParameter(segment) {
  const cleaned = segment.replace(/\/\*[\s\S]*?\*\//g, "").trim();
  if (!cleaned) return { text: "", name: "" };
  let pattern = cleaned.replace(/^\.\.\./, "").trim();
  const equalIndex = findTopLevelChar(pattern, "=");
  if (equalIndex >= 0) pattern = pattern.slice(0, equalIndex).trim();

  if (pattern.startsWith("{") && pattern.endsWith("}")) {
    const inner = pattern.slice(1, -1).trim();
    const props = splitTopLevel(inner)
      .map((part) => {
        const partEqual = findTopLevelChar(part, "=");
        const head = partEqual >= 0 ? part.slice(0, partEqual).trim() : part.trim();
        return head.replace(/^\.\.\./, "").trim();
      })
      .filter(Boolean);
    return { text: props.length ? `{${props.join(", ")}}` : "{}", name: props.join(", ") };
  }
  if (pattern.startsWith("[") && pattern.endsWith("]")) {
    const inner = pattern.slice(1, -1).trim();
    return { text: `[${inner}]`, name: inner };
  }
  const identifier = pattern.match(/^[A-Za-z_$][\w$]*/)?.[0] || "";
  return { text: identifier || pattern, name: identifier };
}

function constantType(source, matchIndex) {
  const equalIndex = source.indexOf("=", matchIndex);
  const rest = source.slice(equalIndex + 1).trimStart();
  if (rest.startsWith('"') || rest.startsWith("'") || rest.startsWith("`")) return "string";
  if (/^-?\d/.test(rest)) return "number";
  if (rest.startsWith("true") || rest.startsWith("false")) return "boolean";
  if (rest.startsWith("Object.freeze") || rest.startsWith("{") || rest.startsWith("[")) return "object";
  return "unknown";
}

/** 扫描单文件源码，返回该文件全部导出契约。 */
export function scanSource(source, moduleName) {
  const declarations = [];
  const functionPattern = /^export\s+(?:async\s+)?function\s+([A-Za-z_$][\w$]*)\s*\(/gm;
  const constPattern = /^export\s+(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/gm;
  for (const match of source.matchAll(functionPattern)) {
    declarations.push({
      name: match[1],
      kind: "function",
      index: match.index,
      paramsText: extractParentheses(source, match.index + match[0].length - 1)
    });
  }
  for (const match of source.matchAll(constPattern)) {
    declarations.push({
      name: match[1],
      kind: "constant",
      index: match.index,
      valueType: constantType(source, match.index)
    });
  }
  declarations.sort((a, b) => a.index - b.index);

  return declarations.map((declaration) => {
    const doc = parseJSDoc(findJSDoc(source, declaration.index));
    const params = declaration.kind === "function"
      ? splitTopLevel(declaration.paramsText).map((segment, index) => ({
          ...describeParameter(segment),
          position: index + 1
        }))
      : [];
    const unnamed = params.filter((param) => !param.name);
    const issues = [];
    if (!doc.hasJSDoc) issues.push("缺少 JSDoc");
    unnamed.forEach((param) => issues.push(`参数 ${param.position} 无名（${param.text || "空模式"}）`));
    return {
      module: moduleName,
      name: declaration.name,
      kind: declaration.kind,
      params: params.map((param) => param.text).filter(Boolean).join(", ") || "—",
      returns: declaration.kind === "constant" ? `常量（${declaration.valueType}）` : doc.returnText,
      jsdocFirstLine: doc.firstLine || "（缺失）",
      hasJSDoc: doc.hasJSDoc,
      unnamedParamCount: unnamed.length,
      issues
    };
  });
}

function cell(value) {
  return String(value ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ").trim();
}

function truncate(value, max = 90) {
  const text = String(value ?? "");
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function renderMarkdown(report) {
  const lines = [];
  lines.push("# SEE public/lib API 契约");
  lines.push("");
  lines.push(`- 生成时间：${report.generatedAt}`);
  lines.push(`- 扫描范围：public/lib/*.js（${report.moduleCount} 个模块，${report.exportCount} 个导出）`);
  lines.push("- 检查规则：每个导出必须有紧邻的 JSDoc；函数参数必须具名。缺少即判定不通过。");
  lines.push("");
  lines.push("## 汇总");
  lines.push("");
  lines.push("| 指标 | 数值 |");
  lines.push("| --- | ---: |");
  lines.push(`| 模块数 | ${report.moduleCount} |`);
  lines.push(`| 导出总数 | ${report.exportCount} |`);
  lines.push(`| 函数 | ${report.functionCount} |`);
  lines.push(`| 常量 | ${report.constantCount} |`);
  lines.push(`| JSDoc 缺失 | ${report.jsdocMissing} |`);
  lines.push(`| 参数无名 | ${report.unnamedParamCount} |`);
  lines.push(`| 判定 | ${report.ok ? "通过" : "不通过"} |`);
  lines.push("");
  lines.push("## API 契约表");
  lines.push("");
  lines.push("| 模块 | 导出名 | 参数 | 返回 | JSDoc 首行 |");
  lines.push("| --- | --- | --- | --- | --- |");
  for (const row of report.rows) {
    const cells = [
      cell(row.module),
      cell(row.name),
      cell(row.params),
      cell(truncate(row.returns)),
      cell(row.jsdocFirstLine)
    ];
    lines.push(`| ${cells.join(" | ")} |`);
  }
  lines.push("");
  lines.push("## 契约缺口");
  lines.push("");
  if (!report.issues.length) {
    lines.push("无：所有导出均有 JSDoc，函数参数均具名。");
  } else {
    for (const issue of report.issues) {
      lines.push(`- ${issue.module} · ${issue.exportName}：${issue.message}`);
    }
  }
  lines.push("");
  lines.push("## 扫描说明");
  lines.push("");
  lines.push("- 仅静态扫描 `public/lib/*.js` 的 `export function` 与 `export const/let/var`，不执行模块代码。");
  lines.push("- `参数` 取函数签名中的参数名；对象解构参数会列出属性名，空解构视为无名参数。");
  lines.push("- `返回` 取 JSDoc 的 `@returns` 文本；未标注时显示「未标注」，不单独作为失败项。");
  lines.push("- 复跑命令：`node scripts/api-contract.mjs`。");
  lines.push("");
  return lines.join("\n");
}

/** 扫描 lib 目录并返回契约报告。 */
export async function collectContract({ rootDir = ROOT } = {}) {
  const libDir = path.join(rootDir, "public/lib");
  const files = (await readdir(libDir)).filter((file) => file.endsWith(".js")).sort();
  const rows = [];
  for (const file of files) {
    const source = await readFile(path.join(libDir, file), "utf8");
    rows.push(...scanSource(source, file));
  }
  const issues = [];
  for (const row of rows) {
    for (const message of row.issues) {
      issues.push({ module: row.module, exportName: row.name, message });
    }
  }
  return {
    generatedAt: new Date().toISOString(),
    moduleCount: files.length,
    exportCount: rows.length,
    functionCount: rows.filter((row) => row.kind === "function").length,
    constantCount: rows.filter((row) => row.kind === "constant").length,
    jsdocMissing: rows.filter((row) => !row.hasJSDoc).length,
    unnamedParamCount: rows.reduce((sum, row) => sum + row.unnamedParamCount, 0),
    issueCount: issues.length,
    ok: issues.length === 0,
    rows,
    issues
  };
}

export async function main({ rootDir = ROOT } = {}) {
  const report = await collectContract({ rootDir });
  const markdown = renderMarkdown(report);
  await mkdir(path.join(rootDir, "docs"), { recursive: true });
  await writeFile(path.join(rootDir, "docs/LIB_API.md"), markdown, "utf8");

  console.log("API 契约扫描完成：docs/LIB_API.md");
  console.log(
    `模块 ${report.moduleCount} | 导出 ${report.exportCount} | 函数 ${report.functionCount} | ` +
      `常量 ${report.constantCount} | JSDoc 缺失 ${report.jsdocMissing} | 参数无名 ${report.unnamedParamCount} ` +
      `| 判定 ${report.ok ? "通过" : "不通过"}`
  );
  if (!report.ok) {
    console.error(`契约检查未通过（${report.issueCount} 项）：`);
    for (const issue of report.issues) console.error(`- ${issue.module} · ${issue.exportName}：${issue.message}`);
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
      console.error(`API 契约扫描失败：${error.message}`);
      process.exitCode = 1;
    });
}