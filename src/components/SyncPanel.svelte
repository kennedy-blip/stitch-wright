<script>
  import { newId } from '../db/schema.js';
  import { readState } from '../db/state.js';
  import { prefs } from '../state/prefs.js';
  import { can } from '../state/role.js';
  import { attempt, confirmAction, gate, sync, toast, vault } from '../state/store.js';

  const { role } = prefs;
  const status = $derived($sync.status);

  let relayUrl = $state('');
  let workspaceId = $state('');
  let token = $state('');
  let passphrase = $state('');
  let repeated = $state('');
  let busy = $state(false);

  attempt(async () => {
    const saved = await readState($vault, 'sync:config');
    if (saved) ({ relayUrl, workspaceId } = saved);
  });

  const ready = $derived(relayUrl.trim() && workspaceId.trim() && token && passphrase && passphrase === repeated);

  async function during(work) {
    busy = true;
    try {
      await attempt(work);
    } finally {
      busy = false;
    }
  }

  const enable = (event) => {
    event.preventDefault();
    return during(async () => {
      await $sync.enable({ relayUrl: relayUrl.trim(), workspaceId: workspaceId.trim(), token: token.trim(), passphrase });
      token = '';
      passphrase = '';
      repeated = '';
    });
  };

  const unlock = (event) => {
    event.preventDefault();
    return during(async () => {
      await $sync.unlock(passphrase);
      passphrase = '';
    });
  };

  const disable = () => during(async () => {
    const sure = await confirmAction({
      title: 'Turn off sync?',
      body: 'The token leaves this device. Your records stay here, and the relay keeps the encrypted copies it already has.',
      confirmLabel: 'Turn off'
    });
    if (!sure) return;
    await $sync.disable();
    toast('Sync is off.');
  });
</script>

<section class="panel">
  <h2>Status</h2>
  <p data-sync-message>{$status.message}</p>
  {#if $status.state !== 'off'}
    <dl class="facts small">
      <div><dt class="muted">Waiting to send</dt><dd class="mono">{$status.queued}</dd></div>
      <div><dt class="muted">Last success</dt><dd>{$status.lastSuccess ? new Date($status.lastSuccess).toLocaleString() : 'None in this session'}</dd></div>
    </dl>
  {/if}
  {#if $status.state === 'locked'}
    <form class="stack" onsubmit={unlock}>
      <label class="field">Passphrase <input type="password" autocomplete="off" bind:value={passphrase} data-sync-unlock /></label>
      <div class="row"><button type="submit" class="button primary" disabled={!passphrase || busy}>Unlock sync</button></div>
    </form>
  {/if}
  {#if $status.state !== 'off'}
    <div class="row">
      {#if $status.state !== 'locked'}<button type="button" class="button" disabled={$status.state === 'syncing'} onclick={() => $sync.kick(true)}>Sync now</button>{/if}
      <button type="button" class="button" disabled={busy} onclick={disable}>Turn off sync</button>
    </div>
  {/if}
</section>

{#if $status.state === 'off'}
  <section class="panel">
    <h2>Set up a relay</h2>
    {#if $gate.state === 'RESTRICTED'}
      <p class="muted">Sync needs IndexedDB and Web Crypto. This browser runs in temporary memory mode, so sync stays off.</p>
    {:else if !can($role, 'sync')}
      <p class="muted">Sync is optional and off. Choose the Admin role in the top bar to set it up.</p>
    {:else}
      <p class="muted small">Sync is optional. You run the relay yourself; the repository has it in relay-py. Records are encrypted on this device first, so the relay sees only sizes, times and ids.</p>
      <form class="stack" onsubmit={enable} data-sync-form>
        <label class="field">Relay address <input type="url" inputmode="url" placeholder="https://" autocomplete="off" bind:value={relayUrl} /></label>
        <label class="field">Workspace id <input type="text" autocomplete="off" spellcheck="false" bind:value={workspaceId} /></label>
        <div class="row">
          <button type="button" class="button plain" onclick={() => { workspaceId = newId(); }}>Create a new id</button>
          <span class="muted small">Use the same id on every device.</span>
        </div>
        <label class="field">Bearer token, 32 characters or more <input type="password" autocomplete="off" bind:value={token} /></label>
        <label class="field">Passphrase <input type="password" autocomplete="new-password" bind:value={passphrase} /></label>
        <label class="field">Repeat passphrase <input type="password" autocomplete="new-password" bind:value={repeated} /></label>
        {#if repeated && passphrase !== repeated}<p class="danger-text small">The two passphrases differ.</p>{/if}
        <p class="muted small">The passphrase stays in memory only. You enter it again after each restart. Nobody can recover it.</p>
        <div class="row"><button type="submit" class="button primary" disabled={!ready || busy}>{busy ? 'Preparing the key' : 'Turn on sync'}</button></div>
      </form>
    {/if}
  </section>
  <p class="muted small">The offline Android build has no internet permission, so sync cannot work there. The sync build adds that one permission.</p>
{/if}

<style>
  .stack {
    display: grid;
    gap: 12px;
  }

  .facts {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 28px;
    margin: 0;
  }

  dd {
    margin: 0;
  }
</style>
