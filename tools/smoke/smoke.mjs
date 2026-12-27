// Opens the real page in a real browser and plays every game for a while.
// Catches what unit tests can't: shaders that don't compile, blocked files,
// errors in the page, a black wall, a pause that doesn't pause.
//   npm run smoke            needs Chrome or Chromium (CHROME_PATH to pick one)
// Pictures land in tools/smoke/out/. No packages needed (Node 22+).

import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFile, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GAMES } from '../../src/games/index.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = path.join(ROOT, 'tools/smoke/out');
const SECONDS = Number(process.env.SMOKE_SECONDS || 9);
const CHROME = [process.env.CHROME_PATH, '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find((p) => p && existsSync(p));
if (!CHROME) { console.error('No Chrome found. Set CHROME_PATH.'); process.exit(1); }

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const missing = [];
const server = http.createServer((q, a) => {
  const name = decodeURIComponent(q.url.split('?')[0]);
  const file = path.join(ROOT, name.endsWith('/') ? `${name}index.html` : name);
  if (!file.startsWith(ROOT)) { a.writeHead(403); a.end(); return; }
  readFile(file, (err, data) => {
    if (err) { if (!name.includes('favicon')) missing.push(name); a.writeHead(404); a.end(); return; }
    a.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    a.end(data);
  });
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}/`;

const profile = mkdtempSync(path.join(os.tmpdir(), 'shadow-wall-'));
const chrome = spawn(CHROME, ['--headless=new', '--no-sandbox', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
  '--no-first-run', '--no-proxy-server', '--window-size=393,852', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] });
const wsUrl = await new Promise((resolve, reject) => {
  let text = '';
  const timer = setTimeout(() => reject(new Error(`Chrome didn't start:\n${text.slice(-600)}`)), 30000);
  chrome.stderr.on('data', (d) => {
    text += d;
    const m = /DevTools listening on (ws:\S+)/.exec(text);
    if (m) { clearTimeout(timer); resolve(m[1]); }
  });
});

// The few lines of the DevTools protocol this needs.
const ws = new WebSocket(wsUrl);
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
let nextId = 1;
const waiting = new Map();
const problems = [];
ws.onmessage = ({ data }) => {
  const m = JSON.parse(data);
  if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); if (m.error) w.reject(new Error(m.error.message)); else w.resolve(m.result); return; }
  if (m.method === 'Runtime.exceptionThrown') problems.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') problems.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') problems.push(`${m.params.entry.text} ${m.params.entry.url ?? ''}`);
};
let sessionId;
const send = (method, params = {}) => new Promise((resolve, reject) => {
  const id = nextId++;
  waiting.set(id, { resolve, reject });
  ws.send(JSON.stringify({ id, method, params, sessionId }));
});
const { targetInfos } = await send('Target.getTargets');
({ sessionId } = await send('Target.attachToTarget', { targetId: targetInfos.find((t) => t.type === 'page').targetId, flatten: true }));
await send('Page.enable');
await send('Runtime.enable');
await send('Log.enable');
const run = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
  return r.result.value;
};
const open = async (query, [width, height] = [393, 852]) => {
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: `${base}?film=1&seed=3&${query}` });
  for (let k = 0; k < 100; k++) {
    if (await run("document.readyState === 'complete' && Boolean(window.__step)").catch(() => false)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`the page didn't start: ${query}`);
};
const step = (seconds) => run(`(async () => { const n = ${Math.round(seconds * 30)}; for (let k = 0; k < n - 6; k += 30) { __step(1 / 30, Math.min(30, n - 6 - k), true); await new Promise((r) => setTimeout(r)); } __step(1 / 30, 6); })()`);
const shot = async (name) => {
  const { data } = await send('Page.captureScreenshot', { format: 'png' });
  writeFileSync(path.join(OUT, `${name}.png`), Buffer.from(data, 'base64'));
};
// How much the picture varies: a black or blank wall is about 0.
const variety = () => run(`(() => { const c = document.createElement('canvas'); c.width = 24; c.height = 52; const x = c.getContext('2d'); __step(1 / 30, 1);
  x.drawImage(document.getElementById('wallgl'), 0, 0, 24, 52); const d = x.getImageData(0, 0, 24, 52).data; const v = []; for (let k = 0; k < d.length; k += 4) v.push(d[k] + d[k + 1] + d[k + 2]);
  const m = v.reduce((a, b) => a + b, 0) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); })()`);

