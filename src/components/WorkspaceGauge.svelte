<script>
  import { prefs } from '../state/prefs.js';
  import { presetFor } from '../state/presets.js';
  import ReconcilePanel from './ReconcilePanel.svelte';
  import SwatchLab from './SwatchLab.svelte';

  const { preset } = prefs;
  const layout = $derived(presetFor($preset));
</script>

<div class={['page', { steps: layout.steps }]}>
  <section class="panel">
    <h1>{layout.steps ? 'Step 1: ' : ''}Measure a swatch</h1>
    {#if layout.explain}<p class="muted">Lay the blocked swatch flat. Count stitches and rows over a measured distance away from the edges.</p>{/if}
    <SwatchLab />
  </section>
  <section class="panel">
    <h1>{layout.steps ? 'Step 2: ' : ''}Match a pattern gauge</h1>
    {#if layout.explain}<p class="muted">If your gauge differs from the pattern, work a different stitch count to reach the same width.</p>{/if}
    <ReconcilePanel />
  </section>
</div>

<style>
  .page {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    align-content: start;
    align-items: start;
    gap: 12px;
    height: 100%;
    padding: 14px 14px 100px;
    overflow-y: auto;
  }

  .page > section {
    width: 100%;
    max-width: 640px;
  }

  .page > section:first-child {
    justify-self: end;
  }

  .page.steps {
    grid-template-columns: minmax(0, 720px);
    justify-content: center;
  }

  .page.steps > section {
    max-width: none;
  }

  h1 {
    font-size: 20px;
  }

  @container app (max-width: 860px) {
    .page {
      grid-template-columns: minmax(0, 1fr);
    }

    .page > section {
      max-width: none;
    }
  }
</style>
