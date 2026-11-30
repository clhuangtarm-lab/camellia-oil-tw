/**
 * 舊站轉址建置：把 dist/ 的每個 HTML 頁面換成「轉址頁」，輸出到 dist-redirect/。
 * 用途：新網址上線後，把 dist-redirect/ 部署到舊的 GitHub Pages。
 * 每頁含 canonical + meta refresh + JS 轉址，指向新網址的同一路徑。
 *
 * 執行：npm run build && npm run redirect:build
 * 部署舊站：npm run redirect:deploy
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const OUT = path.join(ROOT, 'dist-redirect');
const NEW_SITE = (process.env.SITE_URL || 'https://camellia-oil-tw.pages.dev').replace(/\/+$/, '');

if (!fs.existsSync(DIST)) {
  console.error('找不到 dist/，請先執行 npm run build');
  process.exit(1);
}
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });

function walk(dir, base = '') {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = base ? `${base}/${e.name}` : e.name;
    if (e.isDirectory()) walk(path.join(dir, e.name), rel);
    else if (e.name.endsWith('.html')) writeStub(rel);
  }
}

function writeStub(rel) {
  // 新站（Cloudflare Pages）的最終網址不含 .html
  const target = rel === 'index.html' ? `${NEW_SITE}/` : `${NEW_SITE}/${rel.replace(/\.html$/, '')}`;
  const html = `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8" />
<title>網站已搬家｜好油品味｜國產油茶資訊網</title>
<meta name="viewport" content="width=device-width, initial-scale=1" />
<link rel="canonical" href="${target}" />
<meta http-equiv="refresh" content="0; url=${target}" />
<script>location.replace(${JSON.stringify(target)});</script>
</head>
<body>
<p>本站已搬到新網址：<a href="${target}">${target}</a></p>
</body>
</html>
`;
  const dst = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.writeFileSync(dst, html, 'utf8');
}

walk(DIST);
// 舊站不放 sitemap，避免 Google 把舊網址當成正式頁面。
fs.writeFileSync(path.join(OUT, '.nojekyll'), '', 'utf8');
console.log(`✓ 轉址頁已產生 → dist-redirect/（指向 ${NEW_SITE}）`);
