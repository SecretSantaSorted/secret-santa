import { test as base, expect } from '@playwright/test';
import { once } from 'node:events';
import { readFile, realpath } from 'node:fs/promises';
import { createServer } from 'node:http';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createLocalServer } from '../apps/api/src/local.ts';
import { releaseHeaders } from '../infra/lib/release.mjs';

const out = fileURLToPath(new URL('../apps/web/out', import.meta.url));
const contentTypes = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'application/javascript',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
  '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json', '.txt': 'text/plain',
};

async function app() {
  const landing = await readFile(join(out, 'index.html'), 'utf8').catch(() => '');
  const release = process.env.SANTA_QA_RELEASE === '1';
  if (!landing || landing.includes('/exchange/?demo=1') === release) {
    throw new Error('Use the matching export first: npm run ' + (release ? 'build' : 'build:demo'));
  }
  const root = await realpath(out);
  const policies = {};
  if (release) {
    // Use the project's real generated script hashes, not unsafe-inline. The
    // simulated cloud destinations are placeholders; network traffic is blocked.
    const template = await readFile(new URL('../customHttp.yml', import.meta.url), 'utf8');
    const headers = releaseHeaders(template, root, {
      NEXT_PUBLIC_API_URL: 'https://api.example.invalid',
      NEXT_PUBLIC_COGNITO_DOMAIN: 'https://login.example.invalid',
    });
    const csp = headers.match(/key: 'Content-Security-Policy'\s+value: "([^"]+)"/)?.[1];
    if (!csp) throw new Error('Check the release Content-Security-Policy template');
    policies['Content-Security-Policy'] = csp;
  }
  const api = release ? null : createLocalServer(); // fresh store, never listens outside this fixture
  const server = createServer(async (req, res) => {
    if (req.url.startsWith('/api/')) {
      if (api) api.emit('request', req, res);
      else res.writeHead(503).end();
      return;
    }
    try {
      const path = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname);
      const file = await realpath(join(root, path, path.endsWith('/') ? 'index.html' : ''));
      if (!file.startsWith(root + sep)) throw new Error('Not a static asset');
      const data = await readFile(file);
      res.writeHead(200, {
        ...policies,
        'Content-Type': contentTypes[extname(file)] ?? 'application/octet-stream',
        'Cache-Control': 'no-store',
      });
      res.end(data);
    } catch {
      res.writeHead(404).end();
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  return server;
}

export const test = base.extend({
  site: async ({ context }, use) => {
    const server = await app();
    const origin = 'http://127.0.0.1:' + server.address().port;
    const failures = [];
    try {
      context.on('weberror', error => failures.push(error.error().name));
      context.on('response', response => {
        const path = new URL(response.url()).pathname;
        if (response.status() >= 500 || (response.status() >= 400 && !path.startsWith('/api/'))) {
          failures.push(response.status() + ' ' + path);
        }
      });
      await context.route('**/*', route => {
        if (new URL(route.request().url()).origin === origin) return route.continue();
        failures.push('Unexpected external request');
        return route.abort('blockedbyclient');
      });
      await use(origin);
      expect(failures).toEqual([]);
    } finally {
      server.closeAllConnections();
      await new Promise(resolve => server.close(resolve));
    }
  },
});

export async function fit(page) {
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, 'the whole page should not scroll sideways').toBeLessThanOrEqual(1);
}

// Opt-in captures target only the public landing page or an unopened demo.
export async function capture(page, info, label) {
  if (process.env.SANTA_QA_SCREENSHOTS !== '1') return;
  await page.screenshot({ path: info.outputPath(label + '.png'), animations: 'disabled' });
}

export { expect };
