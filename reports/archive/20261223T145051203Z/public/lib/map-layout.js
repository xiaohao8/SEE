const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

function seededUnit(value, salt = 0) {
  let state = (Number(value) >>> 0) ^ (0x9e3779b9 * (salt + 1));
  state ^= state << 13;
  state ^= state >>> 17;
  state ^= state << 5;
  return (state >>> 0) / 0xffffffff;
}

function relationPairs(stations, relations) {
  const known = new Map((Array.isArray(stations) ? stations : [])
    .filter((station) => Number.isSafeInteger(Number(station?.topicId)))
    .map((station) => [Number(station.topicId), station]));
  const source = Array.isArray(relations) ? relations : Array.isArray(relations?.entries) ? relations.entries : [];
  const byKey = new Map();
  for (const raw of source) {
    const fromTopicId = Number(raw?.fromTopicId ?? raw?.from);
    const toTopicId = Number(raw?.toTopicId ?? raw?.to);
    if (!known.has(fromTopicId) || !known.has(toTopicId) || fromTopicId === toTopicId) continue;
    const left = Math.min(fromTopicId, toTopicId);
    const right = Math.max(fromTopicId, toTopicId);
    const key = `${left}:${right}`;
    if (!byKey.has(key)) byKey.set(key, {
      fromTopicId: left,
      toTopicId: right,
      kind: raw.kind || "text-similarity",
      algorithm: raw.algorithm || raw.method || "unknown",
      score: Number.isFinite(raw.score) ? raw.score : 0,
      sharedTerms: Array.isArray(raw.sharedTerms) ? raw.sharedTerms.slice(0, 8) : [],
      sourceUrls: raw.sourceUrls || null
    });
  }
  return [...byKey.values()].sort((a, b) => a.fromTopicId - b.fromTopicId || a.toTopicId - b.toTopicId);
}

/** Deterministic force-directed placement from the supplied, real relation edges. */
export function layoutIslands(stations, relations, { width = 1200, height = 780, iterations = 110, padding = 54 } = {}) {
  const items = (Array.isArray(stations) ? stations : []).filter((station) => Number.isSafeInteger(Number(station?.topicId)));
  const edges = relationPairs(items, relations);
  const ids = items.map((station) => Number(station.topicId));
  const positions = new Map();
  const adjacency = new Map(ids.map((id) => [id, new Set()]));
  for (const edge of edges) {
    adjacency.get(edge.fromTopicId).add(edge.toTopicId);
    adjacency.get(edge.toTopicId).add(edge.fromTopicId);
  }
  const area = Math.max(1, (width - 2 * padding) * (height - 2 * padding));
  const ideal = Math.sqrt(area / Math.max(1, items.length));
  for (const id of ids) {
    const x = padding + 20 + seededUnit(id, 1) * Math.max(1, width - 2 * padding - 40);
    const y = padding + 20 + seededUnit(id, 2) * Math.max(1, height - 2 * padding - 40);
    positions.set(id, { x, y, dx: 0, dy: 0 });
  }

  const edgeByPair = new Map(edges.map((edge) => [`${edge.fromTopicId}:${edge.toTopicId}`, edge]));
  const pairEdge = (a, b) => edgeByPair.get(`${Math.min(a, b)}:${Math.max(a, b)}`);
  const steps = clamp(Math.floor(iterations), 1, 220);
  for (let step = 0; step < steps; step += 1) {
    for (const id of ids) { const point = positions.get(id); point.dx = 0; point.dy = 0; }
    for (let i = 0; i < ids.length; i += 1) {
      const a = positions.get(ids[i]);
      for (let j = i + 1; j < ids.length; j += 1) {
        const b = positions.get(ids[j]);
        let vx = a.x - b.x; let vy = a.y - b.y;
        let distance = Math.sqrt(vx * vx + vy * vy);
        if (distance < 0.01) { vx = (seededUnit(ids[i], ids[j]) - 0.5) * 2; vy = (seededUnit(ids[j], ids[i]) - 0.5) * 2; distance = Math.sqrt(vx * vx + vy * vy) || 1; }
        const force = ideal * ideal / Math.max(1, distance);
        const fx = vx / distance * force; const fy = vy / distance * force;
        a.dx += fx; a.dy += fy; b.dx -= fx; b.dy -= fy;
      }
    }
    for (const edge of edges) {
      const a = positions.get(edge.fromTopicId); const b = positions.get(edge.toTopicId);
      const vx = b.x - a.x; const vy = b.y - a.y;
      const distance = Math.sqrt(vx * vx + vy * vy) || 1;
      const attraction = (distance * distance / ideal) * (0.12 + Math.max(0, edge.score) * 1.4);
      const fx = vx / distance * attraction; const fy = vy / distance * attraction;
      a.dx += fx; a.dy += fy; b.dx -= fx; b.dy -= fy;
    }
    const temperature = Math.max(1.3, 24 * (1 - step / steps));
    for (const id of ids) {
      const point = positions.get(id);
      point.dx += (width / 2 - point.x) * 0.002;
      point.dy += (height / 2 - point.y) * 0.002;
      const magnitude = Math.sqrt(point.dx * point.dx + point.dy * point.dy) || 1;
      point.x = clamp(point.x + point.dx / magnitude * Math.min(magnitude, temperature), padding, width - padding);
      point.y = clamp(point.y + point.dy / magnitude * Math.min(magnitude, temperature), padding, height - padding);
    }
  }

  const componentById = new Map();
  let component = 0;
  for (const start of ids) {
    if (componentById.has(start)) continue;
    const queue = [start]; componentById.set(start, component);
    while (queue.length) {
      const current = queue.shift();
      for (const next of adjacency.get(current) || []) if (!componentById.has(next)) { componentById.set(next, component); queue.push(next); }
    }
    component += 1;
  }
  const nodes = items.map((station) => {
    const id = Number(station.topicId);
    const point = positions.get(id);
    return { topicId: id, x: point.x, y: point.y, degree: adjacency.get(id)?.size || 0, component: componentById.get(id) };
  });
  return { width, height, nodes, edges, components: component };
}
