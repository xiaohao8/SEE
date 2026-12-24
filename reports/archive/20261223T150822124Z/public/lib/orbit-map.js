const ORBITS = [
  { rx: 210, ry: 92, phase: -0.08 },
  { rx: 340, ry: 154, phase: 0.13 },
  { rx: 468, ry: 226, phase: -0.16 }
];

export function buildOrbitLayout(stations, { width = 1200, height = 760 } = {}) {
  const list = Array.isArray(stations) ? stations : [];
  const centerX = width / 2;
  const centerY = height / 2;
  const counts = [0, 0, 0];
  const totals = [0, 0, 0];
  list.forEach((_, index) => { totals[index % ORBITS.length] += 1; });

  return list.map((station, index) => {
    const orbit = index % ORBITS.length;
    const ordinal = counts[orbit]++;
    const angle = ORBITS[orbit].phase - Math.PI / 2 + (ordinal / totals[orbit]) * Math.PI * 2;
    return {
      topicId: station.topicId,
      seq: station.seq,
      orbit,
      orbitIndex: ordinal,
      x: centerX + Math.cos(angle) * ORBITS[orbit].rx,
      y: centerY + Math.sin(angle) * ORBITS[orbit].ry
    };
  });
}

function svgElement(document, name, attributes = {}) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, String(value));
  return element;
}

function appendText(document, parent, value, attributes = {}) {
  const text = svgElement(document, "text", attributes);
  text.textContent = value;
  parent.append(text);
  return text;
}

export function renderOrbitMap(container, stations, {
  selectedTopicId = null,
  visitedTopicIds = [],
  routeTopicIds = [],
  onSelect = () => {},
  width = 1200,
  height = 760
} = {}) {
  if (!container) return { nodes: [], svg: null };
  const document = container.ownerDocument;
  const layout = buildOrbitLayout(stations, { width, height });
  const visited = new Set(visitedTopicIds);
  const route = new Set(routeTopicIds);
  container.replaceChildren();
  container.classList.add("orbit-map-shell");

  const svg = svgElement(document, "svg", {
    class: "orbit-map",
    viewBox: `0 0 ${width} ${height}`,
    role: "img",
    "aria-label": "SEE 太阳系式作品轨道地图"
  });
  const defs = svgElement(document, "defs");
  const coreGradient = svgElement(document, "radialGradient", { id: "see-core-gradient" });
  coreGradient.append(
    svgElement(document, "stop", { offset: "0%", "stop-color": "#fff4bf" }),
    svgElement(document, "stop", { offset: "42%", "stop-color": "#f2b24a" }),
    svgElement(document, "stop", { offset: "100%", "stop-color": "#8d3c4d" })
  );
  const nodeGradient = svgElement(document, "radialGradient", { id: "see-node-gradient", cx: "30%", cy: "25%" });
  nodeGradient.append(
    svgElement(document, "stop", { offset: "0%", "stop-color": "#d8fbff" }),
    svgElement(document, "stop", { offset: "38%", "stop-color": "#5eb7d5" }),
    svgElement(document, "stop", { offset: "100%", "stop-color": "#243b78" })
  );
  defs.append(coreGradient, nodeGradient);
  svg.append(defs);

  const orbitGroup = svgElement(document, "g", { class: "orbit-rings", "aria-hidden": "true" });
  for (const orbit of ORBITS) {
    orbitGroup.append(svgElement(document, "ellipse", {
      cx: width / 2,
      cy: height / 2,
      rx: orbit.rx,
      ry: orbit.ry,
      class: "orbit-ring"
    }));
  }
  svg.append(orbitGroup);

  const core = svgElement(document, "g", { class: "orbit-core" });
  core.append(
    svgElement(document, "circle", { cx: width / 2, cy: height / 2, r: 46, class: "orbit-core-halo" }),
    svgElement(document, "circle", { cx: width / 2, cy: height / 2, r: 25, class: "orbit-core-sphere", fill: "url(#see-core-gradient)" })
  );
  appendText(document, core, "SEE", { x: width / 2, y: height / 2 + 4, class: "orbit-core-label", "text-anchor": "middle" });
  svg.append(core);

  const nodeElements = [];
  for (const point of layout) {
    const station = stations.find((item) => item.topicId === point.topicId);
    const topicId = point.topicId;
    const selected = topicId === selectedTopicId;
    const node = svgElement(document, "g", {
      class: [
        "orbit-station",
        selected ? "is-selected" : "",
        visited.has(topicId) ? "is-visited" : "",
        route.has(topicId) ? "is-route" : ""
      ].filter(Boolean).join(" "),
      "data-topic-id": topicId,
      tabindex: "0",
      role: "button",
      "aria-label": `${station?.title || `站点 ${topicId}`}，第 ${station?.seq ?? point.seq} 站`
    });
    node.append(
      svgElement(document, "circle", { cx: point.x, cy: point.y, r: 14, class: "orbit-node-halo" }),
      svgElement(document, "circle", { cx: point.x, cy: point.y, r: 9, class: "orbit-node", fill: "url(#see-node-gradient)" })
    );
    appendText(document, node, String(station?.seq ?? point.seq ?? ""), { x: point.x, y: point.y + 3, class: "orbit-node-label", "text-anchor": "middle" });
    const title = svgElement(document, "title");
    title.textContent = station?.title || `站点 ${topicId}`;
    node.append(title);
    const activate = () => onSelect(topicId);
    node.addEventListener("click", activate);
    node.addEventListener("keydown", (event) => {
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        activate();
      }
    });
    svg.append(node);
    nodeElements.push(node);
  }
  container.append(svg);
  return { nodes: nodeElements, svg, layout };
}

export { ORBITS };
