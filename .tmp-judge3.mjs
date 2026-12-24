import { spawn } from "node:child_process";
import { writeFileSync, mkdirSync, rmSync, readdirSync, statSync } from "node:fs";
import { resolve } from "node:path";

const EDGE = "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe";
const BASE = "http://127.0.0.1:8123/index.html";
const ROOT = "C:\\Users\\35436\\Desktop\\代码\\SEE";
const OUT = `${ROOT}\\.screenshots\\judge3`;
const DL = `${ROOT}\\.tmp-judge3-downloads`;
const PORT = 9457;
const PROFILE = `${ROOT}\\.tmp-edge-profile-j3`;
mkdirSync(OUT, { recursive: true });
mkdirSync(DL, { recursive: true });

const log = (tag, obj) => console.log(tag + " " + JSON.stringify(obj));

const edge = spawn(EDGE, [
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=${PROFILE}`,
  "--headless=new",
  "--disable-gpu",
  "--disable-sync",
  "--disable-extensions",
  "--no-first-run",
  "--no-default-browser-check",
  "--window-size=730,553",
  BASE
], { stdio: "ignore" });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let ws;
let seq = 0;
const pending = new Map();
const consoleErrors = [];
const failedRequests = [];
const httpErrors = [];

try {
  const page = await (async () => {
    const start = Date.now();
    while (Date.now() - start < 25000) {
      try {
        const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
        const found = list.find((t) => t.type === "page" && t.url.includes("8123"));
        if (found) return found;
      } catch {}
      await sleep(300);
    }
    throw new Error("Edge target timeout");
  })();

  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (event) => {
    const m = JSON.parse(event.data);
    if (m.id && pending.has(m.id)) {
      const p = pending.get(m.id);
      pending.delete(m.id);
      if (m.error) p.reject(new Error(JSON.stringify(m.error)));
      else p.resolve(m.result);
      return;
    }
    if (m.method === "Runtime.exceptionThrown") {
      consoleErrors.push("EXCEPTION: " + (m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text));
    }
    if (m.method === "Log.entryAdded" && m.params.entry.level === "error") {
      consoleErrors.push("LOG: " + m.params.entry.text + " @ " + (m.params.entry.url || ""));
    }
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") {
      consoleErrors.push("CONSOLE: " + m.params.args.map((a) => a.value ?? a.description ?? "").join(" "));
    }
    if (m.method === "Network.responseReceived") {
      const r = m.params.response;
      if (r.status >= 400) httpErrors.push(`${r.status} ${r.url}`);
    }
    if (m.method === "Network.loadingFailed") {
      failedRequests.push(`${m.params.errorText} ${m.params.type}`);
    }
  };
  const send = (method, params = {}) => new Promise((res, rej) => {
    const id = ++seq;
    pending.set(id, { resolve: res, reject: rej });
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  const shot = async (name, full = false) => {
    const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: full });
    writeFileSync(`${OUT}\\${name}.png`, Buffer.from(r.data, "base64"));
    console.log(`SHOT ${OUT}\\${name}.png`);
  };

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Log.enable");
  await send("Network.enable");
  await send("Page.setDownloadBehavior", { behavior: "allow", downloadPath: DL });
  await send("Emulation.setDeviceMetricsOverride", { width: 730, height: 553, deviceScaleFactor: 1, mobile: false });

  // ---- A. 首屏 ----
  await sleep(4500);
  const hero = await evaluate(`(() => {
    const t = (sel) => document.querySelector(sel)?.textContent?.trim() ?? null;
    const map = document.querySelector("#line-map");
    const mapBox = map.getBoundingClientRect();
    return {
      status: t("#snapshot-status"), routeStatus: t("#route-status"), toast: t("#toast"),
      heroTotal: t("#hero-total"), heroPages: t("#hero-pages"), heroConnected: t("#hero-connected"),
      snapshotGenerated: t("#snapshot-generated"), snapshotChecked: t("#snapshot-checked"),
      mapNodes: map.querySelectorAll(".mini-station").length,
      mapHeight: Math.round(mapBox.height), mapWidth: Math.round(mapBox.width),
      discoveryCards: document.querySelectorAll("#discovery-feed .discovery-card").length,
      discoveryFeedLen: document.querySelector("#discovery-feed").innerHTML.length,
      healthScreen: t("#data-screen"), connectionCopy: t("#connection-copy"),
      donut: document.querySelector("#connection-donut")?.textContent?.trim() ?? null,
      trackBars: document.querySelectorAll("#track-bars .bar").length,
      checkBars: document.querySelectorAll("#check-bars .bar").length,
      diffSummary: t("#diff-summary"), diffTime: t("#diff-time"),
      correctionOptions: document.querySelector("#correction-topic")?.options.length ?? -1,
      scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth,
      docHeight: document.documentElement.scrollHeight,
      h1: t("h1"), lede: t(".hero-lede")
    };
  })()`);
  log("HERO", hero);
  await shot("01-hero");

  // ---- B. 对照 ----
  await evaluate(`document.querySelector("#compare-panel").scrollIntoView({block:"start"})`);
  await sleep(500);
  const picker = await evaluate(`(() => {
    const boxes = [...document.querySelectorAll("input[data-compare-id]")];
    return { count: boxes.length, first: boxes.slice(0,3).map(b => ({ id: b.dataset.compareId, label: b.closest("label")?.innerText?.slice(0,40) })) };
  })()`);
  log("PICKER", picker);
  await evaluate(`(() => {
    const boxes = [...document.querySelectorAll("input[data-compare-id]")];
    boxes[0].click(); boxes[1].click();
  })()`);
  await sleep(900);
  const compare = await evaluate(`(() => {
    const out = document.querySelector("#compare-output");
    const box = out.getBoundingClientRect();
    const table = out.querySelector("table");
    const grid = out.querySelector(".compare-grid, .compare-table-wrap");
    const cellText = out.innerText;
    const rows = table ? [...table.querySelectorAll("tbody tr")] : [];
    const unspecified = (cellText.match(/未说明/g) || []).length;
    const cells = table ? [...table.querySelectorAll("tbody td")].map(td => td.textContent.trim()) : [];
    return {
      countLabel: document.querySelector("#compare-count")?.textContent?.trim(),
      tableExists: !!table,
      tableWidth: table ? Math.round(table.getBoundingClientRect().width) : 0,
      outClientWidth: out.clientWidth, outScrollWidth: out.scrollWidth,
      outBox: { left: Math.round(box.left), right: Math.round(box.right), width: Math.round(box.width) },
      rowCount: rows.length,
      rowLabels: rows.map(tr => tr.querySelector("th,td")?.textContent.trim()).slice(0, 20),
      unspecifiedCount: unspecified,
      meta: document.querySelector("#compare-meta")?.textContent?.trim(),
      summaryText: out.innerText.slice(0, 600),
      firstCells: cells.slice(0, 6),
      docScrollWidth: document.documentElement.scrollWidth
    };
  })()`);
  log("COMPARE", compare);
  await shot("02-compare");

  await evaluate(`window.__printCalls = 0; window.print = () => { window.__printCalls++; }; document.querySelector("#print-compare").click();`);
  await sleep(900);
  log("PRINT", { calls: await evaluate(`window.__printCalls`), bodyClass: await evaluate(`document.body.className`) });

  await evaluate(`document.querySelector("#export-compare").click()`);
  await sleep(1500);
  log("DOWNLOADS_AFTER_COMPARE", readdirSync(DL).map((f) => ({ f, size: statSync(`${DL}\\${f}`).size })));

  // ---- C. 票根 ----
  await evaluate(`document.querySelector("#ticket").scrollIntoView({block:"center"})`);
  await sleep(400);
  const ticketFront = await evaluate(`(() => {
    const t = (s) => document.querySelector(s)?.textContent?.trim() ?? null;
    return { seq: t("#ticket-seq"), title: t("#ticket-title"), summary: t("#ticket-summary"), author: t("#ticket-author"), track: t("#ticket-track"), status: t("#ticket-status"), ride: t("#ride-button"), hint: t("#action-hint") };
  })()`);
  log("TICKET_FRONT", ticketFront);
  await shot("03-ticket-front");

  await evaluate(`document.querySelector("#ticket").click()`);
  await sleep(800);
  const ticketBack = await evaluate(`(() => {
    const t = (s) => document.querySelector(s)?.textContent?.trim() ?? null;
    const ticket = document.querySelector("#ticket");
    const back = ticket.querySelector(".ticket-back");
    const list = ticket.querySelector(".archive-list");
    const lb = list.getBoundingClientRect(), bb = back.getBoundingClientRect();
    const fields = [...list.querySelectorAll(":scope > div")].map(d => d.querySelector("span")?.textContent.trim() + "=" + d.querySelector("strong")?.textContent.trim());
    return {
      flipped: ticket.classList.contains("flipped"),
      backScrollHeight: back.scrollHeight, backClientHeight: back.clientHeight,
      listScrollHeight: Math.round(lb.height), backHeight: Math.round(bb.height),
      fields, unspecified: fields.filter(f => f.includes("未说明")).length,
      reason: t("#ticket-reason"), media: t("#profile-media"), links: t("#profile-links"), excerpt: t("#profile-excerpt")?.slice(0, 120),
      mediaCount: ticket.querySelectorAll(".profile-media img, .profile-media video, .profile-media a").length
    };
  })()`);
  log("TICKET_BACK", ticketBack);
  await shot("04-ticket-back");

  await evaluate(`document.querySelector("#copy-badge").click()`);
  await sleep(700);
  log("COPY_BADGE", { toast: await evaluate(`document.querySelector("#toast").textContent.trim()`) });

  await evaluate(`document.querySelector("#export-ticket").click()`);
  await sleep(2500);
  log("DOWNLOADS_AFTER_TICKET", readdirSync(DL).map((f) => ({ f, size: statSync(`${DL}\\${f}`).size })));

  // ---- D. 护照 ----
  const pass0 = await evaluate(`({ count: document.querySelector("#visited-count").textContent.trim(), stamps: document.querySelector("#passport-stamps").querySelectorAll(".stamp, .passport-stamp, span").length, storage: Object.keys(localStorage).map(k => k + "=" + String(localStorage.getItem(k)).slice(0,60)) })`);
  log("PASSPORT_INIT", pass0);
  for (let i = 0; i < 3; i += 1) {
    await evaluate(`document.querySelector("#skip-button").click()`);
    await sleep(500);
  }
  const pass3 = await evaluate(`({ count: document.querySelector("#visited-count").textContent.trim(), seq: document.querySelector("#ticket-seq").textContent.trim(), stampsHtml: document.querySelector("#passport-stamps").innerHTML.length, storage: Object.keys(localStorage).map(k => k + "=" + String(localStorage.getItem(k)).slice(0,80)) })`);
  log("PASSPORT_AFTER_3", pass3);
  await send("Page.navigate", { url: BASE });
  await sleep(3500);
  log("PASSPORT_AFTER_RELOAD", await evaluate(`({ count: document.querySelector("#visited-count").textContent.trim(), seq: document.querySelector("#ticket-seq").textContent.trim(), storage: Object.keys(localStorage) })`));
  await evaluate(`document.querySelector("#reset-passport").click()`);
  await sleep(600);
  log("PASSPORT_AFTER_RESET", await evaluate(`({ count: document.querySelector("#visited-count").textContent.trim(), storage: Object.keys(localStorage) })`));

  // ---- E. 关系视图 & 纠错 ----
  await sleep(1200);
  await evaluate(`document.querySelector('[data-map-view="relation"]').click()`);
  await sleep(2500);
  const relation = await evaluate(`(() => {
    const map = document.querySelector("#line-map");
    const b = map.getBoundingClientRect();
    const nodes = [...map.querySelectorAll(".mini-station")];
    const outside = nodes.filter(n => { const r = n.getBoundingClientRect(); return r.left < b.left - 2 || r.right > b.right + 2 || r.top < b.top - 2 || r.bottom > b.bottom + 2; }).length;
    const svgs = map.querySelectorAll("svg").length;
    const edges = map.querySelectorAll("line, path").length;
    return { nodes: nodes.length, outside, svgs, edges, caption: map.querySelector(".map-caption, figcaption, p")?.textContent?.trim()?.slice(0,200), mapHeight: Math.round(b.height), docScrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth };
  })()`);
  log("RELATION", relation);
  await shot("05-relation");

  await evaluate(`document.querySelector("#correction-panel").scrollIntoView({block:"start"})`);
  await sleep(400);
  log("CORRECTION", await evaluate(`({ options: document.querySelector("#correction-topic").options.length, count: document.querySelector("#correction-count").textContent.trim(), status: document.querySelector("#correction-status").textContent.trim() })`));
  await evaluate(`document.querySelector("#export-correction").click()`);
  await sleep(1200);
  log("DOWNLOADS_AFTER_CORRECTION", readdirSync(DL).map((f) => ({ f, size: statSync(`${DL}\\${f}`).size })));

  // ---- F. 移动端 ----
  await send("Emulation.setDeviceMetricsOverride", { width: 375, height: 812, deviceScaleFactor: 1, mobile: true });
  await send("Page.navigate", { url: BASE });
  await sleep(4000);
  const mobile = await evaluate(`(() => {
    const map = document.querySelector("#line-map");
    const mb = map.getBoundingClientRect();
    const boxes = [...document.querySelectorAll("input[data-compare-id]")];
    boxes[0]?.click(); boxes[1]?.click();
    return new Promise((res) => setTimeout(() => {
      const out = document.querySelector("#compare-output");
      const table = out.querySelector("table");
      const tb = table ? table.getBoundingClientRect() : null;
      const ticket = document.querySelector("#ticket");
      res({
        innerWidth: window.innerWidth, scrollWidth: document.documentElement.scrollWidth,
        mapHeight: Math.round(mb.height), mapNodes: map.querySelectorAll(".mini-station").length,
        tableWidth: tb ? Math.round(tb.width) : 0, outWidth: Math.round(out.getBoundingClientRect().width),
        outClientWidth: out.clientWidth, outScrollWidth: out.scrollWidth,
        tableScrollable: out.scrollWidth > out.clientWidth,
        ticketWidth: Math.round(ticket.getBoundingClientRect().width),
        rowCount: table ? table.querySelectorAll("tbody tr").length : 0,
        h1Size: getComputedStyle(document.querySelector("h1")).fontSize
      });
    }, 900));
  })()`);
  log("MOBILE", mobile);
  await shot("06-mobile-home");
  await evaluate(`document.querySelector("#compare-panel").scrollIntoView({block:"start"})`);
  await sleep(400);
  await shot("07-mobile-compare");

  // ---- G. 网络错误汇总 ----
  log("CONSOLE_ERRORS", [...new Set(consoleErrors)]);
  log("HTTP_ERRORS", [...new Set(httpErrors)]);
  log("FAILED_REQUESTS", [...new Set(failedRequests)]);
} catch (error) {
  console.error("JUDGE3_FAILED", error);
  process.exitCode = 1;
} finally {
  try { ws?.close(); } catch {}
  edge.kill();
  await sleep(600);
  try { rmSync(PROFILE, { recursive: true, force: true }); } catch {}
}