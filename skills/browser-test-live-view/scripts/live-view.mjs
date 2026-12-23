// Shows what playwright-cli is doing, live, in a separate window.
// The test runs in a hidden browser; the window shows a picture of it, so closing it stops nothing.
// The user can press Take control there. Only then are their clicks and keys passed on to the page.
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SELF = fileURLToPath(import.meta.url), WIN = process.platform === 'win32', MAC = process.platform === 'darwin';
const HOME = path.join(os.homedir(), '.browser-test-live-view'), OFF = path.join(HOME, 'off');
const argv = process.argv.slice(2), cmd = argv.shift();
const flag = n => { const i = argv.indexOf('--' + n); return i >= 0 && !!argv.splice(i, 1); };
const value = n => { const i = argv.indexOf('--' + n); return i >= 0 ? argv.splice(i, 2)[1] : undefined; };
const name = value('session') || 'live-view';
if (!/^[\w-]{1,40}$/.test(name)) fail('The session name can only use letters, numbers, - and _.');
const DIR = path.join(HOME, name), sleep = ms => new Promise(r => setTimeout(r, ms));
const read = f => { try { return JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); } catch { return {}; } };
const write = (f, o) => { const p = path.join(DIR, f), t = `${p}.${process.pid}`; fs.writeFileSync(t, JSON.stringify(o)); fs.renameSync(t, p); };
const alive = pid => { try { return !!pid && process.kill(pid, 0); } catch { return false; } };
// A saved process number can belong to another program later, so also check that our window answers.
const running = async v => alive(v.pid) && !!v.url && await fetch(v.url, { signal: AbortSignal.timeout(9000) }).then(r => r.ok, () => false);
function fail(m) { console.error(m); process.exit(1); }
fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });

// --- finding Chrome and playwright-cli ---
// Chrome first, then Edge, then the Chromium that "get-browser" downloads.
function findChrome() {
  const e = process.env, apps = ['/Applications', path.join(os.homedir(), 'Applications')], programs = [e.PROGRAMFILES, e['PROGRAMFILES(X86)'], e.LOCALAPPDATA].filter(Boolean);
  const list = MAC ? ['Google Chrome', 'Microsoft Edge'].flatMap(n => apps.map(d => `${d}/${n}.app/Contents/MacOS/${n}`))
    : WIN ? ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe'].flatMap(n => programs.map(d => path.join(d, n)))
    : (e.PATH || '').split(':').flatMap(d => ['google-chrome', 'google-chrome-stable'].map(n => path.join(d, n))).concat('/opt/google/chrome/chrome', '/opt/microsoft/msedge/msedge');
  return list.find(p => fs.existsSync(p)) || findDownloaded() || fail('NO_BROWSER: Chrome and Edge were not found. Ask the user which they want: 1. Google Chrome (recommended, it is what most visitors use): run live-view.mjs get-chrome, which opens the download page so they can install it. 2. Chromium, a separate copy only for testing (about 700 MB on disk, one time, it does not change their normal browser): run live-view.mjs get-browser');
}
function findDownloaded() {
  const e = process.env, root = e.PLAYWRIGHT_BROWSERS_PATH || (WIN ? path.join(e.LOCALAPPDATA || '', 'ms-playwright') : path.join(os.homedir(), MAC ? 'Library/Caches/ms-playwright' : '.cache/ms-playwright'));
  let dirs = []; try { dirs = fs.readdirSync(root).filter(d => /^chromium-\d+$/.test(d) && fs.existsSync(path.join(root, d, 'INSTALLATION_COMPLETE'))).sort((a, b) => b.slice(9) - a.slice(9)); } catch {}
  const testing = 'Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing';
  const names = WIN ? ['chrome-win64/chrome.exe', 'chrome-win/chrome.exe'] : MAC ? ['chrome-mac-arm64/' + testing, 'chrome-mac-x64/' + testing, 'chrome-mac/Chromium.app/Contents/MacOS/Chromium'] : ['chrome-linux64/chrome', 'chrome-linux/chrome'];
  return dirs.flatMap(d => names.map(n => path.join(root, d, n))).find(p => fs.existsSync(p));
}
function findPlaywright() {
  for (const d of (process.env.PATH || process.env.Path || '').split(path.delimiter)) {
    if (!WIN) { const p = path.join(d, 'playwright-cli'); if (fs.existsSync(p)) return [p]; continue; }
    if (!fs.existsSync(path.join(d, 'playwright-cli.cmd'))) continue;
    const pkg = path.join(d, 'node_modules/@playwright/cli'); // run the script itself: .cmd files mangle & in addresses
    try { const { bin } = JSON.parse(fs.readFileSync(path.join(pkg, 'package.json'), 'utf8')); return [process.execPath, path.join(pkg, typeof bin === 'string' ? bin : bin['playwright-cli'])]; } catch {}
  }
  fail('NEEDS_PLAYWRIGHT: playwright-cli was not found. Ask the user if you may run: npm install -g @playwright/cli@latest');
}
const MIN_PLAYWRIGHT = '0.1.20'; // first version with --idle-timeout, which closes forgotten test browsers
function checkPlaywright() {
  const [bin, ...pre] = findPlaywright(); let v = ''; try { v = execFileSync(bin, [...pre, '--version'], { encoding: 'utf8', timeout: 15000, windowsHide: true }).match(/\d+\.\d+\.\d+/)?.[0] || ''; } catch {}
  if (!v || v.localeCompare(MIN_PLAYWRIGHT, 'en', { numeric: true }) < 0) fail(`NEEDS_PLAYWRIGHT: playwright-cli ${MIN_PLAYWRIGHT} or newer is needed, this is ${v || 'an unknown version'}. Ask the user if you may run: npm install -g @playwright/cli@latest`);
}
const pw = (...a) => { const [bin, ...pre] = findPlaywright(); return execFileSync(bin, [...pre, `-s=${name}`, ...a], { encoding: 'utf8', timeout: 45000, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true }); };
const freePort = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)); }); });

