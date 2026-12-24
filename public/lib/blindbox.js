/**
 * 盲盒抽签的纯逻辑：不碰 DOM、不碰浏览器持久化，方便单测。
 * 规则只有三条：
 *  1. 只抽有合法 topicId 的站；
 *  2. 本轮抽过的不再抽第二次；
 *  3. 这一轮抽完了就重新洗牌，从头再来。
 */

export function blindboxPool(stations = []) {
  // 注意 Number(null) 也是 0，必须先挡掉 null / undefined / 空串，否则会把没写 id 的站抽出来
  return stations.filter((station) => {
    const id = station?.topicId;
    if (id === null || id === undefined || id === "") return false;
    return Number.isSafeInteger(Number(id));
  });
}

/**
 * @param {Array} stations 全部站点
 * @param {Array<number>} drawn 本轮已抽到的 topicId
 * @param {() => number} rand 0≤x<1 的随机源，测试里可注入
 * @returns {{ picked: object|null, drawn: number[], restarted: boolean, total: number }}
 */
export function pickNextBlindbox(stations, drawn = [], rand = Math.random) {
  const pool = blindboxPool(stations);
  const total = pool.length;
  if (!total) return { picked: null, drawn: [...drawn], restarted: false, total: 0 };

  const valid = new Set(pool.map((station) => Number(station.topicId)));
  const kept = drawn.map(Number).filter((id) => valid.has(id));
  const remaining = pool.filter((station) => !kept.includes(Number(station.topicId)));

  let restarted = false;
  let bag = remaining;
  let base = kept;
  if (!bag.length) {
    restarted = kept.length > 0;
    base = [];
    bag = pool;
  }

  const index = Math.min(bag.length - 1, Math.max(0, Math.floor(rand() * bag.length)));
  const picked = bag[index];
  return { picked, drawn: [...base, Number(picked.topicId)], restarted, total };
}

/** 结果卡摘要：原帖没摘要时给一句实话，不拿标题硬凑成摘要。 */
export function blindboxSummary(station, limit = 96) {
  const text = String(station?.summary || "").replace(/\s+/g, " ").trim();
  if (!text) return "原帖没给摘要——点「打开原帖」看正文。";
  return text.length > limit ? `${text.slice(0, limit)}…` : text;
}

/** 本轮进度文案，两侧一致（面板徽章与 aria 播报都用它）。 */
export function blindboxProgress(drawnCount, total) {
  const used = Math.min(Number(drawnCount) || 0, Number(total) || 0);
  return `本轮 ${used} / ${total}`;
}