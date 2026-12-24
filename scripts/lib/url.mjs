import {
  FALLBACK_URL,
  isSafeHttpUrl,
  parseSafeHttpUrl
} from "../../public/lib/gate.js";

export { FALLBACK_URL, isSafeHttpUrl, parseSafeHttpUrl };

const FORUM_ORIGIN = "https://forum.trae.cn";
const TOPIC_PATH = /^\/t\/(?:[^/]+\/)?(\d+)(?:\.json)?(?:\/.*)?$/;

export function topicIdFromUrl(raw) {
  if (typeof raw !== "string" || raw.length === 0) return null;

  const candidate = raw.startsWith("/") ? FORUM_ORIGIN + raw : raw;
  const url = parseSafeHttpUrl(candidate);
  if (!url || url.origin !== FORUM_ORIGIN) return null;

  const match = TOPIC_PATH.exec(url.pathname);
  if (!match) return null;

  const id = Number(match[1]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
