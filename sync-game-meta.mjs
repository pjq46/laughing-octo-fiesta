import { createHash } from 'node:crypto';
import { readFile, writeFile, readdir } from 'node:fs/promises';

/* 通用多游戏支持：
   - 默认游戏（argv[2] 或 game.html）的清单写到 <名>-version.json（game.html -> game-version.json），
     并同步改写 index.html / 404.html 的 game-repo / game-sha256 / game-size（默认入口用，免额外请求）。
   - 仓库根目录的其它 *.html（index.html / 404.html 是加载器页面，除外）也各生成一份清单：
     例如 game1.html -> game1-version.json，供 index.html?game=game1.html 按文件校验与更新检测。
   - 清单格式统一为 {"file","sha256","size","updated"}。 */

const DEFAULT_GAME = String(process.argv[2] || 'game.html').replace(/^\/+/, '');
const META_FILES = ['index.html', '404.html'];
const LOADER_PAGES = new Set(META_FILES);
const REPO_REF = String(process.env.GAME_REF || 'main').replace(/[^A-Za-z0-9._-]/g, '') || 'main';

function validRelFile(name) {
  return typeof name === 'string'
    && name.length > 0
    && name.length <= 200
    && /^[A-Za-z0-9._\-\/]+$/.test(name)
    && name.split('/').every((part) => part && part !== '.' && part !== '..');
}

if (!validRelFile(DEFAULT_GAME)) throw new Error('game.html 路径不合法');

/* 与 loader.js / update-auth.js 的 manifestName 保持一致。 */
function manifestName(file) {
  return `${file.split('/').pop().replace(/\.html?$/i, '')}-version.json`;
}

/* 收集所有游戏文件：默认游戏 + 根目录下其它 *.html（排除加载器页面）。 */
async function collectGameFiles(defaultFile) {
  const files = [defaultFile];
  let entries = [];
  try {
    entries = await readdir('.', { withFileTypes: true });
  } catch {}
  for (const entry of entries) {
    const name = entry.name;
    if (!entry.isFile() || !/\.html?$/i.test(name)) continue;
    if (LOADER_PAGES.has(name.toLowerCase())) continue;
    if (name === defaultFile) continue;
    if (!validRelFile(name)) continue;
    if (!files.includes(name)) files.push(name);
  }
  return files;
}

async function syncManifest(file) {
  const manifestFile = manifestName(file);
  const bytes = await readFile(file);
  const sha256 = createHash('sha256').update(bytes).digest('hex');
  let previous = {};
  try {
    previous = JSON.parse(await readFile(manifestFile, 'utf8'));
  } catch {}
  if (!previous || previous.file !== file) previous = {};
  const hashChanged = previous.sha256 !== sha256 || previous.size !== bytes.length;
  const updated = hashChanged || !previous.updated
    ? new Date().toISOString().replace(/\.\d{3}Z$/, 'Z')
    : previous.updated;
  const manifest = { file, sha256, size: bytes.length, updated };
  const text = JSON.stringify(manifest) + '\n';
  const before = previous.sha256 ? JSON.stringify(previous) + '\n' : '';
  if (before !== text) await writeFile(manifestFile, text);
  return { file, manifestFile, sha256, size: bytes.length, hashChanged };
}

const gameFiles = await collectGameFiles(DEFAULT_GAME);
const results = [];
for (const file of gameFiles) results.push(await syncManifest(file));
const primary = results[0];

const indexHtml = await readFile('index.html', 'utf8');
const repoMatch = indexHtml.match(/<meta\s+name="game-repo"\s+content="([^"]+)"/);
if (!repoMatch) throw new Error('index.html 缺少 game-repo');
const repo = repoMatch[1].split('@')[0];
if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo)) throw new Error('game-repo 格式不合法');
const repoMeta = `${repo}@${REPO_REF}`;

function setMeta(html, name, value) {
  const re = new RegExp(`(<meta\\s+name=["']${name}["']\\s+content=["'])([^"']*)(["'])`, 'i');
  if (!re.test(html)) throw new Error(`缺少 meta: ${name}`);
  return html.replace(re, (_, prefix, _old, quote) => prefix + value + quote);
}

for (const file of META_FILES) {
  let html = await readFile(file, 'utf8');
  html = setMeta(html, 'game-repo', repoMeta);
  html = setMeta(html, 'game-sha256', primary.sha256);
  html = setMeta(html, 'game-size', String(primary.size));
  await writeFile(file, html);
}

if (process.env.BUMP_SW === '1' && primary.hashChanged) {
  const sw = await readFile('sw.js', 'utf8');
  const match = sw.match(/var VERSION = 'game-loader-sw-v(\d+)';/);
  if (match) {
    const next = `game-loader-sw-v${Number(match[1]) + 1}`;
    await writeFile('sw.js', sw.replace(match[0], `var VERSION = '${next}';`));
    console.log(`sw.js ${match[0]} -> ${next}`);
  }
}

for (const item of results) {
  console.log(`${item.manifestFile}: ${item.sha256} (${item.size} bytes)`);
}
console.log(`index.html / 404.html: ${repoMeta} @ ${primary.sha256}`);