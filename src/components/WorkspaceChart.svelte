<script module>
  import { TABLE } from '../engine/symbols.js';

  const spanAt = (cells, col) => {
    let start = col;
    while (start > 0 && cells[start] === 'OO') start -= 1;
    const span = TABLE.get(cells[start])?.span ?? 1;
    return span > 1 && start + span > col ? { start, span } : { start: col, span: 1 };
  };

  // Returns the changed rows, or a message that says why the symbol does not fit.
  export function paintCell(rows, { row, col }, code) {
    const cells = [...rows[row]];
    const { span, name } = TABLE.get(code);
    if (span > 1) {
      if (col + span > cells.length) return { refused: `${name} needs ${span} cells, and only ${cells.length - col} are left in this row.` };
      for (let at = col; at < col + span; at += 1) {
        const held = spanAt(cells, at);
        if (held.span > 1 && (held.start < col || held.start + held.span > col + span)) {
          return { refused: `Another cable covers column ${at + 1}. Clear it first.` };
        }
      }
      cells.fill('OO', col, col + span);
    } else {
      const held = spanAt(cells, col);
      if (held.span > 1) cells.fill(code === 'X' ? 'X' : 'K', held.start, held.start + held.span);
    }
    cells[col] = code;
    return { rows: cells.every((value, at) => value === rows[row][at]) ? rows : rows.with(row, cells) };
  }
</script>

