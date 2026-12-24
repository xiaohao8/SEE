import { pathToFileURL, fileURLToPath } from "node:url";
import path from "node:path";
import { createHash } from "node:crypto";
import { fetchPublic } from "./lib/http.mjs";
import { computeStats } from "./lib/snapshot.mjs";
import { isSafeHttpUrl, parseSafeHttpUrl } from "./lib/url.mjs";

const MAX_STATIONS = 60;
const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_DELAY_MS = 200;
const DEFAULT_MAX_RETRIES = 0;

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function textIncludes(text, value) {
  return (
    typeof text === "string" &&
    typeof value === "string" &&
    value.trim().length > 0 &&
    text.includes(value.trim())
  );
}

function visibleText(text) {
  if (typeof text !== "string") return "";
  return decodeHtmlEntities(text
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ")
    .trim();
}

function decodeHtmlEntities(value) {
  if (typeof value !== "string") return "";
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#x([0-9a-f]+);?/gi, (match, hex) => {
      const codePoint = Number.parseInt(hex, 16);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : match;
    })
    .replace(/&#(\d+);?/g, (match, digits) => {
      const codePoint = Number.parseInt(digits, 10);
      return Number.isFinite(codePoint) ? String.fromCodePoint(codePoint) : match;
    });
}

function extractHrefUrls(text) {
  if (typeof text !== "string") return [];
  const urls = [];
  const hrefPattern = /<a\b[^>]*\bhref\s*=\s*(["'])(.*?)\1[^>]*>/gis;
  for (const match of text.matchAll(hrefPattern)) {
    const href = decodeHtmlEntities(match[2]).trim();
    if (href) urls.push(href);
  }
  return urls;
}

async function readResponseText(response) {
  if (!response || typeof response.text !== "function") {
    return { ok: false, text: null, reason: "响应未提供 text() 读取接口" };
  }
  try {
    const text = await response.text();
    if (typeof text !== "string") {
      return { ok: false, text: null, reason: "响应正文不是字符串" };
    }
    return { ok: true, text, reason: null };
  } catch (error) {
    return {
      ok: false,
      text: null,
      reason: error?.message || "响应正文读取失败"
    };
  }
}

function textSha256(text) {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function sourceEvidence({ requestedUrl, result, fetchedAt, body }) {
  if (!result?.ok || !body?.ok) return null;
  return {
    requestedUrl,
    finalUrl: result.url || requestedUrl,
    fetchedAt,
    httpStatus: result.httpStatus,
    textSha256: textSha256(body.text)
  };
}

function normalizedUrl(raw) {
  const parsed = parseSafeHttpUrl(raw);
  return parsed ? parsed.href : null;
}

function pageContainsHref(text, url) {
  const expected = normalizedUrl(url);
  if (!expected) return false;
  return extractHrefUrls(text).some((candidate) => normalizedUrl(candidate) === expected);
}

function evidenceContainsBackLink(text, backLink) {
  return pageContainsHref(text, backLink);
}

function isRetryable(result) {
  if (!result || result.state === "invalid") return false;
  if (result.state === "timeout") return true;
  if (result.state !== "unreachable") return false;
  return result.httpStatus === null || [408, 425, 429, 500, 502, 503, 504].includes(result.httpStatus);
}

function failureReason(label, result) {
  const reason = result?.reason || "连接失败";
  if (result?.httpStatus === 429) return `${label}遭到限流：${reason}`;
  if (result?.state === "timeout") return `${label}请求超时：${reason}`;
  if (result?.state === "invalid") return `${label}链接或重定向异常：${reason}`;
  return `${label}巡检失败：${reason}`;
}

function appendDiagnostic(list, item) {
  if (!list.some((entry) => entry.topicId === item.topicId)) list.push(item);
}

export async function patrolSnapshot({
  snapshot,
  connectedEntries = [],
  config,
  fetchImpl = fetch,
  now = new Date().toISOString(),
  timeoutMs = DEFAULT_TIMEOUT_MS,
  delayMs = DEFAULT_DELAY_MS,
  maxStations = MAX_STATIONS,
  maxRetries = DEFAULT_MAX_RETRIES,
  retryDelayMs = delayMs
} = {}) {
  // config 未传入时保留早期 patrolSnapshot 的证据页行为，便于离线/旧调用方兼容。
  // refresh 总是传入配置；此时 siteUrl 为空也必须拒绝 connected 晋升。
  const strictConnectionMode = config !== undefined;
  const configuredSiteUrl = normalizedUrl(config?.siteUrl);
  const configuredLimit = Number(config?.stationLimit);
  const stationLimit = Number.isSafeInteger(configuredLimit) && configuredLimit >= 0
    ? configuredLimit
    : Number.isSafeInteger(maxStations) && maxStations >= 0 ? maxStations : MAX_STATIONS;
  const requestTimeout = Number.isFinite(timeoutMs) && timeoutMs > 0 ? timeoutMs : DEFAULT_TIMEOUT_MS;
  const spacingMs = Number.isFinite(delayMs) && delayMs > 0 ? delayMs : 0;
  const retries = Number.isSafeInteger(maxRetries) && maxRetries > 0 ? maxRetries : 0;
  const retrySpacingMs = Number.isFinite(retryDelayMs) && retryDelayMs >= 0 ? retryDelayMs : spacingMs;
  const stations = Array.isArray(snapshot?.stations) ? snapshot.stations.slice(0, stationLimit) : [];
  const entryByTopicId = new Map(
    connectedEntries
      .filter((entry) => {
        const topicId = Number(entry?.topicId);
        return Number.isSafeInteger(topicId) && topicId > 0;
      })
      .filter((entry, index, entries) =>
        entries.findIndex((candidate) => Number(candidate.topicId) === Number(entry.topicId)) === index
      )
      .map((entry) => [Number(entry.topicId), entry])
  );
  let lastRequestAt = null;
  const fetchChecked = async (url) => {
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      if (lastRequestAt !== null && spacingMs > 0) {
        const elapsed = Date.now() - lastRequestAt;
        if (elapsed < spacingMs) await wait(spacingMs - elapsed);
      }
      const result = await fetchPublic({
        fetchImpl,
        url,
        timeoutMs: requestTimeout,
        accept: "text/html, application/xhtml+xml"
      });
      lastRequestAt = Date.now();
      if (attempt < retries && isRetryable(result)) {
        if (retrySpacingMs > 0) await wait(retrySpacingMs);
        continue;
      }
      return result;
    }
    return {
      ok: false,
      state: "unreachable",
      httpStatus: null,
      reason: "请求失败",
      url
    };
  };
    const diagnostics = {
      ...(snapshot?.diagnostics ?? {}),
      connectionPending: Array.isArray(snapshot?.diagnostics?.connectionPending)
        ? [...snapshot.diagnostics.connectionPending]
        : [],
      connectionDowngraded: Array.isArray(snapshot?.diagnostics?.connectionDowngraded)
        ? [...snapshot.diagnostics.connectionDowngraded]
        : [],
      patrolFailures: Array.isArray(snapshot?.diagnostics?.patrolFailures)
        ? [...snapshot.diagnostics.patrolFailures]
        : []
    };
    const checkedStations = [];

  for (let index = 0; index < stations.length; index += 1) {
    const station = stations[index];
    const result = await fetchChecked(station.url);
    const checkedAt = now;
    // Read the original post body once for an auditable response-text hash.
    // A successful HTTP status alone is not enough to create source evidence.
      const stationBody = result.ok ? await readResponseText(result.response) : { ok: false, text: null };
      // A failed reachability attempt is durable evidence, not a transient event.
      // Keep it on the station so the snapshot never silently drops it, and mirror
      // it in the top-level diagnostics for the patrol report.
      const patrolFailure = result.ok
        ? null
        : {
            state: result.state,
            httpStatus: result.httpStatus ?? null,
            reason: failureReason("站点", result)
          };
      if (!result.ok) {
        appendDiagnostic(diagnostics.patrolFailures, {
          topicId: station.topicId,
          reason: patrolFailure.reason
        });
      }
      let nextStation = {
        ...station,
        lastCheckedAt: checkedAt,
        patrolFailure,
        sourceEvidence: sourceEvidence({
          requestedUrl: station.url,
          result,
          fetchedAt: checkedAt,
          body: stationBody
      }),
      check: {
        state: result.state,
        httpStatus: result.httpStatus,
        reason: result.reason
      },
      status: "indexed",
      indexStatus: "indexed",
      connectionStatus: "unverified",
      connection: null
    };

    const entry = entryByTopicId.get(station.topicId);
    if (entry && result.ok) {
      // 严格模式要求先配置正式站点地址，避免将空 siteUrl 当作已核验。
      if (strictConnectionMode && !configuredSiteUrl) {
        const validEntry =
          isSafeHttpUrl(entry.evidenceUrl) &&
          typeof entry.markerText === "string" && entry.markerText.trim().length > 0 &&
          isSafeHttpUrl(entry.backLink);
        if (validEntry) {
          appendDiagnostic(diagnostics.connectionPending, {
            topicId: station.topicId,
            reason: "未配置合法的 siteUrl，暂不核验双向链接"
          });
          diagnostics.connectionDowngraded = diagnostics.connectionDowngraded.filter(
            (item) => item.topicId !== station.topicId
          );
        } else {
          appendDiagnostic(diagnostics.connectionDowngraded, {
            topicId: station.topicId,
            reason: "互链登记缺少合法证据链接、徽章文案或回链"
          });
          diagnostics.connectionPending = diagnostics.connectionPending.filter(
            (item) => item.topicId !== station.topicId
          );
        }
        checkedStations.push(nextStation);
        continue;
      }

      const evidence = await fetchChecked(entry.evidenceUrl);
      if (evidence.ok) {
        const evidenceBody = await readResponseText(evidence.response);
        const evidenceText = evidenceBody.ok ? evidenceBody.text : "";
        const stationText = stationBody.ok ? stationBody.text : "";

        const markerOk = textIncludes(visibleText(evidenceText), entry.markerText);
        const backLinkOk = evidenceContainsBackLink(evidenceText, entry.backLink);
        const stationUrlOk = evidenceContainsBackLink(evidenceText, station.url);
        // Strict mode requires an actual hyperlink in the original post, not a
        // bare URL mentioned in prose.
        const siteUrlOnStationOk = strictConnectionMode && pageContainsHref(stationText, configuredSiteUrl);
        const canonicalBackLinkOk =
          !strictConnectionMode || normalizedUrl(entry.backLink) === configuredSiteUrl;
        const evidenceOk = strictConnectionMode
          ? markerOk && backLinkOk && stationUrlOk && siteUrlOnStationOk && canonicalBackLinkOk
          : markerOk && backLinkOk;

        if (evidenceOk) {
          nextStation = {
            ...nextStation,
            status: "connected",
            indexStatus: "indexed",
            connectionStatus: "connected",
            connection: {
              ...(strictConnectionMode ? { originalUrl: station.url } : {}),
              evidenceUrl: entry.evidenceUrl,
              markerText: entry.markerText,
              ...(strictConnectionMode ? { siteUrl: configuredSiteUrl } : {}),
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
            reason: strictConnectionMode
              ? "双向链接证据不完整：原帖未发现 siteUrl，或证据页缺少徽章、回链、原帖地址"
              : "公开证据页缺少徽章标记或回链"
          });
          diagnostics.connectionPending = diagnostics.connectionPending.filter(
            (item) => item.topicId !== station.topicId
          );
        }
      } else {
        appendDiagnostic(diagnostics.connectionDowngraded, {
          topicId: station.topicId,
          reason: failureReason("证据页", evidence)
        });
        diagnostics.connectionPending = diagnostics.connectionPending.filter(
          (item) => item.topicId !== station.topicId
        );
      }
    } else if (entry) {
      appendDiagnostic(diagnostics.connectionDowngraded, {
        topicId: station.topicId,
        reason: `站点本身不可达，未核验互推：${failureReason("站点", result)}`
      });
      diagnostics.connectionPending = diagnostics.connectionPending.filter(
        (item) => item.topicId !== station.topicId
      );
    }

    checkedStations.push(nextStation);
  }

  const remainingStations = Array.isArray(snapshot?.stations)
    ? snapshot.stations.slice(stationLimit).map((station) => {
        const wasConnected = station?.status === "connected" || station?.connection !== null;
        diagnostics.connectionPending = diagnostics.connectionPending.filter(
          (item) => item.topicId !== station?.topicId
        );
        if (wasConnected) {
          appendDiagnostic(diagnostics.connectionDowngraded, {
            topicId: station.topicId,
            reason: "本站未在本轮巡检范围内，已移除旧的 connected 证据"
          });
        }
        return { ...station, status: "indexed", indexStatus: "indexed", connectionStatus: "unverified", connection: null };
      })
    : [];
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

export { MAX_STATIONS, DEFAULT_TIMEOUT_MS, DEFAULT_DELAY_MS, DEFAULT_MAX_RETRIES };

const isCli = process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;
if (isCli) {
  console.error("patrol.mjs 需要由 refresh.mjs 调用，避免绕过采集与原子写入流程。");
  process.exitCode = 1;
}
