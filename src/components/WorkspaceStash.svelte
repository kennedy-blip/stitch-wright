<script>
  import { prefs } from '../state/prefs.js';
  import { presetFor } from '../state/presets.js';
  import { yarn } from '../state/store.js';
  import AllocationPanel from './AllocationPanel.svelte';
  import StashList from './StashList.svelte';

  const { preset } = prefs;
  const layout = $derived(presetFor($preset));
  const left = $derived($yarn.reduce((sum, { metresTotal, metresUsed }) => sum + metresTotal - metresUsed, 0));
</script>

<div class={['page', { steps: layout.steps }]}>
  <section class="panel">
    <div class="row spread">
      <h1>{layout.steps ? 'Step 1: ' : ''}Your yarn</h1>
      {#if $yarn.length}<p class="muted small" data-stash-total>{$yarn.length} {$yarn.length === 1 ? 'lot' : 'lots'}, <span class="mono">{left} m</span> left</p>{/if}
    </div>
    {#if layout.explain}<p class="muted">Add one entry for each colourway and dye lot. The dye lot is the number on the ball band.</p>{/if}
    <StashList />
  </section>
  <section class="panel">
    <h1>{layout.steps ? 'Step 2: ' : ''}Plan a project</h1>
    {#if layout.explain}<p class="muted">Estimate the metres, then see which lots to use. One lot comes first, then one dye lot, then a mix.</p>{/if}
    <AllocationPanel />
  </section>
</div>

<style>
  .page {
    display: grid;
    grid-template-columns: minmax(0, 7fr) minmax(320px, 5fr);
    align-content: start;
    align-items: start;
    gap: 12px;
    height: 100%;
    padding: 14px 14px 100px;
    overflow-y: auto;
  }

  .page.steps {
    grid-template-columns: minmax(0, 720px);
    justify-content: center;
  }

  h1 {
    font-size: 20px;
  }

  @container app (max-width: 860px) {
    .page {
      grid-template-columns: minmax(0, 1fr);
    }
  }
</style>
