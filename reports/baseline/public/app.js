import { decideJump } from "./lib/gate.js";
import { parseRoute, routeLabel } from "./lib/route.js";

const TRACKS = [
  { key: "校园生活", label: "校园生活", className: "track-campus" },
  { key: "科技创造", label: "科技创造", className: "track-tech" },
  { key: "社会公益", label: "社会公益", className: "track-social" },
  { key: "文化艺术", label: "文化艺术", className: "track-art" }
];
const FALLBACK = "https://forum.trae.cn/c/45-category/45";
const visitedKey = "see-passport-v1";
const state = {
  stations: [],
  currentIndex: 0,
  route: [],
  mode: "loop",
  visited: new Set(JSON.parse(localStorage.getItem(visitedKey) || "[]"))
};

const $ = (selector) => document.querySelector(selector);
const stationById = () => new Map(state.stations.map((station) => [station.topicId, station]));
const currentStation = () => state.stations[state.currentIndex];

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2800);
}

function saveVisited() {
  localStorage.setItem(visitedKey, JSON.stringify([...state.visited]));
  renderPassport();
  renderMap();
}

function markVisited(station) {
  if (!station) return;
  state.visited.add(station.topicId);
  saveVisited();
}

function checkText(station) {
  const stateText = station.check?.state || "unverified";
  const labels = { ok: "可达 · 200", unverified: "未巡检", unreachable: "不可达", timeout: "巡检超时", invalid: "链接无效" };
  return labels[stateText] || stateText;
}

function stationReason(station) {
  const related = station.similarity?.relatedTopicIds?.length || 0;
  if (state.mode === "hidden") return `这是一张遗珠票：visibilityScore ${station.visibilityScore}，适合把视线交给还没被看见的作品。`;
  if (state.mode === "related" && related) return `同频换乘：从当前作品的标题、摘要与标签中找到 ${related} 个相近站点。`;
  if (station.seq === 0) return "0 号枢纽示范站，从公开参赛作品出发，把居家适老化设计带到校园生活的环线。";
  if (station.source === "forum-index") return "来自 TRAE 校园生活赛道的公开参赛帖，单向收录即可发车。";
  return "一张来自环线的公开车票，等待下一位乘客发现它的方向。";
}

function activeRouteStationIds() {
  if (state.route.length) return state.route;
  if (state.mode === "related") return currentStation()?.similarity?.relatedTopicIds || [];
  if (state.mode === "hidden") {
    return [...state.stations].sort((a, b) => b.visibilityScore - a.visibilityScore || a.seq - b.seq).map((station) => station.topicId);
  }
  return state.stations.map((station) => station.topicId);
}

function renderTicket() {
  const station = currentStation();
  if (!station) return;
  $("#ticket-seq").textContent = `NO. ${String(station.seq).padStart(2, "0")}`;
  $("#ticket-title").textContent = station.title;
  $("#ticket-summary").textContent = station.summary || "公开参赛作品，等待环线乘客补上自己的观察。";
  $("#ticket-track").textContent = station.track;
  $("#ticket-status").textContent = checkText(station);
  $("#back-id").textContent = `TOPIC ${station.topicId}`;
  $("#ticket-reason").textContent = stationReason(station);
  $("#ticket-tags").textContent = station.tags?.length ? station.tags.join(" · ") : "公开参赛作品";
  $("#ticket-check").textContent = `${checkText(station)}${station.check?.reason ? ` / ${station.check.reason}` : ""}`;
  $("#ticket-checked").textContent = station.lastCheckedAt ? new Date(station.lastCheckedAt).toLocaleString("zh-CN") : "尚未检查";
  $("#action-hint").textContent = station.check?.state === "ok" ? "这张车票已通过最近一次可达性巡检。" : `这张车票暂时不会直接打开：${station.check?.reason || "尚未完成巡检"}`;
  $("#route-status").textContent = state.route.length ? `速通专列 · ${state.route.length} 站` : state.mode === "loop" ? "自由漫游" : $(".mode-button.active strong")?.textContent || "自由漫游";
}