// --- talking to Chrome ---
const pages = async port => (await (await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2000) })).json()).filter(t => t.type === 'page' && !t.url.startsWith('devtools:'));
async function connect(url) {
  const ws = new WebSocket(url), wait = new Map(), on = {}; let id = 0;
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = () => no(new Error('could not connect to the browser')); });
  const c = { on, open: true, send: (method, params = {}) => new Promise((ok, no) => { if (!c.open) return no(new Error('closed')); wait.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params })); }), end: () => ws.close() };
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id) { const w = wait.get(d.id); wait.delete(d.id); d.error ? w?.[1](new Error(d.error.message)) : w?.[0](d.result); } else on[d.method]?.(d.params); };
  ws.onclose = () => { c.open = false; for (const [, no] of wait.values()) no(new Error('closed')); wait.clear(); on.closed?.(); };
  return c;
}

// --- is the user waiting in a terminal or editor, or busy in another app? ---
const WAITING = /terminal|iterm|ghostty|warp|kitty|alacritty|wezterm|hyper|vscode|code|cursor|windsurf|zed|jetbrains|intellij|webstorm|claude|grok|openai|chatgpt|antigravity|kiro|trae|powershell|pwsh|cmd|conhost/i;
function frontApp() {
  try {
    if (MAC) return execFileSync('osascript', ['-l', 'JavaScript', '-e', "ObjC.import('AppKit'); $.NSWorkspace.sharedWorkspace.frontmostApplication.bundleIdentifier.js"], { encoding: 'utf8', timeout: 4000 }).trim();
    if (WIN) return execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -Name U -Namespace W -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow(); [DllImport("user32.dll")] public static extern int GetWindowThreadProcessId(IntPtr h, out int p);'; $p=0; [void][W.U]::GetWindowThreadProcessId([W.U]::GetForegroundWindow(), [ref]$p); (Get-Process -Id $p).ProcessName`], { encoding: 'utf8', timeout: 8000, windowsHide: true }).trim();
  } catch {}
  return 'terminal';
}

async function closeChrome(profile) {
  try { const p = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n'); const b = await connect(`ws://127.0.0.1:${p[0]}${p[1]}`); await Promise.race([b.send('Browser.close'), sleep(1500)]); } catch {}
  await sleep(600); try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 }); } catch {}
}
const sweep = () => Promise.all(fs.readdirSync(DIR).filter(d => d.startsWith('window-') && !alive(+d.slice(7))).map(d => closeChrome(path.join(DIR, d))));

