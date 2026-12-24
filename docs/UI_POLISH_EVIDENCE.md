# SEE 前端视觉改造（UI Polish）· 执行证据

- 生成时间：2026-12-24 01:40（GMT+8）
- 任务依据：`.codeartsdoer/specs/see_ui_polish/spec.md`（501 行 EARS 视觉需求规格）、`design.md`（516 行实现方案）、`tasks.md`（11 主任务 / 53 子任务）
- 改动文件：`public/styles.css`（**全量重建**）、`public/index.html`（theme-color / 资源版本号）、`public/app.js`（`ENHANCE_CSS` 双样式源删除、地图色板与标签密度、环形图令牌色）
- 未改动：数据文件（`public/data/*`）、`public/lib/*`、`scripts/*`、`config/*`
- 被测指纹（SHA-256 前 16 位）：`styles.css` `0de7b2adc365729d`（1830 行）、`index.html` `c0ad1b5547e275e0`（173 行）、`app.js` `93d19642cad47acb`（1575 行）
- 测试环境：Windows 11、Node v26.7.0、Microsoft Edge 159.0.4402.72（headless + CDP）、`python -m http.server 8124 --bind 127.0.0.1 --directory public`

## 0. 结论先行

| 项目 | 结果 |
| --- | --- |
| 单一令牌源 | **通过**：`styles.css` 仅 1 个 `:root`（原文件 2 套 `:root`、3 代 body、5 代 hero） |
| 双样式源消除 | **通过**：`ENHANCE_CSS` / `injectEnhanceStyle` 在 `app.js` 与全仓均为 **0 残留** |
| 字体授权 | **通过**：`Microsoft YaHei` / `Segoe UI` / `MiSans` 全仓 **0 命中**；`@import url('https...` **0 命中** |
| 无限动画 | **通过**：`seeSunPulse` / `infinite` **0 命中**；`prefers-reduced-motion` 实测 transition/animation 均降为 `1e-05s` |
| 自动化测试 | **通过**：`npm test` 69 / 69；`npm run validate` 契约校验通过（59 站，indexed 59 / connected 0，降级 否） |
| 浏览器运行 | **通过**：0 个 pageerror、0 个 console error、0 个英文异常 toast |
| 功能回归 | **通过**：节点点击切换、轨道/关系视图切换、搜索（1/59）、标题排序、勾选生成对照、车票翻面、对照与纠错 JSON 下载全部正常 |
| 数据口径 | **通过**：59 站 / connected 0 / 候选边 147（定向 177）/ 变化报告 1-0-1-0 / 对比时间真实，改造前后一致 |
| 诚实文案 | **通过**：收录≠授权、相似边≠合作、算法观察未人工核验、下载≠已提交、connected 0≠不存在 均在页面可见 |

## 1. 改动明细

| 文件 | 改动 |
| --- | --- |
| `public/styles.css` | 由 1909 行「五代视觉叠加（纸质→深绿→深蓝→MAP V2/V3→AESTHETIC V1/V1.1）」全量重建为 1830 行「单一令牌 + 单套区块样式」；新增 17 类派生色令牌；删除全部历史重复选择器、`!important` 补丁、`seeSunPulse` 无限脉冲 |
| `public/index.html` | `theme-color` 改为 `#0A0E14`；`styles.css?v=22`、`app.js?v=13` 刷新缓存；其余结构/文案/数据挂载点未动 |
| `public/app.js` | 删除 `ENHANCE_CSS` 常量（原 67 行）与 `injectEnhanceStyle()` 注入逻辑及 boot 调用（单一视觉来源）；地图色板收敛为暖金/中性蓝两色系；节点最大点径 26→19px、标签候选 40→26（桌面）/14→12（紧凑），缓解关系图拥挤；环形图改用 `var(--accent)` / `var(--surface-2)` |

### 设计令牌（:root 实测）

| 令牌 | 值 | 用途 |
| --- | --- | --- |
| `--color-bg` | `#0a0e14` | 全站深空底色 |
| `--surface-1/2/3` | `rgba(255,255,255,.04/.07/.10)` | 三级半透明表面 |
| `--text-1/2/3` | `#f5f5f7` / `rgba(245,245,247,.62)` / `rgba(245,245,247,.38)` | 主/次/三级文本 |
| `--accent` / `--accent-strong` | `#e8c07a` / `#f2c27d` | 单一暖金主强调 |
| `--sem-ok/warn/danger` | `#30d158` / `#ff9f0a` / `#ff453a` | 语义色（仅状态） |
| `--neutral-blue` | `#6e8bb0` | 算法候选/关系连线 |
| `--radius-xs…xl/pill` | 8 / 12 / 16 / 22 / 28 / 999px | 成套大圆角 |
| `--space-1…8` | 4 / 8 / 12 / 16 / 24 / 32 / 48 / 64 | 8pt 间距栅格 |
| `--fs-11…56` | 11 / 12 / 13 / 15 / 17 / 20 / 24 / 32 / 40 / 56 | 字号标度 |
| `--dur-fast/base/slow/enter`、`--ease-out` | 180/300/400/480ms、`cubic-bezier(.22,1,.36,1)` | Apple 式 ease-out 动效 |
| `--glass-blur` / `--glass-saturate` | `24px` / `160%` | 毛玻璃材质 |
| `--font-sans` | `"Noto Sans SC","Source Han Sans SC","PingFang SC","Hiragino Sans GB","Helvetica Neue",Arial,sans-serif` | 免费开源/系统字栈（无受限字体） |
| `--font-mono` | `ui-monospace,"Cascadia Code","Cascadia Mono","SF Mono",Menlo,Consolas,monospace` | 等宽数字（tabular-nums） |

