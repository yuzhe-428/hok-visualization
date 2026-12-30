import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const output = resolve(process.argv[2] ?? '打开峡谷情报.html');
const distribution = resolve(process.argv[3] ?? 'dist');
const index = await readFile(resolve(distribution, 'index.html'), 'utf8');
const entry = index.match(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>\s*<\/script>/u);
const styling = index.match(/<link\b[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+)"[^>]*>/u);
if (!entry || !styling) throw new Error('构建目录缺少网页脚本或样式，请先运行 npm run build');

const jsonFiles = ['meta', 'relations', 'profiles'];
const artwork = 'art/gilded-gaze-geometry.webp';
const [javascript, css, picture, json] = await Promise.all([
  readFile(resolve(distribution, entry[1]), 'utf8'),
  readFile(resolve(distribution, styling[1]), 'utf8'),
  readFile(resolve(distribution, artwork)),
  Promise.all(jsonFiles.map(async (file) => {
    const text = await readFile(resolve(distribution, 'data', file + '.json'), 'utf8');
    return [file, JSON.parse(text)];
  })),
]);

function embedJson(id, value) {
  const text = JSON.stringify(value).replace(/</g, '\\u003c');
  return `<script id="${id}" type="application/json">${text}</script>`;
}

const data = embedJson('hok-embedded-data', Object.fromEntries(json));
const portraitFiles = JSON.parse(await readFile(new URL('../src/hero-portraits.json', import.meta.url), 'utf8'));
const mime = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' };
const heroes = Object.fromEntries(json).meta.heroes.filter(h => h.id === h.baseId);
const portraits = await Promise.all(heroes.map(async hero => {
  const file = portraitFiles[hero.id];
  const type = mime[file?.split('.').pop()];
  if (!type || file.split('.')[0] !== String(hero.id)) throw new Error('头像文件错误：' + hero.name);
  const path = 'art/heroes/' + file;
  const image = await readFile(resolve(distribution, path));
  return [path, 'data:' + type + ';base64,' + image.toString('base64')];
}));
const assets = embedJson('hok-embedded-assets', {
  [artwork]: 'data:image/webp;base64,' + picture.toString('base64'),
  ...Object.fromEntries(portraits)
});
const html = index
  .replace(entry[0], () => `<script type="module">${javascript.replace(/<\/script/gi, '<\\/script')}</script>`)
  .replace(styling[0], () => `<style>${css}</style>`)
  .replace('</body>', () => `    ${data}\n    ${assets}\n  </body>`);

await mkdir(dirname(output), { recursive: true });
await writeFile(output, html, 'utf8');
console.log(output);