<script>
  import { announce } from '../a11y/focus.js';
  import { CABLES, resolveShortcut } from '../a11y/shortcuts.js';
  import { blankChart } from '../db/charts.js';
  import { MAX_CELLS, MAX_COLS, MAX_ROWS } from '../engine/ledger.js';
  import { clamp } from '../engine/mathx.js';
  import { mirrorChart, tileChart, tileChartVertical } from '../engine/transforms.js';
  import { importChartJson } from '../export/chartJson.js';
  import { pickFile } from '../native/saf.js';
  import { prefs, setPref } from '../state/prefs.js';
  import { presetFor } from '../state/presets.js';
  import {
    analysis, attempt, chart, chartOffset, charts, commit, cursor, dialog, dirty, drawer, edit, editing, openRecord, patterns, readNumber,
    removeRecord, setChartOffset, startChart, step, symbol, toast, undoStacks
  } from '../state/store.js';
  import ChartGrid from './ChartGrid.svelte';
  import LedgerPanel from './LedgerPanel.svelte';
  import SymbolPalette from './SymbolPalette.svelte';
  import WrittenPanel from './WrittenPanel.svelte';

  const { preset, zoom } = prefs;
  const history = undoStacks.chart;
  const layout = $derived(presetFor($preset));
  const problems = $derived($analysis.errors.length);
  const height = $derived($chart?.rows.length ?? 0);
  const width = $derived($chart?.rows[0].length ?? 0);

  let copied = $state.raw(null);
  let refusal = '';
  let fresh = $state({ name: '', columns: null, rowCount: null });
  const freshReady = $derived(fresh.name.trim() && fresh.columns >= 1 && fresh.columns <= MAX_COLS && fresh.rowCount >= 1 && fresh.rowCount <= MAX_ROWS && fresh.columns * fresh.rowCount <= MAX_CELLS);

  const patternName = (id) => $patterns.find((entry) => entry.id === id)?.name;

  function place(position, done = '') {
    const next = { row: clamp(position.row, 0, height - 1), col: clamp(position.col, 0, width - 1) };
    cursor.set(next);
    const code = $chart.rows[next.row][next.col];
    announce(`${done}Row ${next.row + 1}, column ${next.col + 1}: ${TABLE.get(code).name}`);
  }

  function paint(position, code = $symbol, stroke = null) {
    const result = paintCell($chart.rows, position, code);
    if (result.refused) {
      if (!stroke || refusal !== stroke) toast(result.refused, 'error');
      refusal = stroke;
      return false;
    }
    if (result.rows !== $chart.rows) edit('chart', { rows: result.rows }, `Paint ${TABLE.get(code).name}`, stroke);
    return true;
  }

  function paintStroke(positions, stroke) {
    for (const position of positions) {
      const covered = TABLE.get($symbol).span > 1 && spanAt($chart.rows[position.row], position.col);
      if (covered && covered.span > 1 && covered.start !== position.col) continue;
      paint(position, $symbol, stroke);
    }
    place(positions.at(-1));
  }

  function choose(code) {
    symbol.set(code);
    editing.set(true);
    announce(`Active symbol: ${TABLE.get(code).name}`);
  }

  const actions = {
    move: ({ by: [rows, columns] }) => place({ row: $cursor.row + rows, col: $cursor.col + columns }),
    paint: () => {
      if (!paint($cursor)) return;
      const { name, span } = TABLE.get($symbol);
      place({ row: $cursor.row, col: $cursor.col + span }, `Painted ${name}. `);
    },
    palette: () => document.querySelector('[data-palette] [aria-checked="true"]')?.focus(),
    clear: () => {
      paint($cursor, 'X');
      place($cursor);
    },
    cable: () => choose(CABLES[(CABLES.indexOf($symbol) + 1) % CABLES.length]),
    symbol: ({ code }) => choose(code)
  };

  function onkeydown(event) {
    if (!$chart) return;
    const shortcut = resolveShortcut(event, { workspace: 'chart', layered: Boolean($drawer || $dialog) });
    if (!shortcut || !actions[shortcut.type]) return;
    event.preventDefault();
    actions[shortcut.type](shortcut);
  }

  const changeRows = (rows, label) => {
    edit('chart', { rows }, label);
    place($cursor);
  };

  const rowActions = [
    ['Copy row', () => {
      copied = $chart.rows[$cursor.row];
      toast(`Copied row ${$cursor.row + 1}.`);
    }],
    ['Paste row', () => changeRows($chart.rows.with($cursor.row, [...copied]), 'Paste row'), () => copied?.length === width],
    ['Insert row above', () => {
      const rows = $chart.rows.toSpliced($cursor.row + 1, 0, Array(width).fill('K'));
      edit('chart', { rows }, 'Insert row');
      place({ row: $cursor.row + 1, col: $cursor.col });
    }, () => height < MAX_ROWS && (height + 1) * width <= MAX_CELLS],
    ['Delete row', () => changeRows($chart.rows.toSpliced($cursor.row, 1), 'Delete row'), () => height > 1],
    ['Clear row', () => changeRows($chart.rows.with($cursor.row, Array(width).fill('X')), 'Clear row')]
  ];

  const transform = (work, label) => attempt(() => {
    changeRows(work($chart.rows), label);
    announce(label);
  });

  const transforms = [
    ['Mirror', () => transform(mirrorChart, 'Mirror')],
    ['Tile x2', () => transform((rows) => tileChart(rows, 2), 'Tile x2')],
    ['Tile Vertical x2', () => transform((rows) => tileChartVertical(rows, 2), 'Tile Vertical x2')]
  ];

  function resizeColumns(event) {
    const next = readNumber(event);
    if (!(next >= 1 && next <= MAX_COLS) || next * height > MAX_CELLS || next === width) return;
    const cut = next < width && $chart.rows.find((cells) => { const held = spanAt(cells, next); return held.span > 1 && held.start < next; });
    if (cut) {
      toast('A cable crosses that edge. Clear it before you narrow the chart.', 'error');
      event.currentTarget.value = width;
      return;
    }
    changeRows($chart.rows.map((cells) => (next < width ? cells.slice(0, next) : [...cells, ...Array(next - width).fill('K')])), 'Resize chart');
  }

  function setRepeat(event, key) {
    const value = readNumber(event);
    if (value !== undefined) edit('chart', { repeatCols: { ...$chart.repeatCols, [key]: value } }, 'Edit repeat markers', `repeat-${key}`);
  }

  function setStart(event) {
    const value = readNumber(event);
    if (value !== undefined) edit('chart', { startStitches: value }, 'Edit start stitches', 'startStitches');
  }

  function setOffset(event) {
    const value = readNumber(event);
    if (value >= 0 && value <= 5000 && value !== null) setChartOffset(value);
  }

  const create = (event) => {
    event.preventDefault();
    if (freshReady) attempt(() => startChart(blankChart({ ...fresh, startStitches: fresh.columns })));
  };

  const bringIn = () => attempt(async () => {
    const file = await pickFile({ accept: '.json,application/json', mimeTypes: ['application/json', 'text/plain', 'application/octet-stream'] });
    if (!file) return;
    const record = importChartJson(new TextDecoder().decode(file.bytes));
    await startChart(record);
    toast(`Imported ${record.name}.`);
  });
