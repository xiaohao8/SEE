const CJK = /[\u3400-\u9fff]/u;
const LATIN_OR_DIGIT = /[a-z0-9]/i;
const STOPWORDS = new Set([
  "的",
  "了",
  "和",
  "与",
  "及",
  "是",
  "在",
  "一个",
  "我们",
  "以及",
  "the",
  "and",
  "for",
  "with",
  "from",
  "this",
  "that"
]);

export function tokenize(text) {
  const normalized = typeof text === "string" ? text.toLowerCase() : "";
  const tokens = [];
  const latinMatches = normalized.match(/[a-z0-9][a-z0-9+#._-]*/g) ?? [];
  for (const token of latinMatches) {
    if (!STOPWORDS.has(token)) tokens.push(token);
  }

  const chars = Array.from(normalized).filter((char) => CJK.test(char));
  for (const char of chars) {
    if (!STOPWORDS.has(char)) tokens.push(char);
  }
  for (let index = 0; index < chars.length - 1; index += 1) {
    const token = `${chars[index]}${chars[index + 1]}`;
    if (!STOPWORDS.has(token)) tokens.push(token);
  }
  return tokens;
}

export function stationText(station) {
  const tags = Array.isArray(station.tags) ? station.tags.join(" ") : "";
  return [station.title, station.summary, tags].filter(Boolean).join(" ");
}

function problemTokens(station) {
  const title = typeof station.title === "string" ? station.title : "";
  const summary = typeof station.summary === "string" ? station.summary : "";
  return new Set(tokenize(`${title} ${summary}`));
}

export function evidenceFor(station, sharedTerms) {
  const fields = ["title", "summary", "tags"];
  return fields
    .map((field) => {
      const value = Array.isArray(station[field]) ? station[field].join("、") : station[field];
      if (typeof value !== "string" || !value.trim()) return null;
      const matched = sharedTerms.filter((term) => value.toLowerCase().includes(term));
      return matched.length ? { field, text: value, matchedTerms: matched } : null;
    })
    .filter(Boolean);
}

function termFrequency(tokens) {
  const counts = new Map();
  for (const token of tokens) counts.set(token, (counts.get(token) ?? 0) + 1);
  const total = tokens.length || 1;
  return new Map([...counts].map(([token, count]) => [token, count / total]));
}

export function cosineSimilarity(left, right) {
  let dot = 0;
  let leftLength = 0;
  let rightLength = 0;
  for (const [token, value] of left) {
    leftLength += value * value;
    dot += value * (right.get(token) ?? 0);
  }
  for (const value of right.values()) rightLength += value * value;
  if (leftLength === 0 || rightLength === 0) return 0;
  return dot / Math.sqrt(leftLength * rightLength);
}

export function buildSimilarity(stations, limit = 3) {
  const documents = stations.map((station) => tokenize(stationText(station)));
  const documentFrequency = new Map();
  for (const tokens of documents) {
    for (const token of new Set(tokens)) {
      documentFrequency.set(token, (documentFrequency.get(token) ?? 0) + 1);
    }
  }
  const documentCount = Math.max(1, stations.length);
  const vectors = documents.map((tokens) => {
    const tf = termFrequency(tokens);
    return new Map(
      [...tf].map(([token, value]) => [
        token,
        value * Math.log((documentCount + 1) / ((documentFrequency.get(token) ?? 0) + 1)) + 1
      ])
    );
  });

  return stations.map((station, index) => {
    const relatedTopicIds = stations
      .map((candidate, candidateIndex) => ({
        topicId: candidate.topicId,
        score: candidateIndex === index ? 0 : cosineSimilarity(vectors[index], vectors[candidateIndex])
      }))
      .filter((item) => item.topicId !== station.topicId && item.score > 0)
      .sort((left, right) => right.score - left.score || left.topicId - right.topicId)
      .slice(0, limit)
      .map((item) => item.topicId);
    return { ...station, similarity: { relatedTopicIds } };
  });
}

function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

export function calculateVisibilityScore(station, { newestTime, oldestTime }) {
  const publishedTime = station.publishedAt ? Date.parse(station.publishedAt) : NaN;
  const span = Math.max(1, newestTime - oldestTime);
  const recency = Number.isFinite(publishedTime)
    ? clamp((publishedTime - oldestTime) / span, 0, 1)
    : 0;
  const titleFeature = Math.min(1, (Array.from(station.title ?? "").length || 0) / 24);
  const summaryFeature = station.summary ? Math.min(1, Array.from(station.summary).length / 90) : 0;
  const tagFeature = Math.min(1, (Array.isArray(station.tags) ? station.tags.length : 0) / 3);
  const featureCoverage = titleFeature * 0.4 + summaryFeature * 0.4 + tagFeature * 0.2;
  const ageOpportunity = 1 - recency;
  return Math.round(clamp(ageOpportunity * 60 + (1 - featureCoverage) * 40, 0, 100));
}

export function buildVisibilityScores(stations) {
  const times = stations
    .map((station) => (station.publishedAt ? Date.parse(station.publishedAt) : NaN))
    .filter(Number.isFinite);
  const newestTime = times.length ? Math.max(...times) : 0;
  const oldestTime = times.length ? Math.min(...times) : 0;
  return stations.map((station) => ({
    ...station,
    visibilityScore: calculateVisibilityScore(station, { newestTime, oldestTime })
  }));
}

export function buildHeterogeneousRoutes(stations, limit = 3) {
  const terms = stations.map(problemTokens);
  return stations.map((station, index) => {
    const routes = stations
      .map((candidate, candidateIndex) => {
        if (candidateIndex === index || candidate.track === station.track) return null;
        const sharedTerms = [...terms[index]].filter((term) => terms[candidateIndex].has(term));
        const distinctTerms = [...new Set([...tokenize(stationText(station)), ...tokenize(stationText(candidate))])]
          .filter((term) => !(terms[index].has(term) && terms[candidateIndex].has(term)));
        if (sharedTerms.length < 2 || distinctTerms.length < 2) return null;
        const score = Math.round((sharedTerms.length / Math.max(terms[index].size, terms[candidateIndex].size)) * 100) / 100;
        return {
          topicId: candidate.topicId,
          score,
          sharedTerms: sharedTerms.slice(0, 6),
          evidence: [
            ...evidenceFor(station, sharedTerms),
            ...evidenceFor(candidate, sharedTerms)
          ].slice(0, 6),
          difference: { fromTrack: station.track, toTrack: candidate.track }
        };
      })
      .filter(Boolean)
      .sort((left, right) => right.score - left.score || left.topicId - right.topicId)
      .slice(0, limit);
    return { ...station, heterogeneous: routes };
  });
}

export function evaluateHeterogeneousRoutes(stations) {
  const routes = stations.flatMap((station) => (station.heterogeneous || []).map((route) => ({ station, route })));
  const evidenceComplete = routes.filter((item) => item.route.evidence?.length >= 2 && item.route.sharedTerms?.length >= 2).length;
  return {
    candidates: routes.length,
    evidenceComplete,
    evidenceCoverage: routes.length ? Math.round((evidenceComplete / routes.length) * 100) / 100 : 1,
    crossTrackRate: routes.length
      ? routes.filter((item) => item.station.track !== item.route.difference?.toTrack).length / routes.length
      : 1
  };
}

export function enrichStations(stations) {
  return buildHeterogeneousRoutes(buildVisibilityScores(buildSimilarity(stations)));
}
