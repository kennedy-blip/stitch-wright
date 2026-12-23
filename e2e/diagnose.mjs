// Temporary: finds the code that connects the app to the Google Play services font provider.
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
const P = 'com.stitchwright.app';
const adb = (...a) => { try { return execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return `ERR ${e.message.slice(0, 300)} ${e.stdout ?? ''}`; } };
const sh = (c) => adb('shell', c);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const note = (title, text) => console.log(`::notice title=${title}::${String(text).slice(0, 6000).replaceAll('%', '%25').replaceAll('\r', '').replaceAll('\n', '%0A')}`);
const holders = () => sh('dumpsys activity providers').split('\n').filter((l) => /FontsProvider|stitch|webview_shell/.test(l)).map((l) => l.trim().slice(0, 200)).join('\n');
const alive = (p) => (sh(`pidof ${p}`).trim() ? 'alive' : 'gone');

const tools = `${process.env.ANDROID_HOME}/build-tools`;
const aapt = `${tools}/${readdirSync(tools).sort().at(-1)}/aapt2`;
for (const f of ['old', 'new']) {
  let x; try { x = execFileSync(aapt, ['dump', 'xmltree', '--file', 'AndroidManifest.xml', `${f}/stitch-wright-offline.apk`], { encoding: 'utf8' }); } catch (e) { x = `ERR ${e.message}`; }
  note(`manifest ${f}`, x.split('\n').filter((l) => /androidx|provider|ERR/.test(l)).map((l) => l.trim()).join('\n'));
}
await sleep(60000);

// 1. The plain WebView shell that ships with the emulator.
const shell = sh('pm list packages').split('\n').filter((l) => /webview/.test(l)).join(' ');
sh("am start -W -n org.chromium.webview_shell/.WebViewBrowserActivity -a android.intent.action.VIEW -d 'data:text/html,hello'"); await sleep(8000);
note('plain WebView', `${shell}\nbefore ${alive('org.chromium.webview_shell')}\n${holders()}`);
sh('am force-stop com.google.android.gms'); await sleep(4000);
note('plain WebView after restart', alive('org.chromium.webview_shell'));

// 2. The new APK, once it is quiet for a while: is the connection lasting?
adb('install', 'new/app-offline-debug.apk');
for (const wait of [3000, 8000, 30000]) {
  sh(`am force-stop ${P}`); await sleep(20000); sh(`am start -W -n ${P}/.MainActivity`); await sleep(wait);
  const held = holders(); sh('am force-stop com.google.android.gms'); await sleep(4000);
  note(`app after ${wait} ms`, `${alive(P)}\n${held}`);
}

// 3. A full method trace of the start.
sh(`am force-stop ${P}`); await sleep(20000);
sh(`am start -W -P /data/local/tmp/start.trace -n ${P}/.MainActivity`); await sleep(9000);
sh(`am profile stop ${P}`); await sleep(5000);
note('trace pull', adb('pull', '/data/local/tmp/start.trace', 'start.trace'));
const file = readFileSync('start.trace');
const head = file.indexOf('*end\n') + 5; const text = file.subarray(0, head).toString('latin1');
const section = (n) => text.split(`*${n}\n`)[1]?.split('\n*')[0].split('\n') ?? [];
const methods = new Map(section('methods').map((l) => { const [id, c, m] = l.split('\t'); return [Number.parseInt(id, 16), `${c}.${m}`]; }));
const threads = new Map(section('threads').map((l) => { const [id, n] = l.split('\t'); return [Number(id), n]; }));
note('font classes', [...new Set([...methods.values()].filter((m) => /font/i.test(m)))].slice(0, 60).join('\n'));
const data = file.subarray(head); const version = data.readUInt16LE(4); const from = data.readUInt16LE(6); const size = version >= 3 ? data.readUInt16LE(16) : version === 2 ? 10 : 9;
const stacks = new Map(); const seen = new Set();
for (let at = from; at + size <= data.length; at += size) {
  const thread = data.readUInt16LE(at); const raw = data.readUInt32LE(at + 2); const id = (raw & ~3) >>> 0; const action = raw & 3;
  const stack = stacks.get(thread) ?? stacks.set(thread, []).get(thread);
  if (action === 0) { stack.push(id); const name = methods.get(id) ?? ''; if (/acquire\w*Provider|FontsContract|FontProvider/.test(name)) seen.add(`[${threads.get(thread)}] ${stack.slice(-22).map((i) => methods.get(i) ?? i).reverse().join(' < ')}`); } else stack.pop();
}
const found = [...seen]; note('trace summary', `version ${version}, methods ${methods.size}, stacks ${found.length}`);
for (const s of found.filter((x) => /font/i.test(x)).slice(0, 3)) note('font call', s.slice(0, 4000));
if (!found.some((x) => /font/i.test(x))) note('provider call', found.slice(0, 4).join('\n\n'));
