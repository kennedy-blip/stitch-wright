<script>
  import { getChart } from '../db/charts.js';
  import { drawMetres, lotsForPlan } from '../db/yarn.js';
  import { chartLedger } from '../engine/ledger.js';
  import { YARN_FACTORS, allocateYarn, estimateMetres, totalStitchesForChart } from '../engine/yarn.js';
  import { prefs, setPref } from '../state/prefs.js';
  import { analysis, attempt, chart, charts, plannedMetres, refresh, sync, toast, vault, yarn } from '../state/store.js';

  const { safetyPercent } = prefs;
  const OUTCOMES = {
    OK_SINGLE_LOT: 'One lot covers the project.',
    OK_SAME_DYE_LOT: 'Several entries from one dye lot cover the project.',
    OK_MIXED_DYE_LOTS: 'The stash covers it, but only with a mix of lots.',
    SHORT: 'The stash is short.'
  };

  let total = $state($chart && $analysis.ledger ? totalStitchesForChart($analysis.ledger) : null);
  let family = $state('stockinette');
  let need = $state($plannedMetres);
  let colour = $state('');

  const colourways = $derived([...new Map($yarn.map((lot) => [lot.colourwayLower, lot.colourway]))]);
  const lotOf = (id) => $yarn.find((lot) => lot.id === id);

  const estimate = $derived(Number.isSafeInteger(total) && total > 0 && total <= 10000000 ? estimateMetres(total, family, $safetyPercent * 100) : null);

  const plan = $derived.by(() => {
    if (!Number.isSafeInteger(need)) return null;
    try {
      return allocateYarn(need, lotsForPlan($yarn), colour || null);
    } catch (error) {
      return { note: error.message };
    }
  });

  $effect(() => { plannedMetres.set(need); });

  const fill = (event) => {
    const { currentTarget } = event;
    const id = currentTarget.value;
    currentTarget.value = '';
    attempt(async () => {
      const record = $chart?.id === id ? $chart : await getChart($vault, id);
      total = totalStitchesForChart(chartLedger(record.rows, record.startStitches ?? 0));
    });
  };

  const use = () => attempt(async () => {
    const metres = plan.allocations.reduce((sum, part) => sum + part.metres, 0);
    await drawMetres($vault, plan.allocations, `Used ${metres} m`);
    need = null;
    await refresh();
    $sync?.kick();
    toast(`Recorded ${metres} m as used.`);
  });
</script>

<div class="block">
  <h2>Estimate metres <span class="badge">ESTIMATE</span></h2>
  <div class="fields">
    {#if $charts.length}
      <label class="field">Count stitches from
        <select onchange={fill} data-fill-chart>
          <option value="">Choose a chart</option>
          {#each $charts as entry (entry.id)}<option value={entry.id}>{entry.name}</option>{/each}
        </select>
      </label>
    {/if}
    <label class="field">Total stitches
      <input type="number" inputmode="numeric" min="1" max="10000000" bind:value={total} data-estimate="total" />
    </label>
    <label class="field">Stitch family
      <select bind:value={family} data-estimate="family">
        {#each Object.keys(YARN_FACTORS) as name (name)}<option value={name}>{name}</option>{/each}
      </select>
    </label>
    <label class="field">Safety margin: {$safetyPercent}%
      <input type="range" min="0" max="25" step="1" value={$safetyPercent} oninput={(event) => setPref('safetyPercent', Number(event.currentTarget.value))} />
    </label>
  </div>
  <div class="split">
    <div>
      {#if estimate}
        <p class="big mono" data-estimate-result>{estimate.withSafety} m</p>
        <p class="muted small">ESTIMATE: <span class="mono">{estimate.base} m</span> plus {$safetyPercent}% safety.</p>
        <button type="button" class="button" onclick={() => { need = estimate.withSafety; }}>Plan with {estimate.withSafety} m</button>
      {:else}
        <p class="muted small">Enter a stitch total to estimate metres.</p>
      {/if}
    </div>
    <table class="table factors" data-factor-table>
      <caption class="muted small">Metres per 1000 stitches. Average factors, not your yarn.</caption>
      <tbody>
        {#each Object.entries(YARN_FACTORS) as [name, factor] (name)}
          <tr class={{ chosen: name === family }}><th scope="row">{name}</th><td class="num">{factor}</td></tr>
        {/each}
      </tbody>
    </table>
  </div>
</div>

<div class="block">
  <h2>Choose lots</h2>
  <div class="fields">
    <label class="field">Metres needed
      <input type="number" inputmode="numeric" min="1" bind:value={need} data-need />
    </label>
    <label class="field">Colourway
      <select bind:value={colour}>
        <option value="">Any</option>
        {#each colourways as [value, name] (value)}<option {value}>{name}</option>{/each}
      </select>
    </label>
  </div>

  {#if plan?.note}
    <p class="danger-text small" data-plan="none">{plan.note}</p>
  {:else if plan}
    <div class="block" data-plan={plan.code}>
      <p class={plan.code === 'SHORT' ? 'danger-text' : 'good-text'}>
        <strong>{OUTCOMES[plan.code]}</strong>{#if plan.shortage} You need <span class="mono" data-shortage>{plan.shortage} m</span> more.{/if}
      </p>
      <table class="table">
        <thead><tr><th scope="col">Lot</th><th scope="col" class="num">Metres</th></tr></thead>
        <tbody>
          {#each plan.allocations as { id, metres } (id)}
            {const lot = $derived(lotOf(id))}
            <tr><td>{lot.colourway}<span class="muted small">{lot.dyeLot ? `, dye lot ${lot.dyeLot}` : ''}{lot.brand ? `, ${lot.brand}` : ''}</span></td><td class="num">{metres}</td></tr>
          {/each}
        </tbody>
      </table>
      {#if colour && !plan.colourwayMatched}<p class="danger-text small">No lot in that colourway has yarn left, so the plan uses other colourways.</p>{/if}
      {#if plan.dyeLotMixed}<p class="small">This mixes dye lots. The colours can differ slightly; alternate balls to blend them.</p>{/if}
      <button type="button" class="button primary" onclick={use}>Use these metres</button>
      <p class="muted small">This adds the metres to the used amount of each lot above.</p>
    </div>
  {:else}
    <p class="muted small">Enter the metres you need to see which lots to use.</p>
  {/if}
</div>

<style>
  .block {
    display: grid;
    gap: 12px;
  }

  .block + .block {
    padding-top: 14px;
    border-top: 1px solid var(--line);
  }

  .block .button {
    justify-self: start;
  }

  h2 .badge {
    margin-left: 6px;
    color: var(--warn);
    vertical-align: 1px;
  }

  .split {
    display: flex;
    flex-wrap: wrap;
    gap: 14px 24px;
  }

  .split > div {
    display: grid;
    flex: 1 1 150px;
    align-content: start;
    gap: 8px;
  }

  .big {
    color: var(--accent);
    font-size: 34px;
    font-weight: 650;
    line-height: 1.1;
  }

  .factors {
    flex: 1 1 180px;
    width: auto;
  }

  .factors caption {
    padding-bottom: 4px;
    text-align: left;
  }

  .factors :is(th, td) {
    padding: 3px 6px;
  }

  .chosen :is(th, td) {
    color: var(--accent);
  }
</style>
