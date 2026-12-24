import { layoutIslands } from "./map-layout.js";

/*
 * SEE 地图渲染接口（纯逻辑场景层）：只接收只读输入，输出声明式场景描述；
 * 不读写宿主全局状态、不操作页面节点、不发网络请求、不写本地存储。
 * 业务口径文案通过 input.labels 纯函数注入，地图层不内置业务分类规则。
 */

/**
 * 支持的地图视图常量（冻结数组）：orbit 为轨道视图，relation 为关系图视图。
 */
export const MAP_VIEWS = Object.freeze(["orbit", "relation"]);

const MS_TRACK_TONE = Object.freeze({
  "学习科研": Object.freeze({ core: "#E8C07A", glow: "rgba(232,192,122,.45)" }),
  "校园生活": Object.freeze({ core: "#8FB8E0", glow: "rgba(143,184,224,.42)" }),
  "社会公益": Object.freeze({ core: "#9BD5B0", glow: "rgba(155,213,176,.42)" }),
  "AI硬件": Object.freeze({ core: "#C0A6E8", glow: "rgba(192,166,232,.42)" }),
  "健康同行": Object.freeze({ core: "#E8A0A0", glow: "rgba(232,160,160,.42)" })
});
const MS_TRACK_ORDER = Object.freeze(["学习科研", "校园生活", "社会公益", "AI硬件", "健康同行"]);
const MS_TRACK_PATTERN = /^[\s【\[]*(学习科研|校园生活|社会公益|AI\s?硬件|健康同行)/;

function msClamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function msTopicId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function msIdSet(value) {
  if (value instanceof Set) return new Set([...value].map(Number).filter((id) => Number.isFinite(id)));
  if (Array.isArray(value)) return new Set(value.map(Number).filter((id) => Number.isFinite(id)));
  return new Set();
}

function msRelationArray(relations) {
  if (Array.isArray(relations)) return [...relations];
  if (Array.isArray(relations?.entries)) return [...relations.entries];
  return [];
}

function msCompactTitle(raw, max = 14) {
  const text = String(raw || "").trim().split(/\s*·\s*/)[0].trim();
  const chars = [...text];
  return chars.length > max ? `${chars.slice(0, max).join("")}…` : text;
}

function msDeclaredTrack(station) {
  const matched = String(station?.title || "").match(MS_TRACK_PATTERN);
  return matched ? matched[1].replace(/\s/g, "") : "";
}

function msMakeLabelGeo(text, dx, dy, dotPx, px, py, measureText = text) {
  const estW = [...measureText].reduce((sum, ch) => sum + (ch.charCodeAt(0) > 255 ? 10.5 : 6), 0) + 8;
  const h = 16;
  const off = Math.round(dotPx / 2 + 9);
  let cls; let box;
  if (Math.abs(dx) > Math.abs(dy) * 0.95) {
    if (dx >= 0) { cls = "dir-r"; box = { left: px + off, top: py - h / 2, right: px + off + estW, bottom: py + h / 2 }; }
    else { cls = "dir-l"; box = { left: px - off - estW, top: py - h / 2, right: px - off, bottom: py + h / 2 }; }
  } else if (dy >= 0) {
    cls = "dir-b"; box = { left: px - estW / 2, top: py + off, right: px + estW / 2, bottom: py + off + h };
  } else {
    cls = "dir-t"; box = { left: px - estW / 2, top: py - off - h, right: px + estW / 2, bottom: py - off };
  }
  return { cls, style: `--off:${off}px`, text, fullTitle: text, box };
}

function msPickNonOverlappingLabels(candidates, obstacles, bounds, limit) {
  const chosen = new Set();
  let count = 0;
  for (const c of candidates) {
    if (count >= limit && !c.pinned) continue;
    const box = c.box;
    if (box.left < 12 || box.top < 10 || box.right > bounds.width - 12 || box.bottom > bounds.height - 10) continue;
    const hitsLabel = candidates.some((other) => chosen.has(other.id) && box.left < other.box.right + 6 && box.right > other.box.left - 6 && box.top < other.box.bottom + 4 && box.bottom > other.box.top - 4);
    if (hitsLabel) continue;
    if ((bounds.fixedBoxes || []).some((fb) => box.left < fb.right + 5 && box.right > fb.left - 5 && box.top < fb.bottom + 4 && box.bottom > fb.top - 4)) continue;
    const hitsDot = obstacles.some((o) => {
      if (o.id === c.id) return false;
      const nx = Math.max(box.left, Math.min(o.x, box.right));
      const ny = Math.max(box.top, Math.min(o.y, box.bottom));
      return Math.hypot(o.x - nx, o.y - ny) < o.r + 9;
    });
    if (hitsDot) continue;
    chosen.add(c.id);
    count += 1;
  }
  return chosen;
}

function msEdgeDegreeMap(relations, knownIds = null) {
  const degree = new Map();
  for (const entry of relations) {
    const a = msTopicId(entry?.fromTopicId ?? entry?.from);
    const b = msTopicId(entry?.toTopicId ?? entry?.to);
    if (a === null || b === null || a === b) continue;
    if (knownIds && (!knownIds.has(a) || !knownIds.has(b))) continue;
    degree.set(a, (degree.get(a) || 0) + 1);
    degree.set(b, (degree.get(b) || 0) + 1);
  }
  return degree;
}

function msTrackLegend(nodes) {
  const counts = new Map();
  for (const node of nodes) {
    const track = msDeclaredTrack(node.station);
    if (!track) continue;
    counts.set(track, (counts.get(track) || 0) + 1);
  }
  const chips = [];
  for (const track of MS_TRACK_ORDER) {
    if (!counts.has(track)) continue;
    chips.push({ track, label: track, color: MS_TRACK_TONE[track].core, count: counts.get(track), muted: false });
  }
  const tracked = [...counts.values()].reduce((sum, value) => sum + value, 0);
  const untracked = nodes.length - tracked;
  if (untracked > 0) chips.push({ track: "", label: `标题未标赛道 ${untracked}`, color: "#6E8BB0", count: untracked, muted: true });
  return chips;
}

function msMetaStrings(station, labels, extra = "") {
  const seqLabel = "NO. " + String(station.seq).padStart(2, "0");
  const archive = labels.archiveStatus(station);
  const connection = labels.connectionStatus(station);
  const check = labels.checkText(station);
  return {
    tipMeta: [seqLabel, archive, connection, check, extra].filter(Boolean).join(" · "),
    ariaMeta: [seqLabel, archive, connection, check].filter(Boolean).join(" · ")
  };
}

function msStarField(seed, count, width, height) {
  let state = (Number(seed) >>> 0) || 1;
  const next = () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  const stars = [];
  for (let index = 0; index < count; index += 1) {
    const cx = (next() * width).toFixed(1);
    const cy = (next() * height).toFixed(1);
    const r = (0.3 + next() * 0.85).toFixed(2);
    const opacity = (0.06 + next() * 0.32).toFixed(2);
    stars.push({ cx, cy, r, opacity, bright: false });
  }
  for (let index = 0; index < 9; index += 1) {
    const cx = (next() * width).toFixed(1);
    const cy = (next() * height).toFixed(1);
    stars.push({ cx, cy, r: "1.5", opacity: "0.6", bright: true });
  }
  return stars;
}

function msBuildRelationScene(input) {
  const { stations, relations, mapWidth, mapHeight, compact, usableHeight, labels, selectedTopicId, visitedTopicIds } = input;
  const layoutRaw = input.layout || layoutIslands(stations, relations, {
    width: 1200,
    height: Math.round(1200 * usableHeight / mapWidth),
    padding: compact ? 48 : 44,
    iterations: 160
  });
  const layoutWidth = layoutRaw.width;
  const layoutHeight = layoutRaw.height;
  const layoutNodes = layoutRaw.nodes.map((node) => ({ ...node }));
  const layoutEdges = layoutRaw.edges.map((edge) => ({ ...edge }));
  const stationsById = new Map(stations.map((station) => [Number(station.topicId), station]));
  const nodeById = new Map(layoutNodes.map((node) => [node.topicId, node]));
  const scores = layoutEdges.map((edge) => edge.score);
  const minScore = scores.length ? Math.min(...scores) : 0;
  const maxScore = scores.length ? Math.max(...scores) : 1;
  const normScore = (score) => msClamp((score - minScore) / (maxScore - minScore || 1), 0, 1);
  const maxDegree = Math.max(1, ...layoutNodes.map((node) => node.degree));
  const skeletonCenterX = layoutWidth / 2;
  const skeletonCenterY = layoutHeight * 0.48;
  const skeletonMaxRadius = Math.hypot(layoutWidth / 2, layoutHeight / 2) || 1;
  const coreClearance = layoutWidth * 0.12;
  for (const node of layoutNodes) {
    const dx = node.x - skeletonCenterX;
    const dy = node.y - skeletonCenterY;
    const distance = Math.hypot(dx, dy);
    if (distance >= coreClearance) continue;
    const angle = distance ? Math.atan2(dy, dx) : (Number(node.topicId) % 360) * Math.PI / 180;
    node.x = skeletonCenterX + Math.cos(angle) * coreClearance;
    node.y = skeletonCenterY + Math.sin(angle) * coreClearance;
  }
  const revealDelayFor = (x, y) => Math.min(630, Math.round(msClamp(Math.hypot(x - skeletonCenterX, y - skeletonCenterY) / skeletonMaxRadius, 0, 1) * 18) * 36);

  const byStrength = [...layoutEdges].sort((a, b) => (a.score - b.score) || (a.fromTopicId - b.fromTopicId));
  const edges = [];
  for (const edge of byStrength) {
    const from = nodeById.get(edge.fromTopicId);
    const to = nodeById.get(edge.toTopicId);
    if (!from || !to) continue;
    const norm = normScore(edge.score);
    const recordedTerms = (Array.isArray(edge.sharedTerms) ? edge.sharedTerms : []).filter((term) => term && String(term).trim().length > 1).slice(0, 4).map((term) => String(term).trim());
    const color = recordedTerms.length ? "#f3c47c" : (norm > 0.55 ? "#f0c675" : "#79c7de");
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.hypot(dx, dy) || 1;
    const index = edges.length;
    const curvature = 0.08 + (index % 3) * 0.04;
    const direction = index % 2 ? -1 : 1;
    const midX = (from.x + to.x) / 2 - (dy / length) * length * curvature * direction;
    const midY = (from.y + to.y) / 2 + (dx / length) * length * curvature * direction;
    const d = `M${from.x.toFixed(1)} ${from.y.toFixed(1)} Q${midX.toFixed(1)} ${midY.toFixed(1)} ${to.x.toFixed(1)} ${to.y.toFixed(1)}`;
    const termCopy = recordedTerms.length ? `记录共词：${recordedTerms.join("、")}` : "共词未随边记录";
    const delay = revealDelayFor((from.x + to.x) / 2, (from.y + to.y) / 2);
    edges.push({
      fromTopicId: edge.fromTopicId,
      toTopicId: edge.toTopicId,
      d,
      tier: norm > 0.7 ? 3 : norm > 0.38 ? 2 : 1,
      normAttr: norm.toFixed(3),
      scoreAttr: edge.score.toFixed(4),
      termsText: recordedTerms.join("、"),
      color,
      delayMs: delay,
      title: `文本相似候选 · score ${edge.score.toFixed(4)} · ${termCopy}`,
      styleText: `--link-o:${(0.14 + 0.68 * norm).toFixed(3)};--link-w:${(0.8 + 2.4 * norm).toFixed(2)}px;--lc:${color};--edge-delay:${delay}ms`
    });
  }

  const nodePx = (node) => ({ x: node.x / layoutWidth * mapWidth, y: node.y / layoutHeight * usableHeight });
  const dotSizeFor = (deg) => Math.round(msClamp(5 + Math.pow(Math.max(0, deg) / maxDegree, 0.85) * 14, 0, 19));
  const geoById = new Map(layoutNodes.map((node) => {
    const station = stationsById.get(node.topicId) || {};
    const shortTitle = msCompactTitle(station.title);
    const px = nodePx(node);
    const dy = node.y / layoutHeight < 0.2 ? 10 : node.y - layoutHeight * 0.48;
    return [node.topicId, msMakeLabelGeo(shortTitle, node.x - layoutWidth / 2, dy, dotSizeFor(node.degree), px.x, px.y)];
  }));
  const labelCandidates = layoutNodes
    .filter((node) => node.degree > 0)
    .sort((a, b) => b.degree - a.degree)
    .slice(0, 48)
    .map((node) => ({
      id: node.topicId,
      box: geoById.get(node.topicId).box,
      pinned: false,
      angle: Math.atan2(node.y - layoutHeight / 2, node.x - layoutWidth / 2)
    }));
  const bucketPicked = [];
  const usedBuckets = new Set();
  for (const candidate of labelCandidates) {
    const bucket = Math.round((candidate.angle + Math.PI) / (Math.PI * 2) * 8) % 8;
    if (usedBuckets.has(bucket)) continue;
    usedBuckets.add(bucket);
    bucketPicked.push(candidate);
  }
  const orderedCandidates = bucketPicked.concat(labelCandidates.filter((c) => !bucketPicked.includes(c)));
  const dotObstacles = layoutNodes.map((node) => ({ id: node.topicId, ...nodePx(node), r: dotSizeFor(node.degree) / 2 }));
  const corePx = { x: mapWidth / 2, y: skeletonCenterY / layoutHeight * usableHeight };
  const labelBounds = {
    width: mapWidth,
    height: usableHeight,
    fixedBoxes: [{ left: corePx.x - 46, top: corePx.y - 46, right: corePx.x + 46, bottom: corePx.y + 46 }]
  };
  const labelLimit = compact ? 4 : 9;
  let chosenLabels = msPickNonOverlappingLabels(orderedCandidates, dotObstacles, labelBounds, labelLimit);
  if (chosenLabels.size < 4) {
    chosenLabels = msPickNonOverlappingLabels(orderedCandidates, dotObstacles.filter((o) => o.r > 5), labelBounds, labelLimit);
  }

  const nodes = [];
  for (const node of layoutNodes) {
    const station = stationsById.get(node.topicId);
    if (!station) continue;
    const degNorm = node.degree / maxDegree;
    const dotPx = dotSizeFor(node.degree);
    const track = msDeclaredTrack(station);
    const degreeTone = degNorm > 0.55 ? { core: "#E8C07A", glow: "rgba(232,192,122,.45)" } : degNorm > 0.25 ? { core: "#C9A46A", glow: "rgba(201,164,106,.36)" } : { core: "#6E8BB0", glow: "rgba(110,139,176,.36)" };
    const tone = MS_TRACK_TONE[track] || degreeTone;
    const px = node.x / layoutWidth * 100;
    const py = node.y / layoutHeight * usableHeight / mapHeight * 100;
    const tipPlace = [node.y / layoutHeight < 0.24 ? "tip-below" : "", px < 20 ? "tip-start" : "", px > 80 ? "tip-end" : ""].filter(Boolean).join(" ");
    const meta = msMetaStrings(station, labels);
    nodes.push({
      topicId: node.topicId,
      station,
      title: String(station.title || ""),
      degree: node.degree,
      component: node.component,
      orbitIndex: 0,
      dotPx,
      tone: { core: tone.core, glow: tone.glow },
      leftPct: px,
      topPct: py,
      leftPctText: px.toFixed(3),
      topPctText: py.toFixed(3),
      tipPlace,
      selected: node.topicId === selectedTopicId,
      visited: visitedTopicIds.has(node.topicId),
      inRoute: false,
      isDemo: false,
      hub: false,
      label: { text: geoById.get(node.topicId).text, cls: geoById.get(node.topicId).cls, style: geoById.get(node.topicId).style },
      labelTitle: geoById.get(node.topicId).fullTitle,
      labelVisible: true,
      labelExtraClass: chosenLabels.has(node.topicId) ? "label-representative" : "label-expandable",
      delayMs: revealDelayFor(node.x, node.y),
      ariaLabel: `NO. ${String(station.seq).padStart(2, "0")} · ${station.title} · ${labels.archiveStatus(station)} · ${labels.checkText(station)} · ${node.degree} 条文本相似候选边`,
      tipMeta: meta.tipMeta,
      titleAttr: String(station.title || "")
    });
  }

  const relationTotal = layoutEdges.length;
  const isolatedCount = layoutNodes.filter((node) => node.degree === 0).length;
  const orbitScales = [0.32, 0.62, 0.92];
  const orbitColors = ["#f0c375", "#62cde2", "#a493f2"];
  const rings = orbitScales.map((scale, index) => ({
    cls: `orbit-guide relation-orbit-${index}`,
    cxText: skeletonCenterX.toFixed(1),
    cyText: skeletonCenterY.toFixed(1),
    rxText: (layoutWidth * 0.445 * scale).toFixed(1),
    ryText: (layoutHeight * 0.445 * scale).toFixed(1),
    stroke: orbitColors[index]
  }));
  const coreTopText = (skeletonCenterY / layoutHeight * usableHeight / mapHeight * 100).toFixed(3);

  return {
    view: "relation",
    isEmpty: false,
    compact,
    mapWidth,
    mapHeight,
    usableHeight,
    viewBox: { width: layoutWidth, height: layoutHeight },
    svgHeightPx: usableHeight,
    svgAriaLabel: `${stations.length} 个公开作品节点，${relationTotal} 条文本相似候选边；三条椭圆轨道与中心 SEE 锚点构成群岛骨架`,
    nodes,
    edges,
    rings,
    gradients: [],
    ticks: [],
    reticles: [],
    stars: [],
    core: { topPctText: coreTopText, stationCount: stations.length, label: `${stations.length} 站`, title: `SEE · ${stations.length} 站` },
    trackLegend: msTrackLegend(nodes),
    stats: {
      stationCount: stations.length,
      nodeCount: nodes.length,
      edgeCount: edges.length,
      relationTotal,
      componentCount: layoutRaw.components,
      isolatedCount,
      orbitCount: 3,
      mainEdgeCount: 0
    }
  };
}

function msBuildOrbitScene(input) {
  const { relations, mapWidth, mapHeight, compact, usableHeight, labels, selectedTopicId, demoTopicId } = input;
  const list = [...input.stations].sort((a, b) => a.seq - b.seq);
  if (!list.length) {
    return {
      view: "orbit",
      isEmpty: true,
      compact,
      mapWidth,
      mapHeight,
      usableHeight,
      viewBox: { width: 1200, height: Math.round(1200 * usableHeight / mapWidth) },
      svgHeightPx: usableHeight,
      svgAriaLabel: "",
      nodes: [],
      edges: [],
      rings: [],
      gradients: [],
      ticks: [],
      reticles: [],
      stars: [],
      core: { topPctText: "0.000", stationCount: 0, label: "0 站", title: "SEE · 0 站" },
      trackLegend: [],
      stats: { stationCount: 0, nodeCount: 0, edgeCount: 0, relationTotal: 0, componentCount: 0, isolatedCount: 0, orbitCount: 3, mainEdgeCount: 0 }
    };
  }
  const visited = new Set(input.visitedTopicIds);
  const route = new Set(input.routeTopicIds);
  const W = 1200;
  const H = Math.round(1200 * usableHeight / mapWidth);
  const cx = W / 2;
  const cy = H * 0.48;
  const maxRx = W * 0.445;
  const maxRy = H * 0.445;
  const orbitScales = [0.32, 0.62, 0.92];
  const orbitCount = 3;
  const degreeMap = msEdgeDegreeMap(relations);
  const maxDegree = Math.max(1, ...list.map((station) => degreeMap.get(Number(station.topicId)) || 0));
  const orbitTones = [
    { core: "#f0c375", glow: "rgba(240,195,117,.5)" },
    { core: "#62cde2", glow: "rgba(98,205,226,.46)" },
    { core: "#a493f2", glow: "rgba(164,147,242,.42)" }
  ];
  const ringColors = ["#f0c375", "#62cde2", "#a493f2"];
  const perOrbit = Math.ceil(list.length / orbitCount);
  const nodes = list.map((station, index) => {
    const topicId = Number(station.topicId);
    const orbitIndex = Math.min(orbitCount - 1, Math.floor(index / perOrbit));
    const bucket = list.slice(orbitIndex * perOrbit, (orbitIndex + 1) * perOrbit);
    const slot = index - orbitIndex * perOrbit;
    const angle = -Math.PI / 2 + ((slot + 0.5) / Math.max(1, bucket.length)) * Math.PI * 2;
    const scale = orbitScales[orbitIndex];
    return { station, topicId, orbitIndex, x: cx + Math.cos(angle) * maxRx * scale, y: cy + Math.sin(angle) * maxRy * scale };
  });
  // 保留三条椭圆轨道几何，只在环内按候选边共词亲和度重排槽位。
  {
    const pairWeight = new Map();
    for (const rel of relations) {
      const a = Number(rel?.fromTopicId ?? rel?.from);
      const b = Number(rel?.toTopicId ?? rel?.to);
      if (!a || !b || a === b) continue;
      const k = a < b ? a + "-" + b : b + "-" + a;
      pairWeight.set(k, Math.max(pairWeight.get(k) || 0, Number(rel.score) || 0));
    }
    const affinity = (a, b) => {
      const x = a.station.topicId;
      const y = b.station.topicId;
      return pairWeight.get(x < y ? x + "-" + y : y + "-" + x) || 0;
    };
    const reordered = [];
    for (let r = 0; r < orbitCount; r += 1) {
      const ringItems = nodes.filter((n) => n.orbitIndex === r);
      const slots = ringItems.map((n) => ({ x: n.x, y: n.y })).sort((a, b) => Math.atan2(a.y - cy, a.x - cx) - Math.atan2(b.y - cy, b.x - cx));
      const pool = [...ringItems];
      const orderedRing = [];
      while (pool.length) {
        if (!orderedRing.length) {
          pool.sort((a, b) => (degreeMap.get(b.station.topicId) || 0) - (degreeMap.get(a.station.topicId) || 0) || a.station.seq - b.station.seq);
          orderedRing.push(pool.shift());
          continue;
        }
        const tail = orderedRing.slice(-3);
        let bestIdx = 0;
        let bestScore = -1;
        pool.forEach((cand, idx) => {
          const w = tail.reduce((sum, item) => sum + affinity(item, cand), 0) / tail.length;
          if (w > bestScore) { bestScore = w; bestIdx = idx; }
        });
        orderedRing.push(pool.splice(bestIdx, 1)[0]);
      }
      orderedRing.forEach((n, idx) => {
        if (slots[idx]) reordered.push({ ...n, x: slots[idx].x, y: slots[idx].y });
      });
    }
    if (reordered.length === nodes.length) {
      reordered.sort((a, b) => a.station.seq - b.station.seq);
      nodes.splice(0, nodes.length, ...reordered);
    }
  }
  const dotSizeFor = (deg) => Math.round(msClamp(7 + Math.pow(Math.max(0, deg) / maxDegree, 0.8) * 9, 0, 16));
  const nodeScreen = (n) => ({ x: n.x / W * mapWidth, y: n.y / H * usableHeight });
  const geoById = new Map(nodes.map((n) => {
    const px = nodeScreen(n);
    const deg = degreeMap.get(Number(n.station.topicId)) || 0;
    const dy = n.y / H < 0.2 ? 10 : n.y - cy;
    const special = n.station.topicId === demoTopicId || n.station.topicId === selectedTopicId;
    return [Number(n.station.topicId), msMakeLabelGeo(msCompactTitle(n.station.title, compact ? 7 : 10), special ? 0 : n.x - cx, special ? 120 : dy, dotSizeFor(deg), px.x, px.y)];
  }));
  const labelCandidates = [...nodes]
    .sort((a, b) => (b.station.topicId === selectedTopicId ? 1 : 0) - (a.station.topicId === selectedTopicId ? 1 : 0) || (degreeMap.get(b.station.topicId) || 0) - (degreeMap.get(a.station.topicId) || 0))
    .slice(0, compact ? 12 : 26)
    .map((n) => ({ id: Number(n.station.topicId), box: geoById.get(Number(n.station.topicId)).box, pinned: n.station.topicId === selectedTopicId }));
  const dotObstacles = nodes.map((n) => ({ id: Number(n.station.topicId), ...nodeScreen(n), r: dotSizeFor(degreeMap.get(Number(n.station.topicId)) || 0) / 2 }));
  dotObstacles.push({ id: -1, x: cx / W * mapWidth, y: cy / H * usableHeight, r: 40 });
  const demoNode = nodes.find((n) => Number(n.station.topicId) === demoTopicId);
  const fixedBoxes = demoNode ? (() => {
    const dp = nodeScreen(demoNode);
    return [{ left: dp.x - 30, right: dp.x + 30, top: dp.y - 34, bottom: dp.y - 12 }];
  })() : [];
  const chosenLabels = msPickNonOverlappingLabels(labelCandidates, dotObstacles, { width: mapWidth, height: usableHeight, fixedBoxes }, compact ? 3 : 10);

  const sceneNodes = nodes.map(({ station, orbitIndex, x, y }, index) => {
    const id = Number(station.topicId);
    const deg = degreeMap.get(id) || 0;
    const isDemo = id === demoTopicId;
    const dotPx = dotSizeFor(deg);
    const tipPlace = [y / H < 0.22 ? "tip-below" : "", x / W < 0.2 ? "tip-start" : "", x / W > 0.8 ? "tip-end" : ""].filter(Boolean).join(" ");
    const spoken = "NO. " + String(station.seq).padStart(2, "0") + " · " + station.title + " · " + labels.archiveStatus(station) + " · " + labels.connectionStatus(station) + " · " + labels.checkText(station) + " · 星体大小仅表示 " + deg + " 条文本相似候选边，不是推荐评分" + (isDemo ? " · 0 号示范作品，不代表推荐" : "");
    return {
      topicId: id,
      station,
      title: String(station.title || ""),
      degree: deg,
      component: -1,
      orbitIndex,
      dotPx,
      tone: { core: orbitTones[orbitIndex].core, glow: orbitTones[orbitIndex].glow },
      leftPct: x / W * 100,
      topPct: y / H * usableHeight / mapHeight * 100,
      leftPctText: (x / W * 100).toFixed(3),
      topPctText: (y / H * usableHeight / mapHeight * 100).toFixed(3),
      tipPlace,
      selected: id === selectedTopicId,
      visited: visited.has(id),
      inRoute: route.has(id),
      isDemo,
      hub: isDemo,
      label: { text: geoById.get(id).text, cls: geoById.get(id).cls, style: geoById.get(id).style },
      labelTitle: geoById.get(id).text,
      labelVisible: chosenLabels.has(id),
      labelExtraClass: "",
      delayMs: Math.min(576, (index % 20) * 30 + (index % 2) * 6),
      ariaLabel: spoken,
      tipMeta: msMetaStrings(station, labels, deg + " 条候选边").tipMeta,
      titleAttr: spoken
    };
  });

  // 航线层：最强关联去重，每座岛保底一条最强关联，再按分数补足容量上限。
  const sceneEdges = [];
  {
    const posById = new Map(nodes.map((node) => [Number(node.station.topicId), node]));
    const strongest = new Map();
    for (const rel of relations) {
      const a = Number(rel?.fromTopicId ?? rel?.from);
      const b = Number(rel?.toTopicId ?? rel?.to);
      if (!posById.has(a) || !posById.has(b) || a === b) continue;
      const key = a < b ? a + "-" + b : b + "-" + a;
      const score = Number(rel.score) || 0;
      const prev = strongest.get(key);
      if (!prev || score > prev.score) {
        strongest.set(key, { from: a, to: b, score, terms: Array.isArray(rel.sharedTerms) ? rel.sharedTerms.filter(Boolean).slice(0, 3).map(String) : [] });
      }
    }
    const all = [...strongest.values()].sort((x, y) => y.score - x.score);
    if (all.length) {
      const minS = all[all.length - 1].score;
      const maxS = all[0].score;
      const norm = (s) => msClamp((s - minS) / (maxS - minS || 1), 0, 1);
      const perNode = new Map();
      const bestByNode = new Map();
      for (const edge of all) {
        if (!bestByNode.has(edge.from) || bestByNode.get(edge.from).score < edge.score) bestByNode.set(edge.from, edge);
        if (!bestByNode.has(edge.to) || bestByNode.get(edge.to).score < edge.score) bestByNode.set(edge.to, edge);
      }
      const seenKeys = new Set();
      const kept = [];
      const addKept = (edge) => {
        const k = edge.from < edge.to ? edge.from + "-" + edge.to : edge.to + "-" + edge.from;
        if (seenKeys.has(k)) return;
        seenKeys.add(k);
        kept.push(edge);
        perNode.set(edge.from, (perNode.get(edge.from) || 0) + 1);
        perNode.set(edge.to, (perNode.get(edge.to) || 0) + 1);
      };
      for (const edge of bestByNode.values()) addKept(edge);
      const perCap = compact ? 2 : 3;
      const totalCap = compact ? Math.max(60, list.length) : Math.max(110, Math.round(list.length * 1.35));
      for (const edge of all) {
        if (kept.length >= totalCap) break;
        const termsCap = edge.terms.length ? perCap + 1 : perCap;
        const ca = perNode.get(edge.from) || 0;
        const cb = perNode.get(edge.to) || 0;
        if (ca >= termsCap && cb >= termsCap) continue;
        addKept(edge);
      }
      for (const edge of kept) {
        const a = posById.get(edge.from);
        const b = posById.get(edge.to);
        const nVal = norm(edge.score);
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy) || 1;
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        const ux = -dy / len;
        const uy = dx / len;
        const side = ((mx - cx) * ux + (my - cy) * uy) >= 0 ? 1 : -1;
        const bow = Math.min(90, len * 0.13) * side;
        const qx = mx + ux * bow;
        const qy = my + uy * bow;
        const tier = nVal > 0.7 ? 3 : nVal > 0.38 ? 2 : 1;
        const w = (0.9 + 2.2 * nVal).toFixed(2);
        const o = (0.22 + 0.62 * nVal).toFixed(3);
        const color = edge.terms.length ? "#f3c47c" : (nVal > 0.55 ? "#f0c675" : "#7fc8de");
        const termsText = edge.terms.join("、");
        sceneEdges.push({
          fromTopicId: edge.from,
          toTopicId: edge.to,
          d: `M${a.x.toFixed(1)} ${a.y.toFixed(1)} Q${qx.toFixed(1)} ${qy.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`,
          tier,
          normAttr: nVal.toFixed(3),
          scoreAttr: edge.score.toFixed(4),
          termsText,
          color,
          delayMs: 0,
          title: edge.terms.length
            ? `文本相似候选 · score ${edge.score.toFixed(4)} · 记录共词：${termsText}`
            : `文本相似候选 · score ${edge.score.toFixed(4)}（共词未随边记录）`,
          styleText: `--edge-w:${w}px;--edge-o:${o};--edge-c:${color}`
        });
      }
    }
  }

  const guideNames = ["orbit-guide-inner", "orbit-guide-middle", "orbit-guide-outer"];
  const rings = orbitScales.map((scale, index) => ({
    cls: `orbit-guide ${guideNames[index]}`,
    cxText: String(cx),
    cyText: String(cy),
    rxText: (maxRx * scale).toFixed(1),
    ryText: (maxRy * scale).toFixed(1),
    stroke: `url(#ringGrad${index})`
  }));
  const ticks = [];
  for (let deg = 0; deg < 360; deg += 4) {
    const rad = deg * Math.PI / 180;
    const long = deg % 20 === 0;
    const rOut = orbitScales[2] * (long ? 1.035 : 1.022);
    const rIn = orbitScales[2] * 1.012;
    ticks.push({
      x1: (cx + Math.cos(rad) * maxRx * rIn).toFixed(1),
      y1: (cy + Math.sin(rad) * maxRy * rIn).toFixed(1),
      x2: (cx + Math.cos(rad) * maxRx * rOut).toFixed(1),
      y2: (cy + Math.sin(rad) * maxRy * rOut).toFixed(1),
      opacity: long ? ".32" : ".16"
    });
  }
  const ux = W / mapWidth;
  const uy = H / usableHeight;
  const reticles = [40, 58].map((r, i) => ({ cls: `core-reticle reticle-${i}`, cxText: String(cx), cyText: String(cy), rxText: (r * ux).toFixed(1), ryText: (r * uy).toFixed(1) }));
  const coreTopText = (cy / H * usableHeight / mapHeight * 100).toFixed(3);

  return {
    view: "orbit",
    isEmpty: false,
    compact,
    mapWidth,
    mapHeight,
    usableHeight,
    viewBox: { width: W, height: H },
    svgHeightPx: usableHeight,
    svgAriaLabel: "",
    nodes: sceneNodes,
    edges: sceneEdges,
    rings,
    gradients: ringColors.map((color, index) => ({ id: `ringGrad${index}`, color })),
    ticks,
    reticles,
    stars: msStarField(20261223, 170, W, H),
    core: { topPctText: coreTopText, stationCount: list.length, label: `${list.length} 站`, title: `SEE · ${list.length} 站` },
    trackLegend: msTrackLegend(sceneNodes),
    stats: {
      stationCount: list.length,
      nodeCount: sceneNodes.length,
      edgeCount: sceneEdges.length,
      relationTotal: relations.length,
      componentCount: 0,
      isolatedCount: sceneNodes.filter((n) => n.degree === 0).length,
      orbitCount,
      mainEdgeCount: sceneEdges.length
    }
  };
}

