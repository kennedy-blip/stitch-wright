// Drives the built APKs on a connected Android device or emulator through adb. CI runs it before a release.
// Usage: node e2e/android-apk.mjs <folder with the four APKs>
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { strFromU8, unzipSync } from 'fflate';

const PACKAGE = 'com.stitchwright.app';
const PORT = 9333;
const folder = process.argv[2];
const passed = [];
const failed = [];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const expect = (ok, why) => { if (!ok) throw new Error(why); };

const adb = (...args) => execFileSync('adb', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
const shell = (command) => adb('shell', command);
const annotate = (level, title, text) => console.log(`::${level} title=${title}::${text.replaceAll('%', '%25').replaceAll('\r', '').replaceAll('\n', '%0A')}`);
const quiet = (command) => { try { return shell(command); } catch { return ''; } };

async function until(find, what, tries = 60) {
  for (let i = 0; i < tries; i += 1) {
    const found = await find();
    if (found) return found;
    await sleep(500);
  }
  throw new Error(`Timed out waiting for ${what}.`);
}

// Android side: the screen as the accessibility service sees it, and real taps.
const inFront = () => /ResumedActivity[^\n]*/.exec(quiet('dumpsys activity activities'))?.[0].includes(PACKAGE) ?? false;
const back = () => shell('input keyevent KEYCODE_BACK');

function screen() {
  quiet('uiautomator dump /data/local/tmp/ui.xml');
  return [...quiet('cat /data/local/tmp/ui.xml').matchAll(/<node [^>]*>/g)].map(([node]) => {
    const read = (name) => new RegExp(` ${name}="([^"]*)"`).exec(node)?.[1] ?? '';
    const [left, top, right, bottom] = (read('bounds').match(/\d+/g) ?? [0, 0, 0, 0]).map(Number);
    return { text: read('text'), id: read('resource-id'), type: read('class'), enabled: read('enabled') === 'true', left, top, right, bottom };
  });
}

// The picker ignores a tap while its list is still moving, so this waits for a steady place and checks that the picker closed.
async function tapInPicker(match, what) {
  for (let tries = 0; tries < 4; tries += 1) {
    let before;
    const spot = await until(() => {
      const found = screen().find(match);
      const place = found && `${Math.round((found.left + found.right) / 2)} ${Math.round((found.top + found.bottom) / 2)}`;
      const steady = place && place === before;
      before = place;
      return steady && place;
    }, what, 20);
    shell(`input tap ${spot}`);
    for (let i = 0; i < 10; i += 1) {
      if (inFront()) return;
      await sleep(500);
    }
  }
  throw new Error(`The picker stayed open after a tap on ${what}.`);
}

// Why Android ended the app, in its own words.
function ending() {
  const lines = (command, wanted) => quiet(command).split('\n').filter((line) => wanted.test(line)).map((line) => line.trim().slice(0, 240));
  const exit = lines(`dumpsys activity exit-info ${PACKAGE}`, /reason=|description=/).slice(0, 2);
  const events = lines('logcat -b events -d', /am_(kill|proc_start|proc_died|crash|anr)|wm_(finish|destroy|set_resumed)/).filter((line) => line.includes(PACKAGE)).slice(-8);
  const frozen = lines('logcat -d -s ActivityManager:E', /ANR in|Reason:|Load:|% (TOTAL|\d+\/)/).slice(0, 12);
  return [`running ${quiet(`pidof ${PACKAGE}`).trim() || 'no'}`, ...exit, ...events, ...frozen].join(' / ');
}

// One Back can close only the keyboard. Another one must wait, because it would reach the app itself if the picker closes slowly.
async function leavePicker() {
  await until(() => !inFront(), 'the file picker');
  await sleep(1500);
  for (let i = 0; i < 3 && !inFront(); i += 1) {
    back();
    await until(inFront, 'the app', 12).catch(() => {});
  }
  expect(inFront(), 'The app did not come back after the picker was closed.');
}

// Web side: a small client for the WebView's debugging port.
const HELPERS = `globalThis.sw = {
  async wait(find, what) {
    for (let i = 0; i < 100; i += 1) { const found = find(); if (found) return found; await new Promise((resolve) => setTimeout(resolve, 100)); }
    throw new Error('The page never showed: ' + what);
  },
  text: (selector) => [...document.querySelectorAll(selector)].map((element) => element.innerText).join(' '),
  has: (selector, text) => sw.wait(() => sw.text(selector).includes(text), text),
  async click(name, scope = 'body') {
    const match = (button) => !button.disabled && (button.getAttribute('aria-label') === name || button.textContent.trim() === name);
    (await sw.wait(() => [...document.querySelectorAll(scope + ' button')].find(match), 'button ' + name)).click();
  },
  async fill(label, value) {
    const own = (element) => [...element.childNodes].filter((node) => node.nodeType === 3).map((node) => node.data).join('').trim() || element.querySelector('span')?.textContent.trim();
    const field = await sw.wait(() => [...document.querySelectorAll('label')].find((element) => own(element) === label)?.querySelector('input, select'), 'field ' + label);
    sw.put(field, value);
  },
  put(field, value) {
    field.value = value;
    for (const type of ['input', 'change']) field.dispatchEvent(new Event(type, { bubbles: true }));
  }
};`;

let socket;
let calls;

async function send(method, params = {}, limit = 20000) {
  const id = calls.next += 1;
  socket.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${method} did not answer.`)), limit);
    calls.set(id, (answer) => { clearTimeout(timer); resolve(answer); });
  });
}

async function page(code, limit) {
  const { result, error } = await send('Runtime.evaluate', { expression: `(async () => { ${code} })()`, awaitPromise: true, returnByValue: true, userGesture: true }, limit);
  if (error) throw new Error(error.message);
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description?.split('\n')[0] ?? 'The page threw an error.');
  return result.result.value;
}

async function connect() {
  const pid = await until(() => quiet(`pidof ${PACKAGE}`).trim(), 'the app process');
  adb('forward', `tcp:${PORT}`, `localabstract:webview_devtools_remote_${pid}`);
  const target = await until(async () => {
    try {
      return (await (await fetch(`http://127.0.0.1:${PORT}/json`)).json()).find(({ type, url }) => type === 'page' && url.startsWith('https://localhost'));
    } catch {
      return null;
    }
  }, 'the WebView', 10);
  socket?.close();
  socket = new WebSocket(target.webSocketDebuggerUrl.replace(/^ws:\/\/[^/]*/, `ws://127.0.0.1:${PORT}`));
  calls = Object.assign(new Map(), { next: 0 });
  socket.addEventListener('message', ({ data }) => { const answer = JSON.parse(data); calls.get(answer.id)?.(answer); });
  await new Promise((resolve, reject) => { socket.addEventListener('open', resolve); socket.addEventListener('error', () => reject(new Error('The WebView refused the connection.'))); });
}

