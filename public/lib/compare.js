/**
 * SEE 对照表纯逻辑模块。
 * 从 2-4 个站点中提取公共字段，输出 { label, values, state } 行；
 * 缺失字段整行省略，不写占位；选择非法时返回结构化错误而不抛异常。
 * 所有函数均为纯函数，不绑定 DOM、不修改入参。
 */

export const MIN_COMPARE_STATIONS = 2;
export const MAX_COMPARE_STATIONS = 4;

function normalizeValue(value) {
  if (typeof value === "string") {
    const text = value.trim();
    return text || null;
  }
  if (typeof value === "number" || typeof value === "boolean" || typeof value === "bigint") {
    return String(value);
  }
  return null;
}

function toFieldDescriptor(field) {
  if (typeof field === "string") {
    const key = field.trim();
    return key ? { key, label: key } : null;
  }
  if (Array.isArray(field)) {
    const [label, key] = field;
    const labelText = String(label ?? "").trim();
    const keyText = String(key ?? "").trim();
    return labelText && keyText ? { key: keyText, label: labelText } : null;
  }
  if (field && typeof field === "object") {
    const label = String(field.label ?? "").trim();
    const key = typeof field.key === "string" ? field.key.trim() : "";
    if (typeof field.getValue === "function") {
      const labelText = label || key;
      return labelText ? { label: labelText, getValue: field.getValue } : null;
    }
    if (!label || !key) return null;
    return { key, label };
  }
  return null;
}

function readFieldValue(station, descriptor) {
  let raw;
  try {
    raw = descriptor.getValue ? descriptor.getValue(station) : station[descriptor.key];
  } catch {
    return null;
  }
  return normalizeValue(raw);
}

function autoFieldDescriptors(stations) {
  const keys = new Set();
  for (const station of stations) {
    for (const key of Object.keys(station)) keys.add(key);
  }
  return [...keys]
    .filter((key) => stations.every((station) => readFieldValue(station, { key }) !== null))
    .map((key) => ({ key, label: key }));
}

function failure(code, message, stationCount) {
  return {
    ok: false,
    rows: [],
    stationCount,
    error: { code, message }
  };
}

/**
 * 构建对照表。
 * @param {Array<object>} stations 2-4 个站点对象
 * @param {Array<string|string[]|{label:string,key?:string,getValue?:Function}>|null} fields
 *   可选字段定义；省略时取所有站点都有有效值的公共键（按首次出现顺序）。
 * @returns {{
 *   ok: true,
 *   rows: Array<{label: string, values: string[], state: "same"|"diff"}>,
 *   stationCount: number,
 *   topicIds: Array<number|null>
 * } | {
 *   ok: false,
 *   rows: [],
 *   stationCount: number,
 *   error: {code: string, message: string}
 * }}
 */
export function buildComparison(stations, fields = null) {
  const list = Array.isArray(stations)
    ? stations.filter((station) => station && typeof station === "object" && !Array.isArray(station))
    : [];
  const stationCount = list.length;

  if (stationCount === 0) return failure("EMPTY_SELECTION", "请选择 2-4 站进行对照。", stationCount);
  if (stationCount === 1) return failure("SINGLE_STATION", "对照至少需要 2 站，当前只有 1 站。", stationCount);
  if (stationCount > MAX_COMPARE_STATIONS) {
    return failure(
      "TOO_MANY_STATIONS",
      `对照最多支持 ${MAX_COMPARE_STATIONS} 站，当前选择了 ${stationCount} 站。`,
      stationCount
    );
  }
  if (fields !== null && fields !== undefined && !Array.isArray(fields)) {
    return failure("INVALID_FIELDS", "字段定义必须是数组。", stationCount);
  }

  const descriptors = Array.isArray(fields)
    ? fields.map(toFieldDescriptor).filter(Boolean)
    : autoFieldDescriptors(list);

  const rows = [];
  for (const descriptor of descriptors) {
    const values = [];
    for (const station of list) {
      const value = readFieldValue(station, descriptor);
      if (value === null) {
        values.length = 0;
        break;
      }
      values.push(value);
    }
    if (values.length !== list.length) continue;
    const same = new Set(values).size === 1;
    rows.push({
      label: descriptor.label,
      values,
      same,
      state: same ? "same" : "diff"
    });
  }

  return {
    ok: true,
    rows,
    stationCount,
    topicIds: list.map((station) => (Number.isSafeInteger(station.topicId) ? station.topicId : null))
  };
}