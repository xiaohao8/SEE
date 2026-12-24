# SEE 关系群岛地图验收（替代旧 ORBITAL RING 报告）

旧版轨道视觉已经移除。本报告记录当前关系驱动地图的验收结果。

## 当前实现

- public/lib/map-layout.js 用 public/data/relations.json 的真实 text-similarity 边做确定性力导向布局。
- public/app.js 绘制 SVG 关系边；悬停提示包含算法、score、共同词和两端来源 URL。
- 未连边作品仍作为孤立节点保留；地图显示实际边数、连通分量和孤立站数量。
- 线条只表示算法文本相似观察，不表示作者合作、公开互链或认同。
- orbit-core、orbital-ring 视觉和旧环轨道定位规则已从正式页面移除。

## 当前数据

- 59 个作品节点
- 147 条唯一关系边、177 个定向候选
- 1 个连通分量、0 个无候选边孤立站

## 验证

- npm.cmd test：65 tests，65 pass，0 fail
- node scripts/validate.mjs：59 站契约通过（indexed 59 / connected 0）
- node --check public/app.js：通过
- node --check public/lib/map-layout.js：通过
- tests/map-layout.test.mjs：2/2 通过
- 当前环境没有 Chrome stable 可执行文件，未生成真实浏览器截图；这不被写成视觉实测。

## 恢复

历史轨道视觉副本仍保留在 reports/orbital-baseline/，但恢复前端视觉后应重新运行全量测试和契约校验。当前正式归档见 reports/archive/20261223T151619215Z/。