// --- the window (runs as its own background process) ---
const BAR = 44; // height of the bar under the page, the same as in viewer.html
async function viewer() {
  const log = m => fs.appendFileSync(path.join(DIR, 'viewer.log'), `${new Date().toISOString()} ${m}\n`);
  const key = crypto.randomBytes(16).toString('hex'), clients = new Set(), last = {};
  const push = e => { if (e.type !== 'dot') last[e.type] = e; const line = `data: ${JSON.stringify(e)}\n\n`; for (const c of clients) if (e.type !== 'frame' || c.writableLength < 3e6) c.write(line); };
  const server = http.createServer((q, r) => {
    if (q.url === `/${key}/`) return r.writeHead(200, { 'content-type': 'text/html' }).end(fs.readFileSync(path.join(path.dirname(SELF), 'viewer.html')));
    if (q.url === `/${key}/geist.woff2`) return r.writeHead(200, { 'content-type': 'font/woff2' }).end(fs.readFileSync(path.join(path.dirname(SELF), 'geist.woff2')));
    if (q.url === `/${key}/input` && q.method === 'POST') {
      let body = ''; q.on('data', d => { body += d; if (body.length > 1e6) q.destroy(); });
      return q.on('end', () => { try { for (const e of JSON.parse(body)) input(e); } catch (e) { log('input: ' + e.message); } r.writeHead(204).end(); });
    }
    if (q.url !== `/${key}/events`) return r.writeHead(404).end();
    r.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' }); clients.add(r); q.on('close', () => clients.delete(r));
    for (const e of [last.view, last.title, last.frame, last.control].filter(Boolean)) r.write(`data: ${JSON.stringify(e)}\n\n`);
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));

  const profile = path.join(DIR, 'window-' + process.pid), mine = { touched: !!read('viewer.json').touched, steps: read('viewer.json').steps || [], pid: process.pid, url: `http://127.0.0.1:${server.address().port}/${key}/` };
  let win, view, page, pageId, port, known = new Set(), quitting = false, refit = false, sizing = Promise.resolve();
  const save = o => write('viewer.json', Object.assign(mine, o));
  let control = false, from = 0;
  function did(kind, text) { // what the user did while in control; the agent reads it
    const s = mine.steps, l = s.length > from && s.at(-1); if (l && l.kind === kind && l.text === text) l.n++; else if (s.length < 40) s.push({ kind, text, n: 1 }); else return save({ more: true }); save({});
  }
  const setControl = (on, live = true) => { if (on && !control) from = mine.steps.length; if (control !== on) save({ control: on, ...(!on && { back: Date.now() }) }); control = on; push({ type: 'control', on, live }); };
  function input(e) { // from the window, in the order it happened
    if (e.t === 'control') { if (!read('state.json').done) { setControl(!!e.on); log(e.on ? 'the user took control' : 'the user gave control back'); } return; }
    if (!control || !page?.open || !view) return;
    if (!mine.touched && e.type !== 'mouseMoved') save({ touched: true });
    const at = { x: e.x * view.width, y: e.y * view.height, modifiers: e.modifiers || 0 }, send = (m, p) => page.send(m, p).catch(x => log('input: ' + x.message));
    if (e.t === 'mouse') send('Input.dispatchMouseEvent', { ...at, type: e.type, button: e.button, buttons: e.buttons, clickCount: e.clickCount });
    else if (e.t === 'wheel') did('scroll', ''), send('Input.dispatchMouseEvent', { ...at, type: 'mouseWheel', deltaX: e.dx, deltaY: e.dy });
    else if (e.t === 'text') send('Input.insertText', { text: String(e.text) });
    else if (e.t === 'key') send('Input.dispatchKeyEvent', { type: e.type, key: e.key, code: e.code, windowsVirtualKeyCode: e.vk, modifiers: e.modifiers, text: e.text, autoRepeat: e.repeat, commands: e.commands });
  }
  async function quit(why) {
    if (quitting) return; if (control) setControl(false, false); quitting = true; log('closing: ' + why); page?.end();
    save({ pid: 0 }); await closeChrome(profile);
    process.exit(0);
  }
  process.on('SIGTERM', () => quit('stopped')); process.on('uncaughtException', e => { log(e.stack); quit('error'); }); process.on('unhandledRejection', e => log('ignored: ' + (e?.message || e)));

  async function fit() { // match the page's size, smaller if the screen is, and a phone up to 1.4 times larger if there is room
    if (!win?.open || !view) return;
    const { windowId, bounds } = await win.send('Browser.getWindowForTarget');
    refit = bounds.windowState === 'minimized'; if (refit) return; // resizing would pop it up, so wait until the user opens it
    const { result } = await win.send('Runtime.evaluate', { returnByValue: true, expression: `({w:screen.availWidth,h:screen.availHeight,l:screen.availLeft||0,t:screen.availTop||0,bx:outerWidth-innerWidth,by:outerHeight-innerHeight+${BAR}})` }), s = result.value;
    const room = Math.min((s.w - s.bx) / view.width, (s.h - s.by) / view.height), k = Math.max(Math.min(1, room), view.width < 600 ? Math.min(1.4, room * 0.9) : 0), width = Math.round(view.width * k) + s.bx, height = Math.round(view.height * k) + s.by;
    await win.send('Browser.setWindowBounds', { windowId, bounds: { left: Math.round(s.l + (s.w - width) / 2), top: Math.round(s.t + (s.h - height) / 2), width, height } });
  }
  async function openWindow() {
    const app = frontApp(), front = WAITING.test(app), url = mine.url;
    const args = [`--app=${url}`, `--user-data-dir=${profile}`, '--remote-debugging-port=0', `--window-size=${view.width},${view.height + 32 + BAR}`, '--no-first-run', '--no-default-browser-check', '--disable-sync', '--disable-infobars'];
    fs.mkdirSync(profile, { recursive: true });
    const run = (b, a) => spawn(b, a, { stdio: 'ignore', detached: true }).on('error', e => { log(e.message); quit('could not start Chrome'); }).unref();
    if (MAC) run('open', [...(front ? [] : ['-g']), '-n', '-a', findChrome().split('/Contents/')[0], '--args', ...args]);
    else run(findChrome(), front ? args : [...args, WIN ? '--window-position=-32000,-32000' : '--start-minimized']);
    for (let i = 0; i < 100 && !win; i++) { await sleep(100); try { const p = fs.readFileSync(path.join(profile, 'DevToolsActivePort'), 'utf8').split('\n')[0]; const l = await pages(p), t = l.find(x => x.url === url) || l[0]; if (t) win = await connect(t.webSocketDebuggerUrl); } catch {} }
    if (!win) return quit('the window did not open');
    win.on.closed = () => { if (!quitting) { save({ closedTurn: read('state.json').turn }); quit('user closed the window'); } };
    const loaded = async () => { for (let i = 0; i < 10; i++) { if ((await win.send('Runtime.evaluate', { returnByValue: true, expression: 'location.href' })).result.value === url) return true; await sleep(100); } };
    try { if (!await loaded()) { log('loading the view again'); await win.send('Page.navigate', { url }); await loaded(); } } catch (e) { log('load: ' + e.message); } // some Chromium builds ignore the --app address
    await fit().catch(e => log('resize: ' + e.message));
    if (!front && WIN) try { // Windows always focuses a new window; minimizing it gives the focus back
      const { windowId } = await win.send('Browser.getWindowForTarget'); await win.send('Browser.setWindowBounds', { windowId, bounds: { windowState: 'minimized' } });
    } catch (e) { log('minimize: ' + e.message); }
    if (!front && MAC) for (let i = 0; i < 4; i++) { if (frontApp() !== app) try { execFileSync('osascript', ['-l', 'JavaScript', '-e', `ObjC.import('AppKit'); const a = $.NSRunningApplication.runningApplicationsWithBundleIdentifier('${app.replace(/[^\w.-]/g, '')}'); if (a.count) a.objectAtIndex(0).activateWithOptions(2)`], { timeout: 4000 }); } catch {} await sleep(150); }
    save({ ready: true, where: front ? 'in front' : WIN ? 'minimized in the taskbar' : 'behind your other windows' }); log(`window open, front app was ${app}`);
  }

  async function follow(t) { // stream one tab
    page?.end(); const c = page = await connect(t.webSocketDebuggerUrl); pageId = t.id;
    c.on['Page.screencastFrame'] = f => {
      c.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); if (c !== page) return;
      const width = Math.round(f.metadata.deviceWidth), height = Math.round(f.metadata.deviceHeight);
      if (!width || !height) return;
      c.size = `${width}x${height}`; c.frame = f.data; const size = c.size;
      if (view?.width === width && view?.height === height) return push({ type: 'frame', data: f.data });
      const resize = () => { // taking a screenshot changes the size for a moment, so only follow a size that stays
        if (c !== page || c.size !== size || (view?.width === width && view?.height === height)) return;
        view = { width, height }; push({ type: 'view', phone: width < 600 }); log(`page is ${size}`); push({ type: 'frame', data: c.frame });
        sizing = sizing.then(fit).catch(e => log('resize: ' + e.message));
      };
      view ? setTimeout(resize, 250) : resize();
    };
    c.on['Runtime.bindingCalled'] = b => { if (b.name !== '__liveView' || c !== page) return; try { const [x, y, press] = JSON.parse(b.payload); if (typeof x !== 'string') return push({ type: 'dot', x, y, press }); const text = String(y).slice(0, 80); if (control) did(x, text); if (x !== 'click') push({ type: 'act', kind: x, text }); } catch {} };
    // Pointer positions, keys and the names of fields (never the text typed), read from a separate world the page's own scripts can't see.
    const source = `for (const [t, p] of [['pointermove', 0], ['pointerdown', 1]]) addEventListener(t, e => { if (e.isTrusted && window === top) __liveView(JSON.stringify([e.clientX / innerWidth, e.clientY / innerHeight, p])) }, { capture: true, passive: true });
      const names = { ' ': 'Space', Escape: 'Esc', ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', PageUp: 'Page Up', PageDown: 'Page Down' };
      const short = (s, none) => (s = String(s || '').trim().replace(/\\s+/g, ' ')) ? s.length > 80 ? s.slice(0, 79) + '…' : s : none;
      const field = t => short(t.labels?.[0]?.innerText || t.getAttribute?.('aria-label') || t.placeholder || t.name, 'Text field');
      const button = t => /^(button|submit|reset)$/.test(t.type) && t.tagName === 'INPUT';
      addEventListener('pointerdown', e => {
        if (!e.isTrusted || e.button) return; let t = e.composedPath()[0]; if (!t?.closest) return; t = t.closest('a,button,input,select,textarea,label,summary,[role=button],[role=link],[role=checkbox],[role=tab],[role=menuitem],[contenteditable]') || t;
        const typed = t.isContentEditable || t.querySelector?.('[contenteditable]') || (/^(INPUT|SELECT|TEXTAREA)$/.test(t.tagName) && !button(t));
        __liveView(JSON.stringify(['click', typed ? field(t) : short(t.getAttribute('aria-label') || (button(t) ? t.value : t.innerText) || t.alt || t.title, 'an empty area')]));
      }, { capture: true, passive: true });
      addEventListener('keydown', e => {
        const k = e.key, combo = e.ctrlKey || e.metaKey || e.altKey; if (!e.isTrusted || /^(Control|Shift|Alt|AltGraph|Meta|Dead|Process|Unidentified)$/.test(k) || (k.length === 1 && !combo)) return;
        __liveView(JSON.stringify(['key', [e.ctrlKey && 'Ctrl', e.metaKey && '${MAC ? 'Cmd' : process.platform === 'linux' ? 'Super' : 'Win'}', e.altKey && '${MAC ? 'Option' : 'Alt'}', e.shiftKey && 'Shift', names[k] || (k.length === 1 ? k.toUpperCase() : k)].filter(Boolean).join(' + ')]));
      }, { capture: true, passive: true });
      addEventListener('input', e => {
        const t = e.composedPath()[0]; if (!e.isTrusted || !/^insert(?!LineBreak|Paragraph)/.test(e.inputType || '')) return;
        __liveView(JSON.stringify(['field', field(t)]));
      }, { capture: true, passive: true })`;
    await c.send('Page.enable'); await c.send('Runtime.enable'); await c.send('Runtime.addBinding', { name: '__liveView', executionContextName: 'live-view' });
    await c.send('Page.addScriptToEvaluateOnNewDocument', { source, worldName: 'live-view', runImmediately: true });
    await c.send('Page.startScreencast', { format: 'jpeg', quality: 80 });
  }

  let missing = 0, doneAt = 0, opened = false; save({ ready: false }); log('started');
  while (!quitting) {
    if (fs.existsSync(OFF)) return quit('turned off');
    const st = read('state.json');
    if (st.done) { // finished: show the result, then leave. A failure stays up for 10 minutes.
      if (!doneAt) { doneAt = Date.now(); setControl(false, false); save({ touched: false, steps: [], more: false, back: 0 }); from = 0; } push({ type: 'title', text: st.done.text });
      if (Date.now() - doneAt > (st.done.failed ? 600000 : 2500)) return quit('finished');
    } else {
      if (doneAt || !last.control) { doneAt = 0; setControl(false); }
      try {
        if (st.port !== port) { port = st.port; known = new Set(); pageId = null; }
        const list = await pages(port), fresh = list.find(t => !known.has(t.id)); known = new Set(list.map(t => t.id));
        const t = fresh || list.find(x => x.id === pageId) || list[0]; if (!t) throw new Error('no page');
        if (t.id !== pageId || !page?.open) await follow(t);
        if (mine.port !== port) save({ port });
        if (last.title?.text !== t.title) push({ type: 'title', text: t.title || t.url }); missing = 0;
      } catch (e) { if (++missing > 40) return quit('the browser is gone: ' + e.message); }
      if (view && !opened) { opened = true; await openWindow(); }
    }
    if (refit) sizing = sizing.then(fit).catch(e => log('resize: ' + e.message));
    await sleep(400);
  }
}

