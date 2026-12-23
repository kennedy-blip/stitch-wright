<script>
  import { onMount } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { tweened } from 'svelte/motion';
  import { announcement } from './a11y/focus.js';
  import { resolveShortcut } from './a11y/shortcuts.js';
  import { readState, removeState, writeState } from './db/state.js';
  import { createUnderlay } from './gl/underlay-engine.js';
  import { listenForBack } from './native/bridge.js';
  import { motionAllowed, onMotionChange, prefs, settle } from './state/prefs.js';
  import {
    attempt, boot, chart, commit, commitCurrent, dialog, dirty, drawer, editing, gate, pattern, preview, show, step, sync, underlayMode, vault, workspace
  } from './state/store.js';
  import { rise, vars } from './styles/inline.js';
  import BackupPanel from './components/BackupPanel.svelte';
  import ConfirmDialog from './components/ConfirmDialog.svelte';
  import Dock from './components/Dock.svelte';
  import Drawer from './components/Drawer.svelte';
  import InspectorPanel from './components/InspectorPanel.svelte';
  import PreviewFrame from './components/PreviewFrame.svelte';
  import SettingsPanel from './components/SettingsPanel.svelte';
  import Splash from './components/Splash.svelte';
  import SyncPanel from './components/SyncPanel.svelte';
  import Toast from './components/Toast.svelte';
  import TopBar from './components/TopBar.svelte';
  import WorkspaceChart from './components/WorkspaceChart.svelte';
  import WorkspaceGauge from './components/WorkspaceGauge.svelte';
  import WorkspacePatterns from './components/WorkspacePatterns.svelte';
  import WorkspaceStash from './components/WorkspaceStash.svelte';

  const { theme, preset, role, underlay, dockBlur, fpsCap } = prefs;
  const push = tweened(0, { duration: 260, easing: cubicOut });

  let root;
  let host;
  let engine = $state(null);
  let splash = $state(true);
  let shown = $state(null);
  let still = $state(!motionAllowed());

  $effect(() => {
    if ($drawer) {
      shown = $drawer;
      settle(push, 1);
    } else {
      settle(push, 0).then(() => { if (!$drawer) shown = null; });
    }
  });

  const channels = (name) => {
    const hex = getComputedStyle(root).getPropertyValue(name).trim();
    return [1, 3, 5].map((at) => (parseInt(hex.slice(at, at + 2), 16) || 0) / 255);
  };

  $effect(() => {
    const eco = $theme === 'eco';
    const settings = { intensity: $underlay / 100, fps: Math.min($fpsCap, 60), pace: eco ? 0.4 : 1, still };
    engine?.configure({ ...settings, colors: { base: channels('--base'), yarn: channels('--yarn'), glow: channels('--glow') } });
  });

  // Android can close this page and open it again at any time, for example when the system text size or colours change.
  // There, unsaved work is also kept in the vault until it is saved or discarded.
  const kept = { pattern: false, chart: false };
  const timers = {};
  let keeping = $state(false);

  async function restoreDrafts() {
    if (!$gate.capabilities.nativeBridge) return;
    for (const kind of ['pattern', 'chart']) {
      const found = await readState($vault, `draft:${kind}`);
      if (!found) continue;
      kept[kind] = true;
      show(kind, found.record, true);
      workspace.set(found.workspace);
    }
    keeping = true;
  }

  function keepDraft(kind, record, place, unsaved) {
    clearTimeout(timers[kind]);
    if (!keeping || !(unsaved || kept[kind])) return;
    kept[kind] = unsaved;
    const key = `draft:${kind}`;
    if (!unsaved) removeState($vault, key).catch(() => {});
    else timers[kind] = setTimeout(() => writeState($vault, key, { record, workspace: place }).catch(() => {}), 300);
  }

  $effect(() => keepDraft('pattern', $pattern, $workspace, $dirty.pattern));
  $effect(() => keepDraft('chart', $chart, $workspace, $dirty.chart));

  onMount(() => {
    attempt(async () => {
      await boot();
      await restoreDrafts();
    });
    engine = createUnderlay(host, { onMode: (mode) => underlayMode.set(mode) });
    onMotionChange(() => { still = !motionAllowed(); });
    listenForBack([
      () => closeLayer(),
      () => {
        if ($workspace !== 'chart') return false;
        workspace.set('patterns');
        return true;
      }
    ]);
    return () => engine.destroy();
  });

  function closeLayer() {
    if ($dialog) $dialog.answer(false);
    else if ($drawer) drawer.set(null);
    else return false;
    return true;
  }

  const actions = {
    workspace: ({ id }) => {
      drawer.set(null);
      workspace.set(id);
    },
    preview: () => preview.update((on) => !on),
    commit: () => attempt(commitCurrent),
    undo: () => step('undo'),
    redo: () => step('redo'),
    escape: () => {
      if (closeLayer()) return;
      editing.set(false);
      document.activeElement?.blur?.();
    }
  };

  function onkeydown(event) {
    const shortcut = resolveShortcut(event, { workspace: $workspace, layered: Boolean($drawer || $dialog) });
    if (!shortcut || !actions[shortcut.type]) return;
    if ($dialog && shortcut.type !== 'escape') return;
    event.preventDefault();
    actions[shortcut.type](shortcut);
  }

  // Drafts that validate are saved when the app goes to the background; the rest stay drafts.
  async function onvisibilitychange() {
    if (!document.hidden || !$vault) return;
    for (const kind of ['pattern', 'chart']) {
      if ($dirty[kind]) await commit(kind, { quiet: true }).catch(() => {});
    }
  }

  function onbeforeunload(event) {
    if ($dirty.pattern || $dirty.chart) event.preventDefault();
  }
