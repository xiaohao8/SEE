import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";
import { fetchPublic } from "./lib/http.mjs";
import { computeStats } from "./lib/snapshot.mjs";
import { isSafeHttpUrl } from "./lib/url.mjs";

const MAX_STATIONS = 60;
const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_DELAY_MS = 200;

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function textIncludes(text, value) {
  return typeof text === "string" && typeof value === "string" && value.trim().length > 0 && text.includes(value);
}

function appendDiagnostic(list, item) {
  if (!list.some((entry) => entry.topicId === item.topicId)) list.push(item);
}

export async function patrolSnapshot({
  snapshot,
  connectedEntries = [],
  fetchImpl = fetch,
  now = new Date().toISOString(),
  timeoutMs = DEFAULT_TIMEOUT_MS,
  delayMs = DEFAULT_DELAY_MS,
  maxStations = MAX_STATIONS
} = {}) {
  const stations = Array.isArray(snapshot?.stations) ? snapshot.stations.slice(0, maxStations) : [];
  const entryByTopicId = new Map(
    connectedEntries
      .filter((entry) => Number.isSafeInteger(Number(entry?.topicId)))
      .map((entry) => [Number(entry.topicId), entry])
  );
  const diagnostics = {
    ...(snapshot?.diagnostics ?? {}),
    connectionPending: [...(snapshot?.diagnostics?.connectionPending ?? [])],
    connectionDowngraded: [...(snapshot?.diagnostics?.connectionDowngraded ?? [])]
  };
  const checkedStations = [];

  for (let index = 0; index < stations.length; index += 1) {
    const station = stations[index];
    const result = await fetchPublic({ fetchImpl, url: station.url, timeoutMs, accept: "text/html, application/xhtml+xml" });
    const checkedAt = now;
    let nextStation = {
      ...station,
      lastCheckedAt: checkedAt,
      check: {
        state: result.state,
        httpStatus: result.httpStatus,
        reason: result.reason
      },
      status: "indexed",
      connection: null
    };

    const entry = entryByTopicId.get(station.topicId);
    if (entry && result.ok) {
      const evidence = await fetchPublic({
        fetchImpl,
        url: entry.evidenceUrl,
        timeoutMs,
        accept: "text/html, application/xhtml+xml"
      });
      if (evidence.ok) {
        let evidenceText = "";
        try {
          evidenceText = await evidence.response.text();
        } catch {
          evidenceText = "";
        }
        const markerOk = textIncludes(evidenceText, entry.markerText);
        const backLinkOk = isSafeHttpUrl(entry.backLink) && textIncludes(evidenceText, entry.backLink);
        if (markerOk && backLinkOk) {
          nextStation = {
            ...nextStation,
            status: "connected",
            connection: {
              evidenceUrl: entry.evidenceUrl,
              markerText: entry.markerText,
              verifiedAt: checkedAt
            }
          };
          diagnostics.connectionPending = diagnostics.connectionPending.filter(
            (item) => item.topicId !== station.topicId
          );
          diagnostics.connectionDowngraded = diagnostics.connectionDowngraded.filter(
            (item) => item.topicId !== station.topicId
          );
        } else {
          appendDiagnostic(diagnostics.connectionDowngraded, {
            topicId: station.topicId,
            reason: "公开证据页缺少徽章标记或回链"
          });
          diagnostics.connectionPending = diagnostics.connectionPending.filter(
            (item) => item.topicId !== station.topicId
          );
        }
      } else {
        appendDiagnostic(diagnostics.connectionDowngraded, {
          topicId: station.topicId,
          reason: `证据页巡检失败：${evidence.reason}`
        });
        diagnostics.connectionPending = diagnostics.connectionPending.filter(
          (item) => item.topicId !== station.topicId
        );
      }
    } else if (entry) {
      appendDiagnostic(diagnostics.connectionDowngraded, {
        topicId: station.topicId,
        reason: `站点本身不可达，未核验互推：${result.reason}`
      });
      diagnostics.connectionPending = diagnostics.connectionPending.filter(
        (item) => item.topicId !== station.topicId
      );
    }

    checkedStations.push(nextStation);
    if (index < stations.length - 1 && delayMs > 0) await wait(delayMs);
  }

  const remainingStations = Array.isArray(snapshot?.stations) ? snapshot.stations.slice(maxStations) : [];
  const allStations = [...checkedStations, ...remainingStations].map((station, index) => ({
    ...station,
    seq: index
  }));
  return {
    ...snapshot,
    generatedAt: now,
    source: { ...snapshot.source, fetchedAt: now },
    diagnostics,
    stats: computeStats(allStations),
    stations: allStations
  };
}

export { MAX_STATIONS, DEFAULT_TIMEOUT_MS, DEFAULT_DELAY_MS };

const isCli = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isCli) {
  console.error("patrol.mjs 需要由 refresh.mjs 调用，避免绕过采集与原子写入流程。");
  process.exitCode = 1;
}
