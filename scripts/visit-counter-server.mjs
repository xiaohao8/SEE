#!/usr/bin/env node
// SEE 被看见小计数接口（零依赖 Node 服务）：
//   GET  /api/visits                -> 全部作品的计数与汇总
//   GET  /api/visits?topicId=123    -> 单件作品的「被看见 / 送出跳转」与站长收益说明
//   POST /api/visits  {topicId, kind: "view"|"outbound"} -> 记一次并返回最新值
// 说明：纯静态托管上没有服务端，站长可用本脚本跑一个共享计数接口；
// 页面通过 ?visitApi=http://... 或 window.SEE_VISIT_API 指向它即可从「本机计数」切换为「共享计数」。
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { createServer as createHttpServer } from "node:http";
import { dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  VISIT_COUNTER_KINDS,
  emptyVisitCounterStore,
  normalizeVisitCounterStore,
  recordVisitEvent,
  summarizeVisitBenefits,
  visitBenefitFor,
  visitCountFor
} from "../public/lib/visit-counter.js";

const DEFAULT_DATA_FILE = resolve(dirname(fileURLToPath(import.meta.url)), "../.cache/visit-counts.json");
const MAX_BODY_BYTES = 16 * 1024;

function cleanTopicId(value) {
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0 && n <= 1_000_000_000 ? n : 0;
}

function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = [];
    let size = 0;
    let settled = false;
    req.on("data", (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > maxBytes) {
        settled = true;
        rejectBody(Object.assign(new Error("请求体过大"), { statusCode: 413 }));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (settled) return;
      settled = true;
      const text = Buffer.concat(chunks).toString("utf8").trim();
      if (!text) { resolveBody({}); return; }
      try { resolveBody(JSON.parse(text)); }
      catch { rejectBody(Object.assign(new Error("请求体不是合法 JSON"), { statusCode: 400 })); }
    });
    req.on("error", (error) => {
      if (!settled) { settled = true; rejectBody(error); }
    });
  });
}

