#!/usr/bin/env node
// dist/see-standalone.html 的 Edge headless + CDP 离线 E2E。
// 用法：node scripts/dist-e2e.mjs
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIST = path.resolve(ROOT, "dist/see-standalone.html");
const EDGE = process.env.EDGE_PATH || String.raw`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`;
const PORT = 9600 + Math.floor(Math.random() * 500);
const PAGE_TIMEOUT_MS = 25000;
const SETTLE_MS = 1200;

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }
function fail(message) { throw new Error(message); }

async function waitForTarget(port, timeoutMs = PAGE_TIMEOUT_MS) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/list`);
      const targets = await response.json();
      const page = targets.find((target) => target.type === "page");
      if (page) return page;
    } catch {
      // Edge 还没开放调试端口，继续等待。
    }
    await sleep(250);
  }
  fail(`Edge CDP target 启动超时（port=${port}）`);
}

function createCdpClient(ws) {
  let sequence = 0;
  const pending = new Map();
  const listeners = new Map();
  const onMessage = (event) => {
    const raw = typeof event.data === "string" ? event.data : String(event.data);
    const message = JSON.parse(raw);
    if (message.id && pending.has(message.id)) {
      const entry = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) entry.reject(new Error(JSON.stringify(message.error)));
      else entry.resolve(message.result);
      return;
    }
    if (message.method && listeners.has(message.method)) {
      for (const listener of [...listeners.get(message.method)]) listener(message.params);
    }
  };
  ws.onmessage = onMessage;
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++sequence;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const waitForEvent = (method, timeoutMs = PAGE_TIMEOUT_MS) => new Promise((resolve, reject) => {
    const list = listeners.get(method) || [];
    const timer = setTimeout(() => {
      const current = listeners.get(method) || [];
      const index = current.indexOf(onEvent);
      if (index >= 0) current.splice(index, 1);
      reject(new Error(`等待 CDP 事件超时：${method}`));
    }, timeoutMs);
    const onEvent = (params) => {
      clearTimeout(timer);
      const current = listeners.get(method) || [];
      const index = current.indexOf(onEvent);
      if (index >= 0) current.splice(index, 1);
      resolve(params);
    };
    list.push(onEvent);
    listeners.set(method, list);
  });
  const evaluate = async (expression) => {
    const result = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (result?.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description || result.exceptionDetails.text || "Runtime.evaluate failed");
    return result?.result?.value;
  };
  return { send, evaluate, waitForEvent, handleMessage: onMessage };
}

async function waitForReady(evaluate, timeoutMs = PAGE_TIMEOUT_MS) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    const state = await evaluate(`(() => {
      const text = (selector) => document.querySelector(selector)?.textContent?.trim() || "";
      const map = document.querySelector("#line-map");
      return {
        total: text("#hero-total"),
        reachable: text("#hero-pages"),
        connected: text("#hero-connected"),
        nodes: map ? map.querySelectorAll(".mini-station").length : 0,
        svgNodes: map ? map.querySelectorAll("svg *").length : 0,
        hasTicket: Boolean(document.querySelector(".ticket-wrap #ticket")),
        offlineText: document.documentElement.innerHTML.includes("离线快照")
      };
    })()`);
    if (state.total === "59" && state.reachable === "59 / 59" && state.connected === "0" && state.nodes >= 59 && state.svgNodes > 100 && state.hasTicket && state.offlineText) return state;
    await sleep(250);
  }
  fail("独立版页面未在限定时间内达到可测试状态");
}

async function main() {
  if (!existsSync(EDGE)) fail(`Edge 不存在：${EDGE}`);
  if (!existsSync(DIST)) fail(`独立版不存在：${DIST}`);
  const profile = mkdtempSync(path.join(tmpdir(), "see-dist-e2e-"));
  const edge = spawn(EDGE, [
    `--remote-debugging-port=${PORT}`,
    `--user-data-dir=${profile}`,
    "--headless=new",
    "--disable-gpu",
    "--disable-sync",
    "--disable-extensions",
    "--no-first-run",
    "--no-default-browser-check",
    "--allow-file-access-from-files",
    "--window-size=1440,900",
    "about:blank"
  ], { stdio: "ignore" });
  let ws;
  const consoleErrors = [];
  const http404 = [];
  const failedRequests = [];
  try {
    const target = await waitForTarget(PORT);
    ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
    const cdp = createCdpClient(ws);
    ws.onmessage = (event) => {
      cdp.handleMessage(event);
      const raw = typeof event.data === "string" ? event.data : String(event.data);
      const message = JSON.parse(raw);
      if (message.method === "Runtime.exceptionThrown") consoleErrors.push("exception: " + (message.params.exceptionDetails.text || "unknown"));
      if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") consoleErrors.push("console.error: " + message.params.args.map((arg) => arg.value ?? arg.description ?? "").join(" "));
      if (message.method === "Log.entryAdded" && message.params.entry.level === "error") consoleErrors.push("log.error: " + message.params.entry.text);
      if (message.method === "Network.responseReceived" && Number(message.params.response.status) === 404) http404.push(message.params.response.url);
      if (message.method === "Network.loadingFailed") failedRequests.push(`${message.params.errorText} ${message.params.type || ""}`.trim());
    };
    await cdp.send("Page.enable");
    await cdp.send("Runtime.enable");
    await cdp.send("Log.enable");
    await cdp.send("Network.enable");
    const loaded = cdp.waitForEvent("Page.loadEventFired", PAGE_TIMEOUT_MS);
    await cdp.send("Page.navigate", { url: pathToFileURL(DIST).href });
    await loaded;
    await sleep(SETTLE_MS);
    const ready = await waitForReady(cdp.evaluate);
    const statsOk = ready.total === "59" && ready.reachable === "59 / 59" && ready.connected === "0";
    const svgOk = ready.svgNodes > 100;
    const offlineOk = ready.offlineText === true;
    if (!statsOk) fail(`首屏三个统计数字不符合：${JSON.stringify({ total: ready.total, reachable: ready.reachable, connected: ready.connected })}`);
    if (!svgOk) fail(`#line-map 内 SVG 节点数不满足 >100：${ready.svgNodes}`);
    if (!offlineOk) fail("页面没有出现“离线快照”字样");
    const click = await cdp.evaluate(`(() => {
      const node = document.querySelector("#line-map .mini-station");
      if (!node) return { clicked: false, reason: "没有找到第一个岛屿节点" };
      let clicked = false;
      node.addEventListener("click", () => { clicked = true; }, { once: true });
      const topicId = node.getAttribute("data-topic-id");
      node.click();
      return { clicked, topicId };
    })()`);
    await sleep(500);
    const card = await cdp.evaluate(`(() => {
      const wrap = document.querySelector(".ticket-wrap");
      const ticket = document.querySelector(".ticket-wrap #ticket");
      const title = document.querySelector("#ticket-title")?.textContent?.trim() || "";
      const visible = wrap && ticket && getComputedStyle(wrap).display !== "none" && getComputedStyle(ticket).visibility !== "hidden";
      return { visible: Boolean(visible), title, sequence: document.querySelector("#ticket-seq")?.textContent?.trim() || "", selectedNode: document.querySelector("#line-map .mini-station.current")?.dataset.topicId || null };
    })()`);
    if (!click.clicked || !card.visible || !card.title || card.selectedNode !== click.topicId) fail(`点击第一个岛屿节点后未出现车站卡：${JSON.stringify({ click, card })}`);
    if (consoleErrors.length) fail(`检测到 console error：${consoleErrors.join(" | ")}`);
    if (http404.length) fail(`检测到 404：${http404.join(" | ")}`);
    console.log(JSON.stringify({
      file: DIST,
      url: pathToFileURL(DIST).href,
      stats: { total: ready.total, reachable: ready.reachable, connected: ready.connected },
      lineMapNodes: ready.nodes,
      lineMapSvgNodes: ready.svgNodes,
      clickedFirstIsland: click,
      stationCard: card,
      offlineText: ready.offlineText,
      consoleErrors,
      http404,
      failedRequests
    }, null, 2));
  } finally {
    try { ws?.close(); } catch {}
    try { edge.kill(); } catch {}
    await sleep(300);
    try { rmSync(profile, { recursive: true, force: true }); } catch {}
  }
}

main().catch((error) => {
  console.error(`dist E2E 失败：${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});
