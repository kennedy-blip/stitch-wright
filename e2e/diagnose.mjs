// Temporary: finds the code that connects the app to the Google Play services font provider.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
const P = 'com.stitchwright.app'; const W = 'org.chromium.webview_shell';
const run = (c, a) => { try { return execFileSync(c, a, { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return `ERR ${e.message.slice(0, 300)} ${e.stdout ?? ''}`; } };
const adb = (...a) => run('adb', a); const sh = (c) => adb('shell', c);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const note = (title, text) => console.log(`::notice title=${title}::${String(text).slice(0, 14000).replaceAll('%', '%25').replaceAll('\r', '').replaceAll('\n', '%0A')}`);
const link = (p) => { const l = sh('dumpsys activity providers').split('\n').map((x) => x.trim()); const i = l.findIndex((x) => /ContentProviderRecord.*FontsProvider/.test(x)); const end = l.findIndex((x, k) => k > i && /ContentProviderRecord/.test(x)); return l.slice(i, end < 0 ? undefined : end).find((x) => x.startsWith('->') && x.includes(p)) ?? 'no link'; };

run('unzip', ['-q', 'new/app-offline-debug.apk', 'assets/public/*', '-d', 'site']);
const root = 'site/assets/public'; mkdirSync(`${root}/t`, { recursive: true });
const pages = {
  plain: '<p>hello', systemui: '<p style="font-family:system-ui">hello', roboto: '<p style="font-family:Roboto">hello', segoe: '<p style="font-family:\'Segoe UI\'">hello', sfmono: '<p style="font-family:ui-monospace,\'SF Mono\',Menlo">hello',
  local: '<style>@font-face{font-family:x;src:local("Nope")}</style><p style="font-family:x">hello', emoji: '<p>&#128512;', arrows: '<p>&#8593;&#8635;&#9776;', input: '<input value=hello><select><option>a</select>', canvas2d: '<canvas></canvas><script>document.querySelector("canvas").getContext("2d").fillText("a",9,9)</script>', webgl: '<canvas></canvas><script>document.querySelector("canvas").getContext("webgl2")</script>'
};
for (const [k, v] of Object.entries(pages)) writeFileSync(`${root}/t/${k}.html`, `<!doctype html><meta charset=utf-8>${v}`);
spawn('python3', ['-m', 'http.server', '4173', '-d', root], { stdio: 'ignore', detached: true }).unref();
adb('reverse', 'tcp:4173', 'tcp:4173'); await sleep(45000);
const rows = [];
for (const path of ['t/plain.html', 't/segoe.html', 't/local.html', 't/emoji.html', 't/webgl.html', 'index.html']) {
  sh(`am force-stop ${W}`); await sleep(1500);
  sh(`am start -W -n ${W}/.WebViewBrowserActivity -a android.intent.action.VIEW -d 'http://localhost:4173/${path}'`); await sleep(5000);
  sh('uiautomator dump /data/local/tmp/u.xml'); const shown = [...sh('cat /data/local/tmp/u.xml').matchAll(/text="([^"]+)"/g)].map((m) => m[1]).slice(0, 5).join('|').slice(0, 90);
  rows.push(`${path}: ${link(W)} [${shown}]`);
}
note('pages in the plain WebView', rows.join('\n'));
sh(`am force-stop ${W}`);

adb('install', 'new/app-offline-debug.apk');
sh(`am start -W --start-profiler /data/local/tmp/start.trace --streaming -n ${P}/.MainActivity`); await sleep(15000);
const linked = link(P); sh(`am profile stop ${P}`); await sleep(6000); adb('pull', '/data/local/tmp/start.trace', 'start.trace');
const file = readFileSync('start.trace'); const head = file.indexOf('*end\n') + 5; const text = file.subarray(0, head).toString('latin1');
const section = (n) => text.split(`*${n}\n`)[1]?.split('\n*')[0].split('\n') ?? [];
const methods = new Map(section('methods').map((l) => { const [id, c, m] = l.split('\t'); return [Number.parseInt(id, 16), `${c}.${m}`]; }));
const threads = new Map(section('threads').map((l) => { const [id, n] = l.split('\t'); return [Number(id), n]; }));
const data = file.subarray(head); const version = data.readUInt16LE(4); const from = data.readUInt16LE(6); const size = version >= 3 ? data.readUInt16LE(16) : version === 2 ? 10 : 9;
const stacks = new Map(); const seen = new Set();
for (let at = from; at + size <= data.length; at += size) {
  const thread = data.readUInt16LE(at); const raw = data.readUInt32LE(at + 2); const id = (raw & ~3) >>> 0;
  const stack = stacks.get(thread) ?? stacks.set(thread, []).get(thread);
  if ((raw & 3) === 0) { stack.push(id); if (/acquire(Unstable)?(ContentProviderClient|Provider)$/.test(methods.get(id) ?? '')) seen.add(`[${threads.get(thread)}] ${stack.slice(-26).map((i) => methods.get(i) ?? i).reverse().join('\n  < ')}`); } else stack.pop();
}
const found = [...seen];
note('trace', `${linked}\nmethods ${methods.size}, stacks ${found.length}\n${[...new Set([...methods.values()].filter((m) => /FontsContract|FontLookup|FontRequest|FontProvider|EmojiCompat/.test(m)))].slice(0, 40).join('\n')}`);
const own = found.filter((x) => !/Settings\$/.test(x)); const font = own.filter((x) => /Font|gms/i.test(x));
note('callers', `${font.length} of ${own.length} of ${found.length}\n${(font.length ? font : own).slice(0, 3).join('\n\n')}\n\n== every root\n${[...new Set(own.map((x) => x.split('\n  < ').filter((m) => !/^(\[|android\.(app|content)|java|androidx\.startup)/.test(m)).slice(0, 3).join(' < ')))].slice(0, 25).join('\n')}`);