// --- commands ---
async function show(st) {
  if (fs.existsSync(OFF)) return 'Running hidden: the live view is off.';
  let v = read('viewer.json');
  if (v.closedTurn === st.turn) return 'Running hidden: the user closed the window.';
  const up = await running(v);
  if (up && v.ready) { for (let i = 0; i < 40 && v.port !== st.port; i++) { await sleep(100); v = read('viewer.json'); } return `Window is open (${v.where}).`; }
  if (!up) { await sweep(); write('viewer.json', { touched: !!v.touched, steps: v.steps, more: v.more, back: v.back }); fs.writeFileSync(path.join(DIR, 'viewer.log'), ''); spawn(process.execPath, [SELF, '_viewer', '--session', name], { detached: true, stdio: 'ignore', windowsHide: true }).unref(); }
  for (let i = 0; i < 125; i++) { await sleep(200); v = read('viewer.json'); if (v.ready) return `Window opened ${v.where}.`; if (v.pid === 0) break; }
  if (alive(v.pid)) return 'The window is still opening. The test can go on.';
  return `The window did not open, but the test can go on. Details: ${path.join(DIR, 'viewer.log')}`;
}
// Some agents end every program a command started once that command returns, so --stay waits until the test is over.
const stay = flag('stay');
async function stayOpen() {
  for (let gone = 0; stay && gone < 3;) { await sleep(1000); const s = read('state.json'), busy = !s.done && await pages(s.port).then(() => true, () => false); gone = busy || await running(read('viewer.json')) ? 0 : gone + 1; }
}
const story = (steps, more) => !steps?.length ? '' : ' What they did: ' + steps.map(s => ({ click: 'clicked ', field: 'typed in ', key: 'pressed ', scroll: 'scrolled' })[s.kind] + (s.kind === 'scroll' ? '' : s.kind === 'key' ? s.text : JSON.stringify(s.text)) + (s.n > 1 && /click|key/.test(s.kind) ? ` ${s.n} times` : '')).join(', ') + (more ? ', and more' : '') + '.';
const old = read('state.json');
if (cmd === '_viewer') await viewer();
else if (cmd === 'open') {
  const phone = flag('phone'), fresh = flag('new'), url = argv[0];
  if (!/^(https?|file):\/\//.test(url || '')) fail('Usage: live-view.mjs open <http address> [--phone] [--new] [--stay] [--session name]');
  if (typeof WebSocket === 'undefined') fail(`Node.js 22 or newer is needed. This is ${process.version}.`);
  checkPlaywright(); const exe = findChrome(), own = exe === findDownloaded(), browser = /edge/i.test(path.basename(exe)) ? 'msedge' : 'chrome'; if (old.port) try { pw('close'); } catch {}
  const out0 = path.join(DIR, 'output'); try { for (const f of fs.readdirSync(out0)) if (Date.now() - fs.statSync(path.join(out0, f)).mtimeMs > 864e5) fs.rmSync(path.join(out0, f), { recursive: true, force: true }); } catch {} // snapshots can show private pages, so keep them for a day only
  const port = await freePort(), config = path.join(DIR, 'config.json');
  fs.writeFileSync(config, JSON.stringify({ outputDir: path.join(DIR, 'output'), browser: { ...(own && { browserName: 'chromium' }), launchOptions: { ...(own && { executablePath: exe }), args: [`--remote-debugging-port=${port}`, '--force-device-scale-factor=2'] }, contextOptions: phone ? { viewport: { width: 393, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 } } }));
  let out; try { out = pw('open', url, ...(own ? [] : [`--browser=${browser}`]), `--config=${config}`, '--idle-timeout=600000'); } catch (e) { fail(`The page could not be opened.\n${e.stdout || ''}${e.stderr || e.message}`); }
  const st = { port, turn: (old.turn || 0) + (fresh ? 1 : 0) }; write('state.json', st);
  console.log(await show(st)); console.log(`Drive it with: playwright-cli -s=${name} <command>${WIN ? ' (in PowerShell, write playwright-cli.cmd)' : ''}`); console.log(out.split('\n').filter(l => /Page URL|Page Title|Snapshot\]/.test(l)).join('\n'));
  await stayOpen();
} else if (cmd === 'show') { if (!old.port || old.done) fail('Nothing is running.'); const st = { ...old, turn: old.turn + 1 }; write('state.json', st); console.log(await show(st)); await stayOpen(); }
else if (cmd === 'close') {
  const { touched, steps, more, back } = read('viewer.json'), failed = flag('failed'), text = argv.join(' ') || (failed ? 'Finished: something failed' : 'Finished');
  write('state.json', { turn: old.turn || 0, done: { failed, text } }); try { pw('close'); } catch {}
  await sweep();
  console.log(failed && await running(read('viewer.json')) ? 'Test browser closed. The window stays up with the last picture.' : 'Closed.');
  if ((touched || back) && !alive(read('viewer.json').pid)) write('viewer.json', { ...read('viewer.json'), touched: false, steps: [], more: false, back: 0 }); // the window is gone, so clear its note for the next test
  if (touched) console.log('The user took control and used the page during this test.' + story(steps, more) + ' Say so in the report.');
} else if (cmd === 'wait') { // returns at once unless the user is in control
  const seen = read('seen.json'), until = Date.now() + 90000; let v = read('viewer.json');
  if (v.control && alive(v.pid)) try { pw('eval', '() => 1'); } catch {} // the test browser closes after 10 minutes without a command
  while (v.control && alive(v.pid) && Date.now() < until) { await sleep(300); v = read('viewer.json'); }
  if (v.control && alive(v.pid)) fail('The user is still in control. Do not use the page. Run wait again, or ask the user if they are done.');
  if (v.back && v.back !== seen.back) { const s = v.steps || []; write('seen.json', { back: v.back, n: s.length }); console.log('The user took control and gave it back.' + (story(s.slice(seen.n > s.length ? 0 : seen.n || 0), v.more) || ' They did not click or type.') + ' Take a new snapshot before you go on.'); } else console.log('The user is not in control. Go on.');
} else if (cmd === 'get-browser') {
  const [bin, ...pre] = findPlaywright(); console.log('Downloading Chromium. This can take a few minutes.');
  try { execFileSync(bin, [...pre, 'install-browser', 'chromium', '--no-shell'], { stdio: ['ignore', 'ignore', 'inherit'], windowsHide: true }); } catch (e) { fail(`The download failed: ${e.message}`); }
  console.log(findDownloaded() ? 'Chromium is ready.' : fail('The download finished but Chromium was not found.'));
} else if (cmd === 'get-chrome') { // only opens the page; the user installs it
  const url = 'https://www.google.com/chrome/', [bin, ...a] = WIN ? ['explorer.exe', url] : [MAC ? 'open' : 'xdg-open', url];
  const p = spawn(bin, a, { stdio: 'ignore', detached: true }); p.on('error', () => {}); p.unref();
  console.log(`Opening the Chrome download page. If it does not appear, give the user this link: ${url}`);
} else if (cmd === 'off') { fs.writeFileSync(OFF, ''); console.log('Live view is off. Tests run hidden.'); }
else if (cmd === 'on') { fs.rmSync(OFF, { force: true }); console.log('Live view is on.'); }
else fail('Commands: open <address> [--phone] [--new] [--stay], show [--stay], wait, close [result] [--failed], get-chrome, get-browser, on, off');