/**
 * 归一化地图渲染输入：过滤非法 topicId、兼容 relations 数组或 { entries } 快照结构，
 * 统一视口尺寸与视图名；返回新对象与新数组，绝不修改入参。
 * @param {object} raw 业务侧传入的原始输入快照
 * @returns {object} 归一化后的只读输入结构
 */
export function normalizeMapInput(raw = {}) {
  const source = raw && typeof raw === "object" ? raw : {};
  const stations = (Array.isArray(source.stations) ? source.stations : []).filter((station) => msTopicId(station?.topicId) !== null);
  const relations = msRelationArray(source.relations);
  const view = source.view === "relation" ? "relation" : "orbit";
  const rawW = Number(source.mapWidth ?? source.viewport?.width);
  const rawH = Number(source.mapHeight ?? source.viewport?.height);
  const mapWidth = Math.max(320, Math.round(Number.isFinite(rawW) && rawW > 0 ? rawW : 1200));
  const mapHeight = Math.max(320, Math.round(Number.isFinite(rawH) && rawH > 0 ? rawH : 620));
  const compact = mapWidth < 700;
  const reserve = compact ? 96 : 46;
  const usableHeight = Math.max(240, mapHeight - reserve);
  const selectedNum = Number(source.selectedTopicId);
  const selectedTopicId = source.selectedTopicId !== null && source.selectedTopicId !== undefined && Number.isFinite(selectedNum) ? selectedNum : null;
  const demoNum = Number(source.demoTopicId);
  const demoTopicId = Number.isSafeInteger(demoNum) && demoNum > 0 ? demoNum : 616505;
  const labelSource = source.labels && typeof source.labels === "object" ? source.labels : {};
  const labels = {
    archiveStatus: typeof labelSource.archiveStatus === "function" ? labelSource.archiveStatus : () => "",
    connectionStatus: typeof labelSource.connectionStatus === "function" ? labelSource.connectionStatus : () => "",
    checkText: typeof labelSource.checkText === "function" ? labelSource.checkText : () => ""
  };
  return {
    view,
    stations: [...stations],
    relations,
    selectedTopicId,
    visitedTopicIds: msIdSet(source.visitedTopicIds),
    routeTopicIds: msIdSet(source.routeTopicIds),
    demoTopicId,
    mapWidth,
    mapHeight,
    compact,
    reserve,
    usableHeight,
    layout: source.layout && typeof source.layout === "object" ? source.layout : null,
    labels
  };
}

