import { decideJump } from "./lib/gate.js";
import { buildRouteExport, parseRoute, routeLabel } from "./lib/route.js";
import { layoutIslands } from "./lib/map-layout.js";
import { renderOrbitMap } from "./lib/orbit-map.js";

const SEA_COLORS = ["track-campus", "track-tech", "track-social", "track-art"];
const FALLBACK = "https://forum.trae.cn/c/45-category/45";
const visitedKey = "see-passport-v1";
function loadVisited() {
  try {
    const parsed = JSON.parse(localStorage.getItem(visitedKey) || "[]");
    return new Set(Array.isArray(parsed) ? parsed.filter((value) => Number.isSafeInteger(value) && value > 0) : []);
  } catch {
    return new Set();
  }
}
const state = {
  preview: null,
  history: null,
  readAt: new Date().toISOString(),
  stations: [],
  relations: [],
  corrections: null,
  currentIndex: 0,
  route: [],
  mode: "loop",
  mapView: "orbit",
  compareSelection: [],
  visited: loadVisited()
};

const $ = (selector) => document.querySelector(selector);
const stationById = () => new Map(state.stations.map((station) => [station.topicId, station]));
const currentStation = () => state.stations[state.currentIndex];
const NOT_STATED = "未说明";
const PROFILE_FIELDS = [
  ["problem", "解决的问题", ["problem", "purpose", "解决的问题"]],
  ["audience", "面向对象", ["audience", "targetUser", "targetUsers", "面向对象"]],
  ["interaction", "交互形态", ["interaction", "form", "interactionForm", "交互形态"]],
  ["barrier", "使用门槛", ["barrier", "access", "usageBarrier", "使用门槛"]],
  ["technology", "技术与部署", ["technology", "deployment", "tech", "技术与部署"]],
  ["boundary", "功能边界", ["boundary", "limits", "功能边界"]]
];

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
}

function fieldValue(station, keys) {
  const profile = station?.profile && typeof station.profile === "object" ? station.profile : station;
  for (const key of keys) {
    const value = profile?.[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (Array.isArray(value) && value.length) return value.filter(Boolean).join("、");
  }
  return NOT_STATED;
}

function profileFor(station) {
  return Object.fromEntries(PROFILE_FIELDS.map(([key, , aliases]) => [key, fieldValue(station, aliases)]));
}

function archiveStatus(station) {
  if (station?.indexStatus === "indexed" || station?.status === "indexed" || station?.status === "connected") return "已登图 · 单向公开收录";
  return "尚未登图";
}

function connectionStatus(station) {
  if (station?.connectionStatus === "connected" || station?.status === "connected") return "双向航线 · 证据已核验";
  return "未完成航道核验";
}

function profileExperienceLinks(station) {
  const raw = station?.profile?.media?.experienceLinks;
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.map(safeExternalUrl).filter(Boolean))].slice(0, 5);
}

function experienceUrl(station) {
  return safeExternalUrl(station?.experienceUrl || station?.demoUrl || station?.experience?.url) || profileExperienceLinks(station)[0] || null;
}

function profileImages(station) {
  const raw = station?.profile?.media?.images;
  if (!Array.isArray(raw)) return [];
  const images = raw.map(safeExternalUrl).filter(Boolean);
  const usable = images.filter((url) => !/(?:\/emoji\/|\b(?:32x32|180x180)\b)/i.test(url));
  return [...new Set(usable)].slice(0, 6);
}

function profileVideos(station) {
  const raw = station?.profile?.media?.videos;
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.map(safeExternalUrl).filter(Boolean))].slice(0, 3);
}

function mediaLinkLabel(url, index) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    return `原帖媒体 ${index + 1} · ${host}`;
  } catch {
    return `原帖媒体 ${index + 1}`;
  }
}

async function loadProfile(station) {
  if (!station || station.profileLoaded) return;
  if (!station.profilePath) {
    station.profileLoaded = true;
    return;
  }
  const candidates = [station.profilePath];
  if (station.profilePath.startsWith("./profiles/")) candidates.push(`./data/${station.profilePath.slice(2)}`);
  for (const candidate of candidates) {
    try {
      const response = await fetch(candidate, { cache: "no-store" });
      if (response.ok) {
        station.profile = await response.json();
        break;
      }
    } catch { /* 详情失败时保留轻量索引 */ }
  }
  station.profileLoaded = true;
}

function safeExternalUrl(raw) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    return url.href;
  } catch {
    return null;
  }
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove("show"), 2800);
}

function saveVisited() {
  try { localStorage.setItem(visitedKey, JSON.stringify([...state.visited])); } catch { /* 隐私模式下仍允许继续浏览 */ }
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
  const labels = { ok: `可达 · ${station.check?.httpStatus || 200}`, unverified: "未巡检", unreachable: "不可达", timeout: "巡检超时", invalid: "链接无效" };
  return labels[stateText] || stateText;
}

