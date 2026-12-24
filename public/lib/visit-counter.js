// SEE 作品被看见计数：纯函数核心，页面与本地计数服务共用。
// 只处理普通数据对象，不直接触碰任何宿主环境 API；时间戳由调用方传入或内部即时生成。

export const VISIT_COUNTER_KINDS = Object.freeze({ VIEW: "view", OUTBOUND: "outbound" });

export const VISIT_WARMTH_TIERS = Object.freeze([
  Object.freeze({ tier: 0, minViews: 0, className: "visit-warm-0", label: "等一盏灯", note: "还没被点开过，不等于不重要——它一直在星图上发光。" }),
  Object.freeze({ tier: 1, minViews: 1, className: "visit-warm-1", label: "初见微光", note: "已经有人为它停下来过。" }),
  Object.freeze({ tier: 2, minViews: 3, className: "visit-warm-2", label: "暖意渐起", note: "有不止一个人发现它。" }),
  Object.freeze({ tier: 3, minViews: 6, className: "visit-warm-3", label: "有人驻足", note: "它被持续看见，光晕依旧温柔。" }),
  Object.freeze({ tier: 4, minViews: 11, className: "visit-warm-4", label: "长明暖灯", note: "灯暖了也不会刺眼，不会压过旁边的小岛。" })
]);

function vcCleanTopicKey(topicId) {
  const value = typeof topicId === "string" && /^\d+$/.test(topicId.trim()) ? Number(topicId.trim()) : Number(topicId);
  return Number.isSafeInteger(value) && value > 0 && value <= 1_000_000_000 ? String(value) : "";
}

function vcCleanCount(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.min(1_000_000_000, Math.floor(n));
}

function vcCleanIso(value) {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function vcEntryFrom(raw) {
  const source = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
  return {
    view: vcCleanCount(source.view),
    outbound: vcCleanCount(source.outbound),
    lastViewAt: vcCleanIso(source.lastViewAt),
    lastOutboundAt: vcCleanIso(source.lastOutboundAt)
  };
}

export function emptyVisitCounterStore() {
  return { version: 1, stations: {}, updatedAt: null };
}

export function normalizeVisitCounterStore(input) {
  const out = emptyVisitCounterStore();
  if (!input || typeof input !== "object" || Array.isArray(input)) return out;
  let source = null;
  if (input.stations && typeof input.stations === "object" && !Array.isArray(input.stations)) source = input.stations;
  else if (input.counts && typeof input.counts === "object" && !Array.isArray(input.counts)) source = input.counts;
  else source = input;
  for (const key of Object.keys(source)) {
    const cleanKey = vcCleanTopicKey(key);
    if (!cleanKey) continue;
    out.stations[cleanKey] = vcEntryFrom(source[key]);
  }
  out.updatedAt = vcCleanIso(input.updatedAt);
  return out;
}

export function visitCountFor(store, topicId) {
  const key = vcCleanTopicKey(topicId);
  const entry = key && store && store.stations && typeof store.stations === "object" ? store.stations[key] : null;
  return vcEntryFrom(entry);
}

export function withVisitCountEntry(store, topicId, entry) {
  const key = vcCleanTopicKey(topicId);
  const next = normalizeVisitCounterStore(store);
  if (!key) return next;
  next.stations = { ...next.stations, [key]: vcEntryFrom(entry) };
  return next;
}

export function recordVisitEvent(store, topicId, kind, nowIso) {
  if (kind !== VISIT_COUNTER_KINDS.VIEW && kind !== VISIT_COUNTER_KINDS.OUTBOUND) {
    throw new TypeError("kind 必须是 view 或 outbound");
  }
  const next = normalizeVisitCounterStore(store);
  const key = vcCleanTopicKey(topicId);
  const stamp = vcCleanIso(nowIso) || new Date().toISOString();
  if (!key) return next;
  const current = next.stations[key] || vcEntryFrom(null);
  const entry = { ...current };
  if (kind === VISIT_COUNTER_KINDS.VIEW) {
    entry.view += 1;
    entry.lastViewAt = stamp;
  } else {
    entry.outbound += 1;
    entry.lastOutboundAt = stamp;
  }
  next.stations = { ...next.stations, [key]: entry };
  next.updatedAt = stamp;
  return next;
}

export function visitWarmthLevel(viewCount) {
  const views = vcCleanCount(viewCount);
  let chosen = VISIT_WARMTH_TIERS[0];
  for (const tier of VISIT_WARMTH_TIERS) {
    if (views >= tier.minViews) chosen = tier;
  }
  // 对数饱和：越往后增长越缓，灯火只会更温润，不会无限膨胀或刺眼闪烁。
  const warmth = chosen.tier === 0 ? 0 : Math.min(1, Number((Math.log1p(views) / Math.log1p(20)).toFixed(3)));
  return { tier: chosen.tier, className: chosen.className, label: chosen.label, note: chosen.note, warmth };
}

export function visitBenefitFor(store, topicId) {
  const count = visitCountFor(store, topicId);
  const warm = visitWarmthLevel(count.view);
  const headline = `被看见 ${count.view} 次 · 送出跳转 ${count.outbound} 次`;
  const note = count.view === 0
    ? "还没被点亮，但不等于没人需要它——开一次盲盒，就可能替它亮起第一盏灯。"
    : count.outbound === 0
      ? "已经有人为它停下来看了；有人点「打开公开体验」或「打开原帖」时，才会把访问真正送到站长那里。"
      : "「送出跳转」是访客从 SEE 主动点击打开原帖或公开体验的次数——这是加入索引最实在的好处。";
  return { view: count.view, outbound: count.outbound, headline, note, warmLabel: warm.label };
}

export function summarizeVisitBenefits(store, topicIds) {
  const keys = Array.isArray(topicIds)
    ? [...new Set(topicIds.map(vcCleanTopicKey).filter(Boolean))]
    : Object.keys((store && store.stations) || {});
  let totalViews = 0;
  let totalOutbounds = 0;
  let seenWorks = 0;
  for (const key of keys) {
    const entry = vcEntryFrom(store && store.stations ? store.stations[key] : null);
    totalViews += entry.view;
    totalOutbounds += entry.outbound;
    if (entry.view > 0) seenWorks += 1;
  }
  return {
    totalWorks: keys.length,
    seenWorks,
    unseenWorks: Math.max(0, keys.length - seenWorks),
    totalViews,
    totalOutbounds
  };
}

export function normalizeVisitApiUrl(value) {
  const raw = typeof value === "string" ? value.trim() : "";
  if (!raw) return "";
  if (raw.startsWith("/") && !raw.startsWith("//")) {
    const stripped = raw.replace(/\/+$/, "");
    return stripped || "";
  }
  if (/^https?:\/\//i.test(raw)) return raw.replace(/\/+$/, "");
  return "";
}
