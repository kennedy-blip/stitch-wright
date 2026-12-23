// Temporary: finds the code that connects the app to the Google Play services font provider.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
const P = 'com.stitchwright.app';
const run = (c, a) => { try { return execFileSync(c, a, { encoding: 'utf8', maxBuffer: 1 << 28, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return `ERR ${e.message.slice(0, 300)} ${e.stdout ?? ''}`; } };
const adb = (...a) => run('adb', a); const sh = (c) => adb('shell', c);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const note = (title, text) => console.log(`::notice title=${title}::${String(text).slice(0, 14000).replaceAll('%', '%25').replaceAll('\r', '').replaceAll('\n', '%0A')}`);
const link = (p) => { const l = sh('dumpsys activity providers').split('\n').map((x) => x.trim()); const i = l.findIndex((x) => /ContentProviderRecord.*FontsProvider/.test(x)); const end = l.findIndex((x, k) => k > i && /ContentProviderRecord/.test(x)); return l.slice(i, end < 0 ? undefined : end).find((x) => x.startsWith('->') && x.includes(p)) ?? 'no link'; };
try {
  await sleep(30000);
  adb('install', 'new/app-offline-debug.apk');
  sh(`am start -W --start-profiler /data/local/tmp/start.trace --streaming -n ${P}/.MainActivity`); await sleep(25000);
  const linked = link(P); sh(`am profile stop ${P}`); await sleep(8000);
  const size0 = adb('pull', '/data/local/tmp/start.trace', 'start.trace').trim();
  const data = readFileSync('start.trace');
  const version = data.readUInt16LE(4); const from = data.readUInt16LE(6); const v = version & 0x0f; const size = v >= 3 ? data.readUInt16LE(16) : v === 2 ? 10 : 9;
  note('trace', `${linked}\n${size0}\nversion ${version.toString(16)} from ${from} record ${size} bytes ${data.length}`);
  const methods = new Map(); const threads = new Map(); const stacks = new Map(); const seen = new Set(); let records = 0;
  for (let at = from; at + size <= data.length;) {
    const thread = data.readUInt16LE(at);
    if (thread === 0) {
      const op = data[at + 2];
      if (op === 1) { const n = data.readUInt16LE(at + 3); const [id, c, m] = data.toString('latin1', at + 5, at + 5 + n).split('\t'); methods.set(Number.parseInt(id, 16), `${c}.${m}`); at += 5 + n; continue; }
      if (op === 2) { const n = data.readUInt16LE(at + 5); threads.set(data.readUInt16LE(at + 3), data.toString('latin1', at + 7, at + 7 + n)); at += 7 + n; continue; }
      break;
    }
    records += 1; const raw = data.readUInt32LE(at + 2); const id = (raw & ~3) >>> 0; at += size;
    const stack = stacks.get(thread) ?? stacks.set(thread, []).get(thread);
    if ((raw & 3) === 0) { stack.push(id); if (/acquire(Unstable)?(ContentProviderClient|Provider)$/.test(methods.get(id) ?? '')) seen.add(`[${threads.get(thread)}] ${stack.slice(-34).map((i) => methods.get(i) ?? i).reverse().join('\n  < ')}`); } else stack.pop();
  }
  const own = [...seen].filter((x) => !/Settings\$/.test(x)); const font = own.filter((x) => /Font|gms/i.test(x));
  note('callers', `records ${records} methods ${methods.size}: ${font.length} of ${own.length} of ${seen.size}\n${(font.length ? font : own).slice(0, 3).join('\n\n')}`);
  note('font methods', [...new Set([...methods.values()].filter((m) => /FontsContract|FontLookup|FontRequest|FontProvider|EmojiCompat|gms/i.test(m)))].slice(0, 60).join('\n'));
  note('roots', [...new Set(own.map((x) => x.split('\n  < ').filter((m) => !/^(\[|android\.(app|content)|java)/.test(m)).slice(0, 4).join(' < ')))].slice(0, 25).join('\n'));
} catch (e) { note('failed', e.stack); }