function stationReason(station) {
  const related = station.similarity?.relatedTopicIds?.length || 0;
  const heterogeneous = station.heterogeneous?.length || 0;
  if (state.mode === "hidden") return "按公开帖子时间查看最新发现；收录先后不代表作品质量或推荐顺序。";
  if (state.mode === "heterogeneous" && heterogeneous) return `同题异构换乘：${heterogeneous} 条跨海域候选，均附共同文本与差异证据。`;
  if (state.mode === "related" && related) return `同频换乘：从当前作品的标题、摘要与标签中找到 ${related} 个相近站点。`;
  if (station.seq === 0) return "0 号示范站从公开作品出发；它有自己的位置，不要求其他岛屿变成同一种大陆。";
  if (station.source === "forum-index") return "来自公开赛区的单向收录；已登图不表示作者参与、推荐或背书。";
  return "一张来自群岛的公开车票，等待下一位乘客发现它的方向。";
}

function activeRouteStationIds() {
  if (state.route.length) return state.route;
  if (state.mode === "related") return currentStation()?.similarity?.relatedTopicIds || [];
  if (state.mode === "heterogeneous") return currentStation()?.heterogeneous?.map((item) => item.topicId) || [];
  if (state.mode === "hidden") {
    return [...state.stations]
      .sort((a, b) => (Date.parse(b.publishedAt || "") || -Infinity) - (Date.parse(a.publishedAt || "") || -Infinity) || a.seq - b.seq)
      .map((station) => station.topicId);
  }
  return state.stations.map((station) => station.topicId);
}

function renderTicket() {
  const station = currentStation();
  if (!station) return;
  const profile = profileFor(station);
  const status = archiveStatus(station);
  const demo = experienceUrl(station);
  const trackLabel = `${station.officialTrack || "官方赛道未说明"} · SEE主题：${station.seeTheme || station.track || NOT_STATED}`;
  $("#ticket-seq").textContent = `NO. ${String(station.seq).padStart(2, "0")}`;
  $("#ticket-title").textContent = station.title;
  $("#ticket-summary").textContent = station.summary || "原帖未提供摘要；打开原始来源查看完整介绍。";
  $("#ticket-track").textContent = trackLabel;
  $("#ticket-track-official")?.replaceChildren(document.createTextNode(station.officialTrack || NOT_STATED));
  $("#ticket-status").textContent = status;
  $("#back-id").textContent = `TOPIC ${station.topicId}`;
  $("#ticket-reason").textContent = stationReason(station);
  $("#ticket-problem").textContent = profile.problem;
  $("#ticket-audience").textContent = profile.audience;
  $("#ticket-interaction").textContent = profile.interaction;
  $("#ticket-barrier").textContent = profile.barrier;
  $("#ticket-technology").textContent = profile.technology;
  $("#ticket-boundary").textContent = profile.boundary;
  $("#ticket-status-detail").textContent = `${status}；${connectionStatus(station)}`;
  $("#ticket-tags").textContent = station.tags?.length ? station.tags.join(" · ") : NOT_STATED;
  const profileText = station.profile?.content?.excerpt || "原帖详情尚未进入本地档案。";
  $("#profile-excerpt").textContent = station.profile?.collectionStatus === "ok" ? profileText : "原帖详情暂不可用，当前保留轻量索引。";
  renderProfileMedia(station);
  $("#ticket-check").textContent = `${checkText(station)}${station.check?.reason ? ` / ${station.check.reason}` : ""}`;
  $("#ticket-checked").textContent = station.lastCheckedAt ? formatDate(station.lastCheckedAt) : "尚未检查";
  const authorLine = station.author ? `创作者：${station.author}` : "创作者公开身份：未说明";
  const authorNode = $("#ticket-author");
  if (authorNode) authorNode.textContent = authorLine;
  const rideButton = $("#ride-button");
  rideButton.textContent = demo ? "打开公开体验" : "暂无公开体验入口";
  rideButton.disabled = !demo;
  $("#action-hint").textContent = demo
    ? `${status}；体验入口是否可达取决于最近一次巡检。`
    : `${status}；原帖没有提供可核验的公开体验入口。可以查看原帖证据。`;
  $("#route-status").textContent = state.route.length ? `速通专列 · ${state.route.length} 站` : state.mode === "loop" ? "自由漫游" : $(".mode-button.active strong")?.textContent || "自由漫游";
  renderCompare();
}