function renderMap() {
  const current = currentStation();
  const map = $("#line-map");
  const activeIds = activeRouteStationIds();
  map.innerHTML = TRACKS.map((track) => {
    const stations = state.stations.filter((station) => station.track === track.key || (track.key === "校园生活" && !TRACKS.some((item) => item.key !== track.key && item.key === station.track)));
    const fallbackStations = stations.length ? stations : state.stations.filter((station) => station.seq % 4 === TRACKS.indexOf(track));
    const dots = fallbackStations.slice(0, 12).map((station) => `<button class="mini-station ${station.topicId === 616505 ? "hub" : ""} ${station.topicId === current?.topicId ? "current" : ""} ${state.visited.has(station.topicId) ? "visited" : ""}" data-topic-id="${station.topicId}" title="${station.title.replaceAll('"', '&quot;')}" type="button">${station.seq}</button>`).join("");
    return `<div class="line ${track.className}"><h3>${track.label}</h3><div class="station-dots">${dots || "<span class=\"muted\">待发车</span>"}</div></div>`;
  }).join("");
  map.querySelectorAll(".mini-station").forEach((button) => button.addEventListener("click", () => selectStation(Number(button.dataset.topicId))));
}

function renderPassport() {
  const count = state.visited.size;
  $("#visited-count").textContent = count;
  $("#passport-stamps").innerHTML = [1, 3, 5].map((threshold) => `<span class="stamp ${count >= threshold ? "active" : ""}" title="${threshold} 站印章">${count >= threshold ? "印" : threshold}</span>`).join("");
}

function renderRoute() {
  const map = stationById();
  const list = $("#route-list");
  if (!state.route.length) {
    list.innerHTML = "<li>当前链接未指定专列</li>";
    return;
  }
  list.innerHTML = state.route.map((id) => `<li>${map.get(id)?.title || `站点 ${id}`}</li>`).join("");
}

function renderHealth(snapshot) {
  const trackCounts = TRACKS.map((track) => ({ ...track, count: state.stations.filter((station) => station.track === track.key).length }));
  const maxTrack = Math.max(1, ...trackCounts.map((item) => item.count));
  $("#track-bars").innerHTML = trackCounts.map((item) => `<div class="bar-row"><span class="bar-label">${item.label}</span><div class="bar-track"><div class="bar-fill ${item.className.replace('track-', '')}" style="width:${Math.max(3, item.count / maxTrack * 100)}%"></div></div><span class="bar-value">${item.count}</span></div>`).join("");
  const states = ["ok", "unverified", "unreachable", "timeout"].map((key) => ({ key, count: state.stations.filter((station) => station.check?.state === key).length }));
  const maxCheck = Math.max(1, ...states.map((item) => item.count));
  $("#check-bars").innerHTML = states.map((item) => `<div class="bar-row"><span class="bar-label">${item.key}</span><div class="bar-track"><div class="bar-fill ${item.key === 'ok' ? 'green' : item.key === 'unverified' ? 'yellow' : 'blue'}" style="width:${Math.max(3, item.count / maxCheck * 100)}%"></div></div><span class="bar-value">${item.count}</span></div>`).join("");
  const connected = snapshot.stats.connected;
  const total = snapshot.stats.total || 1;
  $("#connection-donut").style.background = `conic-gradient(var(--red) 0 ${(connected / total) * 100}%, var(--blue) ${(connected / total) * 100}% 100%)`;
  $("#connection-donut b").textContent = `${Math.round(connected / total * 100)}%`;
  $("#connection-copy").textContent = `${snapshot.stats.indexed} indexed / ${connected} connected`;
  $("#refresh-time").textContent = `refresh ${new Date(snapshot.generatedAt).toLocaleString("zh-CN")}`;
}

function selectStation(topicId) {
  const index = state.stations.findIndex((station) => station.topicId === topicId);
  if (index < 0) return;
  state.currentIndex = index;
  markVisited(state.stations[index]);
  $("#ticket").classList.remove("flipped");
  renderTicket();
  renderMap();
}

function nextStation() {
  const ids = activeRouteStationIds();
  if (!ids.length) return;
  const currentId = currentStation()?.topicId;
  const currentPosition = ids.indexOf(currentId);
  const nextId = ids[(currentPosition + 1 + ids.length) % ids.length];
  selectStation(nextId);
}

function jumpToStation() {
  const station = currentStation();
  const decision = decideJump(station.url, station.check, FALLBACK);
  if (decision.action === "open") {
    markVisited(station);
    window.open(decision.url, "_blank", "noopener,noreferrer");
    showToast("车票已发出，返回 SEE 继续换乘。");
  } else {
    $("#action-hint").textContent = decision.message;
    showToast(decision.message);
    window.location.href = decision.url;
  }
}