浏览器 computed 实测：`.hero-archipelago` `border-radius: 28px`、`backdrop-filter: blur(24px) saturate(1.6)`；`h1` 56px / 字重 650。

## 2. 静态扫描（S7 令牌扫描）

```text
grep "Microsoft YaHei|Segoe UI|MiSans" public/index.html public/styles.css public/app.js  → 0
grep "@import url('https" public/styles.css                                                → 0
grep "infinite|seeSunPulse" public/styles.css public/app.js                                → 0
grep "ENHANCE_CSS|injectEnhanceStyle" public/app.js public/styles.css                      → 0
grep -c "^:root {" public/styles.css                                                       → 1
```

硬编码色值：主体区（tokens 之后）`#hex` 从 **71 处降至 25 处**；其中打印样式 4 处（`#ccc/#222/#f5f5f5/#eee`），其余 21 处为一次性票纸/按钮渐变（`#fdf6e7/#f3e6cc` 等）与页面渐变端点（`#0b1018/#090d13` 等）。重复色与全部语义/品牌/正文色均已令牌化。

## 3. 功能回归（CDP 实测）

| 用例 | 结果 |
| --- | --- |
| 轨道节点渲染 | `#line-map .mini-station` = **59** |
| 点击节点切换作品 | `#ticket-title` 变化 = true；`current` 节点 topicId = 617103 |
| 关系视图 | 147 条 `.relation-link` / 59 节点；说明栏「文本相似候选（算法观察，全部未人工核验）· 相似边 ≠ 合作、≠ 互相引用 · 147 条边 · 1 个连通分量 · 0 站无候选边」 |
| 搜索 | 输入「安家」→「符合筛选 1 / 59 站」，列表 1 项 |
| 排序 | 标题排序首项与站序首项不同（排序生效） |
| 勾选对照 | 生成 `.compare-table`；共同字段行 = 3（收录状态 / 可达性巡检 / 原始证据）——当前实现「只列出所有站都有值的字段」，所选两站共同字段为 3 行，非缺陷 |
| 车票翻面 | `.flipped` 切换 true → false 正常 |
| 对照 JSON 下载 | `see-compare-616505-617107.json` 真实落盘 |
| 纠错 JSON 下载 | `see-correction-617103-update.json` 真实落盘；下拉 59 选项 |
| 筛选控件 | 4 个 `select[data-compare-filter]` + `#compare-sort` 存在 |
| 减少动效 | `prefers-reduced-motion: reduce` 下 `transition-duration` / `animation-duration` = `1e-05s` |

## 4. 数据口径与诚实文案（与 B 线一致）

- 状态行：`59 站公开快照 · connected 0（尚未核验）`；`hero-total 59`、`hero-pages 59 / 59`、`hero-connected 0`。
- 变化报告：`1 新增 / 0 字段变化 / 1 移除 / 0 状态变化`；关系 `新增 10 · 变化 25 · 移除 11`；数据口径卡 `+1 · 0 · -1`；58 条 `profilePath` 仅内部路径迁移不计公开变化。
- 候选边：147 去重 / 177 定向；人工核验 0。
- 页面文案实测包含：`收录 ≠ 作者授权`、`相似边 ≠ 合作`、`算法观察` + `未人工核验`、`下载不代表已提交`（或等价「下载 ≠ 已提交」）、`0 不等于不存在`。

## 5. 截图证据（`.screenshots/ui-polish/after/`）

- `01-home-hero.png`（1440×900 首屏）
- `02-orbit-map.png`（轨道地图，59 节点 / 暖金+中性蓝两色系）
- `03-relation-map.png`（关系视图，147 条低对比连线）
- `04-discovery.png`（发现流 8 卡）
- `05-ticket.png`（车票 + 侧栏）
- `06-compare.png`（搜索/筛选/排序控件 + 等高对照卡）
- `07-diff.png`（变化报告）
- `08-health.png`（数据看板 / 5 KPI / 条形图 / 细环）
- `09-correction.png`（纠错表单）
- `10-fullpage.png`（整页长截图）
- `11-mobile-hero.png`（375×812 首屏，标题无裁切）
- `12-mobile-map.png`（375×812 轨道地图，59 节点、无横向溢出：`scrollWidth=375`）
- `acceptance.json` / `metrics.json`（功能与布局实测原始数据）
- `downloads/`（对照与纠错 JSON 实体）

## 6. 视觉评审记录（诚实标注）

- 第三方视觉模型对改造后截图评分：首屏 4/5、轨道地图 4.5/5、车票 5/5、纠错 4.5/5、移动端 5/5、整页 5/5。
- 关系视图 3.5/5：**节点仍有重叠**——力导向布局与碰撞消解在 `public/lib/map-layout.js`，按本轮范围不改；已通过点径 26→19px、标签 40→26 缓解，未彻底消除。

## 7. 边界与未达项

1. **关系图节点重叠**：布局算法在 `lib/map-layout.js`（本轮范围外），仅做视觉参数缓解；如后续允许改 lib，可做力导向排斥与标签避让。
2. **字体自托管**：`public/fonts/` 当前不存在 woff2 文件，采用系统字栈回退（Noto Sans SC → Source Han Sans SC → PingFang SC → Hiragino Sans GB）；无受限字体、无远程字体依赖，但不同设备字形可能有差异。
3. **硬编码色值**：主体区仍有 25 处一次性渐变/打印色；重复色与语义色已全部令牌化（71→25）。
4. **移动端**：375×812 为 CDP 设备模拟，未在真实手机/iOS Safari 实测。
5. **本轮未改动**：数据文件、`public/lib/*`、`scripts/*`、`config/*`；B 线数据口径与 A 线静态兜底修复均保持。