function renderProfileMedia(station) {
  const media = station.profile?.media || { images: [], videos: [], experienceLinks: [] };
  const images = profileImages(station);
  const videos = profileVideos(station);
  const experiences = profileExperienceLinks(station);
  const mediaCount = (media.images?.length || 0) + (media.videos?.length || 0);
  $("#profile-media").innerHTML = mediaCount
    ? `<div class="profile-media-count">原帖公开媒体：${media.images?.length || 0} 张图片 · ${media.videos?.length || 0} 个视频。图片只取安全 HTTP(S) 原帖地址；未复制到 SEE。</div><div class="profile-image-grid">${images.map((url, index) => `<a class="profile-image-link" href="${FALLBACK}" data-see-media-target="${escapeHtml(url)}" data-see-topic-id="${station.topicId}" aria-label="${escapeHtml(mediaLinkLabel(url, index))}"><img loading="lazy" referrerpolicy="no-referrer" src="${escapeHtml(url)}" alt="${escapeHtml(mediaLinkLabel(url, index))}" /><span>${escapeHtml(mediaLinkLabel(url, index))}</span></a>`).join("")}</div>${videos.length ? `<div class="profile-video-links"><span>原帖视频</span>${videos.map((url, index) => `<a href="${FALLBACK}" data-see-media-target="${escapeHtml(url)}" data-see-topic-id="${station.topicId}">查看视频 ${index + 1} ↗</a>`).join(" ")}</div>` : ""}`
    : "原帖未提供可展示图片或视频。";
  $("#profile-links").innerHTML = experiences.length
    ? `<span>公开体验入口</span>${experiences.map((url, index) => `<a href="${FALLBACK}" data-see-media-target="${escapeHtml(url)}" data-see-topic-id="${station.topicId}">体验入口 ${index + 1} ↗</a>`).join(" ")}`
    : "暂无独立体验入口；原帖地址仍可查看。";
}

function formatDate(raw) {
  if (!raw) return NOT_STATED;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? NOT_STATED : date.toLocaleString("zh-CN");
}

function renderRelationMap() {
  const current = currentStation();
  const map = $("#line-map");
  if (!map) return;
  const layout = layoutIslands(state.stations, state.relations, { width: 1200, height: 760 });
  const stationsById = stationById();
  const nodeById = new Map(layout.nodes.map((node) => [node.topicId, node]));
  const bounds = new Map();
  for (const node of layout.nodes) {
    const currentBounds = bounds.get(node.component) || { minX: node.x, minY: node.y, maxX: node.x, maxY: node.y, count: 0 };
    currentBounds.minX = Math.min(currentBounds.minX, node.x); currentBounds.maxX = Math.max(currentBounds.maxX, node.x);
    currentBounds.minY = Math.min(currentBounds.minY, node.y); currentBounds.maxY = Math.max(currentBounds.maxY, node.y); currentBounds.count += 1;
    bounds.set(node.component, currentBounds);
  }
  const regions = [...bounds.entries()].filter(([, value]) => value.count > 1).map(([component, value], index) => {
    const x = Math.max(12, value.minX - 40); const y = Math.max(12, value.minY - 38);
    const width = Math.min(layout.width - x - 12, Math.max(92, value.maxX - value.minX + 80));
    const height = Math.min(layout.height - y - 12, Math.max(72, value.maxY - value.minY + 76));
    return `<ellipse class="island-region region-${index % 4}" cx="${(x + width / 2).toFixed(1)}" cy="${(y + height / 2).toFixed(1)}" rx="${(width / 2).toFixed(1)}" ry="${(height / 2).toFixed(1)}"><title>文本相似候选聚集 · ${value.count} 站</title></ellipse>`;
  }).join("");
  const links = layout.edges.map((edge) => {
    const from = nodeById.get(edge.fromTopicId); const to = nodeById.get(edge.toTopicId);
    if (!from || !to) return "";
    const weight = Math.max(0.18, Math.min(0.66, 0.18 + edge.score * 1.4));
    const title = `${edge.kind} · ${edge.algorithm} · score ${edge.score.toFixed(4)} · 共同词：${edge.sharedTerms.join("、") || "未列出"} · ${edge.sourceUrls?.from || ""} ↔ ${edge.sourceUrls?.to || ""}`;
    return `<line class="relation-link" x1="${from.x.toFixed(1)}" y1="${from.y.toFixed(1)}" x2="${to.x.toFixed(1)}" y2="${to.y.toFixed(1)}" style="--link-opacity:${weight.toFixed(2)}"><title>${escapeHtml(title)}</title></line>`;
  }).join("");
  const islandButtons = layout.nodes.map((node) => {
    const station = stationsById.get(node.topicId);
    if (!station) return "";
    const number = String(station.seq).padStart(2, "0");
    const selected = station.topicId === current?.topicId;
    const nodeStatus = `${archiveStatus(station)} · ${checkText(station)}`;
    const nodeLabel = `NO. ${number} · ${station.title} · ${nodeStatus} · ${node.degree} 条文本相似候选边`;
    const diameter = Math.min(52, 30 + Math.sqrt(node.degree) * 5);
    return `<button class="mini-station ${station.topicId === 616505 ? "hub" : ""} ${selected ? "current" : ""} ${state.visited.has(station.topicId) ? "visited" : ""} ${node.degree ? "connected-by-text" : "isolated"}" data-topic-id="${station.topicId}" style="--node-x:${(node.x / layout.width * 100).toFixed(3)}%;--node-y:${(node.y / layout.height * 100).toFixed(3)}%;--node-size:${diameter.toFixed(1)}px" title="${escapeHtml(nodeLabel)}" aria-label="${escapeHtml(nodeLabel)}" aria-pressed="${selected}" aria-current="${selected ? "true" : "false"}" type="button"><b>${number}</b><span>${escapeHtml(station.title)}</span></button>`;
  }).join("");
  const relationTotal = layout.edges.length;
  const isolated = layout.nodes.filter((node) => node.degree === 0).length;
  map.innerHTML = `<svg class="relation-web" viewBox="0 0 ${layout.width} ${layout.height}" role="img" aria-label="${state.stations.length} 个公开作品节点，${relationTotal} 条文本相似候选边；线条不表示作者合作或互链">${regions}${links}</svg><div class="island-nodes" role="list" aria-label="作品节点，共 ${layout.nodes.length} 站">${islandButtons}</div><div class="map-caption"><span><i class="map-line-sample"></i>文本相似候选（算法观察）</span><span>${relationTotal} 条边 · ${layout.components} 个连通分量 · ${isolated} 站无候选边</span></div>`;
  map.querySelectorAll(".mini-station").forEach((button) => button.addEventListener("click", () => selectStation(Number(button.dataset.topicId))));
}

