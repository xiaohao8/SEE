# SEE 首屏性能测量

- 测量时间：2026-12-23T18:42:04.266Z
- 页面：http://127.0.0.1:8140/index.html
- 环境：Windows 11 · Microsoft Edge headless · 视口 1440×900 · settle 2000ms
- 命令：node scripts/perf-budget.mjs

## 指标结果

| 指标 | 实测 | 阈值 | 判定 |
| --- | ---: | ---: | --- |
| LCP | 468ms | < 2500ms | 通过 |
| CLS | 0.0004 | < 0.1 | 通过 |
| 资源数 | 15 | < 30 | 通过 |
| 首屏 JS 时长 | 4ms | < 1200ms | 通过 |
| DOMContentLoaded | 385ms | 采集项 | — |

**结论：通过**

## 采集说明

- LCP / CLS 采用导航前注入的 PerformanceObserver（buffered）采集；
- DOMContentLoaded 取自 Navigation Timing 的 `domContentLoadedEventEnd`；
- 首屏 JS 时长取自 CDP `Performance.getMetrics` 的 `ScriptDuration`（秒）× 1000；
- 资源数为 `performance.getEntriesByType("resource")` 条目数。

## 原始数据

```json
{
  "metrics": {
    "lcp": 468,
    "cls": 0.0003623895984043627,
    "domContentLoaded": 385.3999999985099,
    "resourceCount": 15,
    "resources": [
      "http://127.0.0.1:8140/styles.css?v=22",
      "http://127.0.0.1:8140/data/stations-inline.js",
      "http://127.0.0.1:8140/data/stations-bootstrap.js",
      "http://127.0.0.1:8140/app.js?v=13",
      "http://127.0.0.1:8140/data/diff-inline.js",
      "http://127.0.0.1:8140/lib/gate.js",
      "http://127.0.0.1:8140/lib/map-layout.js",
      "http://127.0.0.1:8140/lib/route.js",
      "http://127.0.0.1:8140/data/stations.json",
      "http://127.0.0.1:8140/data/diff.json",
      "http://127.0.0.1:8140/data/preview.json",
      "http://127.0.0.1:8140/data/relations.json",
      "http://127.0.0.1:8140/data/corrections.json",
      "http://127.0.0.1:8140/data/patrol-history.json",
      "http://127.0.0.1:8140/data/profiles/topic-616505.json"
    ],
    "jsDuration": 3.634,
    "metrics": {
      "ScriptDuration": 0.003634,
      "LayoutDuration": 0.207634,
      "TaskDuration": 0.281087
    }
  },
  "checks": [
    {
      "key": "lcp",
      "label": "LCP",
      "value": 468,
      "threshold": "< 2500ms",
      "pass": true
    },
    {
      "key": "cls",
      "label": "CLS",
      "value": 0.0003623895984043627,
      "threshold": "< 0.1",
      "pass": true
    },
    {
      "key": "resources",
      "label": "资源数",
      "value": 15,
      "threshold": "< 30",
      "pass": true
    },
    {
      "key": "js",
      "label": "首屏 JS 时长",
      "value": 3.634,
      "threshold": "< 1200ms",
      "pass": true
    }
  ]
}
```
