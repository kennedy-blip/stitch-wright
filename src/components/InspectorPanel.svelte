<script>
  import report from 'virtual:build-report';
  import { BOOTSTRAP_LABEL, BOOTSTRAP_NOTE, compareChecksum } from '../apk/verify.js';
  import { sha256Hex } from '../apk/checksum.js';
  import { listRevisions, pruneRevisions } from '../db/revisions.js';
  import { LIMITS, STORE_NAMES } from '../db/schema.js';
  import { countStores } from '../db/state.js';
  import { readDevice } from '../native/bridge.js';
  import { pickFile } from '../native/saf.js';
  import { qrSvg } from '../qr/qr-svg.js';
  import { prefs } from '../state/prefs.js';
  import { can } from '../state/role.js';
  import { analysis, attempt, chart, charts, confirmAction, dirty, gate, pattern, patterns, sync, toast, underlayMode, vault, yarn } from '../state/store.js';

  const { role } = prefs;
  const RELEASES = 'github.com/kennedy-blip/stitch-wright/releases';
  const QR_TEXT = `Instructions - not a download link. Get the offline APK and its SHA-256 from ${RELEASES} and compare them before you install.`;
  const qrImage = `data:image/svg+xml,${encodeURIComponent(qrSvg(QR_TEXT))}`;

  let counts = $state.raw(null);
  let usage = $state('');
  let device = $state.raw(null);
  let checksum = $state.raw(null);
  let keep = $state(20);
  let revisions = $state.raw(null);

  const status = $derived($sync?.status);
  const megabytes = (bytes) => `${(bytes / 1048576).toFixed(2)} MB`;

  const count = () => attempt(async () => {
    counts = await countStores($vault);
    const space = await navigator.storage?.estimate?.().catch(() => null);
    usage = space?.usage != null ? `${megabytes(space.usage)} used of about ${megabytes(space.quota)}` : 'This browser does not report it';
  });

  $effect(() => {
    if ($patterns && $charts && $yarn) count();
  });

  readDevice().then((found) => { device = found; }, () => {});

  const checks = $derived([
    ['IndexedDB', $gate.capabilities.indexedDb],
    ['Web Crypto', $gate.capabilities.subtle],
    ['WebGL2', $gate.capabilities.webgl2],
    ['OffscreenCanvas', $gate.capabilities.offscreenCanvas],
    ['Android file bridge', $gate.capabilities.nativeBridge]
  ]);

  const checkApk = () => attempt(async () => {
    const file = await pickFile({ accept: '.apk', mimeTypes: ['application/vnd.android.package-archive', 'application/octet-stream'] });
    if (!file) return;
    checksum = { name: file.name, hash: await sha256Hex(file.bytes), verdict: await compareChecksum(file.bytes, []) };
  });

  const prune = () => attempt(async () => {
    const sure = await confirmAction({
      title: `Keep the newest ${keep} revisions of each record?`,
      body: 'Older revisions are deleted. Current records do not change.',
      confirmLabel: 'Prune revisions',
      danger: true
    });
    if (!sure) return;
    const removed = await pruneRevisions($vault, keep);
    await count();
    toast(`Removed ${removed} ${removed === 1 ? 'revision' : 'revisions'}.`);
  });

  const history = (kind, record) => attempt(async () => {
    revisions = { name: record.name, list: await listRevisions($vault, kind, record.id) };
  });
</script>

