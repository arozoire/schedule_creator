// The README tour (docs/images/tour.gif): screenshots of preview.html scenes,
// then joined with captions by tour.py. Serve the repository root on :8765 and
// start a Chromium browser with --remote-debugging-port=9333 first.
// Usage: node tour.mjs [port] [out-dir]
import { writeFileSync, mkdirSync } from 'node:fs';

const port = process.argv[2] || 9333;
const out = process.argv[3] || new URL('../docs/images/tour/', import.meta.url).pathname.replace(/^\/([A-Z]:)/, '$1');
export const SCENES = ['tour-empty', 'tour-profile', 'tour-group', 'editor', 'action', 'main', 'rows', 'serpentine', 'ring'];
mkdirSync(out, {recursive: true});

async function capture(name, index) {
  const target = await (await fetch(`http://localhost:${port}/json/new?about:blank`, {method: 'PUT'})).json();
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve) => ws.addEventListener('open', resolve, {once: true}));
  let id = 0;
  const pending = new Map();
  ws.addEventListener('message', (event) => {
    const msg = JSON.parse(event.data);
    if (pending.has(msg.id)) { pending.get(msg.id)(msg.result); pending.delete(msg.id); }
  });
  const send = (method, params = {}) => new Promise((resolve) => { pending.set(++id, resolve); ws.send(JSON.stringify({id, method, params})); });
  await send('Emulation.setDeviceMetricsOverride', {width: 760, height: 900, deviceScaleFactor: 1, mobile: false});
  await send('Page.enable');
  await send('Network.enable');
  await send('Network.setCacheDisabled', {cacheDisabled: true});
  await send('Page.navigate', {url: `http://localhost:8765/frontend/preview.html?run=${Date.now()}#shot=${name}&lang=en`});
  for (let i = 0; i < 50; i++) {
    const ready = await send('Runtime.evaluate', {expression: 'document.body?.dataset.ready === "1"', returnByValue: true});
    if (ready.result.value) break;
    await new Promise((r) => setTimeout(r, 200));
  }
  await new Promise((r) => setTimeout(r, 700));
  const shot = await send('Page.captureScreenshot', {format: 'png'});
  writeFileSync(`${out}/${String(index).padStart(2, '0')}-${name}.png`, Buffer.from(shot.data, 'base64'));
  ws.close();
  await fetch(`http://localhost:${port}/json/close/${target.id}`);
  console.log(`${name}.png`);
}

for (const [index, name] of SCENES.entries()) await capture(name, index);