function renderMap() {
  if (state.mapView === "relation") {
    renderRelationMap();
    return;
  }
  renderOrbitMap($("#line-map"), state.stations, {
    selectedTopicId: currentStation()?.topicId,
    visitedTopicIds: [...state.visited],
    routeTopicIds: state.route,
    onSelect: selectStation
  });
}

function renderDiscovery() {
  const feed = $("#discovery-feed");
  if (!feed) return;
  const stations = [...state.stations].sort((a, b) => {
    const aTime = Date.parse(a.publishedAt || "") || -Infinity;
    const bTime = Date.parse(b.publishedAt || "") || -Infinity;
    return bTime - aTime || a.seq - b.seq;
  }).slice(0, 8);
  $("#discovery-count").textContent = `${state.stations.length} 站公开收录`;
  feed.innerHTML = stations.map((station, index) => `<article class="discovery-card ${station.topicId === currentStation()?.topicId ? "active" : ""}" data-discovery-id="${station.topicId}"><div class="discovery-index">${String(station.seq).padStart(2, "0")}</div><div class="discovery-body"><div class="discovery-topline"><span>${escapeHtml(station.track || "未标注海域")}</span><time>${station.publishedAt ? escapeHtml(formatDate(station.publishedAt)) : "发布时间未说明"}</time></div><h3>${escapeHtml(station.title)}</h3><p>${escapeHtml(station.summary || "原帖未提供摘要，打开原始来源查看完整介绍。")}</p><div class="discovery-meta"><span>${archiveStatus(station)}</span><span>${checkText(station)}</span></div></div></article>`).join("");
  feed.querySelectorAll("[data-discovery-id]").forEach((card) => card.addEventListener("click", () => selectStation(Number(card.dataset.discoveryId))));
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
    list.innerHTML = "<li>当前显示按站序浏览</li>";
    return;
  }
  list.innerHTML = state.route.map((id) => `<li>${escapeHtml(map.get(id)?.title || `站点 ${id}`)}</li>`).join("");
}

function renderHealth(snapshot) {
  const seaCounts = [...new Set(state.stations.map((station) => station.track || "未标注海域"))].map((track) => ({ label: track, count: state.stations.filter((station) => (station.track || "未标注海域") === track).length }));
  const maxSea = Math.max(1, ...seaCounts.map((item) => item.count));
  $("#track-bars").innerHTML = seaCounts.length
    ? seaCounts.map((item) => `<div class="bar-row"><span class="bar-label">${escapeHtml(item.label)}</span><div class="bar-track"><div class="bar-fill red" style="width:${Math.max(3, item.count / maxSea * 100)}%"></div></div><span class="bar-value">${item.count}</span></div>`).join("")
    : '<span class="muted">暂无足够站点形成海域分布</span>';
  const states = ["ok", "unverified", "unreachable", "timeout", "invalid"].map((key) => ({ key, count: state.stations.filter((station) => station.check?.state === key).length }));
  const maxCheck = Math.max(1, ...states.map((item) => item.count));
  $("#check-bars").innerHTML = states.map((item) => `<div class="bar-row"><span class="bar-label">${item.key}</span><div class="bar-track"><div class="bar-fill ${item.key === 'ok' ? 'green' : item.key === 'unverified' ? 'yellow' : 'blue'}" style="width:${Math.max(3, item.count / maxCheck * 100)}%"></div></div><span class="bar-value">${item.count}</span></div>`).join("");
  const connected = snapshot.stats.connected;
  const total = snapshot.stats.total || 1;
  const linkOk = snapshot.stats.linkOk || 0;
  $("#connection-donut").style.background = "none";
  $("#connection-donut b").textContent = `${snapshot.stats.indexed}`;
  $("#connection-copy").textContent = `已登图作品 ${snapshot.stats.indexed} · 双向航线 ${connected} · 尚未核验 ${Math.max(0, snapshot.stats.indexed - connected)} · 可达 ${linkOk}/${total}`;
  $("#refresh-time").textContent = `快照生成 ${new Date(snapshot.generatedAt).toLocaleString("zh-CN")} · 页面读取 ${new Date(state.readAt).toLocaleString("zh-CN")}`;
  $("#hero-total") && ($("#hero-total").textContent = snapshot.stats.total);
  $("#hero-pages") && ($("#hero-pages").textContent = snapshot.source?.pagesFetched || 0);
  $("#hero-connected") && ($("#hero-connected").textContent = snapshot.stats.connected);
}

