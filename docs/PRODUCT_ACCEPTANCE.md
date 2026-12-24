# SEE 第三轮产品交互验收清单

验收对象：`public/index.html`、`public/app.js`、`public/styles.css`，基于当前正式快照 `public/data/stations.json`。

## 走查结论

| 场景 | 证据 | 结果 |
| --- | --- | --- |
| 首次打开首页 | 首屏显示 59 个公开作品、2 页扫描、0 条双向航线；`SEE / ARCHIPELAGO` 真实群岛标题 | 通过 |
| 真实作品发现 | 群岛节点显示站序和标题；“最近被发现的作品”显示标题、摘要、发布时间、收录状态、巡检状态 | 通过 |
| 作品观察舱 | 默认展示 0 号示范站；摘要为空时显示“原帖未提供摘要”；创作者身份单独显示“未说明” | 通过 |
| profile 媒体 | 详情区域从 `public/data/profiles/topic-*.json` 读取原帖 URL；最多显示 6 张安全 HTTP(S) 图片缩略图、3 个视频链接和 5 个体验链接；排除 emoji/头像小图 | 通过（当前已部署 10 份 profile JSON） |
| 媒体外链门禁 | 图片/视频/体验入口只使用 profile JSON URL；拒绝非 HTTP(S) 和带账号密码 URL；这些外部目标标记为“未由 SEE 独立巡检”，不会借用论坛原帖可达性结果 | 通过 |
| 原始证据 | 原帖按钮保留；体验入口缺失时按钮禁用并显示“暂无公开体验入口” | 通过 |
| 作品对照 | 选择上限 3 站；少于 2 站不生成结论；生成并排表格、相同点、差异点、未说明项 | 通过 |
| 对照链接 | 原帖/体验入口带目标 `topicId`，使用目标站自身的巡检状态裁决跳转 | 通过 |
| 对照票根 | 支持 JSON 导出和浏览器打印布局；导出包含快照时间和免责声明 | 通过 |
| 个人护照 | 访问站点后写入 localStorage；显示 1/3/5 站印章；可重置 | 通过 |
| 变化报告 | 首页显示新增、字段变化、状态变化；报告只描述可观察字段 | 通过 |
| `file://` 演示 | `stations-inline.js`、`diff-inline.js` 在 `fetch` 失败时提供正式快照回退；profile JSON 通过 `fetch` 读取，`file://` 下通常受浏览器限制，详情退化为轻量索引并显示媒体不可用说明 | 索引通过，媒体详情部分受限 |
| 断网外链提示 | 离线快照提示恢复网络后打开原帖和体验入口 | 通过 |
| 路线 JSON | 可按当前专列/浏览模式导出最多 3 站，包含快照时间、topicId、站点来源 URL、已加载且两端都在路线中的关系记录及免责声明 | 通过；关系证据随 `relations.json` 部署情况而定 |
| 创作者请求 | 可下载更正/更新/移除 JSON；请求字段写明本地生成和未提交，快照公开记录文件为空 | 部分通过；真实接收地址未配置，不能在页面内提交 |

## 三个角色质疑

### 创作者：为什么我的作品会出现在这里？

页面契约写明：作品来自公开赛区帖子；“公开收录”不等于作者授权、推荐或背书；作者可下载更正、更新或移除请求 JSON。当前公开接收地址未配置，下载不代表已提交或受理。`connected` 只描述双向公开链接证据，不代表合作关系。

### 评委：如何确认信息和关系没有造假？

每站保留原帖 URL、快照时间、最近巡检时间和可达性结果。双向航线只有在严格规则下才会晋升：原帖有 SEE 正式地址，证据页包含徽章、原帖链接和 SEE 回链。当前正式快照 `indexed=59`、`connected=0`，没有把未核验关系伪装成已连接。

### 维护停止后，档案还有什么价值？

静态发布包包含 `stations.json`、`diff.json`、离线内嵌快照和原始来源 URL。用户导出的比较 JSON 与路线 JSON 带快照版本、topicId、来源地址和免责声明。站点停止维护后，历史快照与可复核链接仍可作为一次有时间边界的公开作品档案。

## 当前验证记录

- 当前环境可运行 `npm test`：69 项通过、0 项失败。
- 本轮已通过 `node --check public/app.js`，并检查了 profile 文件、HTML 资源引用和页面媒体选择器。
- 当前会话没有提供可用的 Chrome/Edge/Firefox 浏览器命令，因此真实浏览器点击和打印预览仍未实际执行；不把静态检查写成浏览器验收。
- 当前只生成并部署了 10 份完整 profile JSON，另外 49 个轻量索引有 `profilePath`，但其 profile JSON 尚未部署；这 49 个站点显示详情不可用，不能把“有 profilePath”当成“详情已经存在”。
- 已删除空的 `profiles-inline.js` 临时产物。离线 `file://` 下，索引快照可用；profile 详情请求仍受本地文件 fetch 限制。
- `connected=0` 是当前配置事实：`config/site.json.siteUrl` 为空且 `data/connected.json.entries` 为空；部署前需回填正式 `siteUrl` 后再执行严格巡检。

## 第 3 步代码级验收：数据可信度（2026-12-24）

验收对象：`scripts/patrol.mjs`、`scripts/collect.mjs`、`scripts/refresh.mjs`、`scripts/validate.mjs`、`scripts/lib/snapshot.mjs`、`scripts/lib/diff.mjs`。

| 验收项 | 结论 | 依据 |
| --- | --- | --- |
| `patrol.mjs` 状态机 | 通过 | 站点可达/超时/不可达/重定向异常均映射到明确 `check.state`，超时、限流与解析失败可重试，重试耗尽后写入解释性诊断 |
| `connected` 证据晋升 | 通过 | 严格模式要求原帖含 SEE 正式地址、证据页含徽章可见文本、原帖地址与 SEE 回链；缺少 `siteUrl` 时只写 `connectionPending`，不伪造 `connected` |
| `refresh.mjs` 失败不覆盖 | 通过（并修复） | 采集降级时拒绝发布并保留上一次有效 `stations.json` 与 `diff.json`；原子写入失败时按序回滚 |
| `collect.mjs` 降级写入 | 通过（修复） | 已有有效快照时，降级采集不再覆盖 `stations.json`；仅在无历史时写入带 `degraded=true` 的降级记录 |
| 部分巡检失败 | 通过（修复） | 单站巡检失败写入站级 `patrolFailure` 与顶层 `diagnostics.patrolFailures`，`diff.json` 记录 `patrolFailure` 与 `check.state` 变化，不再静默覆盖 |
| `validate.mjs` CLI | 通过（修复） | CLI 从 `config/site.json` 读取 `siteUrl` 并进入严格模式，空 `siteUrl` 时拒绝 `connected`；`patrolFailure` 纳入契约字段校验 |
| 离线测试 | 通过 | `npm test` 69 项通过、0 项失败，新增巡检失败、降级保留、部分失败发布与 `patrolFailure` 差异回归用例 |

新增数据字段：站点级 `patrolFailure`（`state`/`httpStatus`/`reason`，仅失败时非空）与快照级 `diagnostics.patrolFailures`；`patrol-history.json` 每次巡检新增 `patrolFailures` 计数。