/**
 * 地图渲染主接口：把业务输入快照编译为纯数据的地图场景描述（节点、边、轨道、刻度、图例与统计）。
 * 同一份输入多次调用结果完全一致；返回值不引用可变的内部缓存。
 * @param {object} raw 业务侧输入（view / stations / relations / selectedTopicId / visitedTopicIds / routeTopicIds / mapWidth / mapHeight / labels 等）
 * @returns {object} 声明式地图场景描述
 */
export function buildMapScene(raw = {}) {
  const input = normalizeMapInput(raw);
  return input.view === "relation" ? msBuildRelationScene(input) : msBuildOrbitScene(input);
}

/**
 * 计算某节点的一跳邻域高亮集合（纯函数）：返回高亮节点 id 与相关边 key 列表。
 * 当 active 为 false 或 topicId 非法时返回空集合，便于清除高亮。
 * @param {number|null} topicId 当前激活（悬停/聚焦）的节点 topicId
 * @param {Array} edges 候选边列表（元素含 fromTopicId/toTopicId 或 from/to）
 * @param {object} options 可选参数：active 是否激活（默认 true）
 * @returns {object} { activeTopicId, nodeIds, edgeKeys }（均为数组或 null）
 */
export function computeMapHighlight(topicId, edges, options = {}) {
  const id = msTopicId(topicId);
  const active = options?.active !== false && id !== null;
  if (!active) return { activeTopicId: null, nodeIds: [], edgeKeys: [] };
  const nodeIds = new Set([id]);
  const edgeKeys = [];
  for (const edge of Array.isArray(edges) ? edges : []) {
    const from = msTopicId(edge?.fromTopicId ?? edge?.from);
    const to = msTopicId(edge?.toTopicId ?? edge?.to);
    if (from === null || to === null || from === to) continue;
    if (from !== id && to !== id) continue;
    nodeIds.add(from);
    nodeIds.add(to);
    edgeKeys.push(`${Math.min(from, to)}:${Math.max(from, to)}`);
  }
  return {
    activeTopicId: id,
    nodeIds: [...nodeIds].sort((a, b) => a - b),
    edgeKeys: [...new Set(edgeKeys)].sort()
  };
}

