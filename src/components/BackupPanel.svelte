<script>
  import { buildBackup, collectVault, encryptBackup } from '../backup/export.js';
  import { applyBackup, isEncrypted, readBackup } from '../backup/import.js';
  import { openVault } from '../db/open.js';
  import { STORE_NAMES } from '../db/schema.js';
  import { pickFile, saveFile } from '../native/saf.js';
  import { dropPrefs, prefs } from '../state/prefs.js';
  import { can } from '../state/role.js';
  import { afterRestore, attempt, attach, confirmAction, drawer, gate, release, show, sync, toast, vault, workspace } from '../state/store.js';

  const { role } = prefs;
  const RESET_PHRASE = 'RESET STITCH-WRIGHT';
  const LABELS = { patterns: 'Patterns and swatches', charts: 'Charts', yarn: 'Yarn lots', revisions: 'Revisions', vaultState: 'Settings' };

  let encrypted = $state(false);
  let passphrase = $state('');
  let repeated = $state('');
  let busy = $state('');
  let exported = $state('');
  let picked = $state.raw(null);
  let unlock = $state('');
  let backup = $state.raw(null);
  let problem = $state('');
  let mode = $state('merge');
  let running = $state.raw(null);
  let typed = $state('');

  const canEncrypt = $derived(Boolean($gate.capabilities.subtle) && $gate.state !== 'RESTRICTED');
  const exportReady = $derived(!encrypted || (passphrase && passphrase === repeated));

  const settle = async () => (await release('pattern')) && release('chart');

  async function during(label, work) {
    busy = label;
    try {
      return await attempt(work);
    } finally {
      busy = '';
    }
  }

  const exportNow = () => during('Building the backup', async () => {
    if (!(await settle())) return;
    const { bytes, manifest, droppedRevisions } = await buildBackup(await collectVault($vault));
    const day = manifest.exportedAt.slice(0, 10);
    const name = `stitch-wright-${day}.${encrypted ? 'swbackup' : 'zip'}`;
    const content = encrypted ? await encryptBackup(bytes, passphrase) : bytes;
    if (!(await saveFile(name, encrypted ? 'application/octet-stream' : 'application/zip', content))) return;
    passphrase = '';
    repeated = '';
    exported = `Exported ${name}.${droppedRevisions ? ` The ${droppedRevisions} oldest revisions did not fit and were left out.` : ''}`;
  });

  function forget() {
    picked = null;
    backup = null;
    unlock = '';
    problem = '';
  }

  const inspect = () => during('Checking the backup', async () => {
    problem = '';
    try {
      backup = await readBackup(picked.bytes, unlock);
      unlock = '';
    } catch (error) {
      problem = error.message;
    }
  });

  const pick = () => attempt(async () => {
    const file = await pickFile({ accept: '.zip,.swbackup,application/zip', mimeTypes: ['application/zip', 'application/octet-stream', 'text/plain'] });
    if (!file) return;
    forget();
    picked = { ...file, locked: isEncrypted(file.bytes) };
    if (!picked.locked) await inspect();
  });

  const restore = () => attempt(async () => {
    if (!(await settle())) return;
    if (mode === 'replace' && !(await confirmAction({
      title: 'Replace everything on this device?',
      body: 'All patterns, charts, yarn, revisions and settings here are removed first. Sync is turned off. Export a backup first if you may need them.',
      confirmLabel: 'Replace everything',
      danger: true
    }))) return;
    running = new AbortController();
    try {
      const { added, updated, kept } = await applyBackup($vault, backup, mode, { signal: running.signal });
      await afterRestore();
      forget();
      toast(`Restore finished: ${added} added, ${updated} updated, ${kept} kept.`);
    } finally {
      running = null;
    }
  });

  const reset = () => attempt(async () => {
    const sure = await confirmAction({
      title: 'Reset the whole vault?',
      body: 'This deletes every pattern, chart, yarn lot, revision and setting on this device. It cannot be undone.',
      confirmLabel: 'Delete everything',
      danger: true
    });
    if (!sure) return;
    const old = $vault;
    $sync?.stop();
    dropPrefs();
    await old.destroy();
    show('pattern', null);
    show('chart', null);
    await attach(old.persistent ? await openVault() : old);
    drawer.set(null);
    workspace.set('patterns');
    toast('The vault is empty.');
  });
</script>

