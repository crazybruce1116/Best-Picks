import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('/Users/chao/.npm/_npx/e41f203b7505f1fb/node_modules/playwright');

const extPath = path.resolve('tests/.tmp-ext');
const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'zangke-probe-'));
console.log('launching...');
const context = await chromium.launchPersistentContext(userDataDir, {
  headless: true,
  channel: 'chromium',
  args: [`--disable-extensions-except=${extPath}`, `--load-extension=${extPath}`],
  viewport: { width: 1440, height: 900 }
});
let [sw] = context.serviceWorkers();
if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 15000 });
console.log('sw url', sw.url());
const id = new URL(sw.url()).host;
console.log('ext id', id);
const page = await context.newPage();
await page.goto(`chrome-extension://${id}/options.html`);
await page.waitForTimeout(800);
console.log('options title:', await page.title());
console.log('options h1:', await page.locator('.panel.is-active h1').innerText().catch(e => 'ERR ' + e.message));
console.log('opfs queryPermission type:', await page.evaluate(async () => {
  const d = await navigator.storage.getDirectory();
  return {
    query: typeof d.queryPermission,
    request: typeof d.requestPermission,
    kind: d.kind,
    name: d.name,
    protoQuery: typeof FileSystemDirectoryHandle.prototype.queryPermission
  };
}));
console.log('sw hooks:', await sw.evaluate(() => Object.keys(globalThis.__zk || {})));
await context.close();
fs.rmSync(userDataDir, { recursive: true, force: true });
