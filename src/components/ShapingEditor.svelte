<script>
  import { blankShaping } from '../db/patterns.js';
  import { LIMITS } from '../db/schema.js';
  import { scheduleShaping } from '../engine/shaping.js';
  import { prefs, setPref } from '../state/prefs.js';
  import { edit, pattern, readNumber } from '../state/store.js';
  import { rise } from '../styles/inline.js';

  const { perRowMax, edgeRows } = prefs;
  const full = $derived($pattern.shaping.length >= LIMITS.shaping);

  function schedule(line) {
    if (line.delta == null || line.rows == null) return { note: 'Enter the stitch change and the rows available.' };
    try {
      return scheduleShaping(line);
    } catch (error) {
      return { note: error.message, failed: true };
    }
  }

  const times = (count) => (count === 1 ? 'once' : `${count} times`);

  const stitches = (count) => (count === 1 ? '1 stitch' : `${count} stitches`);

  // One phrase for each run of equal gaps and equal amounts, so a changing amount is always spelled out.
  function sentence(line, plan) {
    const verb = line.kind === 'increase' ? 'Increase' : 'Decrease';
    const [[first, opening]] = plan.events;
    const runs = [];
    plan.events.slice(1).forEach(([row, amount], i) => {
      const gap = row - plan.events[i][0];
      const run = runs.at(-1);
      if (run?.gap === gap && run.amount === amount) run.count += 1;
      else runs.push({ gap, amount, count: 1 });
    });
    const steps = runs.map(({ gap, amount, count }, i) => {
      const changed = amount !== (runs[i - 1]?.amount ?? opening);
      return `, then ${changed ? `${stitches(amount)} ` : ''}every ${gap === 1 ? 'row' : `${gap} rows`} ${times(count)}`;
    });
    const last = plan.events.at(-1)[0];
    const plain = line.rows - last;
    return `${verb} ${stitches(opening)} on row ${first}${steps.join('')}. The last shaping row is ${last}; work ${plain} plain ${plain === 1 ? 'row' : 'rows'} after it.`;
  }

  const endCount = (line) => $pattern.startStitches + (line.kind === 'increase' ? line.delta : -line.delta);

  const replace = (id, patch, field) => edit('pattern', {
    shaping: $pattern.shaping.map((line) => (line.id === id ? { ...line, ...patch } : line))
  }, 'Edit shaping', `s-${id}-${field}`);

  function setWhole(event, id, field) {
    const value = readNumber(event);
    if (value !== undefined) replace(id, { [field]: value }, field);
  }

  function setSlider(event, id, field) {
    const value = Number(event.currentTarget.value);
    replace(id, { [field]: value }, field);
    setPref(field, value);
  }

  const add = () => edit('pattern', { shaping: [...$pattern.shaping, blankShaping($perRowMax, $edgeRows)] }, 'Add shaping line');
  const remove = (id) => edit('pattern', { shaping: $pattern.shaping.filter((line) => line.id !== id) }, 'Remove shaping line');
</script>

{#each $pattern.shaping as line, index (line.id)}
  {const plan = $derived(schedule(line))}
  <article class="line rise" {@attach rise} data-shaping={index + 1}>
    <div class="fields">
      <label class="field label">Label
        <input type="text" maxlength="80" value={line.label} oninput={(event) => replace(line.id, { label: event.currentTarget.value }, 'label')} />
      </label>
      <label class="field">Kind
        <select value={line.kind} onchange={(event) => replace(line.id, { kind: event.currentTarget.value }, 'kind')}>
          <option value="decrease">Decrease</option>
          <option value="increase">Increase</option>
        </select>
      </label>
      <label class="field">Stitch change
        <input type="number" inputmode="numeric" min="1" max="2000" value={line.delta ?? ''} oninput={(event) => setWhole(event, line.id, 'delta')} />
      </label>
      <label class="field">Rows available
        <input type="number" inputmode="numeric" min="1" max="5000" value={line.rows ?? ''} oninput={(event) => setWhole(event, line.id, 'rows')} />
      </label>
      <label class="field">Per-row cap: {line.perRowMax}
        <input type="range" min="1" max="4" step="1" value={line.perRowMax} oninput={(event) => setSlider(event, line.id, 'perRowMax')} />
      </label>
      <label class="field">Plain edge rows: {line.edgeRows}
        <input type="range" min="0" max="12" step="1" value={line.edgeRows} oninput={(event) => setSlider(event, line.id, 'edgeRows')} />
      </label>
    </div>
    {#if plan.note}
      <p class="small {plan.failed ? 'danger-text' : 'muted'}">{plan.note}</p>
    {:else}
      <p data-sentence>{sentence(line, plan)}</p>
      {#if $pattern.startStitches}
        {#if endCount(line) > 0}
          <p class="muted small">Alone, this takes {$pattern.startStitches} stitches to {endCount(line)}.</p>
        {:else}
          <p class="danger-text small">This removes more stitches than the {$pattern.startStitches} you start with.</p>
        {/if}
      {/if}
      <svg class="track" viewBox={`0 0 ${line.rows + 1} 10`} preserveAspectRatio="none" aria-hidden="true">
        <rect width={line.rows + 1} height="10" />
        {#each plan.events as [row, amount] (row)}
          <path d={`M${row} ${10 - amount * 2.4}V10`} />
        {/each}
      </svg>
      <div class="scroll-x">
        <table class="table events" data-events>
          <tbody>
            <tr><th scope="row">Row</th>{#each plan.events as [row] (row)}<td class="num rise" {@attach rise}>{row}</td>{/each}</tr>
            <tr><th scope="row">Stitches</th>{#each plan.events as [row, amount] (row)}<td class="num">{line.kind === 'increase' ? '+' : '-'}{amount}</td>{/each}</tr>
          </tbody>
        </table>
      </div>
      <p class="runs small muted mono" data-runs>
        <span>Amounts: {plan.deltaRuns.map(({ delta, count }) => `${delta} x ${count}`).join(', ')}</span>
        <span>Gaps: {plan.gapRuns.length ? plan.gapRuns.map(({ gap, count }) => `${gap} x ${count}`).join(', ') : 'none'}</span>
        <span>Edge used: {plan.edgeUsed}</span>
      </p>
    {/if}
    <div class="row">
      <button type="button" class="button plain" onclick={() => remove(line.id)}>Remove {line.label || 'shaping line'}</button>
    </div>
  </article>
{/each}
<div class="row">
  <button type="button" class="button" disabled={full} title={full ? 'A pattern holds at most 120 shaping lines' : undefined} onclick={add}>Add shaping line</button>
  {#if full}<span class="muted small">The limit is 120 shaping lines.</span>{/if}
</div>

<style>
  .line {
    display: grid;
    gap: 10px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--line);
  }

  .label {
    grid-column: span 2;
  }

  .track {
    width: 100%;
    height: 26px;
  }

  .track rect {
    fill: var(--surface);
  }

  .track path {
    fill: none;
    stroke: var(--accent);
    stroke-width: 3;
    vector-effect: non-scaling-stroke;
  }

  .events th {
    position: sticky;
    left: 0;
    background: var(--panel);
  }

  .runs {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 18px;
  }

  @container app (max-width: 420px) {
    .label {
      grid-column: 1 / -1;
    }
  }
</style>