/**
 * 纯函数计算搜索命中节点集合：query 匹配 title 或 summary（不区分大小写），
 * 命中站自身及沿给定候选边扩展一跳的邻居全部计入；query 为空时返回空数组。
 * 只依赖显式传入的 stations 与 edges，不读取页面节点。
 * @param {Array} stations 站点列表（含 topicId / title / summary）
 * @param {string} query 搜索关键词
 * @param {Array} edges 用于一跳扩散的候选边列表
 * @returns {Array<number>} 升序去重的命中 topicId 数组
 */
export function computeSearchHitIds(stations, query, edges = []) {
  const q = String(query || "").trim().toLowerCase();
  if (!q) return [];
  const list = Array.isArray(stations) ? stations : [];
  const known = new Set();
  for (const station of list) {
    const id = msTopicId(station?.topicId);
    if (id !== null) known.add(id);
  }
  const adjacency = new Map([...known].map((id) => [id, new Set()]));
  for (const edge of Array.isArray(edges) ? edges : []) {
    const from = msTopicId(edge?.fromTopicId ?? edge?.from);
    const to = msTopicId(edge?.toTopicId ?? edge?.to);
    if (from === null || to === null || from === to) continue;
    if (!known.has(from) || !known.has(to)) continue;
    adjacency.get(from).add(to);
    adjacency.get(to).add(from);
  }
  const hits = new Set();
  for (const station of list) {
    const id = msTopicId(station?.topicId);
    if (id === null) continue;
    const haystack = `${station.title || ""} ${station.summary || ""}`.toLowerCase();
    if (!haystack.includes(q)) continue;
    hits.add(id);
    for (const neighbor of adjacency.get(id) || []) hits.add(neighbor);
  }
  return [...hits].sort((a, b) => a - b);
}

/**
 * 将键盘按键解析为地图交互意图（纯函数）：Enter/Space 触发 select，Escape 触发 close-drawer。
 * 宿主据此决定调用打开作品或关闭抽屉等业务动作。
 * @param {string} key 按键名（对应键盘事件的 key 字段）
 * @param {number} topicId 节点 topicId
 * @returns {object|null} 意图对象 { type: "select", topicId } / { type: "close-drawer" }，未识别返回 null
 */
export function resolveMapKeyAction(key, topicId) {
  if (key === "Escape") return { type: "close-drawer" };
  if (key === "Enter" || key === " " || key === "Spacebar" || key === "Space") {
    const id = msTopicId(topicId);
    return id === null ? null : { type: "select", topicId: id };
  }
  return null;
}
