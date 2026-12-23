// Temporary: finds which page content makes WebView use the Google Play services font provider.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
const P = 'com.stitchwright.app';
const run = (c, a, o = {}) => { try { return execFileSync(c, a, { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'], ...o }); } catch (e) { return `ERR ${e.message.slice(0, 300)} ${e.stdout ?? ''}`; } };
const adb = (...a) => run('adb', a); const sh = (c) => adb('shell', c);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const note = (title, text) => console.log(`::notice title=${title}::${String(text).slice(0, 14000).replaceAll('%', '%25').replaceAll('\r', '').replaceAll('\n', '%0A')}`);
const link = (p) => { const l = sh('dumpsys activity providers').split('\n').map((x) => x.trim()); const i = l.findIndex((x) => /ContentProviderRecord.*FontsProvider/.test(x)); if (i < 0) return ''; const end = l.findIndex((x, k) => k > i && /ContentProviderRecord/.test(x)); return l.slice(i, end < 0 ? undefined : end).find((x) => x.startsWith('->') && x.includes(p)) ?? ''; };
const tools = `${process.env.ANDROID_HOME}/build-tools`; const bin = `${tools}/${readdirSync(tools).sort().at(-1)}`;
run('keytool', ['-genkeypair', '-keystore', 'k.jks', '-storepass', 'android', '-keypass', 'android', '-alias', 'a', '-keyalg', 'RSA', '-dname', 'CN=T', '-validity', '99']);
mkdirSync('w', { recursive: true }); run('unzip', ['-q', '-o', 'new/app-offline-debug.apk', 'assets/public/*', '-d', 'w']);
const pub = 'w/assets/public'; const real = readFileSync(`${pub}/index.html`, 'utf8'); const cssName = readdirSync(`${pub}/assets`).find((f) => f.endsWith('.css')); const css = readFileSync(`${pub}/assets/${cssName}`, 'utf8');
const strip = css.replace(/font:([^;}]*?) system-ui[^;}]*/g, 'font:$1 sans-serif').replace(/ui-monospace[^;}]*/g, 'monospace').replace(/system-ui[^;}]*/g, 'sans-serif');
const page = (body) => `<!doctype html><meta charset=utf-8>${body}`;
const variants = {
  plain: [page('<p>hello'), css], 'real app': [real, css], 'real app, generic fonts': [real, strip],
  'system-ui': [page('<p style="font-family:system-ui">hello'), css], 'Segoe UI': [page('<p style="font-family:\'Segoe UI\',sans-serif">hello'), css], Roboto: [page('<p style="font-family:Roboto">hello'), css],
  'mono stack': [page('<p style="font-family:ui-monospace,\'SF Mono\',Menlo,monospace">hello'), css], symbols: [page('<p>&#8593;&#8635;&#9776;&#10003;&#128512;'), css]
};
await sleep(45000); const rows = [`css fonts: ${(css.match(/font(-family)?:[^;}]*/g) ?? []).filter((x) => /[a-z]/i.test(x)).slice(0, 12).join(' ; ')}`];
for (const [name, [html, style]] of Object.entries(variants)) {
  writeFileSync(`${pub}/index.html`, html); writeFileSync(`${pub}/assets/${cssName}`, style);
  rmSync('t.apk', { force: true }); copyFileSync('new/app-offline-debug.apk', 'u.apk');
  const zip = run('zip', ['-q', '../u.apk', 'assets/public/index.html', `assets/public/assets/${cssName}`], { cwd: 'w' });
  run(`${bin}/zipalign`, ['-f', '-p', '4', 'u.apk', 't.apk']); const sign = run(`${bin}/apksigner`, ['sign', '--ks', 'k.jks', '--ks-pass', 'pass:android', 't.apk']);
  sh(`pm uninstall ${P}`); const inst = adb('install', 't.apk'); await sleep(2500);
  sh('logcat -b events -c'); sh(`am start -W -n ${P}/.MainActivity`); const links = new Set();
  for (let i = 0; i < 12; i += 1) { const l = link(P); if (l) links.add(l.replace(/.*\/u0a\d+ /, '')); await sleep(400); }
  sh('am force-stop com.google.android.gms'); await sleep(3500);
  const kill = /am_kill[^\n]*FontsProvider/.test(sh('logcat -b events -d'));
  sh('uiautomator dump /data/local/tmp/u.xml'); const shown = [...sh('cat /data/local/tmp/u.xml').matchAll(/text="([^"]+)"/g)].map((m) => m[1]).slice(0, 3).join('|').slice(0, 60);
  rows.push(`${name}: links [${[...links].join(', ')}] killed ${kill} shows [${shown}] ${/ERR/.test(zip + sign + inst) ? (zip + sign + inst).slice(0, 200) : ''}`);
}
note('variants', rows.join('\n'));