function shareUrlFor(station) {
  return `${window.location.origin}${window.location.pathname}?from=${encodeURIComponent(station.id)}`;
}

async function copyBadge() {
  const station = currentStation();
  const url = shareUrlFor(station);
  const markdown = `[SEE 换乘环线 · ${station.title}](${url})`;
  await navigator.clipboard.writeText(markdown);
  showToast("专属徽章 Markdown 已复制。");
}

async function copyRoute() {
  const ids = state.route.length ? state.route : activeRouteStationIds().slice(0, 3);
  if (!ids.length) return;
  const url = `${window.location.origin}${window.location.pathname}?route=${ids.join(",")}`;
  await navigator.clipboard.writeText(url);
  showToast("3 站速通专列链接已复制。");
}

function exportTicket() {
  const station = currentStation();
  const canvas = document.createElement("canvas");
  canvas.width = 1200; canvas.height = 675;
  const context = canvas.getContext("2d");
  context.fillStyle = "#f4ead5"; context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = "#c9b48e"; context.lineWidth = 3; context.strokeRect(35, 35, canvas.width - 70, canvas.height - 70);
  context.fillStyle = "#80332f"; context.font = "500 22px monospace"; context.fillText("SEE · TRAE CREATIVE LOOP", 75, 95);
  context.fillStyle = "#2b2924"; context.font = "700 48px serif";
  const title = station.title.length > 24 ? `${station.title.slice(0, 24)}…` : station.title;
  context.fillText(title, 75, 210);
  context.fillStyle = "#766e61"; context.font = "24px sans-serif"; context.fillText(station.summary || "公开参赛作品 · 单向收录保底", 75, 270);
  context.fillStyle = "#a9483d"; context.font = "500 28px monospace"; context.fillText(`NO. ${String(station.seq).padStart(2, "0")}   TOPIC ${station.topicId}`, 75, 530);
  const link = document.createElement("a"); link.download = `see-ticket-${station.topicId}.png`; link.href = canvas.toDataURL("image/png"); link.click(); showToast("复古车票分享图已导出。");
}

function bindEvents() {
  $("#ticket").addEventListener("click", () => $("#ticket").classList.toggle("flipped"));
  $("#ride-button").addEventListener("click", jumpToStation);
  $("#skip-button").addEventListener("click", nextStation);
  $("#copy-badge").addEventListener("click", () => copyBadge().catch(() => showToast("复制失败，请手动复制页面地址。")));
  $("#copy-route").addEventListener("click", () => copyRoute().catch(() => showToast("复制失败，请手动复制页面地址。")));
  $("#export-ticket").addEventListener("click", exportTicket);
  $("#reset-passport").addEventListener("click", () => { state.visited.clear(); saveVisited(); showToast("换乘印章护照已重置。"); });
  $("#share-page").addEventListener("click", () => copyBadge().catch(() => showToast("复制失败，请手动复制页面地址。")));
  document.querySelectorAll(".mode-button").forEach((button) => button.addEventListener("click", () => {
    state.mode = button.dataset.mode;
    document.querySelectorAll(".mode-button").forEach((item) => item.classList.toggle("active", item === button));
    renderTicket(); renderMap();
  }));
}

async function boot() {
  bindEvents();
  const response = await fetch("./data/stations.json", { cache: "no-store" });
  const snapshot = await response.json();
  state.stations = snapshot.stations || [];
  state.route = parseRoute(window.location.search, new Set(state.stations.map((station) => station.topicId)));
  const from = new URLSearchParams(window.location.search).get("from");
  if (state.route.length) state.currentIndex = state.stations.findIndex((station) => station.topicId === state.route[0]);
  else if (from) state.currentIndex = Math.max(0, state.stations.findIndex((station) => station.id === from));
  else state.currentIndex = 0;
  if (state.currentIndex < 0) state.currentIndex = 0;
  markVisited(currentStation());
  $("#snapshot-status").textContent = snapshot.degraded ? `数据降级：${snapshot.degradedReason}` : `${snapshot.stats.total} 站公开快照 · ${snapshot.stats.connected} 站已核验互推`;
  renderPassport(); renderMap(); renderTicket(); renderRoute(); renderHealth(snapshot);
}

boot().catch((error) => { $("#snapshot-status").textContent = "快照读取失败，请回到 TRAE 分类页。"; showToast(error.message); });
