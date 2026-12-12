// @vitest-environment node
import { runInNewContext } from 'node:vm';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('node:fs', () => ({
  readFileSync: vi.fn(),
  readdirSync: vi.fn(),
  writeFileSync: vi.fn(),
}));

const assets = [
  'index.html',
  'index.txt',
  'icon.svg',
  'icon-192.png',
  'icon-512.png',
  'manifest.json',
  '_next/static/chunks/lazy.js',
  '_next/static/css/main.css',
  '_next/static/media/italic.woff2',
];
const origin = 'https://sonarus.app';

beforeEach(async () => {
  const fs = await vi.importActual('node:fs');
  readdirSync.mockReturnValue([...assets, 'sw.js', 'test.html', 'demo.json']);
  readFileSync.mockImplementation((path) => {
    if (path === 'public/sw.js') return fs.readFileSync(path, 'utf8');
    if (path === 'out/manifest.json') return fs.readFileSync('public/manifest.json', 'utf8');
    return path;
  });
});

async function build() {
  vi.resetModules();
  await import('./build-sw.mjs');
  expect(writeFileSync).toHaveBeenLastCalledWith('out/sw.js', expect.any(String));
  return writeFileSync.mock.lastCall[1];
}

it('versions the offline cache by content and includes fonts and lazy chunks', async () => {
  const source = await build();
  expect(await build()).toEqual(source);
  const original = readFileSync.getMockImplementation();
  readFileSync.mockImplementation((path) =>
    path.endsWith('italic.woff2') ? 'changed' : original(path),
  );
  expect(await build()).not.toEqual(source);
});

it('installs only the app shell, preserves other caches and serves offline navigations', async () => {
  const listeners = {};
  const self = {
    location: { origin },
    addEventListener: (name, fn) => {
      listeners[name] = fn;
    },
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn() },
  };
  const cached = new Map();
  const cache = {
    addAll: async (requests) => {
      for (const { url } of requests) cached.set(new URL(url).pathname, url);
    },
    match: (path) => cached.get(path),
  };
  const caches = {
    open: vi.fn(async () => cache),
    keys: async () => [
      'other-site',
      'harmonic-intake-v1',
      'sonarus-shell-old',
      caches.open.mock.lastCall[0],
    ],
    delete: vi.fn(),
  };
  const fetch = vi.fn().mockRejectedValue(new Error('offline'));
  runInNewContext(await build(), { self, caches, fetch, Request, URL });
  const wait = (name) => new Promise((resolve) => listeners[name]({ waitUntil: resolve }));
  await wait('install');
  expect([...cached.keys()].sort()).toEqual(
    assets.map((file) => (file === 'index.html' ? '/' : '/' + file)).sort(),
  );
  await wait('activate');
  expect(caches.delete.mock.calls).toEqual([['harmonic-intake-v1'], ['sonarus-shell-old']]);

  const get = (url, mode = 'navigate') => {
    let result;
    listeners.fetch({
      request: { url, mode, method: 'GET' },
      respondWith: (response) => {
        result = response;
      },
    });
    return result;
  };
  expect(await get(origin + '/?campaign=mobile')).toBe(origin + '/');
  const font = origin + '/_next/static/media/italic.woff2';
  expect(await get(font, 'cors')).toBe(font);
  expect(get('https://other.example/icon.svg')).toBeUndefined();
  expect(get(origin + '/unrelated')).toBeUndefined();
  expect(fetch).toHaveBeenCalledOnce();
});
