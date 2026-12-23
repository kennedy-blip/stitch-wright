<script>
  import { trapFocus } from '../a11y/focus.js';
  import { drawer } from '../state/store.js';
  import { vars } from '../styles/inline.js';

  let { name, progress, children } = $props();

  const TABS = [
    ['patterns', 'Patterns'],
    ['settings', 'Settings'],
    ['backup', 'Backup'],
    ['sync', 'Sync'],
    ['help', 'Help']
  ];
  const title = $derived(TABS.find(([id]) => id === name)[1]);
</script>

<div class="layer" {@attach vars({ '--drawer': progress })}>
  <button type="button" class="scrim" tabindex="-1" aria-label="Close drawer" onclick={() => drawer.set(null)}></button>
  <div class="drawer glass" role="dialog" aria-modal="true" aria-label={title} data-drawer={name} {@attach trapFocus}>
    <svg class="grain" aria-hidden="true"><rect width="100%" height="100%" filter="url(#sw-grain)" /></svg>
    <header>
      <nav aria-label="Drawer sections">
        {#each TABS as [id, label] (id)}
          <button type="button" aria-current={id === name ? 'true' : undefined} onclick={() => drawer.set(id)}>{label}</button>
        {/each}
      </nav>
      <button type="button" class="close" onclick={() => drawer.set(null)} aria-label="Close drawer">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6L18 18M18 6L6 18" /></svg>
      </button>
    </header>
    <div class="body">
      {#key name}
        <h1>{title}</h1>
        {@render children()}
      {/key}
    </div>
  </div>
</div>

<style>
  .layer {
    position: absolute;
    z-index: 3;
    inset: 0;
    overflow: hidden;
  }

  .scrim {
    position: absolute;
    inset: 0;
    width: 100%;
    background: rgb(0 0 0 / 34%);
    border: 0;
    opacity: var(--drawer);
    cursor: pointer;
  }

  .drawer {
    --glass: color-mix(in srgb, var(--surface) 93%, transparent);
    position: absolute;
    top: 8px;
    right: 8px;
    bottom: 8px;
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    grid-template-columns: minmax(0, 1fr);
    width: min(520px, calc(100% - 16px));
    border-radius: 22px;
    transform: translateX(calc((1 - var(--drawer)) * (100% + 16px)));
  }

  .drawer:focus {
    outline: none;
  }

  header {
    position: relative;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 10px 10px 6px 14px;
  }

  nav {
    display: flex;
    flex: 1;
    gap: 2px;
    min-width: 0;
    overflow-x: auto;
  }

  header button {
    flex: none;
    min-height: 40px;
    padding: 0 9px;
    color: var(--muted);
    background: transparent;
    border: 0;
    border-radius: 9px;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
  }

  header button[aria-current] {
    color: var(--ink);
    background: var(--raised);
  }

  .close svg {
    display: block;
    width: 22px;
    height: 22px;
    fill: none;
    stroke: var(--ink);
    stroke-width: 2;
    stroke-linecap: round;
  }

  .body {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: start;
    gap: 16px;
    padding: 10px 18px 28px;
    overflow-y: auto;
  }

  @container app (max-width: 480px) {
    header {
      gap: 2px;
      padding: 10px 6px 6px;
    }

    nav {
      gap: 0;
    }

    header button {
      padding: 0 6px;
      font-size: 13px;
      letter-spacing: -0.02em;
    }

    .body {
      padding: 10px 12px 28px;
    }
  }
</style>
