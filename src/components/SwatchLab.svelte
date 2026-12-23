<script>
  import { blankPattern, savePattern } from '../db/patterns.js';
  import { gaugeFromSwatch } from '../engine/gauge.js';
  import { attempt, refresh, startPattern, sync, toast, vault } from '../state/store.js';

  let name = $state('');
  let stitches = $state(null);
  let spanMm = $state(100);
  let rows = $state(null);
  let rowSpanMm = $state(100);

  const TICKS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((cm) => `M${cm * 100} 0V${cm % 5 ? -24 : -46}M0 ${cm * 100}H${cm % 5 ? -24 : -46}`).join('');

  const whole = (value, max) => Number.isSafeInteger(value) && value >= 1 && value <= max;
  const hundredths = (value) => (value / 100).toFixed(2);

  const sts100 = $derived(whole(stitches, 2000) && whole(spanMm, 5000) ? gaugeFromSwatch(stitches, spanMm) : null);
  const rows100 = $derived(whole(rows, 2000) && whole(rowSpanMm, 5000) ? gaugeFromSwatch(rows, rowSpanMm) : null);
  const usable = $derived(sts100 >= 100 && sts100 <= 12000 && rows100 >= 100 && rows100 <= 12000);
  const outside = $derived(sts100 && rows100 && !usable);

  const draft = () => ({ gauge: { sts100, rows100 }, swatch: { stitches, spanMm, rows, rowSpanMm } });

  const save = () => attempt(async () => {
    const saved = await savePattern($vault, blankPattern({ ...draft(), kind: 'swatch', name: name.trim(), startStitches: stitches }));
    await refresh();
    $sync?.kick();
    toast(`Saved swatch ${saved.name}.`);
  });

  const use = () => attempt(() => startPattern(draft()));
</script>

<div class="lab">
  <div class="fields">
    <label class="field">Stitches counted
      <input type="number" inputmode="numeric" min="1" max="2000" bind:value={stitches} data-swatch="stitches" />
    </label>
    <label class="field">Across, in mm
      <input type="number" inputmode="numeric" min="1" max="5000" bind:value={spanMm} data-swatch="spanMm" />
    </label>
    <label class="field">Rows counted
      <input type="number" inputmode="numeric" min="1" max="2000" bind:value={rows} data-swatch="rows" />
    </label>
    <label class="field">Up, in mm
      <input type="number" inputmode="numeric" min="1" max="5000" bind:value={rowSpanMm} data-swatch="rowSpanMm" />
    </label>
  </div>

  <div class="result">
    <svg viewBox="-54 -54 1058 1058" role="img" aria-label={usable ? 'Your gauge drawn at 10 by 10 centimetres' : 'A 10 by 10 centimetre square'}>
      <rect class="cloth" width="1000" height="1000" />
      {#if usable}
        {const width = $derived(100000 / sts100)}
        {const height = $derived(100000 / rows100)}
        <pattern id="sw-swatch" {width} {height} y={1000 % height} patternUnits="userSpaceOnUse">
          <path d={`M${width * 0.14} ${height * 0.06}L${width / 2} ${height * 0.86}L${width * 0.86} ${height * 0.06}`} stroke-width={Math.min(width, height) * 0.24} />
        </pattern>
        <rect width="1000" height="1000" fill="url(#sw-swatch)" />
      {/if}
      <path class="ruler" d={`M0 0H1000V1000H0Z${TICKS}`} />
    </svg>
    <div>
      <p class="muted small">Per 10 cm</p>
      <p class="gauge mono" data-gauge>{sts100 ? hundredths(sts100) : '-'} <span>sts</span></p>
      <p class="gauge mono" data-row-gauge>{rows100 ? hundredths(rows100) : '-'} <span>rows</span></p>
      {#if outside}<p class="danger-text small">A usable gauge is from 1 to 120 per 10 cm. Check the counts.</p>
      {:else if !usable}<p class="muted small">Enter both counts to draw your gauge.</p>{/if}
    </div>
  </div>

  <label class="field">Swatch name
    <input type="text" maxlength="120" bind:value={name} />
  </label>
  <div class="row">
    <button type="button" class="button primary" disabled={!usable || !name.trim()} onclick={save}>Save swatch</button>
    <button type="button" class="button" disabled={!usable} onclick={use}>Start a pattern with this gauge</button>
  </div>
</div>

<style>
  .lab {
    display: grid;
    gap: 16px;
  }

  .result {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 14px 24px;
  }

  svg {
    width: min(230px, 100%);
  }

  .cloth {
    fill: var(--surface);
  }

  pattern path {
    fill: none;
    stroke: var(--accent);
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .ruler {
    fill: none;
    stroke: var(--ink);
    stroke-width: 5;
  }

  .gauge {
    font-size: 30px;
    font-weight: 600;
    line-height: 1.3;
  }

  .gauge span {
    color: var(--muted);
    font-size: 15px;
  }
</style>
