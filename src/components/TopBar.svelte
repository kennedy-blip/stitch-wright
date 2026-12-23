<script>
  import { prefs, setPref } from '../state/prefs.js';
  import { PRESETS } from '../state/presets.js';
  import { ROLES } from '../state/role.js';
  import { chart, dirty, drawer, pattern, sync, workspace } from '../state/store.js';
  import PreviewToggle from './PreviewToggle.svelte';

  const { preset, role } = prefs;
  const TITLES = { gauge: 'Gauge Lab', stash: 'Stash', inspector: 'Inspector' };
  const TONES = { synced: 'good', syncing: 'busy', retry: 'bad', locked: 'warn' };

  const kind = $derived($workspace === 'chart' ? 'chart' : 'pattern');
  const record = $derived(kind === 'chart' ? $chart : $pattern);
  const title = $derived(TITLES[$workspace] ?? (record ? record.name || `Untitled ${kind}` : kind === 'chart' ? 'Chart Studio' : 'Patterns'));
  const unsaved = $derived(!TITLES[$workspace] && $dirty[kind]);
  const status = $derived($sync?.status);
</script>

<header class="topbar glass" data-chrome="topbar">
  <svg class="grain" aria-hidden="true"><rect width="100%" height="100%" filter="url(#sw-grain)" /></svg>
  <button type="button" class="mark" onclick={() => drawer.set('settings')} aria-label="Open menu">
    <svg viewBox="0 0 32 32" aria-hidden="true">
      <path d="M5 6L10 16L15 6M17 6L22 16L27 6" />
      <path class="front" d="M5 15L10 25L15 15M17 15L22 25L27 15" />
    </svg>
    <span>Menu</span>
  </button>
  <p class="title" title={title}>
    {title}{#if unsaved}<span class="unsaved">{' - unsaved'}</span>{/if}
  </p>
  <label class="pick">
    <span class="visually-hidden">Assist preset</span>
    <select value={$preset} onchange={(event) => setPref('preset', event.currentTarget.value)}>
      {#each Object.entries(PRESETS) as [id, { name }] (id)}
        <option value={id}>{name}</option>
      {/each}
    </select>
  </label>
  <label class="pick role">
    <span class="visually-hidden">Presentation role</span>
    <select value={$role} onchange={(event) => setPref('role', event.currentTarget.value)}>
      {#each ROLES as { id, name } (id)}
        <option value={id}>{name}</option>
      {/each}
    </select>
  </label>
  {#if status}
    <button
      type="button"
      class="sync {TONES[$status.state] ?? 'off'}"
      onclick={() => drawer.set('sync')}
      title={$status.message}
      aria-label={`Sync status: ${$status.message}`}
      data-sync-state={$status.state}
    ><i></i></button>
  {/if}
  <PreviewToggle />
</header>

<style>
  .topbar {
    z-index: 2;
    display: flex;
    align-items: center;
    gap: 10px;
    height: min(56px, 8cqh);
    padding: 0 12px;
    border-width: 0 0 1px;
  }

  .topbar > :global(*) {
    position: relative;
  }

  .topbar > .grain {
    position: absolute;
  }

  .mark {
    display: flex;
    align-items: center;
    gap: 7px;
    height: calc(100% - 12px);
    padding: 0 9px 0 4px;
    background: transparent;
    border: 0;
    border-radius: 10px;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
  }

  .mark svg {
    height: 100%;
    max-height: 32px;
    aspect-ratio: 1;
    fill: none;
    stroke: var(--yarn);
    stroke-width: 3.4;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .mark .front {
    stroke: var(--accent);
  }

  .title {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    font-size: 15px;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .unsaved {
    color: var(--warn);
    font-weight: 500;
  }

  .pick {
    flex: none;
  }

  .pick select {
    width: auto;
    height: calc(min(56px, 8cqh) - 16px);
    min-height: 0;
    max-height: 38px;
    padding: 0 8px;
    font-size: 13px;
  }

  .sync {
    display: grid;
    flex: none;
    place-items: center;
    width: 34px;
    height: calc(100% - 12px);
    padding: 0;
    background: transparent;
    border: 0;
    border-radius: 10px;
    cursor: pointer;
  }

  .sync i {
    width: 12px;
    height: 12px;
    border: 2px solid var(--muted);
    border-radius: 50%;
  }

  .good i { background: var(--good); border-color: var(--good); }
  .busy i { border-color: var(--accent); border-top-color: transparent; }
  .bad i { background: var(--danger); border-color: var(--danger); }
  .warn i { background: var(--warn); border-color: var(--warn); }

  @container app (max-width: 700px) {
    .topbar {
      gap: 4px;
      padding: 0 6px;
    }

    .title,
    .mark span {
      display: none;
    }

    .mark {
      flex: 1 0 30px;
      padding: 0 2px;
    }

    .pick {
      flex: 0 1 84px;
      min-width: 0;
    }

    .pick select {
      width: 100%;
      padding: 0 5px;
      appearance: none;
      font-size: 12px;
      text-overflow: ellipsis;
    }

    .role {
      flex-basis: 72px;
    }

    .sync {
      width: 20px;
    }
  }
</style>