let failed = 0;
const check = (name, ok, note = '') => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${note ? `  ${note}` : ''}`); if (!ok) failed += 1; };
mkdirSync(OUT, { recursive: true });
try {
  await open('');
  check('title screen', await run("!document.getElementById('overlay').hidden && document.getElementById('start').offsetHeight >= 44"));
  await shot('title');
  await open('autostart=1&source=sim&bot=1&players=2&quality=3');
  await step(7); // the second one walks in after a few seconds
  check('home wakes up with two players', await run("__shadowWall.flow.phase === 'home' && __shadowWall.players === 2"));
  check('the wall is lit', (await variety()) > 12);
  await shot('home');
  for (const g of GAMES) {
    await open(`autostart=1&source=sim&bot=1&players=1&quality=${g.id === 'pour' ? 1 : 3}&game=${g.id}`);
    await step(SECONDS + 4);
    const s = await run('({ phase: __shadowWall.flow.phase, value: __shadowWall.game?.result(__shadowWall.gameState, 1).value })');
    check(`${g.id} plays`, s.phase === 'playing' && (g.stars ? s.value > 0 : true), `score ${s.value}`);
    await shot(g.id);
  }
  await run("document.getElementById('pause').click()");
  check('pause menu opens and the game stops', await run("__shadowWall.paused && !document.getElementById('menu').hidden"));
  await run("document.getElementById('resume').click()");
  check('resume carries on', await run("!__shadowWall.paused && document.getElementById('menu').hidden"));
  await open('autostart=1&source=sim&bot=1&players=1&quality=3&round=6&show=1');
  await step(6 * 6 + 6 * 16 + 4); // five acts and the finale
  check("tonight's show runs to the end", await run('__shadowWall.save.data.show.stars > 0'), `${await run('__shadowWall.save.data.show.stars')} stars`);
  await open('autostart=1&source=sim&players=1&quality=3');
  await run("__shadowWall.save.data.stars = { orbs: 3 }; __shadowWall.save.data.wear = ['', '']");
  await step(3);
  await run("(() => { const { sim } = __shadowWall; const { body: b, home } = sim.people[0]; sim.goals[0] = { left: { x: home, y: b.floor - 0.95 * b.size } }; })()");
  await step(1.6);
  check('a hand on your head changes your costume', await run("__shadowWall.save.data.wear[0] === 'cat'"), await run('__shadowWall.save.data.wear[0]'));
  await shot('costume');
  await open('autostart=1&source=sim&bot=1&gpu=0&game=orbs', [1280, 720]);
  await step(8);
  check('works without WebGL2', await run("__shadowWall.renderer.path === 'simple' && __shadowWall.flow.phase === 'playing'"));
  const before = problems.length;
  // ---- the camera: a stand-in that behaves like Safari, which shows no question
  // while the page is in full screen (WebKit bugs 244250 and 274820).
  await send('Network.enable');
  await send('Network.setBlockedURLs', { urls: ['*cdn.jsdelivr.net*', '*storage.googleapis.com*'] }); // only the start is tested here
  const { identifier } = await send('Page.addScriptToEvaluateOnNewDocument', { source: `(() => {
    const how = new URLSearchParams(location.search).get('testcam');
    window.__calls = []; let full = false;
    Element.prototype.requestFullscreen = () => { full = true; __calls.push('full screen'); return Promise.resolve(); };
    const picture = () => { const c = document.createElement('canvas'); c.width = 64; c.height = 48; c.getContext('2d').fillRect(0, 0, 9, 9); setInterval(() => c.getContext('2d').fillRect(0, 0, 64 * Math.random(), 9), 30); return c.captureStream(30); };
    const ask = () => new Promise((ok, no) => { __calls.push('ask'); if (how === 'denied') { no(new DOMException('no', 'NotAllowedError')); return; }
      const t = setInterval(() => { if (!full) { clearInterval(t); __calls.push('allowed'); ok(window.__stream = picture()); } }, 200); });
    Object.defineProperty(navigator, 'mediaDevices', { value: how === 'none' ? undefined : { getUserMedia: ask } });
  })()` });
  const tapStart = async (how) => {
    await open(`testcam=${how}&worker=0`); // the block above doesn't reach into workers
    await send('Runtime.evaluate', { expression: "document.getElementById('start').click()", userGesture: true });
  };
  const until = async (expression, seconds = 8) => { for (let k = 0; k < seconds * 10; k++) { if (await run(expression)) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
  const status = () => run("document.getElementById('status').textContent");
  await tapStart('ok');
  check('Start opens the camera, then goes full screen', await until("__calls.join() === 'ask,allowed,full screen'"), await run('__calls.join()'));
  check('a failed download says so and lets go of the camera', await until("!document.getElementById('start').disabled && __stream.getTracks().every((t) => t.readyState === 'ended')"), await status());
  await tapStart('denied');
  check('a blocked camera says how to allow it', await until("/blocked/.test(document.getElementById('status').textContent) && !document.getElementById('start').disabled"), await status());
  await tapStart('none');
  check('no camera access says to use another browser', await until("/Safari/.test(document.getElementById('status').textContent)"), await status());
  await send('Page.removeScriptToEvaluateOnNewDocument', { identifier });
  problems.length = before; // the errors above were on purpose
  check('no errors in the page', problems.length === 0, problems.slice(0, 3).join(' | ').slice(0, 500));
  check('no missing files', missing.length === 0, missing.join(' '));
} catch (err) {
  check('smoke run', false, String(err.stack ?? err));
}
// Ask Chrome to quit, so its helper processes finish writing before the profile goes.
const gone = new Promise((r) => chrome.once('exit', r));
sessionId = undefined;
send('Browser.close').catch(() => {});
const stuck = setTimeout(() => chrome.kill('SIGKILL'), 10000);
await gone;
clearTimeout(stuck);
try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 }); } catch (err) { console.warn(`left behind: ${profile} (${err.code})`); }
server.close();
process.exit(failed ? 1 : 0);