<section class="panel">
  <h2>Export a backup</h2>
  <p class="muted small">One file with every pattern, chart, yarn lot, revision and setting. Sync tokens and passphrases are never included.</p>
  <label class="row small">
    <input type="checkbox" bind:checked={encrypted} disabled={!canEncrypt} /> Encrypt with a passphrase
  </label>
  {#if !canEncrypt}<p class="muted small">Encryption needs Web Crypto and IndexedDB, which this browser does not offer here.</p>{/if}
  {#if encrypted}
    <div class="fields">
      <label class="field">Passphrase <input type="password" autocomplete="new-password" bind:value={passphrase} data-backup-pass /></label>
      <label class="field">Repeat passphrase <input type="password" autocomplete="new-password" bind:value={repeated} data-backup-repeat /></label>
    </div>
    <p class="small {repeated && passphrase !== repeated ? 'danger-text' : 'muted'}">
      {repeated && passphrase !== repeated ? 'The two passphrases differ.' : 'Nobody can recover this passphrase. Without it the backup cannot be opened.'}
    </p>
  {/if}
  <div class="row">
    <button type="button" class="button primary" disabled={!exportReady || Boolean(busy)} onclick={exportNow}>Export backup</button>
  </div>
  {#if exported}<p class="good-text small" role="status" data-exported>{exported}</p>{/if}
</section>

<section class="panel">
  <h2>Restore a backup</h2>
  <p class="muted small">The file is checked before anything changes. You choose what happens after the check.</p>
  <div class="row">
    <button type="button" class="button" disabled={Boolean(busy)} onclick={pick}>Choose a backup file</button>
    {#if picked}<span class="small">{picked.name}</span>{/if}
  </div>
  {#if picked?.locked && !backup}
    <form class="row" onsubmit={(event) => { event.preventDefault(); inspect(); }}>
      <label class="field grow">Backup passphrase <input type="password" autocomplete="off" bind:value={unlock} data-restore-pass /></label>
      <button type="submit" class="button" disabled={!unlock || Boolean(busy)}>Open</button>
    </form>
  {/if}
  {#if problem}<p class="danger-text" role="alert" data-restore-problem>{problem}</p>{/if}
  {#if backup}
    <div class="report" data-restore-report>
      <p class={backup.verified ? 'good-text' : 'danger-text'}>
        {backup.verified ? 'Every file matches its checksum.' : 'A file does not match its checksum. Nothing can be imported.'}
      </p>
      <p class="muted small">Exported {new Date(backup.manifest.exportedAt).toLocaleString()}</p>
      <table class="table">
        <tbody>
          {#each STORE_NAMES as name (name)}
            <tr><th scope="row">{LABELS[name]}</th><td class="num">{backup.stores?.[name].length ?? '-'}</td></tr>
          {/each}
        </tbody>
      </table>
      {#if backup.verified}
        <fieldset>
          <legend class="visually-hidden">Restore mode</legend>
          <label class="choice"><input type="radio" bind:group={mode} value="merge" /> <span><b>Merge</b><br /><span class="muted small">Adds records. If both sides have one, the higher revision wins; ties keep yours.</span></span></label>
          <label class="choice"><input type="radio" bind:group={mode} value="replace" /> <span><b>Replace</b><br /><span class="muted small">Empties this device first, then loads the backup.</span></span></label>
        </fieldset>
        <div class="row">
          <button type="button" class="button primary" disabled={Boolean(running)} onclick={restore}>{mode === 'merge' ? 'Merge backup' : 'Replace with backup'}</button>
          {#if running}<button type="button" class="button" onclick={() => running.abort()}>Cancel</button>
          {:else}<button type="button" class="button plain" onclick={forget}>Forget file</button>{/if}
        </div>
      {/if}
    </div>
  {/if}
</section>

{#if busy}<p class="muted small" role="status">{busy}.</p>{/if}

{#if can($role, 'reset')}
  <section class="panel" data-reset>
    <h2>Reset this device</h2>
    <p class="muted small">Export a backup first. A reset deletes everything stored here.</p>
    <label class="field">Type {RESET_PHRASE} to continue
      <input type="text" autocomplete="off" spellcheck="false" bind:value={typed} data-reset-phrase />
    </label>
    <div class="row">
      <button type="button" class="button danger" disabled={typed !== RESET_PHRASE} onclick={reset}>Reset vault</button>
    </div>
  </section>
{/if}

<style>
  .grow {
    flex: 1 1 180px;
  }

  form.row {
    align-items: end;
  }

  .report {
    display: grid;
    gap: 10px;
  }

  fieldset {
    display: grid;
    gap: 8px;
    margin: 0;
    padding: 0;
    border: 0;
  }

  .choice {
    display: flex;
    align-items: start;
    gap: 10px;
  }
</style>