// WebView can replace the page while it opens, and code in the old page never answers. So this asks again on a new connection
// until the whole page is there. The app must manage that within the limit.
async function open() {
  shell(`am start -W -n ${PACKAGE}/.MainActivity`);
  const started = Date.now();
  let shown = false;
  while (!shown) {
    expect(Date.now() - started < 45000, 'The app did not open within 45 seconds.');
    try {
      await connect();
      shown = await page("return document.readyState === 'complete' && Boolean(document.querySelector('nav button'));", 4000);
    } catch {
      shown = false;
    }
    if (!shown) await sleep(500);
  }
  const seconds = ((Date.now() - started) / 1000).toFixed(1);
  await page(`${HELPERS} await new Promise((resolve) => setTimeout(resolve, 2500));`);
  return `${seconds} s`;
}

const dock = (name) => page(`await sw.click('${name}', 'nav');`);
const drawer = (name) => page(`if (!document.querySelector('[data-drawer]')) await sw.click('Open menu'); await sw.click('${name}', '[data-drawer]');`);
const reaches = (url) => page(`try { await fetch('${url}', { mode: 'no-cors', cache: 'no-store' }); return true; } catch { return false; }`);

// A failed step is reported at the end, so one run shows every problem. The app restarts before the next step.
async function step(name, work) {
  try {
    quiet('logcat -b all -c');
    const detail = await work();
    passed.push(detail ? `${name}: ${detail}` : name);
    console.log(`ok   ${passed.at(-1)}`);
  } catch (error) {
    const crash = quiet('logcat -d -s AndroidRuntime:E Capacitor/Console:E chromium:E').split('\n').slice(-12).join(' / ');
    const seen = screen().map(({ text }) => text).filter(Boolean).slice(0, 30).join(' | ');
    failed.push(`${name}: ${error.message}\nScreen: ${seen}\nEnded: ${ending()}\nLog: ${crash}`);
    console.log(`FAIL ${failed.at(-1)}`);
    quiet(`am force-stop ${PACKAGE}`);
    if (socket) await open().catch(() => {});
  }
}

