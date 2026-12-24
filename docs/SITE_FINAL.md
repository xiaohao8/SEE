# SEE 站点元数据修复证据

## 任务范围

依据 `docs/tasks/fix-site.md`，本次源码修改只涉及：

- `config/site.json`
- `public/index.html`

使用的现有公开链接：

`https://37ric3wm347dgeuvcxc.traesite.cn/`

## 已完成修改

### `config/site.json`

```json
"siteUrl": "https://37ric3wm347dgeuvcxc.traesite.cn/"
```

### `public/index.html`

已写入绝对地址：

```html
<link rel="canonical" href="https://37ric3wm347dgeuvcxc.traesite.cn/">
<meta property="og:url" content="https://37ric3wm347dgeuvcxc.traesite.cn/">
<meta property="og:image" content="https://37ric3wm347dgeuvcxc.traesite.cn/assets/og-cover.png">
```

## 验收结果

| 检查项 | 结果 | 证据 |
| --- | --- | --- |
| `node scripts/check-versions.mjs` | 通过 | `styles.css` 与 `app.js` 的 `?v=` 版本号均与内容 SHA-1 前 8 位一致 |
| 本地 `siteUrl` | 通过 | `config/site.json` 为上述 HTTPS 地址 |
| 本地 `canonical` | 通过 | `public/index.html` 指向上述 HTTPS 地址 |
| 本地 `og:url` | 通过 | `public/index.html` 指向上述 HTTPS 地址 |
| 本地 `og:image` | 通过 | 使用绝对地址 `/assets/og-cover.png` |
| 公开首页可达 | 通过 | `GET https://37ric3wm347dgeuvcxc.traesite.cn/` 返回 HTTP 200，标题为 `SEE · ARCHIPELAGO` |
| 公开分享图可达 | 通过 | `GET https://37ric3wm347dgeuvcxc.traesite.cn/assets/og-cover.png` 返回 HTTP 200，`Content-Type: image/png` |

## 发布状态说明

本次没有执行部署或上传操作。公开地址当前可访问，但线上返回的 HTML 仍是发布前版本：线上检查到 `og:image` 仍为相对路径，未返回 `canonical` 和 `og:url`。本地源码已经修复，重新发布当前 `public/` 后，线上头部才会同步为本报告中的绝对地址。

## 复核命令

```powershell
node scripts/check-versions.mjs

$config = Get-Content -Raw -Encoding UTF8 config/site.json | ConvertFrom-Json
$html = Get-Content -Raw -Encoding UTF8 public/index.html
[pscustomobject]@{
  siteUrl = $config.siteUrl
  canonical = [regex]::Match($html, '<link rel="canonical" href="([^"]+)"').Groups[1].Value
  ogUrl = [regex]::Match($html, '<meta property="og:url" content="([^"]+)"').Groups[1].Value
  ogImage = [regex]::Match($html, '<meta property="og:image" content="([^"]+)"').Groups[1].Value
} | Format-List

Invoke-WebRequest -UseBasicParsing -Uri 'https://37ric3wm347dgeuvcxc.traesite.cn/' -TimeoutSec 30
Invoke-WebRequest -UseBasicParsing -Uri 'https://37ric3wm347dgeuvcxc.traesite.cn/assets/og-cover.png' -TimeoutSec 30
```
