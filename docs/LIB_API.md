# SEE public/lib API 契约

- 生成时间：2026-12-24T02:28:59.454Z
- 扫描范围：public/lib/*.js（7 个模块，25 个导出）
- 检查规则：每个导出必须有紧邻的 JSDoc；函数参数必须具名。缺少即判定不通过。

## 汇总

| 指标 | 数值 |
| --- | ---: |
| 模块数 | 7 |
| 导出总数 | 25 |
| 函数 | 19 |
| 常量 | 6 |
| JSDoc 缺失 | 11 |
| 参数无名 | 0 |
| 判定 | 不通过 |

## API 契约表

| 模块 | 导出名 | 参数 | 返回 | JSDoc 首行 |
| --- | --- | --- | --- | --- |
| compare.js | MIN_COMPARE_STATIONS | — | 常量（number） | （缺失） |
| compare.js | MAX_COMPARE_STATIONS | — | 常量（number） | （缺失） |
| compare.js | buildComparison | stations, fields | {{ ok: true, rows: Array<{label: string, values: string[], state: "same"\|"diff"}>, statio… | 构建对照表。 |
| gate.js | FALLBACK_URL | — | 常量（string） | （缺失） |
| gate.js | parseSafeHttpUrl | raw | 未标注 | （缺失） |
| gate.js | isSafeHttpUrl | raw | 未标注 | （缺失） |
| gate.js | decideJump | rawUrl, check, fallbackUrl | 未标注 | （缺失） |
| highlight.js | highlightNeighborhood | topicId, adjacency, option | {{highlighted: Set<number>, deemphasized: Set<number>}} 未知 id 返回两个空集，不抛异常。 | 计算关系图高亮结果。 |
| map-interact.js | buildAdjacency | nodes, edges | 未标注 | 构建无向邻接表：对称写入、去重、过滤自环与非法边。 |
| map-interact.js | neighborsOf | topicId, nodes, edges | 未标注 | 返回某节点的直接邻居 topicId 数组（升序去重）；未知节点返回空数组。 |
| map-interact.js | tabTopicIds | nodes, edges | 未标注 | Tab 遍历顺序：degree 降序 → seq 升序 → topicId 升序。 |
| map-interact.js | handleKeyDown | event, context | 未标注 | 处理键盘语义事件： |
| map-interact.js | adjacentEdgeIds | topicId, edges | 未标注 | 返回与某节点相邻的边 id 列表（去重、按 edgeId 字典序稳定排序）。 |
| map-interact.js | clearHighlight | — | 未标注 | 点击空白时返回全新的空高亮状态（纯函数、幂等、不改入参）。 |
| map-layout.js | layoutIslands | stations, relations, {width, height, iterations, padding} | 未标注 | Deterministic force-directed placement from the supplied, real relation edges. |
| route.js | parseRoute | search, knownIds | 未标注 | （缺失） |
| route.js | buildRouteExport | {route, stations, snapshotGeneratedAt, relations, generatedAt} | 未标注 | Build a portable route archive from the current snapshot. |
| route.js | routeLabel | route, stationById | 未标注 | （缺失） |
| search.js | SEARCH_FIELD_WEIGHTS | — | 常量（object） | （缺失） |
| search.js | SUGGESTION_MAX_DISTANCE | — | 常量（number） | （缺失） |
| search.js | MAX_SUGGESTIONS | — | 常量（number） | （缺失） |
| search.js | parseSearchQuery | raw | 未标注 | 解析字段过滤语法： |
| search.js | editDistance | left, right | 未标注 | 按 Unicode 码点计算两个字符串的编辑距离（先忽略大小写与空白）。 |
| search.js | suggestTitles | stations, rawQuery, maxDistance | 未标注 | 无结果时的标题建议：标题（或标题片段）与查询的编辑距离 ≤ maxDistance。 |
| search.js | searchStations | stations, rawQuery | 未标注 | 站点搜索入口。 |

## 契约缺口

- compare.js · MIN_COMPARE_STATIONS：缺少 JSDoc
- compare.js · MAX_COMPARE_STATIONS：缺少 JSDoc
- gate.js · FALLBACK_URL：缺少 JSDoc
- gate.js · parseSafeHttpUrl：缺少 JSDoc
- gate.js · isSafeHttpUrl：缺少 JSDoc
- gate.js · decideJump：缺少 JSDoc
- route.js · parseRoute：缺少 JSDoc
- route.js · routeLabel：缺少 JSDoc
- search.js · SEARCH_FIELD_WEIGHTS：缺少 JSDoc
- search.js · SUGGESTION_MAX_DISTANCE：缺少 JSDoc
- search.js · MAX_SUGGESTIONS：缺少 JSDoc

## 扫描说明

- 仅静态扫描 `public/lib/*.js` 的 `export function` 与 `export const/let/var`，不执行模块代码。
- `参数` 取函数签名中的参数名；对象解构参数会列出属性名，空解构视为无名参数。
- `返回` 取 JSDoc 的 `@returns` 文本；未标注时显示「未标注」，不单独作为失败项。
- 复跑命令：`node scripts/api-contract.mjs`。