function selectStation(topicId) {
  const index = state.stations.findIndex((station) => station.topicId === topicId);
  if (index < 0) return;
  state.currentIndex = index;
  const selectedStation = state.stations[index];
  renderTicket();
  loadProfile(selectedStation).then(() => {
    if (currentStation()?.topicId === selectedStation.topicId) renderTicket();
  });
  markVisited(state.stations[index]);
  $("#ticket").classList.remove("flipped");
  renderTicket();
  renderMap();
  renderDiscovery();
  renderCorrectionForm();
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
  const demo = experienceUrl(station);
  if (!demo) {
    showToast("该作品暂无公开体验入口，请查看原帖证据。");
    return;
  }
  window.open(demo, "_blank", "noopener,noreferrer");
  markVisited(station);
  showToast("已打开原帖公开体验入口；SEE 未独立巡检此外链。");
}

function jumpToSource() {
  const station = currentStation();
  if (!station?.url) return;
  const decision = decideJump(station.url, station.check, FALLBACK);
  if (decision.action === "open") {
    markVisited(station);
    window.open(decision.url, "_blank", "noopener,noreferrer");
    showToast("原帖证据已打开。");
  } else {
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

function exportRoute() {
  const ids = state.route.length ? state.route : activeRouteStationIds().slice(0, 3);
  if (!ids.length) { showToast("当前没有可导出的路线。"); return; }
  const payload = buildRouteExport({
    route: ids,
    stations: state.stations,
    snapshotGeneratedAt: window.__seeSnapshot?.generatedAt || null,
    relations: state.relations,
    generatedAt: new Date().toISOString()
  });
  downloadJson(`see-route-${payload.topicIds.join("-") || "empty"}.json`, payload);
  showToast("路线 JSON 已下载；文件包含公开来源和快照时间。");
}

function renderCorrectionForm() {
  const select = $("#correction-topic");
  if (!select) return;
  const currentId = currentStation()?.topicId;
  select.innerHTML = state.stations.map((station) => `<option value="${station.topicId}" ${station.topicId === currentId ? "selected" : ""}>NO. ${String(station.seq).padStart(2, "0")} · ${escapeHtml(station.title)}</option>`).join("");
  const entryCount = state.corrections?.entries?.length || 0;
  $("#correction-count").textContent = `公开处理记录 ${entryCount} 条`;
  $("#correction-status").textContent = state.corrections?.contact?.configured
    ? `当前快照公开记录 ${entryCount} 条；生成的请求仍需通过配置的公开渠道提交。`
    : `公开处理记录 ${entryCount} 条；公开接收地址尚未配置，下载文件不会自动提交。`;
}

function exportCorrectionRequest() {
  const topicId = Number($("#correction-topic")?.value);
  const station = stationById().get(topicId);
  const requestType = $("#correction-type")?.value;
  const claim = $("#correction-claim")?.value.trim();
  const rawEvidenceUrl = $("#correction-evidence")?.value.trim();
  const evidenceUrl = rawEvidenceUrl ? safeExternalUrl(rawEvidenceUrl) : null;
  const requesterNote = $("#correction-note")?.value.trim() || null;
  if (!station || !["correction", "update", "removal"].includes(requestType) || !claim || (rawEvidenceUrl && !evidenceUrl)) {
    showToast("请确认作品、请求类型和请求说明；如填写证据链接，需为有效 HTTP(S) URL。");
    return;
  }
  const request = {
    schemaVersion: 1,
    kind: "see-correction-request",
    requestId: globalThis.crypto?.randomUUID?.() || `see-${Date.now()}-${topicId}`,
    createdAt: new Date().toISOString(),
    topicId,
    requestType,
    claim,
    evidenceUrl,
    requesterNote,
    snapshotGeneratedAt: window.__seeSnapshot?.generatedAt || null,
    currentStation: { title: station.title, sourceUrl: safeExternalUrl(station.url) },
    submission: { state: "not-submitted", contactConfigured: Boolean(state.corrections?.contact?.configured) },
    disclaimer: "此文件仅在本机生成，不会自动发送或建立处理记录；仅填写你同意放入此 JSON 的公开信息。"
  };
  downloadJson(`see-correction-${topicId}-${requestType}.json`, request);
  showToast("请求 JSON 已下载，尚未提交给维护者。");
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

function selectedStations() {
  const byId = stationById();
  return state.compareSelection.map((id) => byId.get(id)).filter(Boolean);
}

function compareValue(station, key) {
  if (key === "title") return station.title || NOT_STATED;
  if (key === "track") return station.track || NOT_STATED;
  if (key === "status") return archiveStatus(station);
  if (key === "check") return checkText(station);
  if (key === "publishedAt") return station.publishedAt ? formatDate(station.publishedAt) : NOT_STATED;
  if (key === "experience") return safeExternalUrl(experienceUrl(station)) || NOT_STATED;
  if (key === "source") return safeExternalUrl(station.url) || NOT_STATED;
  return profileFor(station)[key] || NOT_STATED;
}

function comparePayload(stations = selectedStations()) {
  const fields = [
    ["解决的问题", "problem"], ["面向对象", "audience"], ["交互形态", "interaction"],
    ["使用门槛", "barrier"], ["技术与部署", "technology"], ["功能边界", "boundary"],
    ["赛道", "track"], ["收录状态", "status"], ["可达性巡检", "check"],
    ["原帖发布时间", "publishedAt"], ["公开体验入口", "experience"], ["原始证据", "source"]
  ];
  const values = Object.fromEntries(fields.map(([label, key]) => [key, stations.map((station) => compareValue(station, key))]));
  const same = []; const different = []; const unknown = [];
  for (const [label, key] of fields.slice(0, 9)) {
    const row = values[key];
    if (row.every((value) => value === NOT_STATED)) unknown.push(label);
    else if (new Set(row).size === 1) same.push({ label, value: row[0] });
    else different.push({ label, values: row });
  }
  return {
    schemaVersion: 1,
    kind: "see-comparison-ticket",
    generatedAt: new Date().toISOString(),
    snapshotGeneratedAt: window.__seeSnapshot?.generatedAt || null,
    topicIds: stations.map((station) => station.topicId),
    stations: stations.map((station) => ({ seq: station.seq, topicId: station.topicId, title: station.title, sourceUrl: safeExternalUrl(station.url), experienceUrl: experienceUrl(station), profile: profileFor(station), status: archiveStatus(station), check: station.check || null })),
    comparison: { same, different, unknown },
    disclaimer: "结论仅描述可观察字段，不代表质量排名、作者授权或推荐。"
  };
}

function renderDiff(diff) {
  const summary = $("#diff-summary");
  const time = $("#diff-time");
  const note = $("#diff-note");
  if (!summary || !time || !note) return;
  if (!diff || !diff.summary) {
    time.textContent = "暂无基准";
    summary.innerHTML = "<span>首次快照或暂无变化报告</span>";
    note.textContent = "下一次成功 refresh 后会生成可追溯的新增、字段变化和状态变化报告。";
    return;
  }
  const item = diff.summary;
  time.textContent = diff.previousGeneratedAt ? `对比 ${formatDate(diff.previousGeneratedAt)}` : "首次建档";
  summary.innerHTML = [
    [diff.previousGeneratedAt ? "新增" : "纳入基线", diff.previousGeneratedAt ? (item.added || 0) : (item.baseline || item.added || 0)],
    ["字段变化", item.changed || 0],
    ["状态变化", item.statusChanged || 0],
    ["暂未判断", item.unknown || 0]
  ].map(([label, value]) => `<span><b>${value}</b>${label}</span>`).join("");
  note.textContent = diff.entries?.length
    ? (diff.previousGeneratedAt ? `本轮记录 ${diff.entries.length} 项变化；页面只描述原帖或巡检字段发生变化，不断言软件功能已经改变。` : `首次建档：${item.baseline || diff.entries.length} 项纳入基线，不表示本轮突然新增。`)
    : "本轮没有观察到字段或状态变化。";
}

function renderCompare() {
  const picker = $("#compare-picker");
  if (!picker) return;
  const selected = new Set(state.compareSelection);
  picker.innerHTML = state.stations.map((station) => {
    const title = escapeHtml(station.title);
    const status = escapeHtml(archiveStatus(station));
    return `<label class="compare-option"><input type="checkbox" data-compare-id="${station.topicId}" ${selected.has(station.topicId) ? "checked" : ""}><span><strong>${title}</strong><small>NO. ${String(station.seq).padStart(2, "0")} · ${status}</small></span></label>`;
  }).join("");
  picker.querySelectorAll("input[data-compare-id]").forEach((input) => input.addEventListener("change", () => {
    const id = Number(input.dataset.compareId);
    if (input.checked) {
      if (state.compareSelection.length >= 3) { input.checked = false; showToast("最多选择 3 站。"); return; }
      state.compareSelection.push(id);
    } else {
      state.compareSelection = state.compareSelection.filter((item) => item !== id);
    }
    renderCompare();
  }));
  const stations = selectedStations();
  $("#compare-count").textContent = stations.length ? `已选 ${stations.length} / 3 站` : "选择 2～3 站";
  const output = $("#compare-output");
  if (stations.length < 2) {
    output.innerHTML = '<p class="empty-state">请选择至少 2 站，生成并排对照。</p>';
    $("#compare-meta").textContent = "";
    return;
  }
  const payload = comparePayload(stations);
  const rows = [
    ["解决的问题", "problem"], ["面向对象", "audience"], ["交互形态", "interaction"], ["使用门槛", "barrier"], ["技术与部署", "technology"], ["功能边界", "boundary"], ["赛道", "track"], ["收录状态", "status"], ["可达性巡检", "check"], ["原帖发布时间", "publishedAt"], ["公开体验入口", "experience"], ["原始证据", "source"]
  ];
  output.innerHTML = `<div class="compare-table-wrap"><table class="compare-table"><thead><tr><th>观察维度</th>${stations.map((station) => `<th><span>NO. ${String(station.seq).padStart(2, "0")}</span>${escapeHtml(station.title)}</th>`).join("")}</tr></thead><tbody>${rows.map(([label, key]) => `<tr><th>${label}</th>${stations.map((station) => { const value = compareValue(station, key); const link = key === "source" || key === "experience"; return `<td>${link && value !== NOT_STATED ? `<a href="${FALLBACK}" data-see-topic-id="${station.topicId}" data-see-target="${escapeHtml(value)}">${escapeHtml(value)}</a>` : escapeHtml(value)}</td>`; }).join("")}</tr>`).join("")}</tbody></table></div><div class="compare-findings"><div><span>相同点</span><p>${payload.comparison.same.length ? payload.comparison.same.map((item) => `${escapeHtml(item.label)}：${escapeHtml(item.value)}`).join("；") : NOT_STATED}</p></div><div><span>差异点</span><p>${payload.comparison.different.length ? payload.comparison.different.map((item) => `${escapeHtml(item.label)}`).join("、") : NOT_STATED}</p></div><div><span>未说明</span><p>${payload.comparison.unknown.length ? payload.comparison.unknown.map(escapeHtml).join("、") : "无"}</p></div></div>`;
  $("#compare-meta").textContent = `基于快照 ${window.__seeSnapshot?.generatedAt ? formatDate(window.__seeSnapshot.generatedAt) : NOT_STATED} 生成；结论仅描述可观察字段，不代表质量排名。`;
}

function downloadJson(filename, value) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json;charset=utf-8" });
  const link = document.createElement("a");
  link.download = filename; link.href = URL.createObjectURL(blob); link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 0);
}

function exportCompare() {
  const stations = selectedStations();
  if (stations.length < 2) { showToast("请先选择至少 2 站。"); return; }
  downloadJson(`see-compare-${stations.map((station) => station.topicId).join("-")}.json`, comparePayload(stations));
  showToast("对照 JSON 已导出。");
}

function printCompare() {
  if (selectedStations().length < 2) { showToast("请先选择至少 2 站。"); return; }
  document.body.classList.add("print-compare");
  window.print();
  setTimeout(() => document.body.classList.remove("print-compare"), 500);
}

function bindEvents() {
  const handleNodeKey = (event) => {
    const node = event.target.closest(".mini-station");
    if (!node) return;
    if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
      event.preventDefault();
      selectStation(Number(node.dataset.topicId));
    }
  };
  document.addEventListener("keydown", handleNodeKey);
  document.addEventListener("click", (event) => {
    const mediaLink = event.target.closest("a[data-see-media-target]");
    if (mediaLink) {
      event.preventDefault();
      const target = safeExternalUrl(mediaLink.dataset.seeMediaTarget);
      if (!target) { showToast("该媒体链接不是安全 HTTP(S) URL。"); return; }
      window.open(target, "_blank", "noopener,noreferrer");
      showToast("已打开原帖媒体/公开体验链接；SEE 未独立巡检此目标。");
      return;
    }
    const link = event.target.closest("a[data-see-target]");
    if (!link) return;
    event.preventDefault();
    const station = stationById().get(Number(link.dataset.seeTopicId)) || currentStation();
    const rawTarget = link.dataset.seeMediaTarget || link.dataset.seeTarget;
    const decision = decideJump(rawTarget, station?.check, FALLBACK);
    if (decision.action === "open") window.open(decision.url, "_blank", "noopener,noreferrer");
    else window.location.href = decision.url;
  });
  $("#ticket").addEventListener("click", () => $("#ticket").classList.toggle("flipped"));
  $("#ticket").addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); $("#ticket").classList.toggle("flipped"); } });
  $("#ride-button").addEventListener("click", jumpToStation);
  $("#source-button").addEventListener("click", jumpToSource);
  $("#skip-button").addEventListener("click", nextStation);
  $("#copy-badge").addEventListener("click", () => copyBadge().catch(() => showToast("复制失败，请手动复制页面地址。")));
  $("#copy-route").addEventListener("click", () => copyRoute().catch(() => showToast("复制失败，请手动复制页面地址。")));
  $("#export-route")?.addEventListener("click", exportRoute);
  $("#export-correction")?.addEventListener("click", exportCorrectionRequest);
  $("#export-ticket").addEventListener("click", exportTicket);
  $("#export-compare").addEventListener("click", exportCompare);
  $("#print-compare").addEventListener("click", printCompare);
  $("#reset-passport").addEventListener("click", () => { state.visited.clear(); saveVisited(); showToast("换乘印章护照已重置。"); });
  $("#share-page").addEventListener("click", () => { if (selectedStations().length >= 2) printCompare(); else copyBadge().catch(() => showToast("复制失败，请手动复制页面地址。")); });
  document.querySelectorAll("[data-map-view]").forEach((button) => button.addEventListener("click", () => {
    state.mapView = button.dataset.mapView;
    document.querySelectorAll("[data-map-view]").forEach((item) => item.classList.toggle("active", item === button));
    renderMap();
  }));
  document.querySelectorAll(".mode-button").forEach((button) => button.addEventListener("click", () => {
    state.mode = button.dataset.mode;
    document.querySelectorAll(".mode-button").forEach((item) => item.classList.toggle("active", item === button));
    renderTicket(); renderMap();
  }));
}

