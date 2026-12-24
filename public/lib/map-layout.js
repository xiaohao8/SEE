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
  // Golden-angle spiral start: spreads all 59 islands evenly before forces run,
  // so the graph never collapses into a dense corner cluster.
  ids.forEach((id, index) => {
    const progress = (index + 0.5) / ids.length;
    const radius = Math.sqrt(progress) * 0.47;
    const angle = index * 2.399963229728653;
    positions.set(id, {
      x: width / 2 + Math.cos(angle) * radius * (width - 2 * padding),
      y: height / 2 + Math.sin(angle) * radius * (height - 2 * padding),
      dx: 0,
      dy: 0
    });
  });

  const steps = clamp(Math.floor(iterations), 1, 220);
  const minGap = clamp(ideal * 0.84, 62, 118);
  for (let step = 0; step < steps; step += 1) {
    for (const id of ids) { const point = positions.get(id); point.dx = 0; point.dy = 0; }
    for (let i = 0; i < ids.length; i += 1) {
      const a = positions.get(ids[i]);
      for (let j = i + 1; j < ids.length; j += 1) {
        const b = positions.get(ids[j]);
        let vx = a.x - b.x; let vy = a.y - b.y;
        let distance = Math.sqrt(vx * vx + vy * vy);
        if (distance < 0.01) { vx = (seededUnit(ids[i], ids[j]) - 0.5) * 2; vy = (seededUnit(ids[j], ids[i]) - 0.5) * 2; distance = Math.sqrt(vx * vx + vy * vy) || 1; }
        const force = (ideal * ideal * 1.3) / Math.max(1, distance * distance) * ideal / Math.max(1, distance) * distance;
        const fx = vx / distance * force * 0.038; const fy = vy / distance * force * 0.038;
        a.dx += fx; a.dy += fy; b.dx -= fx; b.dy -= fy;
      }
    }
    for (const edge of edges) {
      const a = positions.get(edge.fromTopicId); const b = positions.get(edge.toTopicId);
      const vx = b.x - a.x; const vy = b.y - a.y;
      const distance = Math.sqrt(vx * vx + vy * vy) || 1;
      const stretch = Math.max(0, distance - ideal);
      const attraction = (stretch * stretch / ideal + stretch * 0.12) * (0.05 + Math.max(0, edge.score) * 0.55);
      const fx = vx / distance * attraction; const fy = vy / distance * attraction;
      a.dx += fx; a.dy += fy; b.dx -= fx; b.dy -= fy;
    }
    const temperature = Math.max(1, 18 * (1 - step / steps));
    for (const id of ids) {
      const point = positions.get(id);
      point.dx += (width / 2 - point.x) * 0.0014;
      point.dy += (height / 2 - point.y) * 0.0014;
      const magnitude = Math.sqrt(point.dx * point.dx + point.dy * point.dy) || 1;
      point.x = clamp(point.x + point.dx / magnitude * Math.min(magnitude, temperature), padding, width - padding);
      point.y = clamp(point.y + point.dy / magnitude * Math.min(magnitude, temperature), padding, height - padding);
    }
    // Collision relief: keep island orbs from piling on top of each other.
    if (step % 3 === 0) {
      for (let i = 0; i < ids.length; i += 1) {
        const a = positions.get(ids[i]);
        for (let j = i + 1; j < ids.length; j += 1) {
          const b = positions.get(ids[j]);
          let vx = b.x - a.x; let vy = b.y - a.y;
          let distance = Math.sqrt(vx * vx + vy * vy) || 0.01;
          if (distance >= minGap) continue;
          if (distance < 0.01) { vx = 1; vy = 0; distance = 1; }
          const push = (minGap - distance) * 0.34;
          const ux = vx / distance; const uy = vy / distance;
          a.x = clamp(a.x - ux * push, padding, width - padding);
          a.y = clamp(a.y - uy * push, padding, height - padding);
          b.x = clamp(b.x + ux * push, padding, width - padding);
          b.y = clamp(b.y + uy * push, padding, height - padding);
        }
      }
    }
  }
  for (const id of ids) {
    const point = positions.get(id);
    point.x = clamp(point.x, padding, width - padding);
    point.y = clamp(point.y, padding, height - padding);
  }

  // Isotropic viewport fit: zoom settled positions so the graph fills the canvas evenly.
  {
    let minX = Infinity; let maxX = -Infinity; let minY = Infinity; let maxY = -Infinity;
    for (const id of ids) {
      const p = positions.get(id);
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    }
    const spanX = Math.max(1, maxX - minX);
    const spanY = Math.max(1, maxY - minY);
    const scaleY = (height - 2 * padding) / spanY;
    const scaleX = Math.min((width - 2 * padding) / spanX, scaleY * 1.22);
    const midX = (minX + maxX) / 2; const midY = (minY + maxY) / 2;
    for (const id of ids) {
      const p = positions.get(id);
      p.x = clamp((p.x - midX) * scaleX + width / 2, padding, width - padding);
      p.y = clamp((p.y - midY) * scaleY + height / 2, padding, height - padding);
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
