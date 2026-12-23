// Temporary: finds out why a freshly installed release APK can leave the screen.
import { execFileSync } from 'node:child_process';
const P = 'com.stitchwright.app';
const adb = (...a) => { try { return execFileSync('adb', a, { encoding: 'utf8', maxBuffer: 1 << 26, stdio: ['ignore', 'pipe', 'pipe'] }); } catch (e) { return `ERR ${e.message}`; } };
const sh = (c) => adb('shell', c);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const out = [];
for (let i = 0; i < 24; i += 1) {
  const variant = i % 2 ? 'sync' : 'offline'; const pause = i >= 12 ? 4000 : 0;
  sh(`pm uninstall ${P}`); if (pause) await sleep(pause);
  adb('install', `${process.argv[2]}/stitch-wright-${variant}.apk`); if (pause) await sleep(pause);
  adb('logcat', '-b', 'all', '-c');
  sh(`am start -W -n ${P}/.MainActivity`); await sleep(7000);
  const front = /ResumedActivity[^\n]*/.exec(sh('dumpsys activity activities'))?.[0].includes(P); const pid = sh(`pidof ${P}`).trim();
  if (front && pid) { out.push(`${i} ${variant} pause ${pause}: open`); continue; }
  const exit = sh(`dumpsys activity exit-info ${P}`).split('\n').filter((l) => /reason|description|timestamp/.test(l)).slice(0, 4).join(' ').replace(/\s+/g, ' ');
  const log = adb('logcat', '-b', 'all', '-d').split('\n').filter((l) => /am_kill|am_proc_died|am_crash|am_proc_start|Killing|Force stopping|has died|libc|DEBUG|wm_finish|wm_destroy/.test(l) && /stitch|DEBUG|libc/.test(l)).slice(0, 9).map((l) => l.slice(0, 260)).join('%0A');
  out.push(`${i} ${variant} pause ${pause}: GONE front=${front} pid=${pid}%0A${exit.slice(0, 700)}%0A${log}`);
}
const gone = out.filter((l) => l.includes('GONE'));
console.log(`::notice title=Summary::${out.length - gone.length} open, ${gone.length} gone. ${gone.map((l) => l.slice(0, 22)).join('; ')}`);
for (const g of gone.slice(0, 4)) console.log(`::notice title=Gone::${g}`);
