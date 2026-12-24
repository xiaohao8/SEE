import { spawn } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { mkdtempSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_URL = "http://127.0.0.1:8140/index.html";
const DEFAULT_EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const PORT = 8140;
const SETTLE_MS = 2000;
const LIMITS = { lcp: 2500, cls: 0.1, resources: 30, js: 1200 };
const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2"
};

function parseArgs(argv) {
  const args = { url: DEFAULT_URL, edge: DEFAULT_EDGE, settle: SETTLE_MS };
  for (let index = 0; index < argv.length; index += 1) {
    const value = argv[index];
    if (value === "--url" && argv[index + 1]) args.url = argv[++index];
    else if (value === "--edge" && argv[index + 1]) args.edge = argv[++index];
    else if (value === "--settle" && argv[index + 1]) args.settle = Number(argv[++index]);
  }
  return args;
}

async function isReachable(url) {
  try {
    const response = await fetch(url, { method: "HEAD" });
    return response.ok;
  } catch {
    return false;
  }
}

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((request, response) => {
      const pathname = decodeURIComponent(new URL(request.url, "http://127.0.0.1").pathname);
      const relative = pathname === "/" ? "index.html" : pathname.replace(/^\/+/, "");
      const filePath = path.resolve(rootDir, relative);
      if (!filePath.startsWith(path.resolve(rootDir))) {
        response.writeHead(403);
        response.end("forbidden");
        return;
      }
      const stream = createReadStream(filePath);
      stream.on("error", () => {
        response.writeHead(404);
        response.end("not found");
      });
      response.writeHead(200, { "Content-Type": MIME[path.extname(filePath).toLowerCase()] || "application/octet-stream" });
      stream.pipe(response);
    });
    server.on("error", reject);
    server.listen(PORT, "127.0.0.1", () => resolve(server));
  });
}

const OBSERVER_SCRIPT = `
(() => {
  window.__seePerf = { lcp: 0, cls: 0 };
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        window.__seePerf.lcp = Math.max(window.__seePerf.lcp, entry.startTime);
      }
    }).observe({ type: "largest-contentful-paint", buffered: true });
  } catch {}
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) window.__seePerf.cls += entry.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  } catch {}
})();
`;

