<script>
  import { blankChart } from '../db/charts.js';
  import { NORMALISE, newId } from '../db/schema.js';
  import { prefs } from '../state/prefs.js';
  import { presetFor } from '../state/presets.js';
  import { attempt, charts, commit, dirty, edit, openRecord, pattern, readNumber, removeRecord, startChart, startPattern, step, undoStacks, workspace } from '../state/store.js';
  import MeasurementTable from './MeasurementTable.svelte';
  import ShapingEditor from './ShapingEditor.svelte';

  const { preset } = prefs;
  const history = undoStacks.pattern;
  const layout = $derived(presetFor($preset));
  const linked = $derived($charts.filter(({ patternId }) => patternId && patternId === $pattern.id));

  const problem = $derived.by(() => {
    try {
      NORMALISE.patterns({ ...$pattern, id: $pattern.id ?? newId(), rev: 1, createdAt: 0, updatedAt: 0 });
      return '';
    } catch (error) {
      return error.message;
    }
  });

  // Opens the linked chart, or creates one as wide as the pattern's starting stitches.
  async function openInStudio() {
    const saved = $dirty.pattern || !$pattern.id ? await commit('pattern', { quiet: true }) : $pattern;
    const existing = $charts.find(({ patternId }) => patternId === saved.id);
    if (!existing) {
      await startChart(blankChart({
        name: `${saved.name} chart`,
        columns: saved.startStitches,
        rowCount: 8,
        startStitches: saved.startStitches,
        patternId: saved.id,
        repeatCols: saved.repeat
      }));
    } else if (await openRecord('chart', existing.id)) {
      workspace.set('chart');
    }
  }

  const set = (key, value, label = key) => edit('pattern', { [key]: value }, `Edit ${label}`, key);

  function setGauge(event, key) {
    const value = readNumber(event, 100);
    if (value !== undefined) edit('pattern', { gauge: { ...$pattern.gauge, [key]: value } }, 'Edit gauge', key);
  }

  function setWhole(event, key) {
    const value = readNumber(event);
    if (value !== undefined) set(key, value);
  }

  function setRepeat(event, key) {
    const value = readNumber(event);
    if (value !== undefined) edit('pattern', { repeat: { ...$pattern.repeat, [key]: value } }, 'Edit repeat', `repeat-${key}`);
  }

  const setTags = (event) =>
    set('tags', event.currentTarget.value.split(',').map((tag) => tag.trim()).filter(Boolean));

  const gaugeValue = (value) => (value == null ? '' : value / 100);
  const openChart = (id) => attempt(async () => { if (await openRecord('chart', id)) workspace.set('chart'); });
</script>

