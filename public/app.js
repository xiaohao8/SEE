import { decideJump } from "./lib/gate.js";
import { pickNextBlindbox, blindboxProgress, blindboxSummary } from "./lib/blindbox.js";
import { buildComparison } from "./lib/compare.js";
import { highlightNeighborhood } from "./lib/highlight.js";
import { buildRouteExport, parseRoute, routeLabel } from "./lib/route.js";
import { layoutIslands } from "./lib/map-layout.js";
import { buildMapScene, computeSearchHitIds, normalizeMapInput } from "./lib/map-scene.js";
import {
  buildExport as buildIntakeExport,
  commitSubmissions,
  loadSubmissions,
  mergeIntake,
  parseBatchText,
  saveSubmissions,
  validateEntry
} from "./lib/intake.js";

const SEA_COLORS = ["track-campus", "track-tech", "track-social", "track-art"];
const FALLBACK = "https://forum.trae.cn/c/45-category/45";
const GITHUB_WORKS_URL = "https://raw.githubusercontent.com/xiaohao8/SEE/main/public/data/github-works.json";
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
  relationsMeta: null,
  corrections: null,
  currentIndex: 0,
  route: [],
  mode: "loop",
  mapView: "orbit",
  mapEntranceView: "",
  compareSelection: [],
  compareFilter: { q: "", source: "all", track: "all", check: "all", edges: "all", experience: "all" },
  compareSort: "seq",
  compareProfileLoading: false,
  visited: loadVisited(),
  blindboxDrawn: [],
  blindboxCurrent: null
};
// 抽签只切焦点、不弹观察舱时用的一次性开关
let suppressDrawerOnce = false;

const $ = (selector) => document.querySelector(selector);
const stationById = () => new Map(state.stations.map((station) => [station.topicId, station]));
const currentStation = () => state.stations[state.currentIndex];
const NOT_STATED = "—";

function queueMapEntrance(map, view) {
  if (!map || map.dataset.entranceView !== view) return;
  if (map.classList.contains("map-entrance-complete") || map.classList.contains("map-reveal-run")) return;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (map.dataset.entranceView !== view) return;
      map.classList.add("map-reveal-run");
      window.setTimeout(() => map.classList.add("map-entrance-complete"), 920);
    });
  });
}

function chunkArray(list, size) {
  const chunks = [];
  for (let index = 0; index < list.length; index += size) chunks.push(list.slice(index, index + size));
  return chunks.length ? chunks : [[]];
}

function scheduleMapBatch(callback) {
  if (typeof window.requestIdleCallback === "function") {
    window.requestIdleCallback(callback, { timeout: 240 });
  } else {
    window.requestAnimationFrame(callback);
  }
}

function mountMapBatches(map, nodeHost, nodeChunks, linkHost, linkChunks, onDone) {
  if (!map || !nodeHost || !linkHost) return;
  const batches = Math.max(nodeChunks.length, linkChunks.length, 1);
  let index = 0;
  const run = () => {
    if (!map.isConnected) return;
    if (nodeChunks[index]?.length) nodeHost.insertAdjacentHTML("beforeend", nodeChunks[index].join(""));
    if (linkChunks[index]?.length) linkHost.insertAdjacentHTML("beforeend", linkChunks[index].join(""));
    index += 1;
    if (index < batches) scheduleMapBatch(run);
    else onDone?.();
  };
  scheduleMapBatch(run);
}

let relationRenderToken = 0;
const islandLayoutCache = new Map();

function islandLayoutSignature(stations, relations, options) {
  return [
    stations.length,
    stations.map((station) => station.topicId).join(","),
    relations.length,
    relations.map((relation) => `${Number(relation.fromTopicId ?? relation.from)}:${Number(relation.toTopicId ?? relation.to)}:${Number(relation.score) || 0}`).join(","),
    options.width,
    options.height,
    options.padding,
    options.iterations
  ].join("|");
}

function getCachedIslandLayout(stations, relations, options) {
  const key = islandLayoutSignature(stations, relations, options);
  const cached = islandLayoutCache.get(key);
  const layout = cached ? structuredClone(cached) : layoutIslands(stations, relations, options);
  if (!cached) {
    islandLayoutCache.set(key, structuredClone(layout));
    if (islandLayoutCache.size > 4) islandLayoutCache.delete(islandLayoutCache.keys().next().value);
  }
  return layout;
}

let ticketDrawerTrigger = null;

function openTicketDrawer() {
  const drawer = $("#ticket-drawer");
  if (!drawer) return;
  if (!document.body.classList.contains("ticket-drawer-open")) {
    const active = document.activeElement;
    const currentId = currentStation()?.topicId;
    const currentNode = currentId
      ? document.querySelector(`#line-map .mini-station[data-topic-id="${currentId}"]`)
      : null;
    ticketDrawerTrigger =
      active && active !== document.body && !active.closest?.("#ticket-drawer")
        ? active
        : currentNode;
  }
  document.body.classList.add("ticket-drawer-open");
  drawer.setAttribute("aria-hidden", "false");
  drawer.removeAttribute("inert");
  setTicketDrawerBackground(true);
  const focusables = ticketFocusableElements(drawer);
  (focusables[0] || drawer).focus({ preventScroll: true });
}

function closeTicketDrawer() {
  const drawer = $("#ticket-drawer");
  document.body.classList.remove("ticket-drawer-open");
  if (drawer) {
    drawer.setAttribute("aria-hidden", "true");
    drawer.setAttribute("inert", "");
  }
  setTicketDrawerBackground(false);
  const trigger = ticketDrawerTrigger;
  ticketDrawerTrigger = null;
  if (trigger?.isConnected) {
    trigger.focus({ preventScroll: true });
    return;
  }
  const currentId = currentStation()?.topicId;
  document.querySelector(`#line-map .mini-station[data-topic-id="${currentId}"]`)?.focus({
    preventScroll: true
  });
}

function ticketFocusableElements(drawer) {
  if (!drawer) return [];
  return [...drawer.querySelectorAll(
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )].filter((element) => element.getClientRects().length > 0);
}

function setTicketDrawerBackground(hidden) {
  const drawer = $("#ticket-drawer");
  const background = [...document.querySelectorAll("main > *:not(.line-map-panel):not(.ride-grid), .ride-grid > .side-column, body > .paper-grain")]
    .filter((element) => element && element !== drawer && !element.contains(drawer));
  for (const element of background) {
    if (hidden) {
      if (!element.dataset.drawerAriaHidden) {
        element.dataset.drawerAriaHidden = element.getAttribute("aria-hidden") ?? "";
      }
      element.setAttribute("aria-hidden", "true");
      element.setAttribute("inert", "");
    } else {
      element.removeAttribute("inert");
      if (element.dataset.drawerAriaHidden) {
        element.setAttribute("aria-hidden", element.dataset.drawerAriaHidden);
      } else {
        element.removeAttribute("aria-hidden");
      }
      delete element.dataset.drawerAriaHidden;
    }
  }
}

function trapTicketDrawerFocus(event) {
  if (event.key !== "Tab" || !document.body.classList.contains("ticket-drawer-open")) return;
  const drawer = $("#ticket-drawer");
  if (!drawer) return;
  const focusables = ticketFocusableElements(drawer);
  if (!focusables.length) {
    event.preventDefault();
    drawer.focus?.({ preventScroll: true });
    return;
  }
  const first = focusables[0];
  const last = focusables[focusables.length - 1];
  const active = document.activeElement;
  if (event.shiftKey && (active === first || !drawer.contains(active))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (active === last || !drawer.contains(active))) {
    event.preventDefault();
    first.focus();
  }
}

function pulseArrival(topicId) {
  const node = document.querySelector(`#line-map .mini-station[data-topic-id=\"${topicId}\"]`);
  if (!node) return;
  node.classList.remove("arrival-pulse");
  requestAnimationFrame(() => node.classList.add("arrival-pulse"));
  window.setTimeout(() => node.classList.remove("arrival-pulse"), 760);
}
const INTERNAL_DIFF_FIELDS = new Set(["profilePath", "detailAvailable"]);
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

const TERMS = {
  indexed: { label: "公开收录 / indexed", text: "作品出现在公开原帖里，已收进这份索引。每条都能回到原帖复核。" },
  printed: { label: "已登图", text: "已经画进 SEE 群岛。" },
  linkOk: { label: "巡检可达 / linkOk", text: "最近一次巡检时，原帖地址能正常打开（HTTP 200）；这不代表作品本身一定还能用。" },
  connected: { label: "公开互链 / connected", text: "有公开证据的创作者互链。当前数量为 0 表示尚未核实，不代表现实中不存在。" },
  similar: { label: "文本相近线索", text: "作品原帖有相近用词，只表示文本相似，不代表合作或推荐。" },
  heterogeneous: { label: "不同主题作品", text: "按公开内容发现主题不同的作品，不代表作品之间存在关系。" },
  diff: { label: "变化报告 / diff", text: "两次快照之间公开字段或证据的变化。只说明公开信息变了，不判断作品功能。" },
  passport: { label: "本机浏览记录", text: "只存在你这台设备的浏览器里，记录看过哪些作品，不会上传。" },
  correction: { label: "纠错 / 更新 / 移除请求", text: "在页面生成 JSON 供你留存；导出不等于已提交。" },
  selfSubmit: { label: "自荐 / self-submitted", text: "这条是提交者自己填的，不是论坛快照抓的。来源地址由提交者提供，未经巡检。" },
  github: { label: "GitHub 投稿 / issues", text: "通过 GitHub Issue 提交并审核后进入公开索引；Issue 链接可回源核实。" }
};

const EMPTY = {
  heterogeneous: "当前只有单一主题「校园生活」，暂无跨海域样本；同题异构功能保留，但不虚构航线。",
  relation: "暂未发现相近作品；你仍可以继续浏览公开作品。",
  filter: "没有符合当前筛选的作品——SEE 不会为了凑数隐藏或伪造结果。",
  experience: "原帖未提供可核验的体验入口——我们不会替你猜。",
  correction: "公开处理记录 0 条：纠错接收渠道尚未配置，下载不等于已提交或已受理。",
  missing: "原帖未给，SEE 不推断为事实。"
};

const TITLE_TRACK_KEYS = ["AI硬件", "学习科研", "校园生活", "社会公益"];

