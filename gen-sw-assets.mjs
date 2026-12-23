import { readdir, writeFile, stat } from 'node:fs/promises';
import { join, relative } from 'node:path';

/* 生成 eraser1 的预缓存清单：eraser1/sw-assets.json
   - 收录 eraser1 下首屏与备课预设会立即用到的文件（HTML/CSS/JS/数据/字体/贴图）；
   - vendor 大件（MathJax、Three、PDF、face-api、FontAwesome 字体）、钢琴 90 个音色、
     头像照片体积大，交给 Service Worker 的「按需缓存」规则，用到时才落盘；
   - README 与 sourcemap 不参与部署缓存。 */

const ROOT = new URL('.', import.meta.url).pathname;
const BASE = 'eraser1';
const OUT = join(BASE, 'sw-assets.json');

const EXCLUDE_DIRS = [`${BASE}/assets/piano/`, `${BASE}/assets/avatars/`];
const EXCLUDE_FILES = new Set([`${BASE}/README.md`]);
/* vendor 只预缓存 FontAwesome 的样式与 woff2 字体（界面图标离线也要正常），
   其余大件（MathJax / Three / PDF / face-api / jszip）与 ttf 走按需缓存。 */
const VENDOR_ALLOW = [
  `${BASE}/vendor/fa/css/all.min.css`,
  `${BASE}/vendor/fa/webfonts/fa-solid-900.woff2`,
  `${BASE}/vendor/fa/webfonts/fa-regular-400.woff2`,
  `${BASE}/vendor/fa/webfonts/fa-brands-400.woff2`,
];

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    const rel = full.split(join(ROOT)).pop();
    if (entry.isDirectory()) {
      if (EXCLUDE_DIRS.some((prefix) => `${rel}/`.startsWith(prefix))) continue;
      out.push(...await walk(full));
    } else if (entry.isFile()) {
      if (EXCLUDE_FILES.has(rel) || /\.map$/i.test(rel)) continue;
      if (`${rel}`.startsWith(`${BASE}/vendor/`) && !VENDOR_ALLOW.includes(rel)) continue;
      out.push(rel);
    }
  }
  return out;
}

const files = (await walk(BASE)).sort();
let bytes = 0;
for (const file of files) bytes += (await stat(file)).size;

const text = `${JSON.stringify(files, null, 2)}\n`;

if (process.argv.includes('--check')) {
  let current = '';
  try { current = await (await import('node:fs/promises')).readFile(OUT, 'utf8'); } catch {}
  if (current !== text) {
    console.error('eraser1/sw-assets.json 与目录内容不一致：请运行 node gen-sw-assets.mjs');
    process.exit(1);
  }
  console.log(`sw-assets.json 一致：${files.length} 个文件，${(bytes / 1048576).toFixed(2)} MB`);
} else {
  await writeFile(OUT, text);
  console.log(`sw-assets.json: ${files.length} 个文件，${(bytes / 1048576).toFixed(2)} MB`);
  console.log(`  ${relative(ROOT, OUT)}`);
}