</script>

<svelte:window {onkeydown} {onbeforeunload} ononline={() => $sync?.kick(true)} />
<svelte:document {onvisibilitychange} />

<PreviewFrame active={$preview}>
  <div class="app" bind:this={root} data-theme={$theme} data-preset={$preset} data-role={$role} {@attach vars({ '--dock-blur': `${$dockBlur}px` })}>
    <svg class="defs" width="0" height="0" aria-hidden="true">
      <filter id="sw-grain" x="0" y="0" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" stitchTiles="stitch" />
        <feColorMatrix type="saturate" values="0" />
      </filter>
      <filter id="sw-goo" x="-20%" y="-60%" width="140%" height="220%">
        <feGaussianBlur in="SourceGraphic" stdDeviation="10" result="soft" />
        <feColorMatrix in="soft" type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 21 -9" />
      </filter>
    </svg>

    <div class="underlay" bind:this={host} data-underlay={$underlayMode}></div>

    <div class={['stage', { pushed: $push > 0 }]} data-stage inert={Boolean($drawer || $dialog)} {@attach vars({ '--push': $push })}>
      <TopBar />
      <main class="work" data-workspace={$workspace}>
        {#if $gate.state === 'RESTRICTED' && $vault}
          <p class="restricted" role="status">
            <strong>RESTRICTED: temporary memory mode.</strong>
            {$gate.note || 'This browser has no IndexedDB or no Web Crypto.'} Records vanish when you close this page. Sync and encrypted backups are off.
          </p>
        {/if}
        {#if $vault}
          {#key $workspace}
            <div class="view rise" {@attach rise}>
              {#if $workspace === 'patterns'}
                <WorkspacePatterns />
              {:else if $workspace === 'chart'}
                <WorkspaceChart />
              {:else if $workspace === 'gauge'}
                <WorkspaceGauge />
              {:else if $workspace === 'stash'}
                <WorkspaceStash />
              {:else}
                <InspectorPanel />
              {/if}
            </div>
          {/key}
        {/if}
      </main>
      <Dock />
    </div>

    {#if shown}
      <Drawer name={shown} progress={$push}>
        {#if shown === 'patterns'}
          <WorkspacePatterns listOnly />
        {:else if shown === 'settings' || shown === 'help'}
          <SettingsPanel view={shown} />
        {:else if shown === 'backup'}
          <BackupPanel />
        {:else}
          <SyncPanel />
        {/if}
      </Drawer>
    {/if}

    {#if $dialog}
      <ConfirmDialog />
    {/if}
    <Toast />
    <p class="visually-hidden" aria-live="polite" data-announcer>{$announcement}</p>
    {#if splash}
      <Splash onfinish={() => { splash = false; }} />
    {/if}
  </div>
</PreviewFrame>

<style>
  .defs {
    position: absolute;
  }

  /* The filter makes the compositor draw the background in one piece. Without a GPU, Chromium otherwise leaves holes beside opaque panels. */
  .underlay {
    position: absolute;
    z-index: 0;
    inset: 0;
    filter: brightness(1.0001);
  }

  .underlay :global(canvas) {
    display: block;
    width: 100%;
    height: 100%;
  }

  .stage {
    position: absolute;
    z-index: 1;
    inset: 0;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    grid-template-columns: minmax(0, 1fr);
    transform-origin: 50% 50%;
  }

  .work {
    position: relative;
    z-index: 1;
    display: flex;
    flex-direction: column;
    min-height: 0;
  }

  .view {
    flex: 1;
    min-height: 0;
  }

  .restricted {
    margin: 8px 12px 0;
    padding: 8px 12px;
    color: var(--warn);
    background: var(--panel);
    border: 1px solid var(--warn);
    border-radius: 10px;
    font-size: 13px;
  }
</style>
