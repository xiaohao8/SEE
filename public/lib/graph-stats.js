/**
 * SEE 关系图统计纯逻辑模块。
 * 由邻接表计算每个节点度数、度数分布、连通分量、孤立点与平均度数；
 * 邻接表按无向图处理，自环忽略、重复边去重，不修改入参。
 */

const DISTRIBUTION_BUCKETS = Object.freeze(["0", "1-2", "3-5", "6+"]);

function toNodeId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function normalizeAdjacency(adjacency) {
  const graph = new Map();
  const ensure = (id) => {
    if (!graph.has(id)) graph.set(id, new Set());
    return graph.get(id);
  };
  const link = (rawFrom, rawTo) => {
    const from = toNodeId(rawFrom);
    if (from === null) return;
    ensure(from);
    const to = toNodeId(rawTo);
    if (to === null) return;
    ensure(to);
    if (from === to) return;
    graph.get(from).add(to);
    graph.get(to).add(from);
  };
  const absorb = (rawId, neighbors) => {
    const id = toNodeId(rawId);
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

function degreeBucket(degree) {
  if (degree === 0) return "0";
  if (degree <= 2) return "1-2";
  if (degree <= 5) return "3-5";
  return "6+";
}

/**
 * 计算邻接图统计。
 * @param {Map<number, Set<number>>|object|Array} adjacency 无向邻接表
 * @returns {{
 *   nodeCount: number,
 *   edgeCount: number,
 *   degrees: Map<number, number>,
 *   distribution: object,
 *   components: {count: number, largest: number},
 *   isolated: number[],
 *   averageDegree: number
 * }}
 */
export function computeGraphStats(adjacency) {
  const graph = normalizeAdjacency(adjacency);
  const ids = [...graph.keys()].sort((a, b) => a - b);
  const degrees = new Map();
  const distribution = Object.fromEntries(DISTRIBUTION_BUCKETS.map((bucket) => [bucket, 0]));
  let degreeSum = 0;

  for (const id of ids) {
    const degree = graph.get(id)?.size || 0;
    degrees.set(id, degree);
    distribution[degreeBucket(degree)] += 1;
    degreeSum += degree;
  }

  const visited = new Set();
  let componentCount = 0;
  let largestComponent = 0;
  for (const start of ids) {
    if (visited.has(start)) continue;
    componentCount += 1;
    let size = 0;
    const stack = [start];
    visited.add(start);
    while (stack.length) {
      const current = stack.pop();
      size += 1;
      for (const next of graph.get(current) || []) {
        if (visited.has(next)) continue;
        visited.add(next);
        stack.push(next);
      }
    }
    if (size > largestComponent) largestComponent = size;
  }

  return {
    nodeCount: ids.length,
    edgeCount: degreeSum / 2,
    degrees,
    distribution,
    components: { count: componentCount, largest: largestComponent },
    isolated: ids.filter((id) => graph.get(id)?.size === 0),
    averageDegree: ids.length ? Number((degreeSum / ids.length).toFixed(2)) : 0
  };
}