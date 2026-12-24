import { isSafeHttpUrl, parseSafeHttpUrl } from "./url.mjs";

export async function fetchPublic({ fetchImpl = fetch, url, timeoutMs = 5000, accept = "text/html" }) {
  const parsed = parseSafeHttpUrl(url);
  if (!parsed) {
    return { ok: false, state: "invalid", httpStatus: null, reason: "链接不是合法的 http/https 地址", url };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(parsed.href, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: { accept }
    });
    const finalUrl = response?.url || parsed.href;
    if (!isSafeHttpUrl(finalUrl)) {
      return { ok: false, state: "invalid", httpStatus: response?.status ?? null, reason: "重定向目标不是合法的 http/https 地址", url: finalUrl };
    }
    const status = Number(response?.status);
    if (!response?.ok || status < 200 || status > 399) {
      return { ok: false, state: "unreachable", httpStatus: Number.isInteger(status) ? status : null, reason: `HTTP ${Number.isInteger(status) ? status : "无响应"}`, url: finalUrl };
    }
    return { ok: true, state: "ok", httpStatus: status, reason: null, url: finalUrl, response };
  } catch (error) {
    if (error?.name === "AbortError") {
      return { ok: false, state: "timeout", httpStatus: null, reason: `请求超时（${timeoutMs}ms）`, url: parsed.href };
    }
    return { ok: false, state: "unreachable", httpStatus: null, reason: error?.message || "连接失败", url: parsed.href };
  } finally {
    clearTimeout(timer);
  }
}