async function waitForTarget(port, url, timeout = 25000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const target = list.find((item) => item.type === "page" && item.url.includes(url.replace(/^https?:\/\//, "").split("/")[0]));
      if (target) return target;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  throw new Error("Edge 调试目标启动超时");
}

async function measure(options) {
  const edge = options.edge;
  if (!existsSync(edge)) throw new Error(`Edge 不存在：${edge}`);
  const profile = mkdtempSync(path.join(process.env.TEMP || ".", "see-perf-"));
  const debugPort = 9500 + Math.floor(Math.random() * 200);
  const child = spawn(edge, [
    `--remote-debugging-port=${debugPort}`,
    `--user-data-dir=${profile}`,
    "--headless=new",
    "--disable-gpu",
    "--disable-sync",
    "--disable-extensions",
    "--no-first-run",
    "--no-default-browser-check",
    "--window-size=1440,900",
    options.url
  ], { stdio: "ignore" });

  let ws;
  try {
    const target = await waitForTarget(debugPort, options.url);
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    let seq = 0;
    const pending = new Map();
    const events = new Map();
    ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.method && events.has(message.method)) {
        for (const resolver of events.get(message.method)) resolver(message.params);
        events.delete(message.method);
      }
      if (message.id && pending.has(message.id)) {
        const entry = pending.get(message.id);
        pending.delete(message.id);
        if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
        else entry.resolve(message.result);
      }
    };
    const send = (method, params = {}) => new Promise((resolve, reject) => {
      const id = ++seq;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
    const once = (method) => new Promise((resolve) => {
      if (!events.has(method)) events.set(method, []);
      events.get(method).push(resolve);
    });
    const evaluate = async (expression) => {
      const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
      if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text);
      return result.result.value;
    };

    await send("Page.enable");
    await send("Runtime.enable");
    await send("Performance.enable");
    await send("Page.addScriptToEvaluateOnNewDocument", { source: OBSERVER_SCRIPT });
    const loaded = once("Page.loadEventFired");
    await send("Page.navigate", { url: options.url });
    await Promise.race([loaded, new Promise((_, reject) => setTimeout(() => reject(new Error("页面加载超时")), 20000))]);
    await new Promise((resolve) => setTimeout(resolve, Number(options.settle) || SETTLE_MS));

    const pageMetrics = await evaluate(`(() => {
      const navigation = performance.getEntriesByType("navigation")[0];
      const resources = performance.getEntriesByType("resource");
      const lcpEntries = performance.getEntriesByType("largest-contentful-paint");
      const observed = window.__seePerf || { lcp: 0, cls: 0 };
      const lcp = Math.max(observed.lcp || 0, ...lcpEntries.map((entry) => entry.startTime), 0);
      return {
        lcp,
        cls: observed.cls || 0,
        domContentLoaded: navigation ? navigation.domContentLoadedEventEnd : 0,
        resourceCount: resources.length,
        resources: resources.map((entry) => entry.name)
      };
    })()`);
    const performance = await send("Performance.getMetrics");
    const metrics = Object.fromEntries(performance.metrics.map((metric) => [metric.name, metric.value]));
    const jsDuration = (metrics.ScriptDuration || 0) * 1000;
    return {
      ...pageMetrics,
      jsDuration,
      metrics: {
        ScriptDuration: metrics.ScriptDuration,
        LayoutDuration: metrics.LayoutDuration,
        TaskDuration: metrics.TaskDuration
      }
    };
  } finally {
    try { ws?.close(); } catch {}
    child.kill();
    await new Promise((resolve) => setTimeout(resolve, 400));
    try { rmSync(profile, { recursive: true, force: true }); } catch {}
  }
}

function judge(metrics) {
  const checks = [
    { key: "lcp", label: "LCP", value: metrics.lcp, threshold: "< 2500ms", pass: metrics.lcp < LIMITS.lcp },
    { key: "cls", label: "CLS", value: metrics.cls, threshold: "< 0.1", pass: metrics.cls < LIMITS.cls },
    { key: "resources", label: "资源数", value: metrics.resourceCount, threshold: "< 30", pass: metrics.resourceCount < LIMITS.resources },
    { key: "js", label: "首屏 JS 时长", value: metrics.jsDuration, threshold: "< 1200ms", pass: metrics.jsDuration < LIMITS.js }
  ];
  return { checks, ok: checks.every((check) => check.pass) };
}

function formatValue(check) {
  if (check.key === "resources") return String(check.value);
  if (check.key === "cls") return Number(check.value).toFixed(4);
  return `${Math.round(check.value)}ms`;
}

function renderPerfReport({ metrics, result, options }) {
  const lines = [];
  lines.push("# SEE 首屏性能测量");
  lines.push("");
  lines.push(`- 测量时间：${new Date().toISOString()}`);
  lines.push(`- 页面：${options.url}`);
  lines.push(`- 环境：Windows 11 · Microsoft Edge headless · 视口 1440×900 · settle ${options.settle}ms`);
  lines.push(`- 命令：node scripts/perf-budget.mjs`);
  lines.push("");
  lines.push("## 指标结果");
  lines.push("");
  lines.push("| 指标 | 实测 | 阈值 | 判定 |");
  lines.push("| --- | ---: | ---: | --- |");
  for (const check of result.checks) {
    lines.push(`| ${check.label} | ${formatValue(check)} | ${check.threshold} | ${check.pass ? "通过" : "超阈值"} |`);
  }
  lines.push(`| DOMContentLoaded | ${Math.round(metrics.domContentLoaded)}ms | 采集项 | — |`);
  lines.push("");
  lines.push(`**结论：${result.ok ? "通过" : "未通过"}**`);
  lines.push("");
  lines.push("## 采集说明");
  lines.push("");
  lines.push("- LCP / CLS 采用导航前注入的 PerformanceObserver（buffered）采集；");
  lines.push("- DOMContentLoaded 取自 Navigation Timing 的 `domContentLoadedEventEnd`；");
  lines.push("- 首屏 JS 时长取自 CDP `Performance.getMetrics` 的 `ScriptDuration`（秒）× 1000；");
  lines.push("- 资源数为 `performance.getEntriesByType(\"resource\")` 条目数。");
  lines.push("");
  lines.push("## 原始数据");
  lines.push("");
  lines.push("```json");
  lines.push(JSON.stringify({ metrics, checks: result.checks }, null, 2));
  lines.push("```");
  lines.push("");
  return lines.join("\n");
}

export async function main(argv = process.argv.slice(2)) {
  const options = parseArgs(argv);
  let server = null;
  try {
    if (!(await isReachable(options.url))) {
      server = await startStaticServer(path.join(ROOT, "public"));
    }
    const metrics = await measure(options);
    const result = judge(metrics);
    const report = renderPerfReport({ metrics, result, options });
    mkdirSync(path.join(ROOT, "docs"), { recursive: true });
    writeFileSync(path.join(ROOT, "docs/PERF.md"), report, "utf8");
    for (const check of result.checks) {
      console.log(`${check.label}：${formatValue(check)}（阈值 ${check.threshold}）${check.pass ? "通过" : "超阈值"}`);
    }
    console.log(`DOMContentLoaded：${Math.round(metrics.domContentLoaded)}ms`);
    console.log(`结论：${result.ok ? "通过" : "未通过"}；报告：docs/PERF.md`);
    return result.ok ? 0 : 1;
  } catch (error) {
    console.error(`性能测量失败：${error.message}`);
    return 2;
  } finally {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  main().then((code) => { process.exitCode = code; });
}