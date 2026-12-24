import { readFileSync } from "node:fs";

const src = readFileSync("public/app.js", "utf8");
function extract(name) {
  const start = src.indexOf(`function ${name}(`);
  if (start < 0) throw new Error(`${name} missing`);
  let index = src.indexOf("{", start);
  let depth = 0;
  for (; index < src.length; index += 1) {
    if (src[index] === "{") depth += 1;
    else if (src[index] === "}") {
      depth -= 1;
      if (depth === 0) { index += 1; break; }
    }
  }
  return src.slice(start, index);
}

const factory = new Function(`
  const NOT_STATED = "未说明";
  function profileExperienceLinks() { return []; }
  ${extract("titlePrefixBucket")}
  ${extract("candidateEdgeCount")}
  ${extract("experienceState")}
  ${extract("sortCompareStations")}
  ${extract("compareFilteredStations")}
  const state = { stations: [], compareFilter: { q: "", track: "all", check: "all", edges: "all", experience: "all" }, compareSort: "seq" };
  return { state, run: () => compareFilteredStations() };
`);
const harness = factory();
harness.state.stations = JSON.parse(readFileSync("public/data/stations.json", "utf8")).stations;

const results = {};
results.default = harness.run().length;
harness.state.compareFilter.track = "学习科研";
results.trackStudy = harness.run().length;
harness.state.compareFilter.track = "all";
harness.state.compareFilter.q = "求职";
results.searchJob = harness.run().length;
harness.state.compareFilter.q = "";
harness.state.compareFilter.edges = "none";
results.noEdges = harness.run().length;
harness.state.compareFilter.edges = "all";
harness.state.compareSort = "published";
results.publishedTopSeq = harness.run()[0]?.seq;
harness.state.compareSort = "title";
results.titleTop = harness.run()[0]?.title.slice(0, 24);
harness.state.compareSort = "seq";
results.backToSeq = harness.run()[0]?.seq;

console.log(JSON.stringify(results, null, 2));
if (results.default !== 59 || results.trackStudy <= 0 || results.noEdges !== 0 || results.publishedTopSeq == null) {
  console.error("COMPARE FILTER TEST FAILED");
  process.exitCode = 1;
} else {
  console.log("COMPARE FILTER TEST OK");
}