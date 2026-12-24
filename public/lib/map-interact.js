/**
 * SEE 关系图交互纯逻辑模块。
 * 所有函数均为纯函数，不绑定 DOM、不读写全局状态；
 * openStation 等副作用一律通过参数注入，便于 app.js 与单元测试复用。
 */

const ARROW_KEYS = new Set(["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"]);
const OPEN_KEYS = new Set(["Enter", " ", "Spacebar", "Space"]);

function toTopicId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function edgeEndpoints(edge) {
  if (!edge || typeof edge !== "object") return null;
  const from = toTopicId(edge.fromTopicId ?? edge.from);
  const to = toTopicId(edge.toTopicId ?? edge.to);
  if (from === null || to === null || from === to) return null;
  return [from, to];
}

function edgeIdOf(edge) {
  if (typeof edge?.id === "string" && edge.id.trim()) return edge.id;
  const endpoints = edgeEndpoints(edge);
  return endpoints ? `${endpoints[0]}:${endpoints[1]}` : null;
}

/**
 * 构建无向邻接表：对称写入、去重、过滤自环与非法边。
 * 所有合法节点（含孤立点）都会有一个条目。
 */
export function buildAdjacency(nodes, edges) {
  const adjacency = new Map();
  const knownIds = new Set();
  if (Array.isArray(nodes)) {
    for (const node of nodes) {
      const id = toTopicId(node?.topicId);
      if (id !== null && !adjacency.has(id)) {
        adjacency.set(id, new Set());
        knownIds.add(id);
      }
    }
  }
  if (Array.isArray(edges)) {
    for (const edge of edges) {
      const endpoints = edgeEndpoints(edge);
      if (!endpoints) continue;
      const [from, to] = endpoints;
      // 提供节点清单时，只接受两端都属于该清单的边；未知端点一律丢弃。
      if (knownIds.size > 0 && (!knownIds.has(from) || !knownIds.has(to))) continue;
      if (!adjacency.has(from)) adjacency.set(from, new Set());
      if (!adjacency.has(to)) adjacency.set(to, new Set());
      adjacency.get(from).add(to);
      adjacency.get(to).add(from);
    }
  }
  return adjacency;
}

/** 返回某节点的直接邻居 topicId 数组（升序去重）；未知节点返回空数组。 */
export function neighborsOf(topicId, nodes, edges) {
  const id = toTopicId(topicId);
  if (id === null) return [];
  const adjacency = buildAdjacency(nodes, edges);
  return [...(adjacency.get(id) || [])].sort((a, b) => a - b);
}

/**
 * Tab 遍历顺序：degree 降序 → seq 升序 → topicId 升序。
 * degree 缺失时用邻接表的实际度数兜底；不修改入参。
 */
export function tabTopicIds(nodes, edges = []) {
  if (!Array.isArray(nodes)) return [];
  const adjacency = buildAdjacency(nodes, edges);
  const ordered = nodes
    .map((node, order) => {
      const id = toTopicId(node?.topicId);
      if (id === null) return null;
      const explicitDegree = Number.isInteger(node?.degree) && node.degree >= 0 ? node.degree : null;
      const degree = explicitDegree ?? (adjacency.get(id)?.size || 0);
      const seq = Number.isInteger(node?.seq) ? node.seq : Number.MAX_SAFE_INTEGER;
      return { id, degree, seq, order };
    })
    .filter(Boolean)
    .sort((a, b) => b.degree - a.degree || a.seq - b.seq || a.id - b.id || a.order - b.order);
  return ordered.map((entry) => entry.id);
}

function directionDeviation(direction, dx, dy) {
  switch (direction) {
    case "ArrowRight":
      return Math.atan2(Math.abs(dy), dx);
    case "ArrowLeft":
      return Math.atan2(Math.abs(dy), -dx);
    case "ArrowUp":
      return Math.atan2(Math.abs(dx), -dy);
    case "ArrowDown":
      return Math.atan2(Math.abs(dx), dy);
    default:
      return Number.POSITIVE_INFINITY;
  }
}

function directionProjection(direction, dx, dy) {
  switch (direction) {
    case "ArrowRight":
      return dx;
    case "ArrowLeft":
      return -dx;
    case "ArrowUp":
      return -dy;
    case "ArrowDown":
      return dy;
    default:
      return Number.POSITIVE_INFINITY;
  }
}

function inHalfPlane(direction, dx, dy) {
  switch (direction) {
    case "ArrowRight":
      return dx > 0;
    case "ArrowLeft":
      return dx < 0;
    case "ArrowUp":
      return dy < 0;
    case "ArrowDown":
      return dy > 0;
    default:
      return false;
  }
}

function pickDirectionTarget(direction, source, candidates) {
  const ranked = candidates
    .filter((candidate) => inHalfPlane(direction, candidate.x - source.x, candidate.y - source.y))
    .map((candidate) => {
      const dx = candidate.x - source.x;
      const dy = candidate.y - source.y;
      return {
        id: candidate.id,
        deviation: directionDeviation(direction, dx, dy),
        distance: directionProjection(direction, dx, dy)
      };
    })
    .sort((a, b) => a.deviation - b.deviation || a.distance - b.distance || a.id - b.id);
  return ranked.length ? ranked[0].id : null;
}

/**
 * 处理键盘语义事件：
 * - Enter / Space：调用注入的 openStation(topicId) 恰一次；
 * - Arrow*：在直接邻居中按「方向偏差角最小 → 轴向投影最近 → topicId 升序」跳转；
 * - 其他键：未处理。
 */
export function handleKeyDown(event, context = {}) {
  const key = typeof event?.key === "string" ? event.key : "";
  const topicId = toTopicId(event?.topicId);
  const nodes = Array.isArray(context.nodes) ? context.nodes : [];
  const edges = Array.isArray(context.edges) ? context.edges : [];
  const result = { handled: false, openTopicId: null, nextTopicId: null };

  if (OPEN_KEYS.has(key)) {
    if (topicId === null || typeof context.openStation !== "function") return result;
    context.openStation(topicId);
    return { handled: true, openTopicId: topicId, nextTopicId: null };
  }

  if (!ARROW_KEYS.has(key) || topicId === null) return result;

  const source = nodes.find((node) => toTopicId(node?.topicId) === topicId);
  if (!source || !Number.isFinite(source.x) || !Number.isFinite(source.y)) return result;

  const candidates = neighborsOf(topicId, nodes, edges)
    .map((id) => {
      const node = nodes.find((item) => toTopicId(item?.topicId) === id);
      return node && Number.isFinite(node.x) && Number.isFinite(node.y)
        ? { id, x: node.x, y: node.y }
        : null;
    })
    .filter(Boolean);
  const nextTopicId = pickDirectionTarget(key, source, candidates);
  return nextTopicId === null
    ? result
    : { handled: true, openTopicId: null, nextTopicId };
}

/** 返回与某节点相邻的边 id 列表（去重、按 edgeId 字典序稳定排序）。 */
export function adjacentEdgeIds(topicId, edges) {
  const id = toTopicId(topicId);
  if (id === null || !Array.isArray(edges)) return [];
  const ids = new Set();
  for (const edge of edges) {
    const endpoints = edgeEndpoints(edge);
    if (!endpoints || (endpoints[0] !== id && endpoints[1] !== id)) continue;
    const edgeId = edgeIdOf(edge);
    if (edgeId) ids.add(edgeId);
  }
  return [...ids].sort();
}

/** 点击空白时返回全新的空高亮状态（纯函数、幂等、不改入参）。 */
export function clearHighlight() {
  return { activeTopicId: null, nodeIds: [], edgeIds: [] };
}