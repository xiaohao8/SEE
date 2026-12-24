# SEE UI 重做证据

## 本轮范围

本轮按 `docs/tasks/ui.md` 执行，并行拆为两个子任务：

- HTML 子任务：只修改 `public/index.html`
- CSS 子任务：只修改 `public/styles.css`

未修改 `public/app.js`、数据文件、构建脚本或测试文件。

工作区在本轮开始前已经存在其他未提交变更；本证据只记录本轮 UI 目标，不将那些变更归入本轮。

## 改了什么

### `public/index.html`

- 首屏明确写出“SEE 是一座诚实的公开作品群岛”。
- 强调公开作品、定期快照、可回原帖复核、不做排行榜、不代表作者背书。
- 首屏保留真实数字口径：59 indexed、59 / 59 linkOk、connected 0。
- 地图区域说明轨道视图和关系视图的事实边界。
- 强化作品观察舱、换乘票根、路线、护照和纠错入口的说明。
- 保留现有 `app.js` 依赖的 id、data 属性、按钮和交互结构。

### `public/styles.css`

- 建立深空蓝黑底色、星点纹理和群岛地图氛围。
- 强化首屏标题层级和数据大数字。
- 统一地图、作品节点、关系边、票根、护照、作品流和数据看板的视觉语言。
- 保留动态内容和现有 class/id 的兼容样式。
- 增加桌面到小屏的响应式规则。

## 数据口径

页面继续使用当前快照真实口径：

- 公开作品：59
- indexed：59
- linkOk：59 / 59
- connected：0

文案保留：

- 收录不等于作者授权、推荐或背书；
- 相似边不等于作者合作；
- connected=0 只表示尚未核验，不表示现实中不存在。

## 测试结果

执行命令：

```text
npm test
```

结果（2026-12-24 10:1x 复验时的真实输出，早前记录的“65 passed / 0 failed”出自一条跑不起来的旧命令，已作废）：

```text
1..224
# tests 224
# suites 0
# pass 224
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 3559.8275
```

未修改业务代码，因此没有新增数据契约测试。

## 截图证据

桌面端页面已打开并验证：

- Hero 文案可见“诚实的公开作品群岛”；
- 59 indexed、59 / 59 linkOk、connected 0 可见；
- 地图区和票根区均已渲染；
- 页面无横向溢出。

截图路径：

- 顶部：`C:\Users\35436\AppData\Local\Temp\trae-native-browser-35436\screenshots\65b1711e10c46ea39de6463c8e7f177494d99ca0468e23ce575f6287b9319098\c09bcaca-b59a-4e1e-b485-26b6810500da-see-landing-desktop-top.jpg`
- 全页：`C:\Users\35436\AppData\Local\Temp\trae-native-browser-35436\screenshots\65b1711e10c46ea39de6463c8e7f177494d99ca0468e23ce575f6287b9319098\330d8599-5a0c-478b-a05a-5b3ef53e1931-see-landing-desktop-full.jpg`
- 地图区：`C:\Users\35436\AppData\Local\Temp\trae-native-browser-35436\screenshots\65b1711e10c46ea39de6463c8e7f177494d99ca0468e23ce575f6287b9319098\d854beca-f1bc-44fa-8dc9-84bac709adc4-see-landing-desktop-map.jpg`
- 票根区：`C:\Users\35436\AppData\Local\Temp\trae-native-browser-35436\screenshots\65b1711e10c46ea39de6463c8e7f177494d99ca0468e23ce575f6287b9319098\604fc482-9045-4f5c-b094-21f30f75f5fe-see-landing-desktop-ticket.jpg`

## 未完成的实测项

当前浏览器接口无法切换真实移动视口或窗口宽度，因此移动端没有被诚实地标记为通过。CSS 已保留 `900px`、`800px` 和 `520px` 响应式规则，但仍需要真实移动设备或可设置 viewport 的浏览器工具复核。