function titlePrefixBucket(title) {
  const head = String(title || "").replace(/^[\s【\[（(《]+/, "").slice(0, 30);
  const beforeSeparator = head.split(/[|｜:：]/)[0];
  const text = beforeSeparator.length >= 2 ? beforeSeparator : head;
  if (/AI\s*硬件/.test(text)) return "AI硬件";
  if (text.includes("学习科研")) return "学习科研";
  if (text.includes("校园生活")) return "校园生活";
  if (text.includes("社会公益")) return "社会公益";
  return "";
}

function candidateEdgeCount(station) {
  const ids = station?.similarity?.relatedTopicIds;
  return Array.isArray(ids) ? ids.length : 0;
}

function experienceState(station) {
  if (!station?.profileLoaded) return "unknown";
  if (station?.profile?.collectionStatus !== "ok") return "unknown";
  return profileExperienceLinks(station).length ? "has" : "none";
}

function truncateText(value, max = 64) {
  const text = String(value ?? "");
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function emptyState(message) {
  return `<p class="empty-state">${escapeHtml(message)}</p>`;
}

let termSeq = 0;
function infoMark(key) {
  const term = TERMS[key];
  if (!term) return "";
  const id = `term-${key}-${++termSeq}`;
  return `<span class="term-wrap"><button type="button" class="term-info" data-term="${key}" aria-expanded="false" aria-controls="${id}" aria-label="数据口径：${escapeHtml(term.label)}" title="${escapeHtml(term.label)}：${escapeHtml(term.text)}">ⓘ</button><span class="term-pop" id="${id}" role="tooltip" hidden>${escapeHtml(term.text)}</span></span>`;
}

function mountTermMarks(root = document) {
  root.querySelectorAll("[data-term-mount]").forEach((el) => {
    if (el.dataset.mounted) return;
    el.innerHTML = infoMark(el.dataset.termMount);
    el.dataset.mounted = "1";
  });
}

function renderTermsPanel() {
  const list = $("#term-list");
  if (!list) return;
  list.innerHTML = Object.values(TERMS).map((term) => `<div class="term-row"><dt>${escapeHtml(term.label)}</dt><dd>${escapeHtml(term.text)}</dd></div>`).join("");
}

function setupTerms() {
  const closeTerms = (except) => {
    document.querySelectorAll('.term-info[aria-expanded="true"]').forEach((button) => {
      if (button === except) return;
      button.setAttribute("aria-expanded", "false");
      const pop = document.getElementById(button.getAttribute("aria-controls"));
      if (pop) pop.hidden = true;
    });
  };
  document.addEventListener("click", (event) => {
    const button = event.target.closest(".term-info");
    if (button) {
      event.preventDefault();
      event.stopPropagation();
      const pop = document.getElementById(button.getAttribute("aria-controls"));
      const open = button.getAttribute("aria-expanded") === "true";
      closeTerms(button);
      button.setAttribute("aria-expanded", String(!open));
      if (pop) pop.hidden = open;
      return;
    }
    if (!event.target.closest(".term-pop")) closeTerms();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeTerms();
  });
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
  let loaded = false;
  for (const candidate of candidates) {
    try {
      const response = await fetch(candidate, { cache: "no-store" });
      if (response.ok) {
        station.profile = await response.json();
        loaded = true;
        break;
      }
    } catch { /* 详情失败时保留轻量索引 */ }
  }
  // 只有真的取到档案才算已加载；取不到就记一次失败，不再重试，也不谎报完成。
  station.profileLoaded = loaded;
  station.profileMissing = !loaded;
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

function encodeWork(work) {
  const bytes = new TextEncoder().encode(JSON.stringify(work));
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function decodeWork(value) {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) throw new Error("invalid work link");
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(base64 + "=".repeat((4 - base64.length % 4) % 4));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

async function shareWork(station) {
  if (!station) { showToast("当前没有可分享的作品。"); return; }
  const work = {
    title: station.title,
    url: station.url,
    summary: station.summary || "",
    tags: Array.isArray(station.tags) ? station.tags : [],
    author: station.author || "",
    demoUrl: station.demoUrl || station.experienceUrl || ""
  };
  const link = new URL(window.location.href);
  link.searchParams.delete("from");
  link.searchParams.delete("route");
  link.searchParams.set("work", encodeWork(work));
  try {
    await navigator.clipboard.writeText(link.href);
    showToast("作品分享链接已复制。");
  } catch {
    try { window.prompt("复制作品分享链接", link.href); }
    catch { showToast(link.href); }
  }
}

function topicToStation(topic, index) {
  const topicId = Number(topic.id);
  let url = null;
  try { url = safeExternalUrl(new URL(topic.url || `/t/topic/${topic.slug || topicId}/${topicId}`, "https://forum.trae.cn").href); }
  catch { return null; }
  if (!Number.isSafeInteger(topicId) || topicId <= 0 || !url || !String(topic.title || "").trim()) return null;
  const excerpt = String(topic.excerpt || topic.description || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
  return {
    topicId,
    id: String(topicId),
    title: String(topic.title).trim(),
    url,
    publishedAt: topic.created_at || topic.last_posted_at || null,
    summary: excerpt.slice(0, 400),
    source: "forum-live",
    status: "indexed",
    indexStatus: "indexed",
    check: { state: "unverified" },
    seq: index + 1,
    origin: "forum-live",
    tags: Array.isArray(topic.tags) ? topic.tags.slice(0, 8) : []
  };
}

async function collectLiveWorks() {
  const topics = [];
  // 与快照保持同源：同步公开赛区前 4 页，避免新投稿被卡在前 2 页之外。
  for (const page of [0, 1, 2, 3]) {
    const url = `https://forum.trae.cn/c/45-category/45/l/latest.json?filter=default&page=${page}&per_page=50`;
    const response = await fetch(url, { mode: "cors", cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data?.topic_list?.topics)) throw new Error("论坛主题数据格式无效");
    topics.push(...data.topic_list.topics);
  }
  const mapped = topics
    .filter((topic) => !(String(topic.title || "").includes("关于") && !/[｜|]/.test(String(topic.title || ""))))
    .map(topicToStation)
    .filter(Boolean);
  const unique = [...new Map(mapped.map((station) => [station.topicId, station])).values()];
  return unique.map((station, index) => ({ ...station, seq: index + 1 }));
}

function updateSnapshotStats() {
  const stats = window.__seeSnapshot.stats || {};
  const total = state.stations.length;
  const indexed = state.stations.filter((station) => station.indexStatus === "indexed").length;
  const linkOk = state.stations.filter((station) => station.check?.state === "ok").length;
  window.__seeSnapshot.stats = { ...stats, total, indexed, linkOk };
}

function githubWorkToStation(work, index) {
  if (!work || typeof work !== "object" || work.valid === false) return null;
  const issues = Array.isArray(work.issues) ? work.issues : [];
  if (issues.some((issue) => ["DUPLICATE_ISSUE", "DUPLICATE_SOURCE_URL", "SNAPSHOT_URL_OVERLAP"].includes(issue?.code))) return null;
  const issueNumber = Number(work.number ?? work.issue?.number);
  const title = String(work.title || "").trim();
  const issueUrl = safeExternalUrl(work.issueUrl || work.html_url);
  const sourceUrl = safeExternalUrl(work.sourceUrl || work.url);
  if (!Number.isSafeInteger(issueNumber) || issueNumber <= 0 || !title || !issueUrl || !sourceUrl) return null;
  const topicId = 900000000 + issueNumber;
  const tags = Array.isArray(work.tags) ? work.tags.filter(Boolean).slice(0, 8) : [];
  return {
    topicId,
    id: `github-issue-${issueNumber}`,
    seq: 100000 + index,
    title,
    summary: String(work.summary || "").trim(),
    author: String(work.author || "").trim(),
    tags,
    url: sourceUrl,
    submissionUrl: issueUrl,
    demoUrl: safeExternalUrl(work.demoUrl) || "",
    source: "github-issue",
    origin: "github-issue",
    status: "indexed",
    indexStatus: "indexed",
    publishedAt: work.created_at || null,
    lastCheckedAt: work.updated_at || null,
    check: { state: "unverified" },
    track: "GitHub 作品",
    officialTrack: "",
    detailAvailable: false,
    profilePath: null
  };
}

function renderWorksAfterMerge() {
  if (state.currentIndex >= state.stations.length) state.currentIndex = 0;
  updateSnapshotStats();
  safeRender("githubMap", renderMap);
  safeRender("githubDiscovery", renderDiscovery);
  safeRender("githubIntake", renderIntake);
  safeRender("githubTicket", renderTicket);
  safeRender("githubHealth", () => renderHealth(window.__seeSnapshot));
  safeRender("githubData", () => renderDataScreen(window.__seeSnapshot, window.SEE_INLINE_DIFF || null));
}

async function loadGithubWorks(manual = false) {
  const button = $("#refresh-github");
  const status = $("#github-status");
  if (button) button.disabled = true;
  try {
    const response = await fetch(GITHUB_WORKS_URL, { cache: "no-store" });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    if (!Array.isArray(data?.works)) throw new Error("GitHub 索引格式无效");
    const existingByUrl = new Map(
      state.stations
        .map((station) => [safeExternalUrl(station.url), station])
        .filter(([url]) => Boolean(url))
    );
    const seenIds = new Set(state.stations.map((station) => Number(station.topicId)));
    const seenUrls = new Set(existingByUrl.keys());
    const githubStations = [];
    let invalid = 0;
    let duplicate = 0;
    for (const raw of data.works) {
      const station = githubWorkToStation(raw, githubStations.length);
      if (!station) {
        invalid += 1;
        continue;
      }
      if (seenIds.has(station.topicId) || seenUrls.has(station.url)) {
        duplicate += 1;
        continue;
      }
      githubStations.push(station);
      seenIds.add(station.topicId);
      seenUrls.add(station.url);
    }
    const githubIds = new Set(githubStations.map((station) => station.topicId));
    const base = state.stations.filter(
      (station) => station.source !== "github-issue" || githubIds.has(Number(station.topicId))
    );
    const merged = [...base, ...githubStations];
    state.stations = mergeIntake(merged, state.intake || []).stations;
    state.githubWorks = data;
    renderWorksAfterMerge();
    if (status) {
      status.textContent = invalid || duplicate
        ? `GitHub 有效投稿 ${githubStations.length} 件；无效 ${invalid} 件、重复 ${duplicate} 件未并入`
        : `已从 GitHub 发现 ${githubStations.length} 件作品`;
    }
  } catch {
    if (status) status.textContent = "GitHub 索引暂不可用，继续显示最近作品";
  } finally {
    if (button) button.disabled = false;
  }
}

async function refreshLiveWorks(manual = false) {
  const status = $("#live-status");
  const buttons = [$("#refresh-live"), $("#intake-sync")].filter(Boolean);
  buttons.forEach((button) => { button.disabled = true; });
  try {
    const live = await collectLiveWorks();
    const existing = stationById();
    const previousGithubWorks = state.stations.filter((station) => station.source === "github-issue");
    const mergedLive = live.map((station) => {
      const previous = existing.get(station.topicId);
      return previous ? { ...station, ...previous, ...station, profile: previous.profile, profileLoaded: previous.profileLoaded, profilePath: previous.profilePath, track: previous.track, experience: previous.experience, experienceUrl: previous.experienceUrl, demoUrl: previous.demoUrl || station.demoUrl } : station;
    });
    state.stations = mergeIntake([...mergedLive, ...previousGithubWorks], state.intake || []).stations;
    if (state.currentIndex >= state.stations.length) state.currentIndex = 0;
    updateSnapshotStats();
    safeRender("liveMap", renderMap);
    safeRender("liveDiscovery", renderDiscovery);
    safeRender("liveIntake", renderIntake);
    safeRender("liveTicket", renderTicket);
    safeRender("liveHealth", () => renderHealth(window.__seeSnapshot));
    safeRender("liveData", () => renderDataScreen(window.__seeSnapshot, window.SEE_INLINE_DIFF || null));
    if (status) status.textContent = manual ? `已从论坛发现 ${live.length} 个公开作品` : `已发现 ${live.length} 个公开作品`;
  } catch (error) {
    if (status) status.textContent = manual ? `论坛直取失败（CORS/网络）：${error.message || "请求失败"}` : "论坛直取不可用，保留最近快照";
  } finally {
    buttons.forEach((button) => { button.disabled = false; });
  }
}

function refreshVisitedMapMarks() {
  document.querySelectorAll("#line-map .mini-station").forEach((node) => {
    node.classList.toggle("visited", state.visited.has(Number(node.dataset.topicId)));
  });
}

function saveVisited() {
  try { localStorage.setItem(visitedKey, JSON.stringify([...state.visited])); } catch { /* 隐私模式下仍允许继续浏览 */ }
  renderPassport();
  refreshVisitedMapMarks();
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
  if (state.mode === "hidden") return "按公开发布时间发现作品；出现顺序不代表质量或推荐顺序。";
  if (state.mode === "heterogeneous" && heterogeneous) return `发现 ${heterogeneous} 件主题不同的作品。`;
  if (state.mode === "related" && related) return `发现 ${related} 件文本相近的作品。`;
  if (station.source === "forum-live" || station.source === "forum-index") return "来自论坛公开主题，点击可查看原帖来源。";
  return "一件公开作品，等待被看见。";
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

function reasonSourceLabel(station) {
  if (station.seq === 0) return "0 号示范站 · 从公开作品出发";
  if (station.source === "forum-live") return "论坛公开主题 · 浏览器直取";
  if (station.source === "forum-index") return "论坛公开主题 · 站内快照";
  if (station.source === "seed") return "示范站 seed";
  return `公开来源 ${station.source || "—"}`;
}

function renderTicketReason(station) {
  const url = safeExternalUrl(station.url);
  const original = url
    ? `<a href="${FALLBACK}" data-see-target="${escapeHtml(url)}" data-see-topic-id="${station.topicId}">${escapeHtml(url)}</a>`
    : "原帖地址缺失";
  const checked = station.lastCheckedAt ? formatDate(station.lastCheckedAt) : "尚未检查";
  $("#ticket-reason").innerHTML = `
    <span class="reason-line"><b>作品发现</b>${escapeHtml(stationReason(station))}</span>
    <span class="reason-line"><b>原帖来源</b>${escapeHtml(reasonSourceLabel(station))}</span>
    <span class="reason-line"><b>公开原帖</b>${original}</span>
    <span class="reason-line"><b>收录状态</b>${escapeHtml(archiveStatus(station))} · <b>链接检查</b>${escapeHtml(checkText(station))} · <b>最近检查</b>${escapeHtml(checked)}</span>`;
}

function renderTicketRelations(station) {
  const host = $("#ticket-relations");
  if (!host) return;
  if (!station) {
    host.innerHTML = "";
    return;
  }
  if (!Array.isArray(state.relations) || !state.relations.length) {
    host.innerHTML = `<p class="ticket-relations-empty">暂未发现可展示的相近作品。</p>`;
    return;
  }
  const compact = typeof window.matchMedia === "function" && window.matchMedia("(max-width: 520px)").matches;
  const selfId = Number(station.topicId);
  const byId = new Map(state.stations.map((item) => [Number(item.topicId), item]));
  const edges = state.relations
    .map((rel) => {
      const from = Number(rel.fromTopicId ?? rel.from);
      const to = Number(rel.toTopicId ?? rel.to);
      if (from !== selfId && to !== selfId) return null;
      const otherId = from === selfId ? to : from;
      const other = byId.get(otherId);
      if (!other) return null;
      const terms = (Array.isArray(rel.sharedTerms) ? rel.sharedTerms : []).filter((term) => term && term.length > 1).slice(0, 5);
      return { other, score: Number(rel.score) || 0, terms };
    })
    .filter(Boolean)
    .sort((a, b) => (compact ? b.terms.length - a.terms.length || b.score - a.score : b.score - a.score))
    .slice(0, compact ? 8 : 3);
  if (!edges.length) {
    host.innerHTML = `<p class="ticket-relations-empty">${EMPTY.relation}</p>`;
    return;
  }
  host.innerHTML =
    `<span class="ticket-relations-title">发现相近作品</span><ul>` +
    edges
      .map(
        (edge, index) =>
          `<li class="${index >= 3 ? "ticket-rel-extra" : ""}"><button type="button" data-rel-compare="${edge.other.topicId}"><b>NO. ${String(edge.other.seq).padStart(2, "0")}</b><span>${escapeHtml(compactTitle(edge.other.title, 20))}</span><em>${escapeHtml(edge.terms.slice(0, 4).join(" · ") || "词表未记录")}</em></button></li>`
      )
      .join("") +
    `</ul><small>这些作品的公开文本有相近用词。</small>`;
}

function renderTicket() {
  const station = currentStation();
  if (!station) return;
  const profile = profileFor(station);
  const status = archiveStatus(station);
  const demo = experienceUrl(station);
  const theme = station.seeTheme || station.track || "";
  const trackLabel = station.officialTrack
    ? `官方赛道：${station.officialTrack}${theme ? ` · SEE 主题：${theme}` : ""}`
    : (theme ? `SEE 主题：${theme}` : "");
  // 统一口径：抽不到就整行不出现，保持字段语义完整。
  const setField = (id, value) => {
    const node = document.getElementById(id);
    if (!node) return;
    const text = value && value !== NOT_STATED ? value : "";
    node.textContent = text;
    const row = node.parentElement;
    const inArchive = row && row.parentElement && row.parentElement.classList.contains("archive-list");
    if (inArchive) row.hidden = !text;
    else node.hidden = !text;
  };
  $("#ticket-seq").textContent = `作品 ${String(station.seq).padStart(2, "0")}`;
  $("#ticket-title").textContent = station.title;
  setField("ticket-summary", station.summary || "");
  const trackNode = $("#ticket-track");
  if (trackNode) { trackNode.textContent = trackLabel; trackNode.hidden = !trackLabel; }
  $("#ticket-status").textContent = status;
  $("#back-id").textContent = `作品 ${station.topicId}`;
  renderTicketReason(station);
  renderTicketRelations(station);
  setField("ticket-track-official", station.officialTrack || "");
  setField("ticket-problem", profile.problem);
  setField("ticket-audience", profile.audience);
  setField("ticket-interaction", profile.interaction);
  setField("ticket-barrier", profile.barrier);
  setField("ticket-technology", profile.technology);
  setField("ticket-boundary", profile.boundary);
  $("#ticket-status-detail").innerHTML = `${escapeHtml(status)} ${infoMark("indexed")}；${escapeHtml(connectionStatus(station))} ${infoMark("connected")}`;
  setField("ticket-tags", station.tags?.length ? station.tags.join(" · ") : "");
  const profileText = station.profile?.content?.excerpt || "原帖详情尚未进入本地档案。";
  $("#profile-excerpt").textContent = station.profile?.collectionStatus === "ok" ? profileText : "原帖详情暂不可用，当前保留轻量索引。";
  renderProfileMedia(station);
  $("#ticket-check").textContent = `${checkText(station)}${station.check?.reason ? ` / ${station.check.reason}` : ""}`;
  $("#ticket-checked").textContent = station.lastCheckedAt ? formatDate(station.lastCheckedAt) : "尚未检查";
  const authorLine = station.author ? `创作者：${station.author}` : "";
  const authorNode = $("#ticket-author");
  if (authorNode) { authorNode.textContent = authorLine; authorNode.hidden = !authorLine; }
  const rideButton = $("#ride-button");
  rideButton.textContent = demo ? "打开公开体验" : "暂无公开体验入口";
  rideButton.disabled = !demo;
  const directLink = $("#direct-source-link");
  if (directLink) {
    const u = station?.url || "";
    directLink.href = /^https?:\/\//i.test(u) ? u : FALLBACK;
  }
  $("#action-hint").textContent = demo
    ? "打开公开体验入口；也可查看原帖来源。"
    : "当前作品暂无公开体验入口，可查看原帖来源。";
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

function compactTitle(raw, max = 14) {
  const text = String(raw || "").trim().split(/\s*·\s*/)[0].trim();
  const chars = [...text];
  return chars.length > max ? `${chars.slice(0, max).join("")}…` : text;
}

function labelHtml(geo, extraClass = "", fullTitle = geo.text) {
  return `<span class="node-label ${geo.cls} ${extraClass}" style="${geo.style}" title="${escapeHtml(fullTitle)}" aria-hidden="true">${escapeHtml(geo.text)}</span>`;
}

function mountMapTrackLegend(chips) {
  const host = document.getElementById("map-track-legend");
  if (!host) return;
  host.innerHTML = (Array.isArray(chips) ? chips : []).map((chip) => chip.muted
    ? `<span class="track-chip is-muted"><i style="--chip:${chip.color}"></i>${escapeHtml(chip.label)}</span>`
    : `<span class="track-chip" data-track="${escapeHtml(chip.track)}"><i style="--chip:${chip.color}"></i>${escapeHtml(chip.label)} ${chip.count}</span>`
  ).join("");
}

// 地图宿主适配层：唯一从业务 state 读取地图输入的位置，并向纯场景接口注入业务口径文案纯函数。
// lib/map-scene.js 不读 state、不操作页面节点、不写存储；选中/打开抽屉等业务动作仍由 selectStation 承担。
function buildMapRenderInput(container, overrides = {}) {
  const map = container || $("#line-map");
  const normalized = normalizeMapInput({
    view: state.mapView,
    stations: state.stations,
    relations: state.relations,
    selectedTopicId: currentStation()?.topicId ?? null,
    visitedTopicIds: [...state.visited],
    routeTopicIds: state.route,
    mapWidth: map ? map.clientWidth : 1200,
    mapHeight: map ? map.clientHeight : 620,
    labels: { archiveStatus, connectionStatus, checkText },
    ...overrides
  });
  if (normalized.view === "relation" && !normalized.layout) {
    const layout = getCachedIslandLayout(normalized.stations, normalized.relations, {
      width: 1200,
      height: Math.round(1200 * normalized.usableHeight / normalized.mapWidth),
      padding: normalized.compact ? 48 : 44,
      iterations: 160
    });
    return { ...normalized, layout };
  }
  return normalized;
}

function nodeTip(station, extra = "") {
  const meta = ["NO. " + String(station.seq).padStart(2, "0"), archiveStatus(station), connectionStatus(station), checkText(station), extra].filter(Boolean).join(" · ");
  return "<span class=\"node-tip\" role=\"tooltip\"><strong>" + escapeHtml(station.title) + "</strong><em>" + escapeHtml(meta) + "</em></span>";
}

function nodeListCopy(station) {
  const meta = ["NO. " + String(station.seq).padStart(2, "0"), archiveStatus(station), connectionStatus(station), checkText(station)].join(" · ");
  return "<span class=\"node-list-copy\"><strong class=\"node-list-title\">" + escapeHtml(station.title) + "</strong><small class=\"node-list-meta\">" + escapeHtml(meta) + "</small></span>";
}

function renderRelationMap() {
  const current = currentStation();
  const map = $("#line-map");
  if (!map) return;
  const scene = buildMapScene(buildMapRenderInput(map, { view: "relation" }));
  const links = scene.edges.map((edge) =>
    `<path class="relation-link" pathLength="1" data-lane="rel" data-tier="${edge.tier}" data-norm="${edge.normAttr}" data-score="${edge.scoreAttr}" data-terms="${escapeHtml(edge.termsText)}" data-from="${edge.fromTopicId}" data-to="${edge.toTopicId}" d="${edge.d}" style="${edge.styleText}"></path>`
  );
  const orbitRings = scene.rings.map((ring) =>
    `<ellipse class="${ring.cls}" cx="${ring.cxText}" cy="${ring.cyText}" rx="${ring.rxText}" ry="${ring.ryText}" style="stroke:${ring.stroke}"/>`
  ).join("");
  const islandButtons = scene.nodes.map((node) => {
    const selected = node.selected;
    const label = labelHtml(node.label, node.labelExtraClass, node.labelTitle);
    return `<button class="mini-station ${selected ? "current" : ""} ${node.visited ? "visited" : ""} ${node.tipPlace}" data-topic-id="${node.topicId}" style="--node-x:${node.leftPctText}%;--node-y:${node.topPctText}%;--hit-size:32px;--dot-size:${node.dotPx}px;--dot-core:${node.tone.core};--dot-glow:${node.tone.glow};--reveal-delay:${node.delayMs}ms" aria-label="${escapeHtml(node.ariaLabel)}" aria-pressed="${selected}" aria-current="${selected ? "true" : "false"}" type="button"><i class="node-dot" aria-hidden="true"></i>${label}</button>`;
  });

  const relationTotal = scene.stats.relationTotal;
  const isolated = scene.stats.isolatedCount;
  const coreTop = scene.core.topPctText;
  const relationCore = `<div class="orbit-core relation-core" style="top:${coreTop}%" aria-label="${scene.core.title}" aria-hidden="true"><span class="core-corona"></span><b>SEE</b><small>${scene.core.label}</small></div>`;
  const emptyNote = relationTotal ? "" : emptyState(EMPTY.relation);
  map.innerHTML = `${emptyNote}<svg class="relation-web" viewBox="0 0 ${scene.viewBox.width} ${scene.viewBox.height}" preserveAspectRatio="none" style="height:${scene.usableHeight}px" role="img" aria-label="${scene.svgAriaLabel}"> <g class="relation-skeleton">${orbitRings}</g><g class="relation-links"></g></svg>${relationCore}<div class="island-nodes" role="list" aria-label="作品节点，共 ${scene.stats.nodeCount} 站"></div><div class="map-caption"><span><i class="map-line-sample"></i>线 = 算法文本相似分（未人工核验）${infoMark("similar")}</span><span>三条椭圆轨道 · 中心 SEE · ${relationTotal} 条候选边 · ${scene.stats.componentCount} 个连通分量 · ${isolated} 站无候选边</span></div>`;
  mountMapTrackLegend(scene.trackLegend);

  const nodeHost = map.querySelector(".island-nodes");
  const linkHost = map.querySelector(".relation-links");
  // 分批插入时先挂临时 click 兜底；正式邻域绑定在批次完成后接管。
  const renderToken = ++relationRenderToken;
  const earlyNodeClick = (event) => {
    if (renderToken !== relationRenderToken) {
      map.removeEventListener("click", earlyNodeClick);
      return;
    }
    if (!(event.target instanceof Element)) return;
    const button = event.target.closest(".mini-station");
    if (button) selectStation(Number(button.dataset.topicId));
  };
  map.addEventListener("click", earlyNodeClick);
  const finishRelationMap = () => {
  map.removeEventListener("click", earlyNodeClick);
  const linkNodes = [...map.querySelectorAll(".relation-link")];
  const nodeButtons = [...map.querySelectorAll(".mini-station")];
  const adjacency = new Map(scene.nodes.map((node) => [node.topicId, new Set()]));
  linkNodes.forEach((link) => {
    const from = Number(link.dataset.from);
    const to = Number(link.dataset.to);
    adjacency.get(from)?.add(to);
    adjacency.get(to)?.add(from);
  });
  let focusFrame = 0;
  let pendingFocus = null;
  const light = (id, on) => {
    pendingFocus = { id, on };
    if (focusFrame) return;
    focusFrame = requestAnimationFrame(() => {
      focusFrame = 0;
      const request = pendingFocus;
      pendingFocus = null;
      const neighborhood = request.on ? highlightNeighborhood(request.id, adjacency) : { highlighted: new Set(), deemphasized: new Set() };
      map.classList.toggle("is-focusing", request.on);
      linkNodes.forEach((link) => {
        const from = Number(link.dataset.from);
        const to = Number(link.dataset.to);
        const hit = request.on && neighborhood.highlighted.has(from) && neighborhood.highlighted.has(to);
        link.classList.toggle("lit", hit);
      });
      nodeButtons.forEach((other) => other.classList.toggle("is-nbr", request.on && neighborhood.highlighted.has(Number(other.dataset.topicId))));
    });
  };
  nodeButtons.forEach((button) => {
    const id = Number(button.dataset.topicId);
    const restoreSelection = () => current?.topicId != null && current.topicId !== id ? light(current.topicId, true) : light(id, false);
    button.addEventListener("pointerenter", () => light(id, true));
    button.addEventListener("pointerleave", restoreSelection);
    button.addEventListener("focus", () => light(id, true));
    button.addEventListener("blur", restoreSelection);
    button.addEventListener("click", () => selectStation(id));
  });
  // 静止态保持整张群岛可见：默认选中的站只用 .current 描边标出，不触发邻域聚焦。
  light(-1, false);
  applySearchHitHighlight();
  queueMapEntrance(map, "relation");
  };
  mountMapBatches(
    map,
    nodeHost,
    chunkArray(islandButtons.filter(Boolean), 20),
    linkHost,
    chunkArray(links.filter(Boolean), 50),
    finishRelationMap
  );
}

function renderOrbitMap(container, stations, options = {}) {
  if (!container) return;
  const selectedId = options.selectedTopicId != null ? Number(options.selectedTopicId) : null;
  const onSelect = typeof options.onSelect === "function" ? options.onSelect : () => {};
  const scene = buildMapScene(buildMapRenderInput(container, {
    view: "orbit",
    stations,
    selectedTopicId: selectedId,
    visitedTopicIds: options.visitedTopicIds || [],
    routeTopicIds: options.routeTopicIds || [],
    layout: null
  }));
  if (scene.isEmpty) { container.innerHTML = emptyState("当前没有可展示的作品节点。"); return; }
  const defs = "<defs>" + scene.gradients.map((g) => "<linearGradient id=\"" + g.id + "\" x1=\"0\" y1=\"0\" x2=\"0\" y2=\"1\"><stop offset=\"0%\" stop-color=\"" + g.color + "\" stop-opacity=\".14\"/><stop offset=\"45%\" stop-color=\"" + g.color + "\" stop-opacity=\".34\"/><stop offset=\"100%\" stop-color=\"" + g.color + "\" stop-opacity=\".78\"/></linearGradient>").join("") + "</defs>";
  const guideEllipses = scene.rings.map((r) => "<ellipse class=\"" + r.cls + "\" cx=\"" + r.cxText + "\" cy=\"" + r.cyText + "\" rx=\"" + r.rxText + "\" ry=\"" + r.ryText + "\" style=\"stroke:" + r.stroke + "\"/>").join("");
  const ticks = scene.ticks.map((t) => "<line class=\"orbit-tick\" x1=\"" + t.x1 + "\" y1=\"" + t.y1 + "\" x2=\"" + t.x2 + "\" y2=\"" + t.y2 + "\" opacity=\"" + t.opacity + "\"/>").join("");
  const nodeHtml = scene.nodes.map((node) => {
    const selected = node.selected;
    const classes = ["mini-station", "orbit-" + node.orbitIndex, selected ? "current" : "", node.visited ? "visited" : "", node.inRoute ? "in-route" : "", node.isDemo ? "hub" : "", node.tipPlace].filter(Boolean).join(" ");
    const label = node.labelVisible ? labelHtml(node.label, node.labelExtraClass, node.labelTitle) : "";
    const buttonStyle = "--node-x:" + node.leftPctText + "%;--node-y:" + node.topPctText + "%;--hit-size:32px;--dot-size:" + node.dotPx + "px;--dot-core:" + node.tone.core + ";--dot-glow:" + node.tone.glow + ";--reveal-delay:" + node.delayMs + "ms";
    const badge = node.isDemo ? "<span class=\"node-demo-badge\">0 号示范</span>" : "";
    return "<button class=\"" + classes + "\" type=\"button\" data-topic-id=\"" + node.topicId + "\" style=\"" + buttonStyle + "\" aria-label=\"" + escapeHtml(node.ariaLabel) + "\" aria-pressed=\"" + selected + "\" aria-current=\"" + (selected ? "true" : "false") + "\"><i class=\"node-dot\" aria-hidden=\"true\"></i>" + label + nodeListCopy(node.station) + badge + "</button>";
  }).join("");
  const edgeHtml = scene.edges.map((edge) =>
    `<path class="orbit-edge tier-${edge.tier}" pathLength="1" data-lane="orbit" data-norm="${edge.normAttr}" data-score="${edge.scoreAttr}" data-terms="${escapeHtml(edge.termsText)}" data-from="${edge.fromTopicId}" data-to="${edge.toTopicId}" d="${edge.d}" style="${edge.styleText}"></path>`
  ).join("");
  const stars = scene.stars.map((s) => "<circle class=\"sky-star" + (s.bright ? " sky-star-bright" : "") + "\" cx=\"" + s.cx + "\" cy=\"" + s.cy + "\" r=\"" + s.r + "\" opacity=\"" + s.opacity + "\"></circle>").join("");
  const reticles = scene.reticles.map((r) => "<ellipse class=\"" + r.cls + "\" cx=\"" + r.cxText + "\" cy=\"" + r.cyText + "\" rx=\"" + r.rxText + "\" ry=\"" + r.ryText + "\"/>").join("");
  container.innerHTML = "<svg class=\"orbit-rings\" viewBox=\"0 0 " + scene.viewBox.width + " " + scene.viewBox.height + "\" preserveAspectRatio=\"none\" style=\"height:" + scene.svgHeightPx + "px\" aria-hidden=\"true\"><g class=\"star-drift\">" + stars + "</g>" + defs + guideEllipses + ticks + "<g class=\"orbit-edges\">" + edgeHtml + "</g>" + reticles + "</svg><div class=\"orbit-core\" style=\"top:" + scene.core.topPctText + "%\" aria-hidden=\"true\"><span class=\"core-corona\"></span><b>SEE</b><small>" + scene.core.label + "</small></div><div class=\"island-nodes\" role=\"list\" aria-label=\"作品星体节点，共 " + scene.stats.nodeCount + " 站\">" + nodeHtml + "</div><div class=\"map-caption\"><span><i class=\"map-line-sample\"></i>星点大小 = 候选边数；航线粗细深浅 = 文本相似强度（主线 " + scene.stats.mainEdgeCount + " 条）</span><span>" + scene.stats.nodeCount + " 站 · " + scene.stats.orbitCount + " 条椭圆轨道 · 中心 SEE</span></div>";
  mountMapTrackLegend(scene.trackLegend);
  const focusEdges = (id) => {
    const group = container.querySelector(".orbit-edges");
    if (!group) return;
    group.classList.toggle("is-focused", Boolean(id));
    group.querySelectorAll(".orbit-edge").forEach((edge) => {
      const hot = Boolean(id) && (edge.dataset.from === String(id) || edge.dataset.to === String(id));
      edge.classList.toggle("is-hot", hot);
      edge.classList.toggle("is-dim", Boolean(id) && !hot);
    });
  };
  container.querySelectorAll(".mini-station").forEach((button) => {
    button.addEventListener("click", () => onSelect(Number(button.dataset.topicId)));
    button.addEventListener("mouseenter", () => focusEdges(button.dataset.topicId));
    button.addEventListener("mouseleave", () => focusEdges(null));
    button.addEventListener("focus", () => focusEdges(button.dataset.topicId));
    button.addEventListener("blur", () => focusEdges(null));
  });
  if (selectedId != null) focusEdges(selectedId);
  applySearchHitHighlight();
  queueMapEntrance(container, "orbit");
}

function renderMap() {
  const map = $("#line-map");
  if (map) {
    const relation = state.mapView === "relation";
    const viewChanged = map.dataset.entranceView !== state.mapView;
    map.dataset.entranceView = state.mapView;
    map.classList.toggle("relation-islands", relation);
    map.classList.toggle("orbit-islands", !relation);
    if (viewChanged) map.classList.remove("map-reveal-run", "map-entrance-complete");
  }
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
  if (!state.stations.length) {
    $("#discovery-count").textContent = "0 站公开收录";
    feed.innerHTML = emptyState(EMPTY.filter);
    return;
  }
  const stations = [...state.stations].sort((a, b) => {
    const aTime = Date.parse(a.publishedAt || "") || -Infinity;
    const bTime = Date.parse(b.publishedAt || "") || -Infinity;
    return bTime - aTime || a.seq - b.seq;
  }).slice(0, 8);
  $("#discovery-count").textContent = `公开作品 · 近期发现 · ${state.stations.length} 条`;
  feed.innerHTML = stations.map((station, index) => `<article class="discovery-card ${station.topicId === currentStation()?.topicId ? "active" : ""}" data-discovery-id="${station.topicId}" data-origin="${station.origin || "snapshot"}"><div class="discovery-index">${String(station.seq).padStart(2, "0")}</div><div class="discovery-body"><div class="discovery-topline"><span>${escapeHtml(titlePrefixBucket(station.title) || "")}${station.origin === "self" ? `<span class="self-badge">自荐</span>` : ""}</span><time>${station.publishedAt ? escapeHtml(formatDate(station.publishedAt)) : ""}</time></div><h3>${escapeHtml(station.title)}</h3><p>${escapeHtml(station.summary || "")}</p><div class="discovery-meta"><span>${station.origin === "self" ? "自荐收录 · 未经巡检" : archiveStatus(station)}</span><span>${checkText(station)}</span></div></div></article>`).join("");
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
  if (!list) return; // 专列条在盲盒改版里被移除了，缺节点直接跳过
  if (!state.route.length) {
    list.innerHTML = "<li>当前显示按站序浏览</li>";
    return;
  }
  list.innerHTML = state.route.map((id) => `<li>${escapeHtml(map.get(id)?.title || `站点 ${id}`)}</li>`).join("");
}

function renderHealth(snapshot) {
  const total = state.stations.length;
  const officialMissing = state.stations.filter((station) => !station.officialTrack).length;
  const prefixCounts = new Map(TITLE_TRACK_KEYS.map((key) => [key, 0]));
  for (const station of state.stations) {
    const bucket = titlePrefixBucket(station.title);
    prefixCounts.set(bucket, (prefixCounts.get(bucket) || 0) + 1);
  }
  const maxPrefix = Math.max(1, ...prefixCounts.values());
  const unknownPrefix = prefixCounts.get("") || 0;
  const prefixRows = [...prefixCounts.entries()].filter(([label, count]) => label && count > 0).map(([label, count], index) => `<div class="bar-row" title="按标题关键词观察：${escapeHtml(label)} ${count} 站（非官方赛道字段）"><span class="bar-label">${escapeHtml(label)}</span><div class="bar-track"><div class="bar-fill ${["red", "blue", "green", "yellow"][index % 4]}" style="width:${Math.max(3, count / maxPrefix * 100)}%"></div></div><span class="bar-value">${count}</span></div>`).join("");
  const unknownRow = unknownPrefix ? `<div class="bar-row" title="按标题关键词观察：未识别 ${unknownPrefix} 站（非官方赛道字段）"><span class="bar-label">未识别</span><div class="bar-track"><div class="bar-fill gray" style="width:${Math.max(3, unknownPrefix / maxPrefix * 100)}%"></div></div><span class="bar-value">${unknownPrefix}</span></div>` : "";
  const officialNote = officialMissing >= total
    ? `本次快照 ${total} 站的官方赛道字段都为空，因此不画官方赛道分布，也不替它们补分类。`
    : `本次快照有 ${officialMissing}/${total} 站的官方赛道字段为空，不画这些站的官方赛道分布，也不替它们补分类。`;
  const sourceLabels = {
    seed: "示范站",
    "forum-index": "公开赛区快照",
    "github-issue": "GitHub 投稿",
    "self-submitted": "本机自荐",
    self: "本机自荐"
  };
  const sourceCounts = state.stations.reduce((counts, station) => {
    const key = station.origin === "github-issue" || station.origin === "self"
      ? station.origin
      : station.source === "seed" ? "seed" : "forum-index";
    counts[key] = (counts[key] || 0) + 1;
    return counts;
  }, {});
  const maxSource = Math.max(1, ...Object.values(sourceCounts));
  const sourceRows = Object.entries(sourceCounts).map(([key, count]) => `<div class="bar-row" title="数据来源：${escapeHtml(sourceLabels[key] || key)} ${count} 站"><span class="bar-label">${escapeHtml(sourceLabels[key] || key)}</span><div class="bar-track"><div class="bar-fill ${key === "github-issue" ? "yellow" : key === "self-submitted" || key === "self" ? "red" : key === "seed" ? "green" : "blue"}" style="width:${Math.max(3, count / maxSource * 100)}%"></div></div><span class="bar-value">${count}</span></div>`).join("");
  $("#track-bars").innerHTML = `<div class="bars-caption">数据来源分布</div>${sourceRows}<div class="bars-caption">官方赛道字段</div><p class="bars-note">${officialNote}</p><div class="bars-caption" title="仅按标题关键词观察，非官方赛道归类，可能有个别误判">标题关键词观察（非官方，可能有误判）</div>${prefixRows}${unknownRow}`;
  const labels = { ok: "可达", unverified: "未巡检", unreachable: "不可达", timeout: "巡检超时", invalid: "链接无效" };
  const states = ["ok", "unverified", "unreachable", "timeout", "invalid"].map((key) => ({ key, count: state.stations.filter((station) => (station.check?.state || "unverified") === key).length }));
  const maxCheck = Math.max(1, ...states.map((item) => item.count));
  $("#check-bars").innerHTML = states.map((item) => `<div class="bar-row" title="${labels[item.key]}"><span class="bar-label">${labels[item.key]}</span><div class="bar-track"><div class="bar-fill ${item.key === "ok" ? "green" : item.key === "unverified" ? "yellow" : "blue"}" style="width:${Math.max(3, item.count / maxCheck * 100)}%"></div></div><span class="bar-value">${item.count}</span></div>`).join("");
  const indexed = Number(snapshot.stats.indexed ?? total) || 0;
  const connected = Number(snapshot.stats.connected ?? 0) || 0;
  const linkOk = Number(snapshot.stats.linkOk ?? 0) || 0;
  const relationStats = state.relationsMeta?.stats || {};
  const candidate = Number(relationStats.uniqueEdges ?? state.relations.length) || 0;
  const verified = state.relations.filter((entry) => entry && entry.reviewStatus && entry.reviewStatus !== "candidate").length;
  const indexedPct = Math.max(0, Math.min(100, (indexed / Math.max(1, total)) * 100));
  $("#connection-donut").style.background = `conic-gradient(var(--accent) 0 ${indexedPct}%, var(--surface-2) 0)`;
  $("#connection-donut b").textContent = `${indexed}`;
  $("#connection-copy").innerHTML = `公开作品 ${indexed} ${infoMark("indexed")} · 已核实互链 ${connected} ${infoMark("connected")} · 相近文本线索 ${candidate} ${infoMark("similar")} · 人工核验 ${verified} · 原帖可达 ${linkOk}/${total} ${infoMark("linkOk")}`;
  $("#refresh-time").textContent = `快照生成 ${new Date(snapshot.generatedAt).toLocaleString("zh-CN")} · 页面读取 ${new Date(state.readAt).toLocaleString("zh-CN")}`;
  const snapshotDay = $("#snapshot-day");
  if (snapshotDay && snapshot.generatedAt) {
    const day = new Date(snapshot.generatedAt);
    const pad = (value) => String(value).padStart(2, "0");
    snapshotDay.textContent = `${day.getFullYear()}.${pad(day.getMonth() + 1)}.${pad(day.getDate())}`;
  }
  $("#hero-total") && ($("#hero-total").textContent = snapshot.stats.total);
  $("#lede-count") && ($("#lede-count").textContent = snapshot.stats.total);
  $("#hero-pages") && ($("#hero-pages").textContent = `${linkOk}/${total}`);
  $("#hero-connected") && ($("#hero-connected").textContent = connected);
}

function renderDataScreen(snapshot, diff) {
  const host = $("#data-screen");
  if (!host) return;
  const stats = snapshot?.stats || {};
  const total = Number(stats.total ?? state.stations.length) || 0;
  const indexed = Number(stats.indexed ?? state.stations.length) || 0;
  const linkOk = Number(stats.linkOk ?? 0) || 0;
  const linkBad = Number(stats.linkBad ?? 0) || 0;
  const connected = Number(stats.connected ?? 0) || 0;
  const relationStats = state.relationsMeta?.stats || {};
  const candidate = Number(relationStats.uniqueEdges ?? state.relations.length) || 0;
  const directed = Number(state.relationsMeta?.directedCandidates ?? relationStats.candidateLinks ?? candidate) || 0;
  const verified = state.relations.filter((entry) => entry && entry.reviewStatus && entry.reviewStatus !== "candidate").length;
  const summary = diff?.summary;
  const relationDiff = diff?.relations?.summary;
  const publicDiff = computePublicDiff(summary, diff?.entries);
  const diffValue = summary ? `+${publicDiff.added} · ${publicDiff.changedPublic} · -${publicDiff.removed}` : "暂无";
  const diffNote = summary
    ? `新增 / 公开字段变化 / 移除；状态变化 ${publicDiff.statusChanged}${publicDiff.internalOnlyChanged ? `；${publicDiff.internalOnlyChanged} 条仅内部路径迁移，不计公开变化` : ""}。关系 diff：增 ${Number(relationDiff?.added) || 0} · 变 ${Number(relationDiff?.changed) || 0} · 减 ${Number(relationDiff?.removed) || 0}`
    : "上一版快照尚未形成可对比报告";
  const card = (title, value, note, glossKey, warn = false) => {
    const term = TERMS[glossKey];
    return `<div class="data-kpi${warn ? " warn" : ""}"><h3>${escapeHtml(title)}<button class="data-info" type="button" aria-expanded="false" aria-label="口径说明：${escapeHtml(term.label)}" title="${escapeHtml(term.label)}：${escapeHtml(term.text)}" data-glossary="${glossKey}">i</button></h3><strong>${value}</strong><small>${note}</small><div class="data-glossary" role="note">${escapeHtml(term.text)}</div></div>`;
  };
  const githubIssueStations = state.stations.filter((station) => station.origin === "github-issue").length;
  host.innerHTML = [
    card("公开作品 / indexed", String(indexed), `总站数 ${total}；公开赛区快照 ${sourceCounts["forum-index"] || 0} 站`, "indexed"),
    card("巡检可达 / linkOk", `${linkOk} / ${total}`, `巡检异常 ${linkBad} 站；可达只说明原帖能打开`, "linkOk"),
    card("公开互链 / connected", String(connected), "仅显示已有公开证据的互链", "connected", true),
    card("相近文本线索 / edges", String(candidate), `人工核验 ${verified} 条；${directed} 条文本线索`, "similar"),
    card("GitHub 投稿 / issues", String(githubIssueStations), `GitHub 索引 ${state.githubWorks?.works?.length || 0} 条；仅并入有效且去重后的投稿`, "github"),
    card("变化报告 / diff", diffValue, diffNote, "diff")
  ].join("");
  host.querySelectorAll(".data-info").forEach((button) => button.addEventListener("click", () => {
    const cardNode = button.closest(".data-kpi");
    if (!cardNode) return;
    const open = cardNode.classList.toggle("expanded");
    button.setAttribute("aria-expanded", String(open));
  }));
}

function selectStation(topicId) {
  const index = state.stations.findIndex((station) => station.topicId === topicId);
  if (index < 0) {
    suppressDrawerOnce = false;
    return;
  }
  state.currentIndex = index;
  $("#line-map")?.setAttribute("data-focus-topic-id", String(topicId));
  const selectedStation = state.stations[index];
  $("#ticket").classList.remove("flipped");
  renderTicket();
  // 档案到达后只重绘车票，不重绘整图，保证连续点岛秒响应。
  loadProfile(selectedStation).then(() => {
    if (currentStation()?.topicId === selectedStation.topicId) renderTicket();
  });
  markVisited(state.stations[index]);
  // 只就地更新选中态，不整图拆光重挂，保证连续点岛秒响应
  document.querySelectorAll("#line-map .mini-station").forEach((node) => {
    const active = Number(node.dataset.topicId) === topicId;
    node.classList.toggle("current", active);
    node.setAttribute("aria-pressed", String(active));
    node.setAttribute("aria-current", active ? "true" : "false");
  });
  renderCorrectionForm();
  pulseArrival(topicId);
  // 盲盒抽签只切焦点，由调用方把 suppressDrawerOnce 置 true，避免抽一次就弹满屏观察舱
  if (!suppressDrawerOnce) openTicketDrawer();
  suppressDrawerOnce = false;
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

function selfStations() {
  return state.stations.filter((station) => station.origin === "self");
}

function announceIntake(message) {
  const status = $("#intake-status");
  if (status) status.textContent = message;
}

function focusLatestIntake() {
  const latest = state.intake?.[state.intake.length - 1];
  const target = latest
    ? document.querySelector(`#intake-list [data-intake-id="${latest.topicId}"] [data-intake-open]`)
    : $("#intake-status");
  target?.focus({ preventScroll: true });
}

function renderIntake() {
  const items = selfStations();
  const count = $("#intake-count");
  if (count) count.textContent = `本机 ${items.length} 条作品`;
  const status = $("#intake-status");
  if (status) status.textContent = `本机出现 ${items.length} 条作品；分享链接后别人也能打开`;
  const list = $("#intake-list");
  if (list) {
    list.innerHTML = items.length
      ? items
          .sort((a, b) => a.seq - b.seq)
          .map((station) => `<li data-intake-id="${station.topicId}"><div class="intake-item-main"><strong>${escapeHtml(station.title)}</strong><span>${escapeHtml(station.summary || "")}</span><a href="${escapeHtml(station.url)}" target="_blank" rel="noreferrer noopener">原帖来源 ↗</a></div><div class="intake-item-actions"><button class="secondary-button" type="button" data-intake-open="${station.topicId}">打开作品</button><button class="secondary-button" type="button" data-intake-share="${station.topicId}">分享作品</button><button class="secondary-button" type="button" data-intake-remove="${station.topicId}" aria-label="移除 ${escapeHtml(station.title)}">移除</button></div></li>`)
          .join("")
      : `<li class="intake-empty">还没有作品，填写上方表单即可让它出现。</li>`;
  }
  const total = $("#hero-total");
  if (total) total.textContent = String(state.stations.length);
  const discovery = $("#discovery-count");
  if (discovery) discovery.textContent = `公开作品 · 近期发现 · ${state.stations.length} 条`;
}

function applyIntake(entries) {
  if (!Array.isArray(entries) || !entries.length) return 0;
  const { list, added } = commitSubmissions(state.intake || [], entries);
  if (!added.length) {
    showToast("这些链接都已经在群岛里了。");
    return 0;
  }
  state.intake = list;
  saveSubmissions(window.localStorage, list);
  state.stations = mergeIntake(state.stations, list).stations;
  renderAll([
    { name: "renderIntake", fn: renderIntake },
    { name: "renderMap", fn: renderMap },
    { name: "renderDiscovery", fn: renderDiscovery },
    { name: "renderComparePicker", fn: renderComparePicker },
    { name: "renderCompareResult", fn: renderCompareResult },
    { name: "renderTicket", fn: renderTicket }
  ]);
  showToast(`已收录 ${added.length} 条，已在群岛里。`);
  return added.length;
}

function removeIntake(topicId) {
  const id = Number(topicId);
  state.intake = (state.intake || []).filter((item) => Number(item.topicId) !== id);
  saveSubmissions(window.localStorage, state.intake);
  state.stations = state.stations.filter((station) => Number(station.topicId) !== id);
  if (state.compareSelection.includes(id)) state.compareSelection = state.compareSelection.filter((item) => item !== id);
  if (currentStation() && Number(currentStation().topicId) === id) state.currentIndex = 0;
  renderAll([
    { name: "renderIntake", fn: renderIntake },
    { name: "renderMap", fn: renderMap },
    { name: "renderDiscovery", fn: renderDiscovery },
    { name: "renderComparePicker", fn: renderComparePicker },
    { name: "renderCompareResult", fn: renderCompareResult },
    { name: "renderTicket", fn: renderTicket }
  ]);
  showToast("已从本机群岛移除。");
}

function renderIntakePreview(entries, problems) {
  const host = $("#intake-preview");
  const confirm = $("#intake-import");
  if (!host) return;
  state.intakePreview = entries;
  if (confirm) confirm.hidden = entries.length === 0;
  const okRows = entries
    .slice(0, 12)
    .map((entry) => `<li><b>${escapeHtml(entry.title)}</b><span>${escapeHtml(entry.url)}</span></li>`)
    .join("");
  const problemRows = problems.slice(0, 8).map((text) => `<li class="is-bad">${escapeHtml(text)}</li>`).join("");
  host.innerHTML =
    `<p class="intake-preview-sum">可导入 ${entries.length} 条${problems.length ? ` · 跳过 ${problems.length} 条` : ""}${entries.length > 12 ? "（预览只显示前 12 条）" : ""}</p>` +
    (okRows ? `<ul class="intake-preview-ok">${okRows}</ul>` : "") +
    (problemRows ? `<ul class="intake-preview-bad">${problemRows}</ul>` : "");
}

function setupIntake() {
  document.addEventListener("submit", (event) => {
    if (event.target?.id !== "intake-form") return;
    event.preventDefault();
    const result = validateEntry({
      title: $("#intake-title-input")?.value,
      url: $("#intake-url")?.value,
      summary: $("#intake-summary")?.value,
      tags: $("#intake-tags")?.value,
      author: $("#intake-author")?.value,
      demoUrl: $("#intake-demo")?.value
    });
    if (!result.ok) {
      announceIntake(`单条投稿未通过：${result.problems.join("；")}`);
      showToast(result.problems[0] || "这条还没填完整。");
      return;
    }
    if (applyIntake([result.entry])) {
      event.target.reset();
      focusLatestIntake();
    }
  });

  document.addEventListener("click", (event) => {
    const jump = event.target.closest("#jump-intake");
    if (jump) {
      $("#intake-panel")?.scrollIntoView({ behavior: "smooth", block: "start" });
      $("#intake-title-input")?.focus({ preventScroll: true });
      return;
    }
    const share = event.target.closest("[data-intake-share]");
    if (share) {
      const station = stationById().get(Number(share.dataset.intakeShare));
      shareWork(station);
      return;
    }
    if (event.target.closest("#intake-share")) {
      shareWork(selfStations().at(-1));
      return;
    }
    const open = event.target.closest("[data-intake-open]");
    if (open) {
      selectStation(Number(open.dataset.intakeOpen));
      openTicketDrawer();
      return;
    }
    const remove = event.target.closest("[data-intake-remove]");
    if (remove) {
      removeIntake(remove.dataset.intakeRemove);
      return;
    }
    if (event.target.closest("#intake-sync")) {
      refreshLiveWorks(true);
    }
  });

}

function renderCorrectionForm() {
  const select = $("#correction-topic");
  if (!select) return;
  const currentId = currentStation()?.topicId;
  const listSignature = state.stations.map((station) => station.topicId).join(",");
  // 100 站切换时避免每次重建 100 个 option；只同步当前选中项。
  if (select.dataset.listSignature !== listSignature) {
    select.innerHTML = state.stations.map((station) => `<option value="${station.topicId}">NO. ${String(station.seq).padStart(2, "0")} · ${escapeHtml(station.title)}</option>`).join("");
    select.dataset.listSignature = listSignature;
  }
  select.value = String(currentId ?? "");
  const entryCount = state.corrections?.entries?.length || 0;
  const configured = Boolean(state.corrections?.contact?.configured);
  $("#correction-count").textContent = `公开处理记录 ${entryCount} 条`;
  const steps = [
    `① 选作品：${currentStation()?.title || "当前作品"}（${currentId || "未选择"}）`,
    "② 写请求：选择更正 / 更新 / 移除，填写请求说明；证据链接可选",
    "③ 下载 JSON：仅在本机生成，不上传网络",
    configured ? "④ 通过已配置的公开渠道提交，由维护者人工核验" : "④ 公开渠道未配置 → 目前未提交、未受理"
  ];
  $("#correction-status").innerHTML = `<ol class="correction-steps">${steps.map((step) => `<li>${escapeHtml(step)}</li>`).join("")}</ol><p class="correction-note">${escapeHtml(entryCount === 0 ? EMPTY.correction : `公开处理记录 ${entryCount} 条。`)}</p>`;
}

function requestCorrection() {
  renderCorrectionForm();
  const station = currentStation();
  const select = $("#correction-topic");
  if (station && select) select.value = String(station.topicId);
  ($("#correction-panel") || document.querySelector(".correction-panel"))?.scrollIntoView({ behavior: "smooth", block: "center" });
  $("#correction-claim")?.focus({ preventScroll: true });
  showToast("已定位到纠错面板并预选当前作品；请填写请求说明。");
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

const COMPARE_PAYLOAD_FIELDS = [
  ["解决的问题", "problem"],
  ["面向对象", "audience"],
  ["交互形态", "interaction"],
  ["使用门槛", "barrier"],
  ["技术与部署", "technology"],
  ["功能边界", "boundary"],
  ["赛道字段（原帖采集）", "track"],
  ["收录状态", "status"],
  ["可达性巡检", "check"],
  ["原帖发布时间", "publishedAt"],
  ["公开体验入口", "experience"],
  ["原始证据", "source"]
];

const COMPARE_RENDER_FIELDS = [
  ["解决的问题", "problem"],
  ["面向对象", "audience"],
  ["交互形态", "interaction"],
  ["使用门槛", "barrier"],
  ["技术与部署", "technology"],
  ["功能边界", "boundary"],
  ["官方赛道字段", "officialTrack"],
  ["标题关键词观察（非官方）", "titleTrack"],
  ["收录状态", "status"],
  ["可达性巡检", "check"],
  ["原帖发布时间", "publishedAt"],
  ["公开体验入口", "experience"],
  ["原始证据", "source"]
];

function buildCompareRows(stations, fields) {
  const result = buildComparison(
    stations,
    fields.map(([label, key]) => ({
      label,
      key,
      getValue: (station) => compareValue(station, key)
    }))
  );
  return result.ok ? result.rows : [];
}

function compareValue(station, key) {
  if (key === "title") return station.title || "";
  if (key === "track") return station.track || "";
  if (key === "officialTrack") return station.officialTrack || "";
  if (key === "titleTrack") return titlePrefixBucket(station.title) ? `${titlePrefixBucket(station.title)}（标题观察，非官方）` : "";
  if (key === "status") return archiveStatus(station);
  if (key === "check") return checkText(station);
  if (key === "publishedAt") return station.publishedAt ? formatDate(station.publishedAt) : "";
  if (key === "experience") return safeExternalUrl(experienceUrl(station)) || "";
  if (key === "source") return safeExternalUrl(station.url) || "";
  const raw = profileFor(station)[key];
  return raw && raw !== NOT_STATED ? raw : "";
}

function comparePayload(stations = selectedStations()) {
  const summaryFields = COMPARE_PAYLOAD_FIELDS.slice(0, 9);
  const rows = buildCompareRows(stations, summaryFields);
  const presentLabels = new Set(rows.map((row) => row.label));
  return {
    schemaVersion: 1,
    kind: "see-comparison-ticket",
    generatedAt: new Date().toISOString(),
    snapshotGeneratedAt: window.__seeSnapshot?.generatedAt || null,
    topicIds: stations.map((station) => station.topicId),
    stations: stations.map((station) => ({ seq: station.seq, topicId: station.topicId, title: station.title, sourceUrl: safeExternalUrl(station.url), experienceUrl: experienceUrl(station), profile: profileFor(station), status: archiveStatus(station), check: station.check || null })),
    comparison: {
      same: rows.filter((row) => row.state === "same").map((row) => ({ label: row.label, value: row.values[0] })),
      different: rows.filter((row) => row.state === "diff").map((row) => ({ label: row.label, values: row.values })),
      omitted: summaryFields.map(([label]) => label).filter((label) => !presentLabels.has(label))
    },
    disclaimer: "结论只描述两边都有值的字段；字段留空的不参与比较。"
  };
}

function computePublicDiff(summary, entries) {
  const result = {
    added: Number(summary?.added) || 0,
    changedPublic: 0,
    removed: Number(summary?.removed) || 0,
    statusChanged: Number(summary?.statusChanged) || 0,
    internalOnlyChanged: 0,
    entriesPublic: []
  };
  const list = Array.isArray(entries) ? entries.filter(Boolean) : [];
  if (!summary) return result;
  const changedEntries = list.filter((entry) => entry.type === "changed");
  if (!changedEntries.length) {
    result.changedPublic = Number(summary.changed) || 0;
    result.entriesPublic = list;
    return result;
  }
  let publicChanged = 0;
  let internalOnly = 0;
  for (const entry of list) {
    const fields = Array.isArray(entry.fields) ? entry.fields.filter(Boolean).map(String) : [];
    const internalOnlyEntry = entry.type === "changed" && fields.length > 0 && fields.every((field) => INTERNAL_DIFF_FIELDS.has(field));
    if (internalOnlyEntry) {
      internalOnly += 1;
      result.entriesPublic.push({ ...entry, internalOnly: true });
      continue;
    }
    if (entry.type === "changed") publicChanged += 1;
    result.entriesPublic.push(entry);
  }
  result.changedPublic = publicChanged;
  result.internalOnlyChanged = internalOnly;
  return result;
}

function diffEntryLabel(entry) {
  const station = stationById().get(Number(entry?.topicId));
  if (station) return `NO. ${String(station.seq).padStart(2, "0")} · ${station.title}`;
  return `TOPIC ${entry?.topicId ?? "未列出"}`;
}

function renderDiffEntries(diff, publicDiff = computePublicDiff(diff?.summary, diff?.entries)) {
  const note = $("#diff-note");
  if (!note) return;
  let host = $("#diff-detail");
  if (!host) {
    host = document.createElement("details");
    host.id = "diff-detail";
    host.className = "diff-detail";
    note.insertAdjacentElement("afterend", host);
  }
  const list = Array.isArray(diff?.entries) ? diff.entries.filter(Boolean) : [];
  if (!diff?.summary || !list.length) {
    host.hidden = true;
    host.innerHTML = "";
    return;
  }
  host.hidden = false;
  const groups = [
    ["added", "新增", publicDiff.added],
    ["changed", "字段变化", publicDiff.changedPublic],
    ["removed", "移除", publicDiff.removed]
  ].map(([type, label, count]) => {
    const items = list.filter((entry) => entry.type === type);
    if (!items.length) return "";
    const rows = items.map((entry) => {
      const fields = Array.isArray(entry.fields) ? entry.fields.filter(Boolean).map(String) : [];
      const fieldText = fields.length
        ? fields.map((field) => INTERNAL_DIFF_FIELDS.has(field) ? `${field}（内部字段·不计公开变化）` : field).join("、")
        : "未列出字段";
      return `<li><span>${escapeHtml(diffEntryLabel(entry))}</span><small>${escapeHtml(fieldText)}</small></li>`;
    }).join("");
    const internalNote = type === "changed" && publicDiff.internalOnlyChanged ? `（另 ${publicDiff.internalOnlyChanged} 条仅内部字段，不计公开变化）` : "";
    return `<details class="diff-group"><summary>${label} ${count} 条${internalNote}</summary><ul>${rows}</ul></details>`;
  }).join("");
  host.innerHTML = `<summary>查看差异明细</summary><div class="diff-detail-body">${groups || "<p>本轮没有可展示的差异明细。</p>"}</div>`;
}

function renderDiff(diff) {
  const summary = $("#diff-summary");
  const time = $("#diff-time");
  const note = $("#diff-note");
  if (!summary || !time || !note) return;
  if (!diff || !diff.summary) {
    time.textContent = "暂无基准";
    summary.innerHTML = "<span>首次快照或暂无变化报告</span>";
    note.textContent = "下一次成功 refresh 后会生成可追溯的新增、字段变化、移除报告；当前没有上一版快照可比对。";
    renderDiffEntries(null);
    return;
  }
  const item = diff.summary;
  const relationDiff = diff.relations?.summary;
  const publicDiff = computePublicDiff(item, diff.entries);
  const firstSnapshot = !diff.previousGeneratedAt && !(item.changed || 0) && !(item.removed || 0);
  time.textContent = diff.previousGeneratedAt ? `对比 ${formatDate(diff.previousGeneratedAt)}` : (firstSnapshot ? "首次建档" : "对比上一版");
  const chips = [
    ["新增", publicDiff.added],
    ["字段变化", publicDiff.changedPublic],
    ["移除", publicDiff.removed],
    ["状态变化", publicDiff.statusChanged]
  ].map(([label, value]) => `<span><b>${value}</b>${label}</span>`).join("");
  const relationChip = relationDiff
    ? `<span class="diff-rel" title="关系 diff 描述候选边的增减；多数为浮点分值抖动，不表示作者关系变化"><b>关系</b>新增 ${Number(relationDiff.added) || 0} · 变化 ${Number(relationDiff.changed) || 0} · 移除 ${Number(relationDiff.removed) || 0}</span>`
    : "";
  summary.innerHTML = chips + relationChip;
  const changedTotal = publicDiff.added + publicDiff.changedPublic + publicDiff.removed + publicDiff.statusChanged;
  note.textContent = firstSnapshot
    ? `首次建档：本轮把 ${diff.entries?.length || item.baseline || 0} 项纳入基线，不表示突然新增。只描述公开字段变化，不判断作品功能是否真的改变。`
    : publicDiff.internalOnlyChanged
      ? `本轮无公开字段变化：${publicDiff.internalOnlyChanged} 条 changed 仅涉及内部路径迁移，不计入公开变化；新增 ${publicDiff.added} / 移除 ${publicDiff.removed} / 状态变化 ${publicDiff.statusChanged}。只描述公开字段变化，不判断作品功能是否真的改变。`
      : changedTotal
        ? `本轮记录 ${publicDiff.changedPublic} 项公开字段变化（新增 ${publicDiff.added} / 变化 ${publicDiff.changedPublic} / 移除 ${publicDiff.removed}）。只描述公开字段变化，不判断作品功能是否真的改变。`
        : "本轮没有观察到公开字段或状态变化；只描述公开字段变化，不判断功能改变。";
  renderDiffEntries(diff, publicDiff);
}

function compareFilteredStations() {
  const filter = state.compareFilter;
  const query = filter.q.trim().toLowerCase();
  const list = state.stations.filter((station) => {
    if (filter.source !== "all") {
      const actual = station.origin === "github-issue"
        ? "github-issue"
        : station.origin === "self" ? "self" : station.source === "seed" ? "seed" : "forum-index";
      if (actual !== filter.source) return false;
    }
    if (filter.track !== "all" && titlePrefixBucket(station.title) !== filter.track) return false;
    if (filter.check !== "all" && (station.check?.state || "unverified") !== filter.check) return false;
    const edges = candidateEdgeCount(station);
    if (filter.edges === "has" && edges <= 0) return false;
    if (filter.edges === "none" && edges > 0) return false;
    if (filter.experience !== "all" && experienceState(station) !== filter.experience) return false;
    if (query) {
      const haystack = `${station.title || ""} ${station.summary || ""}`.toLowerCase();
      if (!haystack.includes(query)) return false;
    }
    return true;
  });
  return sortCompareStations(list);
}

function sortCompareStations(list) {
  const result = [...list];
  const collator = new Intl.Collator("zh-Hans-CN", { sensitivity: "base", numeric: true });
  switch (state.compareSort) {
    case "title":
      result.sort((a, b) => collator.compare(a.title || "", b.title || ""));
      break;
    case "published":
      result.sort((a, b) => (Date.parse(b.publishedAt || "") || -Infinity) - (Date.parse(a.publishedAt || "") || -Infinity));
      break;
    case "edges":
      result.sort((a, b) => candidateEdgeCount(b) - candidateEdgeCount(a));
      break;
    default:
      result.sort((a, b) => a.seq - b.seq);
  }
  return result;
}

// 选中站点按需预载档案：没有档案时对照只剩状态类三行，
// 看着像「没内容」，实际是根本没去取。选中即取，取不到就留空行不显示。
async function ensureSelectedProfiles() {
  const queue = selectedStations().filter(
    (station) => station && !station.profileLoaded && !station.profileMissing && station.profilePath
  );
  if (!queue.length) return;
  await Promise.all(queue.map((station) => loadProfile(station).catch(() => {})));
  renderCompareResult();
  renderCompareTools();
}

async function ensureCompareProfiles() {
  const queue = state.stations.filter((station) => !station.profileLoaded && !station.profileMissing && station.profilePath);
  if (!queue.length) return;
  state.compareProfileLoading = true;
  renderCompareTools();
  const pending = [...queue];
  const workers = Array.from({ length: 6 }, async () => {
    while (pending.length) {
      const station = pending.shift();
      try {
        await loadProfile(station);
      } catch { /* 单站失败按未判定处理，不伪造无入口 */ }
    }
  });
  await Promise.all(workers);
  state.compareProfileLoading = false;
  renderCompare();
}

function buildOptionHtml(options, current) {
  return options.map(([value, label]) => `<option value="${escapeHtml(value)}"${value === current ? " selected" : ""}>${escapeHtml(label)}</option>`).join("");
}

function buildFilterSelect(name, label, options, current) {
  return `<label>${escapeHtml(label)}<select data-compare-filter="${escapeHtml(name)}" aria-label="${escapeHtml(label)}筛选">${buildOptionHtml(options, current)}</select></label>`;
}

function buildSortSelect(options, current) {
  return `<label>排序<select id="compare-sort" aria-label="对照排序">${buildOptionHtml(options, current)}</select></label>`;
}

function buildCompareToolbarHtml() {
  const filter = state.compareFilter;
  const checkOptions = [["all", "全部"], ["ok", "可达"], ["unverified", "未巡检"], ["unreachable", "不可达"], ["timeout", "超时"], ["invalid", "无效"]];
  const sourceOptions = [
    ["all", "全部"],
    ["forum-index", "公开赛区快照"],
    ["github-issue", "GitHub 投稿"],
    ["self", "本机自荐"],
    ["seed", "示范站"]
  ];
  return `<div class="compare-toolbar"><input id="compare-search" class="compare-search" type="search" placeholder="搜索标题 / 摘要…" value="${escapeHtml(filter.q)}" autocomplete="off" aria-label="搜索要对照的作品"><div class="compare-selects">${buildFilterSelect("source", "数据来源", sourceOptions, filter.source)}${buildFilterSelect("track", "标题关键词（非官方）", [["all", "全部"], ...TITLE_TRACK_KEYS.map((key) => [key, key])], filter.track)}${buildFilterSelect("check", "巡检", checkOptions, filter.check)}${buildFilterSelect("edges", "候选边", [["all", "全部"], ["has", "有候选边"], ["none", "无候选边"]], filter.edges)}${buildFilterSelect("experience", "体验入口", [["all", "全部"], ["has", "有体验入口"], ["none", "无体验入口"]], filter.experience)}${buildSortSelect([["seq", "站序（默认）"], ["title", "标题（中文）"], ["published", "发布时间新→旧"], ["edges", "候选边多→少"]], state.compareSort)}</div><div class="compare-tool-meta"><span id="compare-filter-count"></span><span id="compare-exp-note"></span><span id="compare-selection-warn" class="compare-warn"></span></div></div>`;
}

function renderCompareTools(rebuild = false) {
  const host = $("#compare-tools");
  if (!host) return;
  if (rebuild || !host.querySelector(".compare-toolbar")) host.innerHTML = buildCompareToolbarHtml();
  const filtered = compareFilteredStations();
  const countNode = $("#compare-filter-count");
  if (countNode) countNode.textContent = `符合筛选 ${filtered.length} / ${state.stations.length} 站`;
  const experienceNode = $("#compare-exp-note");
  if (experienceNode) {
    const loaded = state.stations.filter((station) => station.profileLoaded).length;
    const total = state.stations.length;
    experienceNode.textContent = state.compareProfileLoading
      ? `正在读取档案…（${loaded}/${total}）`
      : loaded >= total
        ? `全部 ${total} 站的档案都已整理，体验入口按原帖公开链接判定。`
        : `档案 ${loaded}/${total} 站已整理，其余只展示标题与原帖链接，不猜体验入口。`;
  }
  const warnNode = $("#compare-selection-warn");
  if (warnNode) {
    const filteredIds = new Set(filtered.map((station) => station.topicId));
    const hidden = state.compareSelection.filter((id) => !filteredIds.has(id)).length;
    warnNode.innerHTML = hidden
      ? `已选 ${hidden} 站不在当前筛选，仍保留参与对照 <button type="button" class="link-button" data-compare-action="drop-hidden">移除这些已选</button>`
      : "";
  }
}

function renderComparePicker() {
  const picker = $("#compare-picker");
  if (!picker) return;
  const filtered = compareFilteredStations();
  const selected = new Set(state.compareSelection);
  if (!filtered.length) {
    picker.innerHTML = emptyState(EMPTY.filter);
    applySearchHitHighlight();
    return;
  }
  picker.innerHTML = filtered.map((station) => {
    const experience = experienceState(station);
    const experienceLabel = experience === "has" ? "有体验入口" : experience === "none" ? "无体验入口" : "体验未判定";
    return `<label class="compare-option"><input type="checkbox" data-compare-id="${station.topicId}"${selected.has(station.topicId) ? " checked" : ""}><span><strong>${escapeHtml(station.title)}</strong><small>${["NO. " + String(station.seq).padStart(2, "0"), titlePrefixBucket(station.title), checkText(station), `候选边 ${candidateEdgeCount(station)}`, experienceLabel].filter(Boolean).join(" · ")}</small></span></label>`;
  }).join("");
  applySearchHitHighlight();
}

// 搜索命中：用 highlight.js 的邻域结果把命中的岛屿及一跳邻居标出来。
function applySearchHitHighlight() {
  const map = $("#line-map");
  if (!map) return;
  const nodes = [...map.querySelectorAll(".mini-station")];
  if (!nodes.length) return;
  const renderedIds = new Set(nodes.map((node) => Number(node.dataset.topicId)));
  const stations = state.stations.filter((station) => renderedIds.has(Number(station.topicId)));
  // 适配层只负责从 DOM 提取已挂载的候选边端点；匹配与一跳扩散由纯接口 computeSearchHitIds 计算。
  // 注：轨道视图 DOM 中无 .relation-link，故与旧实现一致不会沿轨道主线扩散（见 docs/MAP_RENDER_BOUNDARY.md）。
  const linkEdges = [...map.querySelectorAll(".relation-link")].map((link) => ({
    fromTopicId: Number(link.dataset.from),
    toTopicId: Number(link.dataset.to)
  }));
  const highlighted = new Set(computeSearchHitIds(stations, state.compareFilter.q, linkEdges));
  nodes.forEach((node) => node.classList.toggle("search-hit", highlighted.has(Number(node.dataset.topicId))));
}

function compareCell(value, key, station) {
  if (!value) return "<td></td>";
  const shown = escapeHtml(truncateText(value, 70));
  if ((key === "source" || key === "experience") && safeExternalUrl(value)) {
    return `<td><a href="${FALLBACK}" data-see-topic-id="${station.topicId}" data-see-target="${escapeHtml(value)}" title="${escapeHtml(value)}">${shown}</a></td>`;
  }
  return `<td title="${escapeHtml(value)}">${shown}</td>`;
}

function renderCompareResult() {
  const stations = selectedStations();
  const countNode = $("#compare-count");
  if (countNode) countNode.textContent = stations.length ? `已选 ${stations.length} / 3 站` : "选择 2～3 站";
  const output = $("#compare-output");
  if (!output) return;
  if (stations.length < 2) {
    output.innerHTML = '<p class="empty-state">请选择至少 2 站，生成并排对照。</p>';
    $("#compare-meta").textContent = "";
    return;
  }
  const rows = buildCompareRows(stations, COMPARE_RENDER_FIELDS);
  // 只保留每张票都有值的字段；缺失字段整行不出现，不写占位。
  if (!rows.length) {
    output.innerHTML = `<p class="empty-state">这 ${stations.length} 站目前没有共同可对照的公开字段。换一组作品，或直接打开原帖查看。</p>`;
    $("#compare-meta").textContent = `基于快照 ${window.__seeSnapshot?.generatedAt ? formatDate(window.__seeSnapshot.generatedAt) : "—"} 生成；已选 ${stations.length} 站。`;
    return;
  }
  const keyByLabel = new Map(COMPARE_RENDER_FIELDS);
  const headerCells = stations
    .map((station) => `<th><span>NO. ${String(station.seq).padStart(2, "0")}</span>${escapeHtml(station.title)}</th>`)
    .join("");
  const bodyRows = rows
    .map((row) => `<tr><th>${row.label}</th>${row.values.map((value, index) => compareCell(value, keyByLabel.get(row.label), stations[index])).join("")}</tr>`)
    .join("");
  const table = `<div class="compare-table-wrap"><table class="compare-table"><thead><tr><th>观察维度</th>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table></div>`;
  const basis = '<p class="compare-basis">对照口径：只列出这几站都有的公开字段，缺的字段不出现，也不替原帖补写；同标题关键词不等于同类作品。</p>';
  const sameRows = rows.filter((row) => row.state === "same");
  const diffRows = rows.filter((row) => row.state === "diff");
  const same = sameRows.map((row) => `<b>${row.label}</b>：${escapeHtml(truncateText(row.values[0], 80))}`).join("；");
  const different = diffRows.map((row) => `<b>${row.label}</b>：${row.values.map((value, index) => `NO.${String(stations[index].seq).padStart(2, "0")}=${escapeHtml(truncateText(value, 60))}`).join(" / ")}`).join("；");
  const findings = [
    same ? `<div><span>相同点</span><p>${same}</p></div>` : "",
    different ? `<div><span>差异点</span><p>${different}</p></div>` : ""
  ].join("");
  output.innerHTML = `${basis}${table}${findings ? `<div class="compare-findings">${findings}</div>` : ""}`;
  $("#compare-meta").textContent = `基于快照 ${window.__seeSnapshot?.generatedAt ? formatDate(window.__seeSnapshot.generatedAt) : "—"} 生成；共 ${state.stations.length} 站，已选 ${stations.length} 站；结论仅描述可观察字段，不代表质量排名。`;
}

function renderCompare() {
  renderCompareTools();
  renderComparePicker();
  renderCompareResult();
}

function downloadJson(filename, value) {
  const blob = new Blob([JSON.stringify(value, null, 2)], { type: "application/json;charset=utf-8" });
  const link = document.createElement("a");
  link.download = filename; link.href = URL.createObjectURL(blob); link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 0);
}

function safeRender(name, renderFn) {
  try {
    renderFn();
    return true;
  } catch (error) {
    console.error(`[SEE] render ${name} failed`, error);
    return false;
  }
}

function renderAll(views) {
  for (const view of views) {
    safeRender(view.name, view.fn);
  }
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

/* —— 开盲盒：页内抽签、本轮不重复、抽到的直接进观察舱 —— */
const BLINDBOX_STORE_KEY = "see-blindbox-drawn";

function blindboxCandidates() {
  return state.stations.filter((station) => Number.isSafeInteger(Number(station.topicId)));
}

function loadBlindboxDrawn() {
  try {
    const raw = JSON.parse(localStorage.getItem(BLINDBOX_STORE_KEY) || "[]");
    if (!Array.isArray(raw)) return [];
    const valid = new Set(blindboxCandidates().map((station) => station.topicId));
    return raw.map(Number).filter((id) => valid.has(id));
  } catch {
    return [];
  }
}

function saveBlindboxDrawn() {
  try {
    localStorage.setItem(BLINDBOX_STORE_KEY, JSON.stringify(state.blindboxDrawn));
  } catch { /* 隐私模式下也能继续抽，只是不记忆 */ }
}

function renderBlindbox() {
  const host = $("#blindbox-result");
  const progress = $("#blindbox-progress");
  const total = blindboxCandidates().length;
  if (progress) progress.textContent = blindboxProgress(state.blindboxDrawn.length, total);
  const ticketBtn = $("#blindbox-ticket");
  const sourceLink = $("#blindbox-source");
  const picked = state.blindboxCurrent;
  if (!host) return;
  if (!picked) {
    host.innerHTML = '<p class="blindbox-placeholder">还没开盒——按下面「开一盒」，让随机替你挑一件。</p>';
    if (ticketBtn) ticketBtn.disabled = true;
    if (sourceLink) { sourceLink.hidden = true; sourceLink.removeAttribute("href"); }
    return;
  }
  const url = safeExternalUrl(picked.url);
  host.innerHTML = `
    <article class="blindbox-card">
      <div class="blindbox-card-top">
        <span class="blindbox-seq">NO. ${String(picked.seq).padStart(2, "0")}</span>
        <span class="blindbox-track">${escapeHtml(titlePrefixBucket(picked.title) || "标题未标赛道")}</span>
      </div>
      <h3 class="blindbox-card-title">${escapeHtml(picked.title || `站点 ${picked.topicId}`)}</h3>
      <p class="blindbox-card-summary">${escapeHtml(blindboxSummary(picked))}</p>
      <div class="blindbox-card-meta">
        <span>巡检：${escapeHtml(checkText(picked))}</span>
        <span>${url ? "原帖可直达" : "原帖缺地址，只能在本页看"}</span>
      </div>
    </article>`;
  if (ticketBtn) ticketBtn.disabled = false;
  if (sourceLink) {
    if (url) {
      sourceLink.href = url;
      sourceLink.hidden = false;
    } else {
      sourceLink.hidden = true;
      sourceLink.removeAttribute("href");
    }
  }
}

function drawBlindBox() {
  const { picked, drawn, restarted, total } = pickNextBlindbox(state.stations, state.blindboxDrawn);
  if (!picked) {
    showToast("快照还没就绪，等页面读完再开盒。");
    return;
  }
  state.blindboxDrawn = drawn;
  state.blindboxCurrent = picked;
  saveBlindboxDrawn();
  renderBlindbox();
  // 盲盒只把地图焦点和车票切到这一件，不抢着弹观察舱；想看详情再按「在观察舱里看」
  suppressDrawerOnce = true;
  selectStation(picked.topicId);
  markVisited(picked);
  const panel = $("#blindbox-panel");
  if (panel && typeof panel.scrollIntoView === "function") {
    const rect = panel.getBoundingClientRect();
    const offscreen = rect.top < 0 || rect.bottom > window.innerHeight;
    if (offscreen) panel.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  if (restarted) showToast(`这一轮 ${total} 件都抽过了，已经重新洗牌。`);
}

function resetBlindBox() {
  state.blindboxDrawn = [];
  state.blindboxCurrent = null;
  saveBlindboxDrawn();
  renderBlindbox();
  showToast("盲盒重开一轮，100 件重新回到盒子里。");
}

function openBlindBox() {
  drawBlindBox();
}

// 「直达原帖」：同步 window.open，必须留在点击栈里，否则会被当成弹窗拦截
function randomStationsForBlindbox(count, avoidCurrent = false) {
  const all = state.stations.filter((station) => Number.isSafeInteger(Number(station.topicId)) && safeExternalUrl(station.url));
  const curId = currentStation()?.topicId;
  const bag = avoidCurrent && all.length > 1 ? all.filter((station) => station.topicId !== curId) : [...all];
  for (let i = bag.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [bag[i], bag[j]] = [bag[j], bag[i]];
  }
  return bag.slice(0, count);
}

function openBlindBoxDirectUrl() {
  const picks = randomStationsForBlindbox(1, true);
  if (!picks.length) {
    showToast("暂时没有可直接访问的原帖。");
    return;
  }
  const picked = picks[0];
  const url = safeExternalUrl(picked.url);
  if (!url) return;
  // 必须在点击事件的同步调用栈里 window.open，避免被浏览器弹窗拦截
  window.open(url, "_blank", "noopener,noreferrer");
  markVisited(picked);
  showToast("盲盒直达原帖：" + String(picked.title || "").slice(0, 20));
}
function bindEvents() {
  const handleNodeKey = (event) => {
    if (!(event.target instanceof Element)) return;
    const node = event.target.closest(".mini-station");
    if (!node) return;
    if (event.key === "Escape") {
      closeTicketDrawer();
      return;
    }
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
  $("#ticket-drawer-close")?.addEventListener("click", closeTicketDrawer);
  // 顶栏「开盲盒」、侧栏「随机抽一件」、面板「开一盒」共用同一套委托，点哪个都走页内抽签
  document.addEventListener("click", (event) => {
    const trigger = event.target.closest("[data-blindbox]");
    if (!trigger) return;
    if (trigger.dataset.blindbox === "url") openBlindBoxDirectUrl();
    else {
      drawBlindBox();
      if (!trigger.closest("#blindbox-panel")) $("#blindbox-panel")?.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  });
  $("#ticket").addEventListener("click", (event) => {
    if (event.target.closest("a,button,summary,details,.term-info,.term-pop")) return;
    $("#ticket").classList.toggle("flipped");
  });
  $("#ticket").addEventListener("keydown", (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); $("#ticket").classList.toggle("flipped"); } });
  document.addEventListener("keydown", trapTicketDrawerFocus);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && document.body.classList.contains("ticket-drawer-open")) {
      event.preventDefault();
      closeTicketDrawer();
    }
  });
  $("#ride-button")?.addEventListener("click", jumpToStation);
  $("#ticket-source-button")?.addEventListener("click", jumpToSource);
  $("#source-button-side")?.addEventListener("click", jumpToSource);
  $("#refresh-github")?.addEventListener("click", () => { loadGithubWorks(true); });
  $("#blindbox-reset")?.addEventListener("click", resetBlindBox);
  $("#blindbox-ticket")?.addEventListener("click", () => {
    if (!state.blindboxCurrent) return;
    selectStation(state.blindboxCurrent.topicId);
  });
  setupIntake();
  setupTerms();
}

async function boot() {
  bindEvents();
  let snapshot;
  let offlineSnapshot = false;
  let relations = [];
  let relationsMeta = null;
  try {
    const [snapshotResponse, relationsResponse] = await Promise.all([
      fetch("./data/stations.json", { cache: "no-store" }),
      fetch("./data/relations.json", { cache: "no-store" })
    ]);
    if (!snapshotResponse.ok) throw new Error(`快照读取失败（HTTP ${snapshotResponse.status}）`);
    snapshot = await snapshotResponse.json();
    if (relationsResponse.ok) {
      const data = await relationsResponse.json();
      relations = Array.isArray(data)
        ? data
        : (Array.isArray(data?.entries) ? data.entries : (Array.isArray(data?.relations) ? data.relations : []));
      relationsMeta = Array.isArray(data) ? { entries: data } : data;
    }
  } catch (error) {
    snapshot = window.SEE_INLINE_SNAPSHOT || window.__SEE_BOOTSTRAP__;
    offlineSnapshot = Boolean(snapshot);
    relations = window.SEE_INLINE_RELATIONS?.entries || [];
    relationsMeta = window.SEE_INLINE_RELATIONS || null;
    if (!snapshot) throw error;
  }
  // 在线页面由 diff-inline.js 提供轻量差异；不再阻塞首屏下载完整 diff.json。
  let diff = window.SEE_INLINE_DIFF || null;
  let preview = null;
  let corrections = null;
  window.__seeSnapshot = snapshot;
  state.relations = relations;
  state.relationsMeta = relationsMeta;
  state.corrections = corrections;
  // 本机自荐投稿：浏览器内直接处理，不依赖构建脚本；快照基线不动，重号自动避开
  state.intake = loadSubmissions(window.localStorage);
  const workParam = new URLSearchParams(window.location.search).get("work");
  if (workParam) {
    try {
      const shared = decodeWork(workParam);
      const result = validateEntry(shared);
      if (result.ok) {
        const committed = commitSubmissions(state.intake, [result.entry]);
        state.intake = committed.list;
        saveSubmissions(window.localStorage, state.intake);
      }
    } catch { /* malformed shared links do not affect snapshot startup */ }
  }
  const merged = mergeIntake(snapshot.stations || [], state.intake);
  state.stations = merged.stations;
  if (merged.added.length) {
    const total = state.stations.length;
    snapshot.stats = { ...(snapshot.stats || {}), total, indexed: total };
  }
  state.route = parseRoute(window.location.search, new Set(state.stations.map((station) => station.topicId)));
  const params = new URLSearchParams(window.location.search);
  const from = params.get("from");
  if (params.has("work") && state.intake.length) state.currentIndex = state.stations.findIndex((station) => station.topicId === state.intake.at(-1)?.topicId);
  else if (state.route.length) state.currentIndex = state.stations.findIndex((station) => station.topicId === state.route[0]);
  else if (from) state.currentIndex = Math.max(0, state.stations.findIndex((station) => station.id === from));
  else state.currentIndex = 0;
  if (state.currentIndex < 0) state.currentIndex = 0;
  if (state.currentIndex >= state.stations.length) state.currentIndex = 0;

  // 群岛先出；当前站档案再按需补，避免首屏被档案请求挡住。
  safeRender("renderMap", renderMap);
  safeRender("renderPassport", renderPassport);
  safeRender("renderDiscovery", renderDiscovery);
  state.blindboxDrawn = loadBlindboxDrawn();
  safeRender("renderBlindbox", renderBlindbox);
  await loadProfile(currentStation());
  safeRender("renderTicket", renderTicket);
  safeRender("markVisited", () => markVisited(currentStation()));
  safeRender("snapshotStatus", () => {
    const checkedTimes = state.stations.map((station) => station.lastCheckedAt).filter(Boolean).map((value) => new Date(value).getTime()).filter(Number.isFinite);
    const latestChecked = checkedTimes.length ? new Date(Math.max(...checkedTimes)).toISOString() : null;
    $("#snapshot-status").textContent = offlineSnapshot
      ? `离线快照 · ${snapshot.stats.total} 站 · 生成于 ${formatDate(snapshot.generatedAt)}`
      : snapshot.degraded ? `沿用上一版快照：${snapshot.degradedReason}` : `${snapshot.stats.total} 站公开快照 · connected ${snapshot.stats.connected}（尚未核验）`;
    $("#snapshot-generated").textContent = formatDate(snapshot.generatedAt);
    $("#snapshot-scope").textContent = `公开赛区前 ${snapshot.source?.pagesFetched || 0} 页 · ${snapshot.stats?.total || 0} 站`;
    const patrolEntry = state.history?.entries?.at(-1);
    $("#snapshot-checked").textContent = patrolEntry?.generatedAt ? `最近成功巡检 ${formatDate(patrolEntry.generatedAt)}` : "尚无独立巡检记录";
    $("#snapshot-note").textContent = offlineSnapshot
      ? "当前使用随发布包附带的离线快照；恢复网络后可打开原帖和体验入口。"
      : snapshot.degraded
      ? `本次采集失败，当前沿用上一版正式索引：${snapshot.degradedReason}`
      : `这是 ${snapshot.stats.total} 站的公开快照，页面不会在浏览时临时抓取论坛${preview?.stations?.length ? `；另有 ${preview.stations.length} 站处于预览状态，未计入本次快照` : ""}。`;
  });
  renderAll([
    { name: "renderIntake", fn: renderIntake },
    { name: "mountTermMarks", fn: mountTermMarks },
    { name: "renderTermsPanel", fn: renderTermsPanel }
  ]);
  const scheduleLiveRefresh = window.requestIdleCallback || ((callback) => window.setTimeout(callback, 1200));
  scheduleLiveRefresh(() => { refreshLiveWorks(false); });
  const scheduleGithubRefresh = window.requestIdleCallback || ((callback) => window.setTimeout(callback, 0));
  scheduleGithubRefresh(() => { loadGithubWorks(false); });

  // 次级数据不影响群岛；首帧后补差异、预览、纠错与巡检历史。
  const loadSecondaryData = async () => {
    try {
      if (!diff) {
        const diffResponse = await fetch("./data/diff.json", { cache: "no-store" });
        if (diffResponse.ok) diff = await diffResponse.json();
      }
      const [previewResponse, correctionsResponse, historyResponse] = await Promise.all([
        fetch("./data/preview.json", { cache: "no-store" }),
        fetch("./data/corrections.json", { cache: "no-store" }),
        fetch("./data/patrol-history.json", { cache: "no-store" })
      ]);
      if (previewResponse.ok) preview = await previewResponse.json();
      if (correctionsResponse.ok) corrections = await correctionsResponse.json();
      if (historyResponse.ok) state.history = await historyResponse.json();
    } catch {
      preview = null;
    }
    state.preview = preview;
    state.corrections = corrections;
    safeRender("snapshotStatus", () => {
      const patrolEntry = state.history?.entries?.at(-1);
      $("#snapshot-checked").textContent = patrolEntry?.generatedAt ? `最近成功巡检 ${formatDate(patrolEntry.generatedAt)}` : "尚无独立巡检记录";
      $("#snapshot-note").textContent = offlineSnapshot
        ? "当前使用随发布包附带的离线快照；恢复网络后可打开原帖和体验入口。"
        : snapshot.degraded
        ? `本次采集失败，当前沿用上一版正式索引：${snapshot.degradedReason}`
        : `这是 ${snapshot.stats.total} 站的公开快照，页面不会在浏览时临时抓取论坛${preview?.stations?.length ? `；另有 ${preview.stations.length} 站处于预览状态，未计入本次快照` : ""}。`;
    });
    safeRender("renderHealth", () => renderHealth(snapshot));
    safeRender("renderDiff", () => renderDiff(diff));
    safeRender("renderDataScreen", () => renderDataScreen(snapshot, diff));
    safeRender("renderCorrectionForm", renderCorrectionForm);
  };
  const scheduleSecondary = window.requestIdleCallback || ((callback) => window.setTimeout(callback, 0));
  scheduleSecondary(() => { loadSecondaryData(); });
}

boot().catch((error) => {
  console.error("[SEE] boot failed", error);
  const status = $("#snapshot-status");
  if (status) status.textContent = "快照读取失败，请回到 TRAE 分类页。";
  showToast("快照读取失败，请稍后重试或检查本地静态托管。");
});
