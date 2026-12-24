# SEE 第三轮集成验收记录

生成时间：2026-12-23（本机时区；UTC 快照时间见下）

## 当前真实快照

- 快照：public/data/stations.json，generatedAt=2026-12-23T14:46:43.262Z
- 59 站；indexed=59；connected=0；linkOk=59；linkBad=0；degraded=false
- 原帖 URL/topicId：59/59 对应；发布时间 58/59 有值；公开作者字段 0/59。
- sourceEvidence=59/59，含请求/最终 URL、抓取时间、HTTP 状态和 Response.text() 的 UTF-8 SHA-256。该 hash 不代表原始响应字节，也不存正文。
- relations.json：177 个定向候选、147 条唯一无向 text-similarity 边，147 条都含证据片段。关系只代表算法观察。
- diff：站点变化 diff 为 added=1、changed=58、removed=1；关系 diff 为 added=10、changed=25、removed=11，记录的是 SEE 中算法边/证据变化，不证明现实关系变化。
- 真实 siteUrl 尚未配置；没有 connected 案例。

## 已完成产物

- P0 巡检管线和 sourceEvidence 契约：scripts/patrol.mjs、scripts/validate.mjs。
- P1 逐边关系证据和 relation diff：scripts/lib/relations.mjs、public/data/relations.json。
- P2 路线 JSON 导出、对照/打印、护照和本地纠错请求 JSON：public/index.html、public/app.js、public/lib/route.js、public/data/corrections.json。
- 原帖跳转使用真实巡检状态 station.check。
- file:// fallback 已同步 stations-inline.js、diff-inline.js、stations-bootstrap.js。profilePath 指向 public/data/profiles 的实际路径；旧 profilePath 有向后兼容回退。
- 离线归档：reports/archive/20261223T151619215Z/；包含来源清单、README、许可证状态说明和 SHA256SUMS。31/31 hash 项通过。
- 分析报告：docs/DATA_AUDIT.md、docs/INDEPENDENT_REVIEW.md、docs/PRODUCT_ACCEPTANCE.md。

## 验证记录

- npm.cmd test：exit 0，65 tests pass，0 fail。
- node scripts/validate.mjs：exit 0，59 站契约通过。
- node --check scripts/refresh.mjs：exit 0。
- node --check public/app.js：exit 0。
- node --check public/lib/route.js：exit 0。
- npm run archive 已注册为归档命令；正式归档由 node scripts/archive.mjs 生成。
- Chrome DevTools 工具报告本机没有 Chrome stable 可执行文件，无法执行浏览器点击、打印预览或视觉验收。

## 未完成闭环

- 创作者纠错入口仅生成本地 JSON；没有真实接收 URL/邮箱，文件状态明确为 not-submitted。
- 正式部署和真实 siteUrl 回填未完成，所以 connected=0 是当前正确事实。
- 没有跨主题样本；heterogeneous=0。
- sourceEvidence 不是完整正文归档或字段级核验；归档没有论坛正文。
- 用户护照保存在 localStorage，路线可以通过 JSON 导出，但不会自动形成公共托管记录。

## 恢复方式

初始基线副本和 SHA256 清单保留于 reports/baseline/ 与 reports/baseline-sha256.json。恢复单文件时以 baseline 对应相对路径为准；不要将当前 reports/archive 归档目录当作代码基线。