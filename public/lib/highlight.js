/**
 * SEE 关系图高亮纯逻辑模块。
 * 输入起点 topicId 与邻接表，输出 1-2 跳范围内需要高亮的节点集合，
 * 以及其余需要弱化的已知节点集合；不绑定 DOM、不修改入参。
 */

const MIN_DEPTH = 1;
const MAX_DEPTH = 2;

function toTopicId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function normalizeDepth(value) {
  const depth = Number(value);
  return Number.isInteger(depth) && depth >= MIN_DEPTH && depth <= MAX_DEPTH ? depth : MIN_DEPTH;
}

function resolveDepth(option) {
  if (typeof option === "number") return normalizeDepth(option);
  if (option && typeof option === "object") return normalizeDepth(option.depth ?? option.hops ?? MIN_DEPTH);
  return MIN_DEPTH;
}

/**
 * 归一化邻接表，兼容 Map 与普通对象；同时接受 [id, neighbors] 数组对。
 * - 无向处理：任意一侧登记的边都会反向补齐；
 * - 自环丢弃，重复邻居由 Set 去重；
 * - 出现在邻居列表中的节点也会补成已知节点。
 */
function normalizeAdjacency(adjacency) {
  const graph = new Map();
  const ensure = (id) => {
    if (!graph.has(id)) graph.set(id, new Set());
    return graph.get(id);
  };
  const link = (rawFrom, rawTo) => {
    const from = toTopicId(rawFrom);
    if (from === null) return;
    ensure(from);
    const to = toTopicId(rawTo);
    if (to === null) return;
    ensure(to);
    if (from === to) return;
    graph.get(from).add(to);
    graph.get(to).add(from);
  };
  const absorb = (rawId, neighbors) => {
    const id = toTopicId(rawId);
    if (id === null) return;
    ensure(id);
    const list = neighbors instanceof Set ? [...neighbors] : Array.isArray(neighbors) ? neighbors : [];
    for (const neighbor of list) link(id, neighbor);
  };

  if (adjacency instanceof Map) {
    for (const [id, neighbors] of adjacency) absorb(id, neighbors);
  } else if (Array.isArray(adjacency)) {
    for (const entry of adjacency) {
      if (Array.isArray(entry) && entry.length === 2) absorb(entry[0], entry[1]);
    }
  } else if (adjacency && typeof adjacency === "object") {
    for (const [id, neighbors] of Object.entries(adjacency)) absorb(id, neighbors);
  }
  return graph;
}

/**
 * 计算关系图高亮结果。
 * @param {number|string} topicId 起点节点 id
 * @param {Map<number, Set<number>>|object|Array} adjacency 邻接表
 * @param {number|{depth?:number,hops?:number}} option 跳数，支持 1 或 2，默认 1
 * @returns {{highlighted: Set<number>, deemphasized: Set<number>}}
 *   未知 id 返回两个空集，不抛异常。
 */
export function highlightNeighborhood(topicId, adjacency, option = MIN_DEPTH) {
  const result = { highlighted: new Set(), deemphasized: new Set() };
  const start = toTopicId(topicId);
  const graph = normalizeAdjacency(adjacency);
  if (start === null || !graph.has(start)) return result;

  const depth = resolveDepth(option);
  const highlighted = new Set([start]);
  let frontier = [start];
  for (let step = 0; step < depth; step += 1) {
    const next = [];
    for (const current of frontier) {
      for (const neighbor of graph.get(current) || []) {
        if (highlighted.has(neighbor)) continue;
        highlighted.add(neighbor);
        next.push(neighbor);
      }
    }
    if (!next.length) break;
    frontier = next;
  }

  const deemphasized = new Set();
  for (const nodeId of graph.keys()) {
    if (!highlighted.has(nodeId)) deemphasized.add(nodeId);
  }
  return { highlighted, deemphasized };
}