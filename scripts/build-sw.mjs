import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';

// Next emits hashed filenames only after export. Keep the public template unchanged.
const template = readFileSync('public/sw.js', 'utf8');
const marker = '/* PRECACHE */ null';
if (!template.includes(marker)) throw new Error('Missing service worker template marker');

const files = readdirSync('out', { recursive: true }).map((name) => name.split(sep).join('/'));
const shell = new Set(['index.html', 'manifest.json', 'icon.svg']);
const manifest = JSON.parse(readFileSync('out/manifest.json', 'utf8'));
for (const icon of manifest.icons) {
  // Only include local files, never third-party URLs.
  const path = new URL(icon.src, 'https://sonarus.app');
  if (path.origin === 'https://sonarus.app') shell.add(path.pathname.slice(1));
}

for (const file of files) {
  if (
    file === 'index.txt' ||
    (/^_next\/static\//.test(file) && /\.(?:css|js|woff2?|otf|ttf)$/i.test(file))
  ) {
    shell.add(file);
  }
}

const hash = createHash('sha256').update(template);
const assets = [...shell].sort().map((file) => {
  const contents = readFileSync(join('out', file));
  hash.update(JSON.stringify([file, contents.length])).update(contents);
  return file === 'index.html' ? '/' : '/' + file;
});

const version = hash.digest('hex').slice(0, 16);
writeFileSync('out/sw.js', template.replace(marker, JSON.stringify({ version, assets })));
console.log(`Sonarus offline cache ${version} includes ${assets.length} resources`);