async function boot() {
  bindEvents();
  let snapshot;
  let offlineSnapshot = false;
  try {
    const response = await fetch("./data/stations.json", { cache: "no-store" });
    if (!response.ok) throw new Error(`快照读取失败（HTTP ${response.status}）`);
    snapshot = await response.json();
  } catch (error) {
    snapshot = window.SEE_INLINE_SNAPSHOT || window.__SEE_BOOTSTRAP__;
    offlineSnapshot = Boolean(snapshot);
    if (!snapshot) throw error;
  }
  let diff = window.SEE_INLINE_DIFF || null;
  let preview = null;
  let relations = [];
  let corrections = null;
  try {
    const [diffResponse, previewResponse, relationsResponse, correctionsResponse, historyResponse] = await Promise.all([
      fetch("./data/diff.json", { cache: "no-store" }),
      fetch("./data/preview.json", { cache: "no-store" }),
      fetch("./data/relations.json", { cache: "no-store" }),
      fetch("./data/corrections.json", { cache: "no-store" }),
      fetch("./data/patrol-history.json", { cache: "no-store" })
    ]);
    if (diffResponse.ok) diff = await diffResponse.json();
    if (previewResponse.ok) preview = await previewResponse.json();
    if (relationsResponse.ok) { const data = await relationsResponse.json(); relations = Array.isArray(data) ? data : data.relations || []; }
    if (correctionsResponse.ok) corrections = await correctionsResponse.json();
    if (historyResponse.ok) state.history = await historyResponse.json();
  } catch {
    preview = null;
  }
  window.__seeSnapshot = snapshot;
  state.preview = preview;
  state.relations = relations;
  state.corrections = corrections;
  state.stations = snapshot.stations || [];
  state.route = parseRoute(window.location.search, new Set(state.stations.map((station) => station.topicId)));
  const from = new URLSearchParams(window.location.search).get("from");
  if (state.route.length) state.currentIndex = state.stations.findIndex((station) => station.topicId === state.route[0]);
  else if (from) state.currentIndex = Math.max(0, state.stations.findIndex((station) => station.id === from));
  else state.currentIndex = 0;
  if (state.currentIndex < 0) state.currentIndex = 0;
  if (state.currentIndex >= state.stations.length) state.currentIndex = 0;
  await loadProfile(currentStation());
  renderTicket();
  markVisited(currentStation());
  const checkedTimes = state.stations.map((station) => station.lastCheckedAt).filter(Boolean).map((value) => new Date(value).getTime()).filter(Number.isFinite);
  const latestChecked = checkedTimes.length ? new Date(Math.max(...checkedTimes)).toISOString() : null;
  $("#snapshot-status").textContent = offlineSnapshot
    ? `离线快照 · ${snapshot.stats.total} 站 · 生成于 ${formatDate(snapshot.generatedAt)}`
    : snapshot.degraded ? `沿用上一版快照：${snapshot.degradedReason}` : `${snapshot.stats.total} 站公开快照 · ${snapshot.stats.connected} 站双向链接已核验`;
  $("#snapshot-generated").textContent = formatDate(snapshot.generatedAt);
  $("#snapshot-scope").textContent = `公开赛区前 ${snapshot.source?.pagesFetched || 0} 页 · ${snapshot.stats?.total || 0} 站`;
  const patrolEntry = state.history?.entries?.at(-1);
  $("#snapshot-checked").textContent = patrolEntry?.generatedAt ? `最近成功巡检 ${formatDate(patrolEntry.generatedAt)}` : "尚无独立巡检记录";
  $("#snapshot-note").textContent = offlineSnapshot
    ? "当前使用随发布包附带的离线快照；恢复网络后可打开原帖和体验入口。"
    : snapshot.degraded
    ? `本次采集失败，当前沿用上一版正式索引：${snapshot.degradedReason}`
    : `正式索引保持原子发布；${preview?.stations?.length || 0} 个临时预览站等待下一次成功快照确认。页面不会在浏览时临时抓取论坛。`;
  renderPassport(); renderMap(); renderDiscovery(); renderTicket(); renderRoute(); renderHealth(snapshot); renderDiff(diff); renderCorrectionForm();
}

boot().catch((error) => { $("#snapshot-status").textContent = "快照读取失败，请回到 TRAE 分类页。"; showToast(error.message); });