</script>

<svelte:window {onkeydown} />

{#snippet heading(number, text, note)}
  <div class="heading">
    <h2>{layout.steps ? `Step ${number}: ` : ''}{text}</h2>
    {#if layout.explain}<p class="muted small">{note}</p>{/if}
  </div>
{/snippet}

{#snippet buttons(list)}
  {#each list as [label, run, enabled] (label)}
    <button type="button" class="button" disabled={enabled ? !enabled() : false} onclick={run}>{label}</button>
  {/each}
{/snippet}

{#snippet undoing()}
  <button type="button" class="button" disabled={!$history.undo} title={$history.undo ? `Undo: ${$history.label}` : 'Nothing to undo'} onclick={() => step('undo')}>Undo</button>
  <button type="button" class="button" disabled={!$history.redo} title={$history.redo ? 'Redo' : 'Nothing to redo'} onclick={() => step('redo')}>Redo</button>
{/snippet}

{#snippet mode()}
  <button type="button" class="button" aria-pressed={$editing} onclick={() => editing.set(!$editing)} title="When painting is off, dragging scrolls the chart">
    {$editing ? 'Painting on' : 'Painting off'}
  </button>
{/snippet}

{#snippet zooming()}
  <label class="zoom small">Zoom {$zoom}%
    <input type="range" min="60" max="200" step="5" value={$zoom} oninput={(event) => setPref('zoom', Number(event.currentTarget.value))} />
  </label>
{/snippet}

{#snippet saving()}
  <button type="button" class="button primary" onclick={() => attempt(() => commit('chart'))}>{$dirty.chart ? 'Save' : 'Saved'}</button>
{/snippet}

{#snippet setup()}
  <div class="fields">
    <label class="field wide">Chart name
      <input type="text" maxlength="120" value={$chart.name} oninput={(event) => edit('chart', { name: event.currentTarget.value }, 'Edit name', 'name')} />
    </label>
    <label class="field">Start stitches
      <input type="number" inputmode="numeric" min="0" max="2000" value={$chart.startStitches ?? ''} oninput={setStart} />
    </label>
    <label class="field">Columns
      <input type="number" inputmode="numeric" min="1" max="300" value={width} onchange={resizeColumns} />
    </label>
    <label class="field">First row side
      <select value={$chart.firstRowSide} onchange={(event) => edit('chart', { firstRowSide: event.currentTarget.value }, 'Edit first row side')}>
        <option value="RS">Right side</option>
        <option value="WS">Wrong side</option>
      </select>
    </label>
    <label class="field">Rows before chart
      <input type="number" inputmode="numeric" min="0" max="5000" value={$chartOffset} onchange={setOffset} />
    </label>
    <label class="field wide">Linked pattern
      <select value={$chart.patternId ?? ''} onchange={(event) => edit('chart', { patternId: event.currentTarget.value || null }, 'Link pattern')}>
        <option value="">None</option>
        {#each $patterns.filter(({ kind }) => kind === 'pattern') as entry (entry.id)}
          <option value={entry.id}>{entry.name}</option>
        {/each}
      </select>
    </label>
  </div>
  <label class="row small">
    <input type="checkbox" checked={Boolean($chart.repeatCols)} onchange={(event) => edit('chart', { repeatCols: event.currentTarget.checked ? { min: 0, multiple: 2 } : null }, 'Repeat markers')} />
    Mark repeats on the chart
  </label>
  {#if $chart.repeatCols}
    <div class="fields">
      <label class="field">Edge stitches
        <input type="number" inputmode="numeric" min="0" max="200" value={$chart.repeatCols.min ?? ''} oninput={(event) => setRepeat(event, 'min')} />
      </label>
      <label class="field">Repeat width
        <input type="number" inputmode="numeric" min="2" max="60" value={$chart.repeatCols.multiple ?? ''} oninput={(event) => setRepeat(event, 'multiple')} />
      </label>
    </div>
  {/if}
{/snippet}

{#snippet tools()}
  <div class="tools" role="toolbar" aria-label="Chart tools">
    <span class="group">{@render undoing()}</span>
    <span class="group">{@render mode()}{@render zooming()}</span>
    <span class="group">{@render buttons(rowActions)}</span>
    <span class="group">{@render buttons(transforms)}</span>
  </div>
{/snippet}

{#snippet problemBadge()}
  <span class="badge {problems ? 'danger-text' : 'good-text'}" data-problems={problems}>{problems === 1 ? '1 problem' : `${problems} problems`}</span>
{/snippet}

{#if !$chart}
  <div class="page">
    <section class="panel">
      {@render heading(1, 'New chart', 'Each column is one stitch and each line is one row. You can resize it later.')}
      <form class="create" onsubmit={create}>
        <label class="field wide">Chart name
          <input type="text" maxlength="120" bind:value={fresh.name} />
        </label>
        <label class="field">Stitches (columns)
          <input type="number" inputmode="numeric" min="1" max="300" bind:value={fresh.columns} />
        </label>
        <label class="field">Rows
          <input type="number" inputmode="numeric" min="1" max="500" bind:value={fresh.rowCount} />
        </label>
        <button type="submit" class="button primary" disabled={!freshReady}>Create chart</button>
        <button type="button" class="button" onclick={bringIn}>Import chart JSON</button>
      </form>
      <p class="muted small">Up to 300 stitches, 500 rows and 100000 cells. A pattern can also create its own chart: open the pattern and choose Open in Chart Studio.</p>
    </section>
    {#if $charts.length}
      <section class="panel">
        <h2>Saved charts</h2>
        <ul class="records" data-chart-list>
          {#each $charts as entry (entry.id)}
            <li>
              <button type="button" class="open" onclick={() => attempt(() => openRecord('chart', entry.id))}>
                <strong>{entry.name}</strong>
                <span class="muted small">{entry.columns} stitches by {entry.rowCount} rows{patternName(entry.patternId) ? `, for ${patternName(entry.patternId)}` : ''}</span>
              </button>
              <button type="button" class="button plain" onclick={() => attempt(() => removeRecord('chart', entry.id, entry.name))} aria-label={`Delete ${entry.name}`}>Delete</button>
            </li>
          {/each}
        </ul>
      </section>
    {/if}
  </div>
{:else if layout.floating}
  <div class="focus" data-chart-focus>
    <ChartGrid {paintStroke} {place} clear={150} side={76} />
    <div class="float glass">
      <details>
        <summary class="button">Tools</summary>
        <div class="menu panel">
          <div class="row">{@render mode()}{@render zooming()}</div>
          <div class="row">{@render buttons(rowActions)}</div>
          <div class="row">{@render buttons(transforms)}</div>
          <button type="button" class="button plain" onclick={() => attempt(() => openRecord('chart', null))}>All charts</button>
        </div>
      </details>
      {@render undoing()}
      {@render saving()}
      {@render problemBadge()}
    </div>
    <div class="rail glass"><SymbolPalette {choose} rail /></div>
  </div>
{:else}
  <div class={['studio', { steps: layout.steps }]}>
    <section class={['main', { panel: layout.steps }]}>
      {#if layout.steps}
        <div class="row spread">
          <button type="button" class="button plain" onclick={() => attempt(() => openRecord('chart', null))}>All charts</button>
          <span class="row">{@render problemBadge()}{@render saving()}</span>
        </div>
        {@render heading(1, 'Paint the chart', 'Pick a symbol, then tap or drag across the cells. Row 1 is at the bottom. Turn painting off to scroll with one finger.')}
      {/if}
      {#if !layout.steps}{@render tools()}{/if}
      <SymbolPalette {choose} />
      <div class="grid-box">
        <ChartGrid {paintStroke} {place} clear={layout.steps ? 0 : 84} />
      </div>
      {#if layout.steps}{@render tools()}{/if}
    </section>
    <aside class="side" data-panel="pattern-side" aria-label="Chart details">
      {#if !layout.steps}
        <div class="panel head">
          <button type="button" class="button plain" onclick={() => attempt(() => openRecord('chart', null))}>All charts</button>
          <span class="row">{@render problemBadge()}{@render saving()}</span>
        </div>
      {/if}
      <section class="panel">
        {@render heading(2, 'Chart setup', 'Start stitches are the ones on your needle before row 1 of this chart.')}
        {@render setup()}
      </section>
      <section class="panel">
        {@render heading(3, 'Stitch count', 'Each row must use up exactly the stitches that the row before left on the needle.')}
        <LedgerPanel {place} />
      </section>
      <section class="panel">
        {@render heading(4, 'Written instructions', 'Right-side rows read from right to left, wrong-side rows from left to right.')}
        <WrittenPanel />
      </section>
      <section class="panel">
        <label class="field">Notes
          <textarea maxlength="20000" value={$chart.notes} oninput={(event) => edit('chart', { notes: event.currentTarget.value }, 'Edit notes', 'notes')}></textarea>
        </label>
      </section>
    </aside>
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

  .create {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 12px;
  }

  .create .field {
    flex: 1 1 130px;
  }

  .create .wide {
    flex-basis: 100%;
  }

  .wide {
    grid-column: 1 / -1;
  }

  .heading {
    display: grid;
    gap: 3px;
  }

  .records {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .records li {
    display: flex;
    align-items: center;
    gap: 10px;
    border-bottom: 1px solid var(--line);
  }

  .records li:last-child {
    border-bottom: 0;
  }

  .open {
    display: grid;
    flex: 1;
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

  .studio {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(320px, 392px);
    height: 100%;
  }

  .main {
    display: grid;
    grid-template-rows: auto auto minmax(0, 1fr);
    min-width: 0;
    min-height: 0;
    margin: 10px 0 10px 10px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 14px;
  }

  .side {
    display: grid;
    align-content: start;
    gap: 10px;
    min-width: 0;
    padding: 10px 10px 96px;
    overflow-y: auto;
  }

  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 8px 10px;
  }

  .tools {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 16px;
    padding: 8px 10px 0;
  }

  .group {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px;
  }

  .tools .button {
    padding-inline: 10px;
    font-size: 13px;
  }

  .zoom {
    display: flex;
    align-items: center;
    gap: 8px;
    white-space: nowrap;
    font-variant-numeric: tabular-nums;
  }

  .zoom input {
    width: 104px;
  }

  .grid-box {
    position: relative;
    min-height: 0;
    margin: 0 6px 6px;
    border: 1px solid var(--line);
    border-radius: 12px;
  }

  .steps {
    display: grid;
    grid-template-columns: minmax(0, 760px);
    align-content: start;
    justify-content: center;
    gap: 12px;
    padding: 12px 12px 100px;
    overflow-y: auto;
  }

  .steps .main {
    grid-template-rows: none;
    margin: 0;
  }

  .steps .side {
    padding: 0;
    overflow: visible;
  }

  .steps .tools {
    padding: 0;
  }

  .steps .grid-box {
    height: clamp(260px, 52cqh, 560px);
    margin: 0;
  }

  .focus {
    position: relative;
    height: 100%;
  }

  .float,
  .rail {
    --glass: color-mix(in srgb, var(--panel) 92%, transparent);
  }

  .float {
    position: absolute;
    right: 76px;
    bottom: 84px;
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 6px;
    border-radius: 14px;
  }

  .float summary {
    list-style: none;
  }

  .float summary::-webkit-details-marker {
    display: none;
  }

  .menu {
    position: absolute;
    z-index: 1;
    right: 0;
    bottom: calc(100% + 6px);
    width: min(340px, 86cqw);
    padding: 12px;
  }

  .rail {
    position: absolute;
    top: 30px;
    right: 8px;
    bottom: 84px;
    width: 60px;
    border-radius: 14px;
  }

  @container app (max-width: 900px) {
    .studio {
      grid-template-columns: minmax(0, 1fr);
      grid-auto-rows: max-content;
      overflow-y: auto;
    }

    .studio .grid-box {
      height: 58cqh;
    }

    .main {
      margin: 10px;
    }

    .studio .side {
      overflow: visible;
    }

    .studio.steps {
      padding-bottom: 100px;
    }
  }

  @container app (max-width: 560px) {
    .float {
      right: 68px;
      gap: 3px;
      padding: 4px;
    }

    .float .button {
      padding-inline: 6px;
      font-size: 12px;
    }

    .float .badge {
      padding-inline: 5px;
      font-size: 11px;
    }

    .rail {
      width: 54px;
    }
  }
</style>