const arm = process.env.ARM;
const run = (c, a, o = {}) => execFileSync(c, a, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], ...o });
function repack() {
  const tools = `${process.env.ANDROID_HOME}/build-tools`; const bin = `${tools}/${readdirSync(tools).sort().at(-1)}`;
  run('keytool', ['-genkeypair', '-keystore', 'k.jks', '-storepass', 'android', '-keypass', 'android', '-alias', 'a', '-keyalg', 'RSA', '-dname', 'CN=T', '-validity', '99']);
  mkdirSync('w', { recursive: true }); run('unzip', ['-q', '-o', join(folder, 'app-offline-debug.apk'), 'assets/public/*', '-d', 'w']); copyFileSync(join(folder, 'app-offline-debug.apk'), 'u.apk');
  let hits = 0;
  for (const f of readdirSync('w/assets/public/assets').filter((x) => x.endsWith('.js'))) { const p = `w/assets/public/assets/${f}`; const s = readFileSync(p, 'latin1'); hits += s.split('webgl2').length - 1; if (arm === 'nogl') writeFileSync(p, s.replaceAll('webgl2', 'webglX'), 'latin1'); }
  run('zip', ['-q', '-r', '../u.apk', 'assets/public/assets'], { cwd: 'w' }); run(`${bin}/zipalign`, ['-f', '-p', '4', 'u.apk', 't.apk']); run(`${bin}/apksigner`, ['sign', '--ks', 'k.jks', '--ks-pass', 'pass:android', 't.apk']); return hits;
}
async function wholeApp() {
  quiet(`pm uninstall ${PACKAGE}`); const hits = repack(); adb('install', 't.apk'); const times = []; let bad = 0; let mode = '';
  for (let n = 0; n < 9; n += 1) {
    quiet(`am force-stop ${PACKAGE}`); quiet('am force-stop com.google.android.documentsui'); quiet('am force-stop com.android.documentsui');
    try {
      await open(); mode = await page("return document.querySelector('[data-underlay]').dataset.underlay;"); await drawer('Backup'); await page("await sw.click('Export backup');"); const t0 = Date.now(); await leavePicker(); await page('return 1;'); times.push(Date.now() - t0);
    } catch (error) { bad += 1; times.push(error.message.slice(0, 40)); }
  }
  const drop = quiet('dumpsys dropbox --print data_app_anr').split(/^=+$/m).filter((x) => x.includes(`Process: ${PACKAGE}`) || x.includes(`(${PACKAGE}`));
  annotate('notice', 'Compare', `${arm}, ${mode}, replaced ${hits}: frozen ${drop.length}, failed ${bad} of 9. ${times.join(' ')}`);
  if (drop.length) {
    const lines = drop.at(-1).split('\n'); const names = ['main', 'RenderThread', 'Chrome_InProcGpuThread', 'hwuiTask0', 'CrGpuMain'];
    const block = (name) => { const at = lines.findIndex((l) => l.startsWith(`"${name}"`)); if (at < 0) return `${name}: none`; const end = lines.findIndex((l, k) => k > at && !l.trim()); return `${name}: ` + lines.slice(at, end).filter((l) => /native: #|^  at /.test(l)).slice(0, 16).map((l) => l.replace(/.*pc \S+\s+\S*\//, '').replace(/\(BuildId.*/, '').trim().slice(0, 110)).join('\n   '); };
    for (const n of names.slice(0, 3)) annotate('notice', `Stack ${n}`, block(n));
    annotate('notice', 'Threads', lines.filter((l) => /^"/.test(l)).map((l) => l.slice(0, 40)).join(' '));
  }
}

// The release APKs cannot be debugged, so this reads the screen instead.
const starts = (variant) => step(`release ${variant} APK installs and opens`, async () => {
  quiet(`pm uninstall ${PACKAGE}`);
  adb('install', join(folder, `stitch-wright-${variant}.apk`));
  shell(`am start -W -n ${PACKAGE}/.MainActivity`);
  await until(() => screen().some(({ text }) => text.includes('Count every stitch before you cast on.')), 'the first screen');
  expect(inFront(), 'The app is not in front.');
  expect(!quiet('logcat -d -s AndroidRuntime:E').includes(PACKAGE), 'The app crashed.');
});

// Google's WebView borrows fonts from Google Play services while any app starts. Play services updates itself on a new emulator,
// and Android then stops every app that is still connected to it, so it is turned off here.
quiet('pm disable-user --user 0 com.google.android.gms');
// Without its dialogs, Android closes a frozen app at once. That still fails the test if it is this app, but not if it is another one.
quiet('settings put global hide_error_dialogs 1');
// A new emulator stays busy for a while after it has started.
await until(() => Number(quiet('cat /proc/loadavg').split(' ')[0]) < 4, 'the device to settle', 240).catch(() => {});

try {
  await wholeApp();
} catch (error) {
  failed.push(error.stack);
}
annotate('notice', 'APK test', `${passed.length} passed\n${passed.join('\n')}`);
for (const problem of failed) annotate('error', 'APK test', problem);
process.exit(failed.length ? 1 : 0);
