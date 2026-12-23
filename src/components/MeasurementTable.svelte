<script>
  import { blankMeasurement } from '../db/patterns.js';
  import { LIMITS } from '../db/schema.js';
  import { gradeMeasurements, measurementResult } from '../engine/gauge.js';
  import { prefs } from '../state/prefs.js';
  import { can } from '../state/role.js';
  import { edit, pattern, readNumber } from '../state/store.js';
  import { rise } from '../styles/inline.js';

  const { role } = prefs;

  let sizes = $state(4);
  let stepMm = $state(50);

  const full = $derived($pattern.measurements.length >= LIMITS.measurements);
  const gaugeReady = $derived($pattern.gauge.sts100 > 0 && $pattern.gauge.rows100 > 0);
  const repeatReady = $derived(!$pattern.repeat || ($pattern.repeat.min != null && $pattern.repeat.multiple >= 2));

  function compute(line, bodyMm = line.bodyMm) {
    if (!gaugeReady) return { note: 'Enter both gauge values first.' };
    if (!repeatReady) return { note: 'Finish the stitch repeat first.' };
    if (bodyMm == null || line.easeMm == null) return { note: 'Enter body and ease.' };
    try {
      return measurementResult({ ...line, bodyMm }, $pattern.gauge, $pattern.repeat);
    } catch (error) {
      return { note: error.message };
    }
  }

  const grade = $derived.by(() => {
    if (!Number.isSafeInteger(sizes) || !Number.isSafeInteger(stepMm) || sizes < 2 || sizes > 9) return { note: 'Choose 2 to 9 sizes and a whole step in mm.', lines: [] };
    try {
      return {
        note: '',
        lines: $pattern.measurements.filter(({ bodyMm }) => bodyMm != null).map((line) => ({
          key: line.key,
          label: line.label || 'Unnamed',
          cells: gradeMeasurements(line.bodyMm, stepMm, sizes).map((bodyMm) => compute(line, bodyMm))
        }))
      };
    } catch (error) {
      return { note: error.message, lines: [] };
    }
  });

  const replace = (key, patch, field) => edit('pattern', {
    measurements: $pattern.measurements.map((line) => (line.key === key ? { ...line, ...patch } : line))
  }, 'Edit measurement', `m-${key}-${field}`);

  function setWhole(event, key, field) {
    const value = readNumber(event);
    if (value !== undefined) replace(key, { [field]: value }, field);
  }

  const add = () => edit('pattern', { measurements: [...$pattern.measurements, blankMeasurement()] }, 'Add measurement');
  const remove = (key) => edit('pattern', { measurements: $pattern.measurements.filter((line) => line.key !== key) }, 'Remove measurement');
  const unit = (line) => (line.axis === 'stitch' ? 'sts' : 'rows');
</script>

<ul class="lines">
  {#each $pattern.measurements as line, index (line.key)}
    {const result = $derived(compute(line))}
    <li class="rise" {@attach rise} data-measurement={index + 1}>
      <label class="field label">Label
        <input type="text" maxlength="80" value={line.label} oninput={(event) => replace(line.key, { label: event.currentTarget.value }, 'label')} />
      </label>
      <label class="field">Body mm
        <input type="number" inputmode="numeric" min="0" max="10000" value={line.bodyMm ?? ''} oninput={(event) => setWhole(event, line.key, 'bodyMm')} />
      </label>
      <label class="field">Ease mm
        <input type="number" min="-1200" max="1200" value={line.easeMm ?? ''} oninput={(event) => setWhole(event, line.key, 'easeMm')} />
      </label>
      <label class="field">Axis
        <select value={line.axis} onchange={(event) => replace(line.key, { axis: event.currentTarget.value }, 'axis')}>
          <option value="stitch">Stitches</option>
          <option value="row">Rows</option>
        </select>
      </label>
      <label class="field check">Use repeat
        <input type="checkbox" checked={line.applyRepeat} onchange={(event) => replace(line.key, { applyRepeat: event.currentTarget.checked }, 'repeat')} />
      </label>
      <button type="button" class="button plain" onclick={() => remove(line.key)} aria-label={`Remove ${line.label || 'measurement'}`}>Remove</button>
      <p class="result" data-result>
        {#if result.note}
          <span class="muted small">{result.note}</span>
        {:else}
          <span><span class="muted small">Finished</span> <b class="mono">{result.finished} mm</b></span>
          <span><span class="muted small">Raw count</span> <b class="mono">{result.raw} {unit(line)}</b></span>
          <span><span class="muted small">To repeat</span> <b class="mono strong">{result.final} {unit(line)}</b></span>
          {#if line.applyRepeat && line.axis === 'row'}<span class="muted small">Repeats apply to stitches only.</span>
          {:else if line.applyRepeat && !$pattern.repeat}<span class="muted small">Set a stitch repeat in Pattern and gauge to round this.</span>{/if}
        {/if}
      </p>
    </li>
  {/each}
</ul>
<div class="row">
  <button type="button" class="button" disabled={full} title={full ? 'A pattern holds at most 24 measurements' : undefined} onclick={add}>Add measurement</button>
  {#if full}<span class="muted small">The limit is 24 measurements.</span>{/if}
</div>

{#if can($role, 'grading') && $pattern.measurements.length}
  <div class="grade" data-grading>
    <h3>Grade sizes</h3>
    <div class="fields narrow">
      <label class="field">Sizes
        <input type="number" min="2" max="9" bind:value={sizes} />
      </label>
      <label class="field">Step in mm
        <input type="number" min="0" max="500" bind:value={stepMm} />
      </label>
    </div>
    {#if grade.note}
      <p class="danger-text small">{grade.note}</p>
    {:else}
      <div class="scroll-x">
        <table class="table">
          <thead>
            <tr><th scope="col">Measurement</th>{#each grade.lines[0]?.cells ?? [] as _, size (size)}<th scope="col" class="num">Size {size + 1}</th>{/each}</tr>
          </thead>
          <tbody>
            {#each grade.lines as line (line.key)}
              <tr>
                <th scope="row">{line.label}<br /><span class="muted">mm / raw / repeat</span></th>
                {#each line.cells as cell, size (size)}
                  <td class="num">{#if cell.note}<span class="muted">-</span>{:else}{cell.finished}<br />{cell.raw}<br /><b>{cell.final}</b>{/if}</td>
                {/each}
              </tr>
            {/each}
          </tbody>
        </table>
      </div>
      <p class="muted small">Every size adds the same step to the body measurement. This is arithmetic, not a fit guarantee.</p>
    {/if}
  </div>
{/if}

<style>
  .lines {
    display: grid;
    gap: 12px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .lines li {
    display: grid;
    grid-template-columns: minmax(130px, 2fr) repeat(2, minmax(76px, 1fr)) minmax(96px, 1fr) auto auto;
    align-items: end;
    gap: 8px 10px;
    padding-bottom: 12px;
    border-bottom: 1px solid var(--line);
  }

  .check {
    justify-items: center;
    padding-bottom: 7px;
  }

  .result {
    display: flex;
    flex-wrap: wrap;
    grid-column: 1 / -1;
    gap: 4px 20px;
  }

  .strong {
    color: var(--accent);
  }

  .grade {
    display: grid;
    gap: 10px;
  }

  .narrow {
    max-width: 300px;
  }

  @container app (max-width: 640px) {
    .lines li {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }

    .label {
      grid-column: 1 / -1;
    }

    .check {
      justify-items: start;
    }
  }
</style>
