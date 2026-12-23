// Drives the built APKs on a connected Android device or emulator through adb. CI runs it before a release.
// Usage: node e2e/android-apk.mjs <folder with the four APKs>
import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync } from 'node:fs';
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
  const events = lines('logcat -b events -d', /am_(kill|proc_start|proc_died|crash|anr)|wm_(finish|destroy|relaunch|set_resumed)/).filter((line) => line.includes(PACKAGE)).slice(-8);
  const frozen = lines('logcat -d -s ActivityManager:E', /ANR in|Reason:|Load:|% (TOTAL|\d+\/)/).slice(0, 12);
  return [`running ${quiet(`pidof ${PACKAGE}`).trim() || 'no'}`, ...exit, ...events, ...frozen].join(' / ');
}

// Android rebuilds the screen of an open app when the text size or the colours of the system change. Its page is then a new one.
const rebuilt = () => quiet('logcat -b events -d').split('\n').some((line) => line.includes('wm_relaunch') && line.includes(PACKAGE));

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

async function send(method, params = {}, limit = 60000) {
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

// Code in a page that was replaced never answers. So this asks again on a new connection until the whole page is there.
// The app must manage that within the limit. After a rebuild, the old page can still be there for a moment; only a new one has no helpers.
async function opened(ready = 'true') {
  const started = Date.now();
  let shown = false;
  while (!shown) {
    expect(Date.now() - started < 90000, 'The app did not open within 90 seconds.');
    try {
      await connect();
      shown = await page(`return ${ready} && document.readyState === 'complete' && Boolean(document.querySelector('nav button'));`, 4000);
    } catch {
      shown = false;
    }
    if (!shown) await sleep(500);
  }
  const seconds = () => ((Date.now() - started) / 1000).toFixed(1);
  const loaded = seconds();
  await page(`${HELPERS} await new Promise((resolve) => setTimeout(resolve, 2500));`);
  return `loaded after ${loaded} s, ready after ${seconds()} s`;
}

// The events log starts again here and not at each step, because Android can note a rebuild just before the page goes.
async function open() {
  quiet('logcat -b events -c');
  shell(`am start -W -n ${PACKAGE}/.MainActivity`);
  return opened();
}

const dock = (name) => page(`await sw.click('${name}', 'nav');`);
const drawer = (name) => page(`if (!document.querySelector('[data-drawer]')) await sw.click('Open menu'); await sw.click('${name}', '[data-drawer]');`);
const reaches = (url) => page(`try { await fetch('${url}', { mode: 'no-cors', cache: 'no-store' }); return true; } catch { return false; }`);

// A failed step is reported at the end, so one run shows every problem. The app restarts before the next step.
// A new emulator still picks its colours from the wallpaper while the first steps run. If the log shows that Android rebuilt the screen
// since the app was opened, a failed step runs once more and the report says so.
async function step(name, work, mayRepeat = true) {
  try {
    quiet('logcat -c');
    const detail = await work();
    passed.push(detail ? `${name}: ${detail}` : name);
    console.log(`ok   ${passed.at(-1)}`);
  } catch (error) {
    if (mayRepeat && rebuilt()) {
      console.log(`again ${name}: ${error.message}`);
      return step(`${name} (run again, because Android rebuilt the screen)`, async () => { await open(); return work(); }, false);
    }
    const crash = quiet('logcat -d -s AndroidRuntime:E Capacitor/Console:E chromium:E').split('\n').slice(-12).join(' / ');
    const seen = screen().map(({ text }) => text).filter(Boolean).slice(0, 30).join(' | ');
    const age = socket ? await connect().then(() => page('return `${Math.round(performance.now())} ms old, helpers ${typeof globalThis.sw}`;', 4000)).catch((problem) => problem.message) : 'not read';
    failed.push(`${name}: ${error.message}\nPage: ${age}\nScreen: ${seen}\nEnded: ${ending()}\nLog: ${crash}`);
    console.log(`FAIL ${failed.at(-1)}`);
    quiet(`am force-stop ${PACKAGE}`);
    if (socket) await open().catch(() => {});
  }
  return undefined;
}

async function wholeApp() {
  quiet(`pm uninstall ${PACKAGE}`);
  quiet('rm -f /sdcard/Download/stitch-wright-*');
  adb('install', join(folder, 'app-offline-debug.apk'));

  await step('first start', open);
  await step('native status', async () => {
    await page(`await sw.fill('Presentation role', 'admin');`);
    await dock('Inspector');
    await page(`await sw.has('[data-inspector=gate]', 'Android permissions');`);
    const rows = await page(`return Object.fromEntries([...document.querySelectorAll('[data-inspector=gate] tr')].map((row) => [row.cells[0].innerText, row.cells[1].innerText]));`);
    const state = await page(`return sw.text('[data-gate]');`);
    expect(rows['Android file bridge'] === 'Available', 'The file bridge is not available.');
    expect(rows['Android permissions'] === 'None', `The app holds ${rows['Android permissions']}.`);
    expect(state !== 'RESTRICTED', 'Storage or encryption is missing.');
    return `${state}, Android ${rows.Android}`;
  });
  await step('no network in the offline app', async () => expect(!(await reaches('https://github.com')), 'The offline app reached the network.'));
  await step('swatch and pattern', async () => {
    await dock('Gauge Lab');
    await page(`for (const [key, value] of [['stitches', 24], ['spanMm', 101], ['rows', 34]]) sw.put(document.querySelector('[data-swatch=' + key + ']'), value);
      await sw.has('[data-gauge]', '23.76'); await sw.click('Start a pattern with this gauge');
      await sw.fill('Name', 'Pocket Hat'); await sw.fill('Start stitches', '96'); await sw.click('Save'); await sw.has('[data-toast]', 'Saved Pocket Hat');`);
  });
  await step('chart painted by touch', async () => {
    await dock('Chart Studio');
    await page(`await sw.fill('Chart name', 'Touch test'); await sw.fill('Stitches (columns)', '6'); await sw.fill('Rows', '4'); await sw.click('Create chart');
      (await sw.wait(() => document.querySelector('[data-symbol=P]'), 'the palette')).click();
      document.querySelector('[data-chart-grid]').scrollIntoView({ block: 'center' }); await new Promise((resolve) => setTimeout(resolve, 600));`);
    const spot = await page(`const box = document.querySelector('[data-chart-grid]').getBoundingClientRect(); return { x: box.left, y: box.top, wide: box.width, high: box.height, scale: devicePixelRatio };`);
    const web = await until(() => screen().find(({ type }) => type === 'android.webkit.WebView'), 'the WebView bounds', 20);
    const at = (x, y) => `${Math.round(web.left + (spot.x + x) * spot.scale)} ${Math.round(web.top + (spot.y + y) * spot.scale)}`;
    // The row labels are 112 px wide and the column labels 22 px high; a cell is 28 px. This crosses three cells of the top row.
    shell(`input swipe ${at(126, 36)} ${at(182, 36)} 600`);
    await page(`await sw.wait(() => /p[1-9]/.test(sw.text('[data-written]')), 'purl stitches after the swipe'); await sw.click('Save'); await sw.has('[data-toast]', 'Saved Touch test');`);
    return page(`return sw.text('[data-written]').replace(/\\s+/g, ' ');`);
  });
  await step('an unsaved pattern survives a new text size and new colours', async () => {
    const colours = { 'android.theme.customization.system_palette': 'B3261E', 'android.theme.customization.accent_color': 'B3261E', 'android.theme.customization.color_source': 'preset' };
    await dock('Patterns');
    await page(`await sw.click('All patterns'); await sw.click('New pattern'); await sw.fill('Start stitches', '77');`);
    await sleep(1000);
    for (const [what, change] of [
      ['larger text', 'settings put system font_scale 1.3'],
      ['new colours', `settings put secure theme_customization_overlay_packages '${JSON.stringify(colours)}'`],
      ['normal text', 'settings put system font_scale 1.0']
    ]) {
      quiet('logcat -b events -c');
      shell(change);
      await until(rebuilt, `Android to rebuild the screen for ${what}`);
      await opened('!globalThis.sw');
      await page(`await sw.wait(() => [...document.querySelectorAll('main input')].some((field) => field.value === '77'), 'the draft after ${what}');`);
    }
    await page(`await sw.fill('Name', 'Kept Draft'); await sw.fill('Stitches per 10 cm', '20'); await sw.fill('Rows per 10 cm', '28'); await sw.click('Save'); await sw.has('[data-toast]', 'Saved Kept Draft');`);
  }, false);
  await step('a cancelled save leaves no file and no error', async () => {
    await drawer('Backup');
    await page(`await sw.click('Export backup');`);
    await leavePicker();
    await page(`await sw.wait(() => !sw.text('[data-drawer]').includes('Building the backup'), 'the end of the export');`);
    expect(await page(`return Boolean(document.querySelector('[data-drawer]'));`), 'The drawer closed together with the picker.');
    expect(!(await page(`return sw.text('[data-exported]');`)), 'A cancelled export was reported as done.');
    expect(!quiet('ls /sdcard/Download').includes('stitch-wright-'), 'A cancelled export left a file.');
  });
  let name;
  await step('backup saved through the system picker', async () => {
    name = await page(`return 'stitch-wright-' + new Date().toISOString().slice(0, 10) + '.zip';`);
    await drawer('Backup');
    await page(`await sw.click('Export backup');`);
    await tapInPicker(({ id, text, enabled }) => enabled && (id === 'android:id/button1' || /^save$/i.test(text)), 'the Save button');
    await page(`await sw.has('[data-exported]', 'Exported');`);
    rmSync(name, { force: true });
    adb('pull', `/sdcard/Download/${name}`, name);
    const files = unzipSync(readFileSync(name));
    rmSync(name);
    expect(strFromU8(files['manifest.json']).includes('exportedAt'), 'The saved backup has no manifest.');
    return `${Object.keys(files).length} files in ${name}`;
  });
  await step('reset, then restore from the saved file', async () => {
    await drawer('Backup');
    await page(`const phrase = document.querySelector('[data-reset-phrase]'); sw.put(phrase, 'RESET STITCH-WRIGHT'); await sw.click('Reset vault');
      (await sw.wait(() => document.querySelector('[data-confirm]'), 'the confirmation')).click(); await new Promise((resolve) => setTimeout(resolve, 1500));`);
    await drawer('Patterns');
    await page(`await sw.has('[data-drawer]', 'No patterns saved yet.');`);
    await drawer('Backup');
    await page(`await sw.click('Choose a backup file');`);
    await tapInPicker(({ text }) => text === name, `${name} in the picker`);
    await page(`await sw.has('[data-restore-report]', 'Every file matches its checksum.'); await sw.click('Merge backup'); await sw.has('[data-toast]', 'Restore finished');`);
    await drawer('Patterns');
    await page(`await sw.has('[data-drawer]', 'Pocket Hat');`);
  });
  await step('the Back button closes the drawer, leaves the chart, then exits', async () => {
    await drawer('Patterns');
    back();
    await page(`await sw.wait(() => !document.querySelector('[data-drawer]'), 'a closed drawer');`);
    await dock('Chart Studio');
    back();
    await page(`await sw.wait(() => document.querySelector('nav button[aria-current]')?.textContent.trim() === 'Patterns', 'the Patterns workspace');`);
    expect(inFront(), 'The app closed too early.');
    back();
    await until(() => !inFront(), 'the app to close', 20);
  });
  await step('data survives a forced stop', async () => {
    shell(`am force-stop ${PACKAGE}`);
    await open();
    await dock('Patterns');
    await page(`await sw.has('[data-pattern-list]', 'Pocket Hat');`);
    await dock('Chart Studio');
    await page(`await sw.has('[data-chart-list]', 'Touch test');`);
  });
  await step('the sync app reaches the network and keeps the data', async () => {
    adb('install', '-r', join(folder, 'app-sync-debug.apk'));
    await open();
    expect(await reaches('https://github.com'), 'The sync app could not reach the network.');
    await dock('Patterns');
    await page(`await sw.has('[data-pattern-list]', 'Pocket Hat');`);
  });
  socket.close();
  socket = null;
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

// An emulator in CI draws in software, and its graphics driver can stop for more than the 5 seconds that Android allows an app.
// This is Android's own setting for slow hardware. It takes effect when the system restarts.
adb('root');
adb('wait-for-device');
shell('setprop ro.hw_timeout_multiplier 6');
expect(shell('getprop ro.hw_timeout_multiplier').trim() === '6', 'The timeout setting was refused.');
shell('setprop sys.boot_completed 0');
shell('stop');
shell('start');
await until(() => quiet('getprop sys.boot_completed').trim() === '1', 'the system to restart', 360);
await until(() => quiet('pm path android').includes('package:'), 'the package service', 120);
adb('unroot');
adb('wait-for-device');

// Google's WebView borrows fonts from Google Play services while any app starts. Play services updates itself on a new emulator,
// and Android then stops every app that is still connected to it, so it is turned off here.
quiet('pm disable-user --user 0 com.google.android.gms');
// Without its dialogs, Android closes a frozen app at once. That still fails the test if it is this app, but not if it is another one.
quiet('settings put global hide_error_dialogs 1');
// A new emulator stays busy for a while after it has started.
await until(() => Number(quiet('cat /proc/loadavg').split(' ')[0]) < 4, 'the device to settle', 240).catch(() => {});

try {
  await wholeApp();
  for (const variant of ['offline', 'sync']) await starts(variant);
} catch (error) {
  failed.push(error.stack);
}
annotate('notice', 'APK test', `${passed.length} passed\n${passed.join('\n')}`);
for (const problem of failed) annotate('error', 'APK test', problem);
process.exit(failed.length ? 1 : 0);