<div class="page">
  <div class="columns">
    <section class="panel" data-inspector="gate">
      <h1>Inspector</h1>
      <p><span class="badge {$gate.state === 'ACTIVE' ? 'good-text' : 'warn'}" data-gate>{$gate.state}</span></p>
      <p class="muted small">
        {#if $gate.state === 'ACTIVE'}Storage, encryption and the animated background all work here.
        {:else if $gate.state === 'SIMULATOR ACTIVE'}This browser has no WebGL2, so the background uses a flat Canvas 2D version. Everything else works.
        {:else}Records live in memory only and vanish when you close the page.{/if}
      </p>
      <table class="table">
        <tbody>
          {#each checks as [name, available] (name)}
            <tr><th scope="row">{name}</th><td class={{ 'good-text': available, muted: !available }}>{available ? 'Available' : 'Not available'}</td></tr>
          {/each}
          <tr><th scope="row">Background</th><td>{$underlayMode === 'webgl2' ? `WebGL2, ${$gate.capabilities.renderer ?? 'unknown renderer'}` : 'Canvas 2D fallback'}</td></tr>
          <tr><th scope="row">App version</th><td class="mono">{__APP_VERSION__}</td></tr>
          {#if device}
            <tr><th scope="row">Android</th><td>{device.androidVersion} (API {device.apiLevel}), WebView {device.webView || 'unknown'}</td></tr>
            <tr><th scope="row">Android permissions</th><td data-android-permissions>{device.permissions.length ? device.permissions.join(', ') : 'None'}</td></tr>
            <tr><th scope="row">Free storage</th><td>{megabytes(device.freeBytes)}</td></tr>
          {/if}
        </tbody>
      </table>
    </section>

    <section class="panel" data-inspector="stores">
      <h2>Storage</h2>
      <p class="muted small">Database <span class="mono">{$vault.name}</span>, version <span class="mono">{$vault.version}</span>{$vault.persistent ? '' : ', in memory'}.</p>
      <table class="table" data-stores>
        <thead><tr><th scope="col">Store</th><th scope="col" class="num">Records</th><th scope="col" class="num">Limit</th></tr></thead>
        <tbody>
          {#each STORE_NAMES as name (name)}
            <tr data-store={name}><th scope="row">{name}</th><td class="num">{counts?.[name] ?? '-'}</td><td class="num">{LIMITS[name]}</td></tr>
          {/each}
        </tbody>
      </table>
      {#if usage}<p class="muted small">Browser storage: {usage}.</p>{/if}
    </section>

    <section class="panel" data-inspector="record">
      <h2>Open records</h2>
      {#if $pattern || $chart}
        <table class="table">
          <thead><tr><th scope="col">Record</th><th scope="col" class="num">Revision</th><th scope="col">State</th></tr></thead>
          <tbody>
            {#if $pattern}<tr><td>{$pattern.name || 'Untitled pattern'}</td><td class="num">{$pattern.rev ?? '-'}</td><td>{$dirty.pattern ? 'Unsaved changes' : 'Saved'}</td></tr>{/if}
            {#if $chart}<tr><td>{$chart.name || 'Untitled chart'}</td><td class="num">{$chart.rev ?? '-'}</td><td>{$dirty.chart ? 'Unsaved changes' : 'Saved'}, {$analysis.errors.length} count problems</td></tr>{/if}
          </tbody>
        </table>
        <div class="row">
          {#if $pattern?.id}<button type="button" class="button" onclick={() => history('pattern', $pattern)}>Pattern revisions</button>{/if}
          {#if $chart?.id}<button type="button" class="button" onclick={() => history('chart', $chart)}>Chart revisions</button>{/if}
        </div>
      {:else}
        <p class="muted">No pattern or chart is open.</p>
      {/if}
      {#if revisions}
        <h3>{revisions.name}</h3>
        <div class="revisions">
          <table class="table" data-revisions>
            <tbody>
              {#each revisions.list.toReversed() as entry (entry.id)}
                <tr><td>{entry.label}</td><td>{new Date(entry.createdAt).toLocaleString()}</td><td class="num">{entry.byteSize} B</td></tr>
              {/each}
            </tbody>
          </table>
        </div>
      {/if}
    </section>

    <section class="panel" data-inspector="build">
      <h2>Build checks</h2>
      <table class="table">
        <tbody>
          <tr>
            <th scope="row">JavaScript vectors</th>
            <td data-parity-js>{report.parity.js.passed} of {report.parity.js.cases} matched</td>
          </tr>
          <tr>
            <th scope="row">Python vectors</th>
            <td data-parity-python>{report.parity.pythonCases ? `${report.parity.pythonCases.passed} of ${report.parity.pythonCases.cases} matched` : 'Python parity not run in this build environment'}</td>
          </tr>
          <tr>
            <th scope="row">Relay contract</th>
            <td data-relay>{report.relay ? `${report.relay.passed} passed, ${report.relay.failed} failed` : 'Relay contract not run in this build environment'}</td>
          </tr>
          <tr>
            <th scope="row">TypeScript files</th>
            <td>{report.audit.typescriptArtifacts.length}</td>
          </tr>
        </tbody>
      </table>
      {#if can($role, 'inspector')}
        <table class="table">
          <thead><tr><th scope="col">Shipped code</th><th scope="col" class="num">Share</th><th scope="col" class="num">Target</th></tr></thead>
          <tbody>
            {#each Object.entries(report.audit.languages) as [name, entry] (name)}
              <tr><th scope="row">{name}</th><td class="num">{entry.percent.toFixed(2)}%</td><td class="num">{entry.target}%</td></tr>
            {/each}
          </tbody>
        </table>
      {/if}
    </section>

    <section class="panel" data-inspector="android">
      <h2>Android package</h2>
      <p><strong>{BOOTSTRAP_LABEL}</strong><br />{BOOTSTRAP_NOTE}</p>
      <div class="split">
        <img src={qrImage} width="190" height="190" alt="QR code with written installation instructions" data-qr />
        <p class="small">{QR_TEXT}</p>
      </div>
      <div class="row"><button type="button" class="button" onclick={checkApk}>Check a file's SHA-256</button></div>
      {#if checksum}
        <div data-checksum>
          <p class="small">{checksum.name}</p>
          <p class="mono small hash">{checksum.hash}</p>
          <p><strong>{checksum.verdict}</strong></p>
        </div>
      {/if}
    </section>

    {#if can($role, 'inspector')}
      <section class="panel" data-inspector="admin">
        <h2>Sync and revisions</h2>
        {#if status}<p>{$status.message} <span class="muted">Waiting: {$status.queued}.</span></p>{/if}
        <div class="row prune">
          <label class="field">Revisions to keep per record <input type="number" min="1" max={LIMITS.revisionsPerResource} bind:value={keep} /></label>
          <button type="button" class="button" disabled={!(Number.isSafeInteger(keep) && keep >= 1 && keep <= LIMITS.revisionsPerResource)} onclick={prune}>Prune revisions</button>
        </div>
        <p class="muted small">Every save adds a revision. The app keeps at most {LIMITS.revisionsPerResource} per record and {LIMITS.revisions} in total.</p>
      </section>
    {/if}
  </div>
</div>

<style>
  .page {
    height: 100%;
    padding: 14px 14px 100px;
    overflow-y: auto;
  }

  .columns {
    columns: 2 380px;
    column-gap: 12px;
  }

  .columns > section {
    margin: 0 0 12px;
    break-inside: avoid;
  }

  h1 {
    font-size: 20px;
  }

  .warn {
    color: var(--warn);
  }

  .split {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 14px;
  }

  .split p {
    flex: 1 1 200px;
    overflow-wrap: anywhere;
  }

  img {
    background: #fff;
    border-radius: 8px;
  }

  .hash {
    overflow-wrap: anywhere;
  }

  .revisions {
    max-height: 260px;
    overflow: auto;
  }

  .prune {
    align-items: end;
  }
</style>
