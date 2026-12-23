<script>
  import { keyLabel } from '../a11y/shortcuts.js';
  import { GLYPHS } from '../engine/glyphs.js';
  import { SYMBOLS, TABLE } from '../engine/symbols.js';
  import { symbol } from '../state/store.js';

  let { choose, rail = false } = $props();

  const OPTIONS = SYMBOLS.filter(({ code }) => code !== 'OO');
  let group;

  const count = ({ consumes, produces }) => `${consumes} in, ${produces} out`;

  function onkeydown(event) {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const at = OPTIONS.findIndex(({ code }) => code === $symbol);
    const next = (at + step + OPTIONS.length) % OPTIONS.length;
    choose(OPTIONS[next].code);
    group.querySelectorAll('[role="radio"]')[next].focus();
  }
</script>

<div class={['palette', { rail }]} data-palette>
  <div class="options" role="radiogroup" tabindex="-1" aria-label="Stitch symbols" bind:this={group} {onkeydown}>
    {#each OPTIONS as entry (entry.code)}
      <button
        type="button"
        role="radio"
        aria-checked={$symbol === entry.code}
        tabindex={$symbol === entry.code ? 0 : -1}
        data-symbol={entry.code}
        aria-label={entry.name}
        title={`${entry.name}: ${count(entry)}, key ${keyLabel(entry.code)}`}
        onclick={() => choose(entry.code)}
      >
        <svg viewBox={`-4 -4 ${entry.span * 100 + 8} 108`} aria-hidden="true"><path d={GLYPHS[entry.code]} /></svg>
        {#if !rail}<span>{entry.code}</span>{/if}
      </button>
    {/each}
  </div>
  {#if !rail}
    <p class="active small" data-active-symbol={$symbol}>
      <strong>{TABLE.get($symbol).name}</strong>
      <span class="muted">{count(TABLE.get($symbol))}. Key: {keyLabel($symbol)}</span>
    </p>
  {/if}
</div>

<style>
  .palette {
    display: grid;
    gap: 4px;
    min-width: 0;
    padding: 8px 10px;
  }

  .options {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }

  button {
    display: grid;
    justify-items: center;
    align-content: center;
    gap: 1px;
    min-width: 42px;
    min-height: 44px;
    padding: 3px 5px;
    color: var(--ink);
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: 8px;
    font-size: 11px;
    line-height: 1.2;
    cursor: pointer;
  }

  button:hover {
    border-color: var(--accent);
  }

  button[aria-checked='true'] {
    color: var(--accent-ink);
    background: var(--accent);
    border-color: var(--accent);
  }

  svg {
    height: 22px;
    fill: none;
    stroke: currentcolor;
    stroke-width: 9;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .active {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 10px;
  }

  @container app (max-width: 700px) {
    .options {
      flex-wrap: nowrap;
      padding-bottom: 5px;
      overflow-x: auto;
    }

    .options button {
      flex: none;
    }
  }

  .rail {
    height: 100%;
    padding: 6px 4px;
  }

  .rail .options {
    flex-flow: column nowrap;
    height: 100%;
    overflow-y: auto;
    scrollbar-width: none;
  }

  .rail button {
    flex: none;
    min-width: 0;
    min-height: 44px;
    padding: 3px;
  }

  .rail svg {
    width: 100%;
    max-width: 42px;
    height: auto;
    max-height: 26px;
  }
</style>
