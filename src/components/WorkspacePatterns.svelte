<script>
  import { attempt, drawer, duplicatePattern, openRecord, pattern, patterns, removeRecord, startPattern, workspace } from '../state/store.js';
  import PatternEditor from './PatternEditor.svelte';

  let { listOnly = false } = $props();

  const gaugeText = ({ gauge }) => `${(gauge.sts100 / 100).toFixed(2)} sts x ${(gauge.rows100 / 100).toFixed(2)} rows per 10 cm`;
  const day = (time) => new Date(time).toLocaleDateString();

  async function open(id) {
    if (!(await attempt(() => openRecord('pattern', id)))) return;
    workspace.set('patterns');
    drawer.set(null);
  }

  async function duplicate(entry) {
    const saved = await attempt(() => duplicatePattern(entry.id));
    if (saved) await open(saved.id);
  }

  const measure = () => {
    drawer.set(null);
    workspace.set('gauge');
  };

  const fromSwatch = ({ gauge }) => attempt(() => startPattern({ gauge: { ...gauge } }));
</script>

{#snippet list()}
  <ul class="records" data-pattern-list>
    {#each $patterns as entry (entry.id)}
      <li>
        <button type="button" class="open" aria-current={$pattern?.id === entry.id ? 'true' : undefined} onclick={() => open(entry.id)}>
          <strong>{entry.name}</strong>
          <span class="muted small">
            {entry.kind === 'swatch' ? 'Swatch' : entry.garment || 'Pattern'}{entry.sizeName ? `, ${entry.sizeName}` : ''} - {gaugeText(entry)} - saved {day(entry.updatedAt)}
          </span>
        </button>
        <span class="row">
          {#if entry.kind === 'swatch'}
            <button type="button" class="button plain" onclick={() => fromSwatch(entry)}>Use gauge</button>
          {/if}
          <button type="button" class="button plain" onclick={() => duplicate(entry)} aria-label={`Duplicate ${entry.name}`}>Duplicate</button>
          <button type="button" class="button plain" onclick={() => attempt(() => removeRecord('pattern', entry.id, entry.name))} aria-label={`Delete ${entry.name}`}>Delete</button>
        </span>
      </li>
    {/each}
  </ul>
{/snippet}

{#snippet starters()}
  <div class="row">
    <button type="button" class="button primary" onclick={measure}>Measure a swatch</button>
    <button type="button" class="button" onclick={() => attempt(() => startPattern())}>New pattern</button>
  </div>
{/snippet}

{#if listOnly}
  {@render starters()}
  {#if $patterns.length}
    {@render list()}
  {:else}
    <p class="muted">No patterns saved yet.</p>
  {/if}
{:else if $pattern}
  <PatternEditor />
{:else}
  <div class="page">
    <section class={['panel start', { empty: !$patterns.length }]}>
      {#if !$patterns.length}
        <svg class="art" viewBox="0 0 320 96" aria-hidden="true">
          {#each [0, 1, 2, 3, 4, 5, 6, 7] as column (column)}
            <path d={`M${14 + column * 38} 16L${31 + column * 38} 46L${48 + column * 38} 16`} />
            <path class="front" d={`M${14 + column * 38} 44L${31 + column * 38} 74L${48 + column * 38} 44`} />
          {/each}
        </svg>
        <h1>Count every stitch before you cast on.</h1>
        <p class="muted">Measure a swatch to get your gauge, or start a pattern with a gauge you already know. Everything stays on this device.</p>
      {:else}
        <h1>Patterns</h1>
      {/if}
      {@render starters()}
    </section>
    {#if $patterns.length}
      <section class="panel">{@render list()}</section>
    {/if}
  </div>
{/if}

<style>
  .page {
    display: grid;
    align-content: start;
    gap: 14px;
    width: min(860px, 100%);
    height: 100%;
    margin: 0 auto;
    padding: 16px 16px 96px;
    overflow-y: auto;
  }

  .empty {
    align-self: center;
    gap: 16px;
    padding: 30px 26px;
  }

  .page:has(.empty) {
    align-content: center;
  }

  .art {
    width: min(320px, 100%);
    fill: none;
    stroke: var(--yarn);
    stroke-width: 10;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .front {
    stroke: var(--accent);
  }

  .records {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .records li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 4px 10px;
    border-bottom: 1px solid var(--line);
  }

  .records li:last-child {
    border-bottom: 0;
  }

  .open {
    display: grid;
    flex: 1 1 240px;
    gap: 2px;
    padding: 11px 6px;
    background: transparent;
    border: 0;
    border-radius: 8px;
    text-align: left;
    cursor: pointer;
  }

  .open:hover strong {
    color: var(--accent);
  }
</style>
