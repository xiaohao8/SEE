/**
 * 分享 meta 的站点绝对地址处理。
 * siteUrl 为空时保留 index.html 里的相对分享图路径；非空时补绝对 og:image、
 * og:url 与 canonical。所有输出只使用传入的真实 siteUrl，不生成占位域名。
 */

function escapeAttribute(value) {
  return String(value ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

function absoluteAsset(siteUrl) {
  if (!siteUrl) return null;
  try {
    const base = new URL(siteUrl);
    if (base.protocol !== "http:" && base.protocol !== "https:") return null;
    if (!base.pathname.endsWith("/")) base.pathname = `${base.pathname}/`;
    base.hash = "";
    base.search = "";
    return base;
  } catch {
    return null;
  }
}

export function applySiteMeta(html, siteUrl) {
  let output = String(html ?? "");
  const base = absoluteAsset(String(siteUrl ?? "").trim());
  const image = base ? new URL("assets/og-cover.png", base).href : "assets/og-cover.png";
  output = output.replace(
    /<meta\b[^>]*property=["']og:image["'][^>]*>/i,
    `<meta property="og:image" content="${escapeAttribute(image)}">`
  );
  output = output.replace(/<meta\b[^>]*property=["']og:url["'][^>]*>\s*/gi, "");
  output = output.replace(/<link\b[^>]*rel=["']canonical["'][^>]*>\s*/gi, "");
  if (!base) return output;
  const canonical = base.href;
  const extra = `  <link rel="canonical" href="${escapeAttribute(canonical)}">\n` +
    `  <meta property="og:url" content="${escapeAttribute(canonical)}">\n`;
  return output.replace(/<\/head>/i, `${extra}</head>`);
}