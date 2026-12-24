#!/usr/bin/env node
/**
 * 视觉验收：用 CDP 真实模拟窄屏（Edge headless 的 --window-size 有最小宽度钳制，不能当手机证据）。
 * 用法：node scripts/visual-check.mjs <fileOrUrl> <width>x<height> [--shot out.png] [--full]
 * 输出：视口宽 / scrollWidth / 横向溢出元素 TOP 列表（只报非地图、非抽屉的真实溢出）
 */
import { spawn } from "node:child_process";
import { writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const EDGE =
  process.env.EDGE_PATH ||
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";

const [, , targetUrl, sizeArg = "390x844", ...rest] = process.argv;
const [W, H] = sizeArg.split("x").map(Number);
const shotIdx = rest.indexOf("--shot");
const shotPath = shotIdx >= 0 ? rest[shotIdx + 1] : null;
const fullPage = rest.includes("--full");
const jsIdx = rest.indexOf("--js");
const extraJs = jsIdx >= 0 ? rest[jsIdx + 1] : null;

const port = 9333 + Math.floor(Math.random() * 200);
const profile = mkdtempSync(join(tmpdir(), "edge-visual-"));

const child = spawn(
  EDGE,
  [
    "--headless=new",
    "--disable-gpu",
    "--hide-scrollbars",
    "--no-first-run",
    "--no-default-browser-check",
    `--remote-debugging-port=${port}`,
    `--user-data-dir=${profile}`,
    "about:blank",
  ],
  { stdio: "ignore" }
);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForDevtools() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (r.ok) return (await r.json()).webSocketDebuggerUrl;
    } catch {}
    await sleep(200);
  }
  throw new Error("devtools 未就绪");
}

let nextId = 1;
function rpc(ws, method, params = {}, sessionId) {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    const onMsg = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id !== id) return;
      ws.removeEventListener("message", onMsg);
      msg.error ? reject(new Error(method + ": " + msg.error.message)) : resolve(msg.result);
    };
    ws.addEventListener("message", onMsg);
    ws.send(JSON.stringify({ id, method, params, sessionId }));
  });
}

const MEASURE = `(() => {
  const vw = window.innerWidth;
  const skip = (el) => el.closest('.map-canvas, .island-map, .graph, .ticket-wrap, #ticket-drawer, .map-stage');
  const rows = [];
  for (const el of document.querySelectorAll('body *')) {
    const r = el.getBoundingClientRect();
    if (!r.width || skip(el)) continue;
    if (r.right > vw + 1 || r.left < -1) {
      const cls = typeof el.className === 'string' && el.className.trim()
        ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.')
        : '';
      rows.push(el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + cls +
        ' L' + Math.round(r.left) + ' R' + Math.round(r.right) + ' W' + Math.round(r.width));
    }
  }
  return {
    vw,
    sw: document.documentElement.scrollWidth,
    sh: document.documentElement.scrollHeight,
    overflow: rows.slice(0, 25),
    placeholders: (document.body.innerText.match(/未说明|未标注|待补充/g) || []).length,
    smallText: [...document.querySelectorAll('body *')].filter(el => {
      const fs = parseFloat(getComputedStyle(el).fontSize);
      return el.children.length === 0 && el.textContent.trim() && fs < 12;
    }).length,
    smallDetail: [...document.querySelectorAll('body *')]
      .filter(el => el.children.length === 0 && el.textContent.trim() &&
        parseFloat(getComputedStyle(el).fontSize) < 12)
      .map(el => el.tagName.toLowerCase() +
        (el.id ? '#' + el.id : '') +
        (typeof el.className === 'string' && el.className.trim()
          ? '.' + el.className.trim().split(/\\s+/).slice(0, 2).join('.') : '') +
        ' ' + getComputedStyle(el).fontSize)
      .reduce((acc, k) => (acc[k] = (acc[k] || 0) + 1, acc), {}),
  };
})()`;

const wsUrl = await waitForDevtools();
const ws = new WebSocket(wsUrl);

try {
  await new Promise((res, rej) => {
    ws.addEventListener("open", res);
    ws.addEventListener("error", rej);
  });

  const { targetId } = await rpc(ws, "Target.createTarget", { url: "about:blank" });
  const { sessionId } = await rpc(ws, "Target.attachToTarget", { targetId, flatten: true });

  await rpc(ws, "Page.enable", {}, sessionId);
  // 收集页面里的 JS 异常与 console.error，否则「整页没渲染」只能靠猜
  const pageErrors = [];
  ws.addEventListener("message", (ev) => {
    let msg;
    try { msg = JSON.parse(ev.data); } catch { return; }
    if (msg.method === "Runtime.exceptionThrown") {
      const d = msg.params?.exceptionDetails;
      pageErrors.push((d?.exception?.description || d?.text || "unknown").split("\n")[0]);
    }
    if (msg.method === "Runtime.consoleAPICalled" && msg.params?.type === "error") {
      pageErrors.push("console.error: " + (msg.params.args || []).map((a) => a.value ?? a.description ?? "").join(" "));
    }
  });
  await rpc(ws, "Runtime.enable", {}, sessionId);
  await rpc(
    ws,
    "Emulation.setDeviceMetricsOverride",
    { width: W, height: H, deviceScaleFactor: 1, mobile: W < 700 },
    sessionId
  );
  await rpc(ws, "Page.navigate", { url: targetUrl }, sessionId);
  await sleep(4500);

  const out = await rpc(
    ws,
    "Runtime.evaluate",
    { expression: MEASURE, returnByValue: true, awaitPromise: false },
    sessionId
  );
  const m = out.result.value;

  if (extraJs) {
    const extra = await rpc(
      ws,
      "Runtime.evaluate",
      { expression: extraJs, returnByValue: true, awaitPromise: true },
      sessionId
    );
    console.log("JS: " + JSON.stringify(extra.result.value ?? extra.result.description));
  }

  if (pageErrors.length) console.log("页面异常：" + pageErrors.slice(0, 4).join(" || "));
  console.log(
    `视口 ${m.vw}×${H} · scrollWidth ${m.sw} · 横向溢出 ${m.sw > m.vw + 1 ? "有" : "无"}`
  );
  if (m.overflow.length) console.log("溢出元素：\n  " + m.overflow.join("\n  "));
  console.log(`占位词命中 ${m.placeholders} 处 · 正文小于 12px 的文本节点 ${m.smallText} 个`);
  if (m.smallText) {
    const top = Object.entries(m.smallDetail).sort((a, b) => b[1] - a[1]).slice(0, 10);
    console.log("  字号分布：" + top.map(([k, n]) => `${k}×${n}`).join(" · "));
  }

  if (shotPath) {
    const params = { format: "png", captureBeyondViewport: fullPage };
    if (fullPage) {
      params.clip = { x: 0, y: 0, width: m.vw, height: m.sh, scale: 1 };
    }
    const shot = await rpc(ws, "Page.captureScreenshot", params, sessionId);
    writeFileSync(shotPath, Buffer.from(shot.data, "base64"));
    console.log("截图：" + shotPath);
  }
} finally {
  try { ws.close(); } catch {}
  child.kill();
  process.exit(0);
}