import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { BOOTSTRAP_LABEL, BOOTSTRAP_NOTE } from '../src/apk/verify.js';
import { ROOT } from './check-typescript.mjs';

// Builds hub/, a static page for sharing APKs. It lists an APK only when verify-apk.sh has checked that exact file.
const hub = join(ROOT, 'hub');
const artifacts = join(ROOT, 'artifacts');
const reportPath = join(ROOT, 'verification-report.json');
const reported = existsSync(reportPath) ? JSON.parse(readFileSync(reportPath, 'utf8')).apks : [];

const apks = reported.filter(({ file, sha256 }) => {
  const path = join(artifacts, file);
  if (!existsSync(path)) return false;
  if (createHash('sha256').update(readFileSync(path)).digest('hex') === sha256) return true;
  throw new Error(`${file} changed after it was verified. Run verify-apk.sh again.`);
});

const escape = (text) => String(text).replace(/[&<>"]/g, (char) => `&#${char.charCodeAt(0)};`);
const PURPOSE = { offline: 'Offline build, no permissions', sync: 'Sync build, internet permission only' };

const card = ({ variant, file, sha256, bytes, version, signing }) => `    <section>
      <h2>${escape(PURPOSE[variant])}</h2>
      <p><a href="${escape(file)}" download>${escape(file)}</a> (${(bytes / 1048576).toFixed(1)} MB, version ${escape(version)}, signed with a ${escape(signing)})</p>
      <p>SHA-256 <code>${escape(sha256)}</code></p>
    </section>`;

const empty = `    <section>
      <h2>${BOOTSTRAP_LABEL}</h2>
      <p>${BOOTSTRAP_NOTE}</p>
      <p>No verified APK is in this folder. The GitHub Actions workflow "Build and bundle APK" builds both APKs and checks them.</p>
    </section>`;

const page = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self'; base-uri 'none'; form-action 'none'">
    <title>STITCH-WRIGHT for Android</title>
    <link rel="stylesheet" href="hub.css">
  </head>
  <body>
    <h1>STITCH-WRIGHT for Android</h1>
${apks.length ? apks.map(card).join('\n') : empty}
    <section data-verify-checksum data-references="${escape(JSON.stringify(apks.map(({ sha256 }) => sha256)))}">
      <h2>Check a downloaded file</h2>
      <p>The file stays on this device.</p>
      <input type="file" accept=".apk" aria-label="APK file">
      <output></output>
    </section>
    <script type="module" src="verify.js"></script>
  </body>
</html>
`;

const styles = `body { max-width: 42rem; margin: 2rem auto; padding: 0 1rem; color: #17212a; background: #f4f7f8; font: 16px/1.5 system-ui, sans-serif; }
section { margin: 1rem 0; padding: 1rem; background: #ffffff; border: 1px solid #c6d2d8; border-radius: 12px; }
code { overflow-wrap: anywhere; }
output { display: block; margin-top: 0.75rem; font-weight: 600; }
`;

rmSync(hub, { recursive: true, force: true });
mkdirSync(hub);
writeFileSync(join(hub, 'index.html'), page);
writeFileSync(join(hub, 'hub.css'), styles);
for (const name of ['verify.js', 'checksum.js']) copyFileSync(join(ROOT, 'src/apk', name), join(hub, name));
for (const { file } of apks) {
  copyFileSync(join(artifacts, file), join(hub, file));
  copyFileSync(join(artifacts, `${file}.sha256`), join(hub, `${file}.sha256`));
}
console.log(apks.length ? `hub/ lists ${apks.map(({ file }) => file).join(', ')}` : `hub/ has no APK: ${BOOTSTRAP_LABEL}`);
