<script>
  import { chartVsShaping } from '../engine/ledger.js';
  import { scheduleShaping } from '../engine/shaping.js';
  import { totalStitchesForChart } from '../engine/yarn.js';
  import { prefs } from '../state/prefs.js';
  import { presetFor } from '../state/presets.js';
  import { can } from '../state/role.js';
  import { analysis, chart, chartOffset, patterns, workspace } from '../state/store.js';

  let { place } = $props();

  const { preset, role } = prefs;
  const SHOWN = 12;

  let lineId = $state('');
  let everyIssue = $state(false);
  let open = $state(false);

  const ledger = $derived($analysis.ledger);
  const last = $derived(ledger?.rows.at(-1));
  const issues = $derived(everyIssue ? $analysis.errors : $analysis.errors.slice(0, SHOWN));
  const pattern = $derived($patterns.find(({ id }) => id === $chart.patternId));
  const line = $derived(pattern?.shaping.find(({ id }) => id === lineId) ?? pattern?.shaping[0]);
  const collapsed = $derived(presetFor($preset).ledgerCollapsed || !can($role, 'ledgerRows'));

  const drift = $derived.by(() => {
    if (!line || !ledger) return null;
    try {
      return { found: chartVsShaping(ledger, { ...scheduleShaping(line), kind: line.kind }, $chart.startStitches ?? 0, $chartOffset) };
    } catch (error) {
      return { note: error.message };
    }
  });

  const signed = (value) => (value > 0 ? `+${value}` : String(value));
</script>

{#snippet rows()}
  <div class="ledger" role="region" aria-label="Ledger rows" data-ledger>
    <table class="table">
      <thead>
        <tr><th scope="col" class="num">Row</th><th scope="col" class="num">Before</th><th scope="col" class="num">Uses</th><th scope="col" class="num">Makes</th><th scope="col" class="num">Change</th><th scope="col" class="num">After</th></tr>
      </thead>
      <tbody>
        {#each ledger.rows as entry (entry.index)}
          <tr class={{ bad: entry.consumes !== entry.before }}>
            <td class="num">{entry.index}</td><td class="num">{entry.before}</td><td class="num">{entry.consumes}</td>
            <td class="num">{entry.produces}</td><td class="num">{signed(entry.delta)}</td><td class="num"><b>{entry.after}</b></td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
{/snippet}

{#if ledger}
  <dl class="summary">
    <div><dt>Start</dt><dd class="mono">{$chart.startStitches ?? '-'}</dd></div>
    <div><dt>End</dt><dd class="mono" data-end-stitches>{last.after}</dd></div>
    <div><dt>Stitches worked</dt><dd class="mono">{totalStitchesForChart(ledger)}</dd></div>
  </dl>
{/if}

{#if $analysis.errors.length}
  <ul class="issues" data-issues>
    {#each issues as entry (`${entry.code}-${entry.row}-${entry.col}`)}
      <li>
        <button type="button" onclick={() => place({ row: Math.max(0, entry.row - 1), col: entry.col })}>{entry.message}</button>
      </li>
    {/each}
  </ul>
  {#if $analysis.errors.length > SHOWN}
    <button type="button" class="button plain" onclick={() => { everyIssue = !everyIssue; }}>
      {everyIssue ? 'Show fewer' : `Show all ${$analysis.errors.length} problems`}
    </button>
  {/if}
{:else}
  <p class="good-text">Every row uses exactly the stitches on the needle.</p>
{/if}

{#if pattern?.shaping.length}
  <div class="compare" data-drift>
    <label class="field">Compare with shaping
      <select value={line.id} onchange={(event) => { lineId = event.currentTarget.value; }}>
        {#each pattern.shaping as entry, index (entry.id)}
          <option value={entry.id}>{entry.label || `Shaping line ${index + 1}`}</option>
        {/each}
      </select>
    </label>
    {#if drift?.note}
      <p class="danger-text small">{drift.note}</p>
    {:else if drift?.found.length}
      <p class="danger-text small">
        {drift.found.length} {drift.found.length === 1 ? 'row differs' : 'rows differ'} from the schedule. First: row {drift.found[0].row} has {drift.found[0].found} stitches, the schedule expects {drift.found[0].expected}.
      </p>
    {:else if drift}
      <p class="good-text small">The chart follows this shaping schedule.</p>
    {/if}
  </div>
{/if}

{#if ledger}
  {#if collapsed}
    <button type="button" class="button" aria-expanded={open} onclick={() => { open = !open; }}>{open ? 'Hide the numbers' : 'Show the numbers'}</button>
    {#if open}{@render rows()}{/if}
  {:else}
    {@render rows()}
  {/if}
  <button type="button" class="button" onclick={() => workspace.set('stash')}>Estimate yarn for this chart</button>
{/if}

<style>
  .summary {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 26px;
    margin: 0;
  }

  dt {
    color: var(--muted);
    font-size: 12px;
  }

  dd {
    margin: 0;
    font-size: 20px;
    font-weight: 600;
  }

  .issues {
    display: grid;
    gap: 2px;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .issues button {
    width: 100%;
    padding: 6px 8px;
    color: var(--danger);
    background: transparent;
    border: 0;
    border-radius: 7px;
    font-size: 14px;
    text-align: left;
    cursor: pointer;
  }

  .issues button:hover {
    background: var(--raised);
  }

  .compare {
    display: grid;
    gap: 6px;
  }

  .ledger {
    max-height: 340px;
    overflow: auto;
    border: 1px solid var(--line);
    border-radius: 10px;
  }

  .ledger thead th {
    position: sticky;
    top: 0;
    background: var(--panel);
  }

  .bad td {
    color: var(--danger);
  }
</style>
