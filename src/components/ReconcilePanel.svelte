<script>
  import { finishedWidthMm, reconcileGauge, roundToRepeat } from '../engine/gauge.js';
  import { patterns } from '../state/store.js';

  let target = $state(null);
  let patternGauge = $state(null);
  let yourGauge = $state(null);
  let useRepeat = $state(false);
  let min = $state(0);
  let multiple = $state(2);

  const scale = (value) => (Number.isFinite(value) ? Math.round(value * 100) : 0);
  const gaugeFits = (value) => value >= 100 && value <= 12000;
  const between = (value, lo, hi) => Number.isSafeInteger(value) && value >= lo && value <= hi;

  const theirs = $derived(scale(patternGauge));
  const mine = $derived(scale(yourGauge));

  const result = $derived.by(() => {
    if (!between(target, 1, 2000) || !gaugeFits(theirs) || !gaugeFits(mine)) return null;
    const exact = reconcileGauge(target, theirs, mine);
    const repeatFits = between(min, 0, 200) && between(multiple, 2, 60);
    const count = useRepeat && repeatFits ? roundToRepeat(exact, min, multiple) : exact;
    return {
      exact,
      count,
      repeatFits,
      intended: finishedWidthMm(target, theirs),
      unchanged: finishedWidthMm(target, mine),
      adjusted: finishedWidthMm(count, mine)
    };
  });

  const recall = (event, apply) => {
    const found = $patterns.find(({ id }) => id === event.currentTarget.value);
    if (found) apply(found);
    event.currentTarget.value = '';
  };

  const usePattern = (found) => {
    target = found.startStitches;
    patternGauge = found.gauge.sts100 / 100;
    useRepeat = Boolean(found.repeat);
    if (found.repeat) ({ min, multiple } = found.repeat);
  };
</script>

{#if $patterns.length}
  <div class="fields">
    <label class="field">Fill the pattern side from
      <select onchange={(event) => recall(event, usePattern)}>
        <option value="">Choose a saved pattern</option>
        {#each $patterns.filter(({ kind }) => kind === 'pattern') as entry (entry.id)}<option value={entry.id}>{entry.name}</option>{/each}
      </select>
    </label>
    <label class="field">Fill your gauge from
      <select onchange={(event) => recall(event, (found) => { yourGauge = found.gauge.sts100 / 100; })}>
        <option value="">Choose a saved swatch</option>
        {#each $patterns.filter(({ kind }) => kind === 'swatch') as entry (entry.id)}<option value={entry.id}>{entry.name}</option>{/each}
      </select>
    </label>
  </div>
{/if}

<div class="fields">
  <label class="field">Pattern stitches
    <input type="number" inputmode="numeric" min="1" max="2000" bind:value={target} data-reconcile="target" />
  </label>
  <label class="field">Pattern gauge, sts per 10 cm
    <input type="number" inputmode="decimal" min="1" max="120" step="0.01" bind:value={patternGauge} data-reconcile="pattern" />
  </label>
  <label class="field">Your gauge, sts per 10 cm
    <input type="number" inputmode="decimal" min="1" max="120" step="0.01" bind:value={yourGauge} data-reconcile="yours" />
  </label>
</div>

<label class="row small"><input type="checkbox" bind:checked={useRepeat} /> Round up to a stitch repeat</label>
{#if useRepeat}
  <div class="fields">
    <label class="field">Minimum stitches <input type="number" min="0" max="200" bind:value={min} /></label>
    <label class="field">Multiple of <input type="number" min="2" max="60" bind:value={multiple} /></label>
  </div>
{/if}

{#if result}
  <div class="answer" data-reconcile-result>
    <p class="muted small">Work this many stitches</p>
    <p class="count mono" data-reconcile-count>{result.count}</p>
    {#if useRepeat && !result.repeatFits}<p class="danger-text small">Enter a minimum of 0 to 200 and a multiple of 2 to 60.</p>
    {:else if result.count !== result.exact}<p class="muted small">{result.exact} before rounding to the repeat.</p>{/if}
  </div>
  <table class="table">
    <tbody>
      <tr><th scope="row">Width the pattern intends</th><td class="num">{result.intended} mm</td></tr>
      <tr><th scope="row">Width if you keep {target} stitches</th><td class="num" data-unchanged-width>{result.unchanged} mm</td></tr>
      <tr><th scope="row">Width with {result.count} stitches</th><td class="num">{result.adjusted} mm</td></tr>
    </tbody>
  </table>
{:else}
  <p class="muted small">Enter the stitch count and both gauges to compare widths.</p>
{/if}

<style>
  .answer {
    display: grid;
    gap: 2px;
  }

  .count {
    color: var(--accent);
    font-size: 44px;
    font-weight: 650;
    line-height: 1.1;
  }
</style>
