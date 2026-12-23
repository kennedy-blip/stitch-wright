<script>
  import { writtenInstructions } from '../engine/written.js';
  import { exportChartJson } from '../export/chartJson.js';
  import { chartSvg } from '../export/svg.js';
  import { fileSlug, instructionsText } from '../export/text.js';
  import { saveFile } from '../native/saf.js';
  import { prefs } from '../state/prefs.js';
  import { can } from '../state/role.js';
  import { analysis, attempt, chart, chartOffset, toast } from '../state/store.js';

  const { role } = prefs;

  let absolute = $state(false);
  const startRow = $derived(absolute && can($role, 'writtenOptions') ? $chartOffset + 1 : 1);
  const lines = $derived(writtenInstructions($chart.rows, $chart.firstRowSide, { startRow }));
  const named = $derived({ ...$chart, name: $chart.name.trim() || 'Untitled chart', startStitches: $chart.startStitches ?? 0 });

  const EXPORTS = [
    ['Text', 'txt', 'text/plain', () => instructionsText(named, startRow)],
    ['SVG', 'svg', 'image/svg+xml', () => chartSvg(named)],
    ['JSON', 'json', 'application/json', () => exportChartJson(named)]
  ];

  const save = ([, extension, mime, build]) => attempt(async () => {
    const name = `${fileSlug(named.name)}.${extension}`;
    if (await saveFile(name, mime, build())) toast(`Exported ${name}.`);
  });

  const copy = () => attempt(async () => {
    await navigator.clipboard.writeText(instructionsText(named, startRow));
    toast('Copied the written instructions.');
  });
</script>

{#if can($role, 'writtenOptions')}
  <label class="row small">
    <input type="checkbox" bind:checked={absolute} />
    Number rows from {$chartOffset + 1}, after the rows before this chart
  </label>
{/if}
{#if $analysis.errors.length}
  <p class="danger-text small">The stitch count has problems, so these rows may not be workable yet.</p>
{/if}
<ol class="lines" data-written>
  {#each lines as text, index (index)}
    <li>{text}</li>
  {/each}
</ol>
<div class="row">
  <button type="button" class="button" onclick={copy}>Copy text</button>
  {#each EXPORTS as entry (entry[1])}
    <button type="button" class="button" data-export={entry[1]} onclick={() => save(entry)}>Export {entry[0]}</button>
  {/each}
</div>

<style>
  .lines {
    display: grid;
    gap: 6px;
    max-height: 300px;
    margin: 0;
    padding: 10px 12px;
    overflow: auto;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 10px;
    list-style: none;
    overflow-wrap: anywhere;
  }
</style>
