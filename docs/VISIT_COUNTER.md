# SEE「被看见」小计数接口与群岛灯火说明

> 目标：让加入 SEE 的作品站长看到实实在在的好处（作品被打开了多少次、有多少人真的点去了原帖或体验页），同时不丢掉「关心小作品」的情怀。

## 1. 视觉与情怀设计：「灯火而非排名」

1. **不放大、不遮挡、不改赛道主色**：被看见只在星点外添一圈暖金色光晕（`.mini-station::before`），星点大小 `--dot-size`、坐标和赛道颜色完全不变；暖光强度按对数曲线饱和（`log1p(view) / log1p(20)`，封顶为 1），热门作品的灯只会更温润，不会无限膨胀。
2. **涟漪只播一遍，不持续闪烁**：光晕分级为 `visit-warm-0`～`visit-warm-4` 五档；只有**刚刚发生一次被看见 / 被盲盒抽中**时，外圈会播一次 2.2 秒的扩散淡出涟漪（仅 `transform` + `opacity`），2.6 秒后自动恢复安静。闪烁表达的是「刚刚有人来过」，不是「这个岛高人一等」。开启 `prefers-reduced-motion` 时动画自动关闭。
3. **0 次的作品不被冷落**：没被点过的岛保持原有亮度和清晰度（光晕层透明，不会把它调暗）；盲盒已写明「不看人气，每件作品被抽中的机会完全一样」，抽中某件作品时会在下方群岛地图上点亮它的暖光与涟漪（可勾选「在群岛上显示『被看见』暖光」开关关闭光晕显示）。
4. **开盲盒位置**：`#blindbox-panel` 已移到「公开作品群岛」地图面板**正上方**（DOM 顺序与视觉顺序一致，紧挨着地图，不再被收到底部）。

## 2. 计数口径（两类数字分开记）

| 指标 | 含义 | 触发位置 |
|---|---|---|
| `view`（被看见） | 作品在 SEE 内被打开 / 展示的次数 | ① 打开作品详情抽屉；② 盲盒摇盒揭晓卡片 |
| `outbound`（送出跳转） | 访客从 SEE 真正点击送去站长页面的次数（**站长最在意的引流收益**） | ① 抽屉「打开公开体验」`#ride-button`；② 抽屉「打开原帖」`#ticket-source-button`；③ 抽屉内原帖地址与媒体/体验链接；④ 盲盒「打开原帖 ↗」链接 |

- 防手滑：前端同一 `kind + topicId` **4 秒内**重复触发只记 1 次。
- 隐私与诚实标注：
  - 未配置共享接口时，计数只写入本机浏览器 `localStorage`（键名 `see-visit-counter-v1`），界面角标明确显示 **「本机计数」**，绝不冒充全站流量。
  - 配置共享接口后，若接口掉线或返回异常，自动回退本机计数并显示「接口暂离线 · 暂记本机」，全程静默降级、不向 `console.error` 写错误、不影响用户浏览。

## 3. 小计数接口服务（零依赖 Node）

源码：`scripts/visit-counter-server.mjs`（纯计算核心在 `public/lib/visit-counter.js`，页面与服务器共用）。

### 3.1 启动

```bash
# 本机开发（默认 127.0.0.1:8787，数据写入 .cache/visit-counts.json，已加入 .gitignore）
npm run counter

# 自定义端口、监听地址、落盘路径与防刷窗口
node scripts/visit-counter-server.mjs --port 8787 --host 0.0.0.0 --data .cache/visit-counts.json --dedupe-seconds 60
```

- 落盘方式：临时文件 + `rename` 原子替换，重启后计数不丢。
- 服务端防刷：同一客户端 IP + `kind` + `topicId` 在默认 **60 秒**窗口内重复 POST 返回 `counted: false, deduped: true`，不重复加数。
- CORS 默认 `Access-Control-Allow-Origin: *`，支持 `OPTIONS` 预检，纯静态站可跨域直接调用。

### 3.2 接口清单

| 方法 | 路径 | 说明 | 成功响应示例 |
|---|---|---|---|
| `GET` | `/api/visits/health` | 健康检查 | `{"ok":true,"service":"see-visit-counter","mode":"shared","trackedStations":2}` |
| `GET` | `/api/visits` | 全量计数与汇总（供页面初始化拉取） | `{"ok":true,"mode":"shared","updatedAt":"…","stations":{"617499":{"view":3,"outbound":1,…}},"summary":{…}}` |
| `GET` | `/api/visits?topicId=617499` | 单件作品计数与站长收益文案 | `{"ok":true,"mode":"shared","topicId":617499,"view":3,"outbound":1,"benefit":{"headline":"被看见 3 次 · 送出跳转 1 次",…}}` |
| `POST` | `/api/visits` | 记一次数，JSON 体 `{"topicId":617499,"kind":"view"}`（`kind` 仅允许 `view` / `outbound`，默认 `view`） | `{"ok":true,"counted":true,"topicId":617499,"view":3,"outbound":1,"updatedAt":"…","benefit":{…}}` |

错误响应：非法 `topicId`（非 1..1000000000 整数）或非法 `kind` 返回 **400**；请求体超过 16 KB 返回 **413**；未知路径返回 **404**，均为 JSON `{"ok":false,"error":"…"}`。

curl 自测示例：

```bash
curl -X POST http://127.0.0.1:8787/api/visits -H "Content-Type: application/json" -d "{\"topicId\":617499,\"kind\":\"view\"}"
curl "http://127.0.0.1:8787/api/visits?topicId=617499"
```

## 4. 页面接入共享接口的三种方式（按优先级从高到低）

1. URL 参数：`https://37ric3wm347dgeuvcxc.traesite.cn/?visitApi=https://你的计数域名`
2. 全局变量：在 `app.js` 加载前设 `window.SEE_VISIT_API = "https://你的计数域名"`（支持同源相对路径，如 `"/counter"`）。
3. Meta 标签：`public/index.html` 头部已预留 `<meta name="see-visit-api" content="">`，把接口根地址填进 `content` 后重发静态包即可让全站默认走共享计数。

> 部署边界提醒：线上 `https://37ric3wm347dgeuvcxc.traesite.cn/` 目前是**纯静态托管**，没有常驻 Node 进程，所以现在直接打开线上地址显示的是「本机计数」。要让所有访客共享同一套数字，需把 `scripts/visit-counter-server.mjs` 放到任意 Node 托管 / VPS / 云函数环境运行（或把它的请求处理逻辑包一层 Serverless handler），再把接口地址通过上述方式配置到页面。本次未改动线上部署。

## 5. 涉及文件

- 新增：`public/lib/visit-counter.js`（纯函数核心）、`scripts/visit-counter-server.mjs`（HTTP 服务）、`tests/visit-counter.test.mjs`（纯函数、HTTP 服务、防刷去重、落盘重载与盲盒置顶顺序测试）、本文件。
- 修改：`public/index.html`（盲盒面板移至地图上方、`meta[name="see-visit-api"]`、「被看见账单」条与抽屉足迹卡）、`public/app.js`（事件埋点、本机/共享双模式同步、暖光类名挂载）、`public/styles.css`（灯火与卡片样式；另顺手把原有的 `.claim-flash` 两个违反 `island-motion` transform/opacity 规则的 keyframes 改为合规写法）、`tests/lib-parity.test.mjs`（登记新模块导出契约）、`package.json`（`counter` 脚本）、`.gitignore`（`.cache/`）。
