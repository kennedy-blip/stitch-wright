<script>
  import { spring } from 'svelte/motion';
  import { WORKSPACES } from '../a11y/shortcuts.js';
  import { settle } from '../state/prefs.js';
  import { workspace } from '../state/store.js';
  import { vars } from '../styles/inline.js';

  const ITEMS = [
    { id: 'patterns', name: 'Patterns', icon: 'M7 4H17L20 7V20H7ZM10 10H17M10 14H17' },
    { id: 'chart', name: 'Chart Studio', icon: 'M4 4H20V20H4ZM4 9.3H20M4 14.7H20M9.3 4V20M14.7 4V20' },
    { id: 'gauge', name: 'Gauge Lab', icon: 'M3 8H21V16H3ZM7 8V12M11 8V11M15 8V12M19 8V11' },
    { id: 'stash', name: 'Stash', icon: 'M12 4A8 8 0 1 0 12 20A8 8 0 1 0 12 4ZM6 9Q13 9 17 18M9 5Q16 9 19 15M5 14Q9 14 12 20' },
    { id: 'inspector', name: 'Inspector', icon: 'M10.5 4A6.5 6.5 0 1 0 10.5 17A6.5 6.5 0 1 0 10.5 4ZM15.5 15.5L21 21M7.5 11L10 13L13.5 8' }
  ];

  const position = spring(WORKSPACES.indexOf($workspace), { stiffness: 0.14, damping: 0.62 });

  $effect(() => {
    settle(position, WORKSPACES.indexOf($workspace));
  });
</script>

<nav class="dock glass" aria-label="Workspaces" data-chrome="dock" {@attach vars({ '--dock-at': $position })}>
  <svg class="grain" aria-hidden="true"><rect width="100%" height="100%" filter="url(#sw-grain)" /></svg>
  <div class="goo" aria-hidden="true">
    {#each ITEMS as { id } (id)}
      <i></i>
    {/each}
    <b></b>
  </div>
  {#each ITEMS as { id, name, icon }, index (id)}
    <button
      type="button"
      aria-current={$workspace === id ? 'page' : undefined}
      title={`${name} (Ctrl+${index + 1})`}
      onclick={() => workspace.set(id)}
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icon} /></svg>
      <span>{name}</span>
    </button>
  {/each}
</nav>

<style>
  .dock {
    --glass-blur: var(--dock-blur);
    position: absolute;
    z-index: 2;
    bottom: 12px;
    left: 50%;
    display: grid;
    grid-template-columns: repeat(5, minmax(0, 1fr));
    width: min(520px, calc(100% - 16px));
    height: 60px;
    border-radius: 20px;
    transform: translateX(-50%);
  }

  .goo {
    position: absolute;
    inset: 0;
    filter: url(#sw-goo);
    opacity: 0.9;
  }

  .goo i,
  .goo b {
    position: absolute;
    top: 50%;
    border-radius: 50%;
    background: var(--accent);
  }

  .goo i {
    width: 26px;
    height: 26px;
    margin: 10px 0 0 -13px;
    opacity: 0.42;
  }

  .goo i:nth-child(1) { left: 10%; }
  .goo i:nth-child(2) { left: 30%; }
  .goo i:nth-child(3) { left: 50%; }
  .goo i:nth-child(4) { left: 70%; }
  .goo i:nth-child(5) { left: 90%; }

  .goo b {
    left: calc((var(--dock-at) + 0.5) * 20%);
    width: calc(20% - 2px);
    height: 58px;
    margin: -29px 0 0 calc(-10% + 1px);
    border-radius: 18px;
  }

  button {
    position: relative;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 1px;
    padding: 0;
    color: var(--ink);
    background: transparent;
    border: 0;
    border-radius: 16px;
    font-size: 12px;
    font-weight: 600;
    line-height: 1.2;
    white-space: nowrap;
    cursor: pointer;
  }

  button[aria-current] {
    color: var(--accent-ink);
  }

  button svg {
    width: 22px;
    height: 22px;
    fill: none;
    stroke: currentcolor;
    stroke-width: 1.7;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  @container app (max-width: 480px) {
    .dock {
      width: calc(100% - 8px);
    }

    button {
      font-size: 10px;
      font-weight: 550;
      letter-spacing: -0.04em;
    }
  }
</style>
