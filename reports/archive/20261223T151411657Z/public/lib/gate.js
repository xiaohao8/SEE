export const FALLBACK_URL = "https://forum.trae.cn/c/45-category/45";

const CONTROL_OR_SPACE = /[\s\u0000-\u001f\u007f]/;

const FALLBACK_MESSAGES = {
  "invalid-protocol": "该链接协议不安全或格式无效，已为你回到 45 分类页。",
  timeout: "该站上次巡检超时，暂未确认可达，已为你回到 45 分类页。",
  unreachable: "该站上次巡检不可达，已为你回到 45 分类页。",
  invalid: "该站链接校验未通过，已为你回到 45 分类页。",
  unverified: "该站尚未完成可达性校验，已为你回到 45 分类页。"
};

const KNOWN_FAILURE_STATES = new Set(["timeout", "unreachable", "invalid"]);

export function parseSafeHttpUrl(raw) {
  if (typeof raw !== "string" || raw.length === 0) return null;
  if (CONTROL_OR_SPACE.test(raw)) return null;
  if (raw.startsWith("//")) return null;
  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
  if (!parsed.hostname) return null;
  if (parsed.username || parsed.password) return null;
  return parsed;
}

export function isSafeHttpUrl(raw) {
  return parseSafeHttpUrl(raw) !== null;
}

export function decideJump(rawUrl, check, fallbackUrl = FALLBACK_URL) {
  const safeFallback = parseSafeHttpUrl(fallbackUrl)?.href ?? FALLBACK_URL;

  const target = parseSafeHttpUrl(rawUrl);
  if (!target) {
    return fallbackDecision(safeFallback, "invalid-protocol");
  }

  const state = check && typeof check === "object" ? check.state : undefined;
  if (state !== "ok") {
    const reason = KNOWN_FAILURE_STATES.has(state) ? state : "unverified";
    return fallbackDecision(safeFallback, reason);
  }

  return { action: "open", url: target.href, reason: null, message: "" };
}

function fallbackDecision(url, reason) {
  return { action: "fallback", url, reason, message: FALLBACK_MESSAGES[reason] };
}