export function createVisitCounterServer(options = {}) {
  const dataFile = options.dataFile === null || options.dataFile === ""
    ? null
    : isAbsolute(options.dataFile || DEFAULT_DATA_FILE) ? (options.dataFile || DEFAULT_DATA_FILE) : resolve(options.dataFile);
  const dedupeMs = Number.isFinite(Number(options.dedupeMs)) ? Math.max(0, Number(options.dedupeMs)) : 60_000;
  const nowFn = typeof options.nowFn === "function" ? options.nowFn : () => Date.now();
  const corsOrigin = typeof options.corsOrigin === "string" && options.corsOrigin ? options.corsOrigin : "*";

  let store = emptyVisitCounterStore();
  if (dataFile && existsSync(dataFile)) {
    try {
      store = normalizeVisitCounterStore(JSON.parse(readFileSync(dataFile, "utf8")));
    } catch {
      store = emptyVisitCounterStore();
    }
  }
  const lastHit = new Map();

  function persist() {
    if (!dataFile) return true;
    try {
      mkdirSync(dirname(dataFile), { recursive: true });
      const tmp = `${dataFile}.tmp-${process.pid}`;
      writeFileSync(tmp, JSON.stringify(store), "utf8");
      renameSync(tmp, dataFile);
      return true;
    } catch {
      return false;
    }
  }

  const server = createHttpServer(async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", corsOrigin);
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
    res.setHeader("Access-Control-Max-Age", "86400");
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Content-Type", "application/json; charset=utf-8");

    const send = (statusCode, payload) => {
      if (res.writableEnded) return;
      res.statusCode = statusCode;
      res.end(JSON.stringify(payload));
    };

    try {
      if (req.method === "OPTIONS") {
        res.statusCode = 204;
        res.end();
        return;
      }
      const url = new URL(req.url || "/", "http://127.0.0.1");
      const pathName = url.pathname.replace(/\/+$/, "") || "/";

      if (req.method === "GET" && (pathName === "/api/visits/health" || pathName === "/health")) {
        send(200, { ok: true, service: "see-visit-counter", mode: "shared", trackedStations: Object.keys(store.stations).length });
        return;
      }

      if (req.method === "GET" && pathName === "/api/visits") {
        const rawTopic = url.searchParams.get("topicId");
        if (rawTopic !== null) {
          const topicId = cleanTopicId(rawTopic);
          if (!topicId) { send(400, { ok: false, error: "topicId 必须是 1..1000000000 的整数" }); return; }
          const c = visitCountFor(store, topicId);
          send(200, {
            ok: true,
            mode: "shared",
            topicId,
            view: c.view,
            outbound: c.outbound,
            updatedAt: c.lastViewAt || c.lastOutboundAt || store.updatedAt,
            benefit: visitBenefitFor(store, topicId)
          });
          return;
        }
        send(200, {
          ok: true,
          mode: "shared",
          updatedAt: store.updatedAt,
          stations: store.stations,
          summary: summarizeVisitBenefits(store)
        });
        return;
      }

      if (req.method === "POST" && pathName === "/api/visits") {
        const body = await readJsonBody(req);
        const topicId = cleanTopicId(body && body.topicId);
        const kind = body && body.kind != null ? String(body.kind) : VISIT_COUNTER_KINDS.VIEW;
        if (!topicId) { send(400, { ok: false, error: "topicId 必须是 1..1000000000 的整数" }); return; }
        if (kind !== VISIT_COUNTER_KINDS.VIEW && kind !== VISIT_COUNTER_KINDS.OUTBOUND) {
          send(400, { ok: false, error: "kind 只能是 view 或 outbound" });
          return;
        }
        const nowMs = nowFn();
        const stamp = new Date(nowMs).toISOString();
        const ip = (req.socket && req.socket.remoteAddress) || "unknown";
        const dedupeKey = `${ip}:${kind}:${topicId}`;
        const prevMs = lastHit.get(dedupeKey);
        if (dedupeMs > 0 && prevMs !== undefined && nowMs - prevMs < dedupeMs) {
          const c = visitCountFor(store, topicId);
          send(200, { ok: true, mode: "shared", counted: false, deduped: true, topicId, view: c.view, outbound: c.outbound, updatedAt: store.updatedAt });
          return;
        }
        lastHit.set(dedupeKey, nowMs);
        store = recordVisitEvent(store, topicId, kind, stamp);
        const saved = persist();
        const c = visitCountFor(store, topicId);
        send(200, {
          ok: true,
          mode: "shared",
          counted: true,
          persisted: saved,
          topicId,
          view: c.view,
          outbound: c.outbound,
          updatedAt: stamp,
          benefit: visitBenefitFor(store, topicId)
        });
        return;
      }

      send(404, { ok: false, error: "接口不存在：请使用 /api/visits" });
    } catch (error) {
      send(error && error.statusCode ? error.statusCode : 500, { ok: false, error: error instanceof Error ? error.message : "服务内部错误" });
    }
  });

  server.requestTimeout = 15_000;
  return server;
}

function parseCliArgs(argv) {
  const out = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const next = argv[i + 1];
    if (next !== undefined && !next.startsWith("--")) { out[key] = next; i += 1; }
    else out[key] = true;
  }
  return out;
}

const isCli = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isCli) {
  const args = parseCliArgs(process.argv.slice(2));
  const port = Number(args.port || process.env.PORT || 8787);
  const host = String(args.host || process.env.HOST || "127.0.0.1");
  const dataFile = args.data ? resolve(String(args.data)) : DEFAULT_DATA_FILE;
  const dedupeSeconds = args["dedupe-seconds"] !== undefined ? Number(args["dedupe-seconds"]) : 60;
  const server = createVisitCounterServer({ dataFile, dedupeMs: dedupeSeconds * 1000 });
  server.listen(port, host, () => {
    const addr = server.address();
    console.log(`SEE 计数接口已启动：http://${host}:${addr && typeof addr === "object" ? addr.port : port}/api/visits`);
    console.log(`数据落盘位置：${dataFile}（防刷窗口 ${dedupeSeconds}s；前端可用 ?visitApi=http://${host}:${port} 接入）`);
  });
  const shutdown = () => server.close(() => process.exit(0));
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
