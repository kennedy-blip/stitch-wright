import { svelte } from '@sveltejs/vite-plugin-svelte';
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { writeAudit } from './scripts/audit-sources.mjs';
import { readFreshReport, writeParity } from './scripts/parity.mjs';

const REPORT_ID = 'virtual:build-report';
const root = new URL('.', import.meta.url);
const readJson = (name) => JSON.parse(readFileSync(new URL(name, root), 'utf8'));
const headers = Object.fromEntries(readJson('vercel.json').headers[0].headers.map(({ key, value }) => [key, value]));

function buildReport() {
  return {
    name: 'stitch-wright-build-report',
    resolveId: (id) => (id === REPORT_ID ? `\0${REPORT_ID}` : null),
    load(id) {
      if (id !== `\0${REPORT_ID}`) return null;
      const report = {
        audit: writeAudit(),
        parity: readFreshReport('parity-report.json', /^(engine-py|src\/engine|src\/qr|fixtures)\//) ?? writeParity(),
        relay: readFreshReport('relay-report.json', /^relay-py\//)
      };
      return `export default ${JSON.stringify(report)};`;
    }
  };
}

export default defineConfig(({ mode }) => ({
  plugins: [svelte({ configFile: false, compilerOptions: { css: 'external' } }), buildReport()],
  define: { __APP_VERSION__: JSON.stringify(readJson('package.json').version) },
  resolve: mode === 'test' ? { conditions: ['browser'] } : {},
  build: { target: 'es2022', modulePreload: { polyfill: false }, assetsInlineLimit: 0 },
  server: { host: '0.0.0.0', port: 5173, allowedHosts: true },
  preview: { host: '0.0.0.0', port: 4173, allowedHosts: true, headers },
  test: { include: ['tests/**/*.test.js'], testTimeout: 60000 }
}));