{#snippet heading(number, text, note)}
  <div class="heading">
    <h2>{layout.steps ? `Step ${number}: ` : ''}{text}</h2>
    {#if layout.explain}<p class="muted small">{note}</p>{/if}
  </div>
{/snippet}

<div class="editor" data-pattern-editor>
  <div class="bar panel">
    <div class="row">
      <button type="button" class="button plain" onclick={() => attempt(() => openRecord('pattern', null))}>All patterns</button>
      <button type="button" class="button plain" disabled={!$history.undo} title={$history.undo ? `Undo: ${$history.label}` : 'Nothing to undo'} onclick={() => step('undo')}>Undo</button>
      <button type="button" class="button plain" disabled={!$history.redo} title={$history.redo ? 'Redo' : 'Nothing to redo'} onclick={() => step('redo')}>Redo</button>
    </div>
    <div class="row">
      {#if $pattern.kind === 'swatch'}
        <button type="button" class="button" onclick={() => attempt(() => startPattern({ gauge: { ...$pattern.gauge } }))}>Use this gauge in a new pattern</button>
      {:else}
        <button type="button" class="button" onclick={() => attempt(openInStudio)}>Open in Chart Studio</button>
      {/if}
      <button type="button" class="button primary" onclick={() => attempt(() => commit('pattern'))}>Save</button>
    </div>
    <p class="status small" role="status">
      {#if problem}<span class="danger-text">Cannot save yet. {problem}</span>
      {:else if $dirty.pattern}<span class="muted">Changes are not saved yet.</span>
      {:else}<span class="muted">Saved, revision {$pattern.rev}.</span>{/if}
    </p>
  </div>

  <div class="columns">
    <section class="panel basics">
      {@render heading(1, 'Pattern and gauge', 'Gauge is how many stitches and rows fit in 10 cm of your knitted swatch.')}
      <div class="fields">
        <label class="field wide">Name
          <input type="text" maxlength="120" value={$pattern.name} oninput={(event) => set('name', event.currentTarget.value)} />
        </label>
        <label class="field">Garment
          <input type="text" maxlength="80" value={$pattern.garment} oninput={(event) => set('garment', event.currentTarget.value)} />
        </label>
        <label class="field">Size
          <input type="text" maxlength="40" value={$pattern.sizeName} oninput={(event) => set('sizeName', event.currentTarget.value, 'size')} />
        </label>
        <label class="field">Stitches per 10 cm
          <input type="number" inputmode="decimal" min="1" max="120" step="0.01" value={gaugeValue($pattern.gauge.sts100)} oninput={(event) => setGauge(event, 'sts100')} />
        </label>
        <label class="field">Rows per 10 cm
          <input type="number" inputmode="decimal" min="1" max="120" step="0.01" value={gaugeValue($pattern.gauge.rows100)} oninput={(event) => setGauge(event, 'rows100')} />
        </label>
        <label class="field">Start stitches
          <input type="number" inputmode="numeric" min="1" max="2000" value={$pattern.startStitches ?? ''} oninput={(event) => setWhole(event, 'startStitches')} />
        </label>
      </div>
      {#if $pattern.swatch}
        <p class="muted small mono" data-swatch-source>
          From a swatch: {$pattern.swatch.stitches} sts over {$pattern.swatch.spanMm} mm, {$pattern.swatch.rows} rows over {$pattern.swatch.rowSpanMm} mm.
        </p>
      {/if}
      <div class="repeat">
        <label class="row">
          <input type="checkbox" checked={Boolean($pattern.repeat)} onchange={(event) => set('repeat', event.currentTarget.checked ? { min: 0, multiple: 2 } : null, 'repeat')} />
          Stitch repeat
        </label>
        {#if $pattern.repeat}
          <div class="fields">
            <label class="field">Minimum stitches
              <input type="number" inputmode="numeric" min="0" max="200" value={$pattern.repeat.min ?? ''} oninput={(event) => setRepeat(event, 'min')} />
            </label>
            <label class="field">Multiple of
              <input type="number" inputmode="numeric" min="2" max="60" value={$pattern.repeat.multiple ?? ''} oninput={(event) => setRepeat(event, 'multiple')} />
            </label>
          </div>
        {/if}
      </div>
    </section>

    <section class="panel">
      {@render heading(2, 'Measurements', 'Add ease to a body measurement, and the counts follow from your gauge.')}
      <MeasurementTable />
    </section>

    <section class="panel">
      {@render heading(3, 'Shaping', 'Spread increases or decreases evenly over the rows you have.')}
      <ShapingEditor />
    </section>

    <section class="panel">
      {@render heading(4, 'Charts and notes', 'A chart starts with this pattern\'s stitch count.')}
      {#if linked.length}
        <ul class="linked">
          {#each linked as entry (entry.id)}
            <li><button type="button" class="button plain" onclick={() => openChart(entry.id)}>{entry.name}</button> <span class="muted small">{entry.rowCount} rows by {entry.columns} columns</span></li>
          {/each}
        </ul>
      {:else}
        <p class="muted small">No chart is linked yet. Open in Chart Studio creates one.</p>
      {/if}
      <label class="field">Notes
        <textarea maxlength="20000" value={$pattern.notes} oninput={(event) => set('notes', event.currentTarget.value)}></textarea>
      </label>
      <label class="field">Tags, separated by commas
        <input type="text" value={$pattern.tags.join(', ')} onchange={setTags} />
      </label>
      {#if $pattern.id}
        <div class="row">
          <button type="button" class="button danger" onclick={() => attempt(() => removeRecord('pattern', $pattern.id, $pattern.name))}>Delete pattern</button>
        </div>
      {/if}
    </section>
  </div>
</div>

<style>
  .editor {
    height: 100%;
    padding: 12px 14px 100px;
    overflow-y: auto;
  }

  .bar {
    position: sticky;
    z-index: 1;
    top: -12px;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: 6px 12px;
    width: min(1280px, 100%);
    margin: 0 auto 12px;
    padding: 8px 10px;
  }

  .status {
    flex-basis: 100%;
    padding: 0 6px;
  }

  .columns {
    display: grid;
    grid-template-columns: minmax(300px, 5fr) minmax(0, 8fr);
    align-items: start;
    gap: 12px;
    width: min(1280px, 100%);
    margin: 0 auto;
  }

  .columns > section:nth-child(even) {
    grid-column: 2;
  }

  .columns > section:nth-child(odd) {
    grid-column: 1;
  }

  .columns > section:nth-child(3) {
    grid-column: 1 / -1;
  }

  .columns > section:nth-child(4) {
    grid-column: 1 / -1;
  }

  :global([data-preset="guided"]) .columns {
    grid-template-columns: minmax(0, 1fr);
    width: min(760px, 100%);
  }

  :global([data-preset="guided"]) .columns > section {
    grid-column: 1;
  }

  .heading {
    display: grid;
    gap: 3px;
  }

  .wide {
    grid-column: 1 / -1;
  }

  .repeat {
    display: grid;
    gap: 10px;
  }

  .linked {
    display: grid;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  @container app (max-width: 900px) {
    .columns {
      grid-template-columns: minmax(0, 1fr);
    }

    .columns > section:nth-child(n) {
      grid-column: 1;
    }
  }
</style>
