<script>
  import { SHORTCUT_HELP, keyLabel } from '../a11y/shortcuts.js';
  import { SYMBOLS } from '../engine/symbols.js';
  import { YARN_FACTORS } from '../engine/yarn.js';
  import { THEMES, motionAllowed, prefs, setPref } from '../state/prefs.js';
  import { PRESETS } from '../state/presets.js';
  import { ROLES } from '../state/role.js';

  let { view } = $props();

  const { theme, preset, role, underlay, dockBlur, fpsCap, zoom, safetyPercent, perRowMax, edgeRows } = prefs;
  const keys = SYMBOLS.filter(({ code }) => code !== 'OO').map(({ code, name }) => [keyLabel(code), code, name]);

  const SLIDERS = [
    { name: 'underlay', label: 'Background strength', unit: '%', min: 0, max: 100, store: underlay },
    { name: 'dockBlur', label: 'Dock blur', unit: ' px', min: 0, max: 24, store: dockBlur },
    { name: 'fpsCap', label: 'Background frame rate', unit: ' FPS', min: 15, max: 60, store: fpsCap },
    { name: 'zoom', label: 'Chart zoom', unit: '%', min: 60, max: 200, store: zoom },
    { name: 'perRowMax', label: 'New shaping: per-row cap', unit: '', min: 1, max: 4, store: perRowMax },
    { name: 'edgeRows', label: 'New shaping: plain edge rows', unit: '', min: 0, max: 12, store: edgeRows },
    { name: 'safetyPercent', label: 'Yarn safety margin', unit: '%', min: 0, max: 25, store: safetyPercent }
  ];
  const values = $derived({
    underlay: $underlay, dockBlur: $dockBlur, fpsCap: $fpsCap, zoom: $zoom, perRowMax: $perRowMax, edgeRows: $edgeRows, safetyPercent: $safetyPercent
  });
</script>

{#snippet choices(title, name, current, options)}
  <section class="panel">
    <h2>{title}</h2>
    <div class="choices" role="radiogroup" aria-label={title}>
      {#each options as option (option.id)}
        <label class="choice">
          <input type="radio" {name} value={option.id} checked={current === option.id} onchange={() => setPref(name, option.id)} />
          <span>
            <b>{option.name}</b>
            <span class="muted small">{option.detail}</span>
          </span>
        </label>
      {/each}
    </div>
  </section>
{/snippet}

{#if view === 'settings'}
  {@render choices('Theme', 'theme', $theme, THEMES)}
  {@render choices('Assist preset', 'preset', $preset, Object.entries(PRESETS).map(([id, entry]) => ({ id, ...entry })))}
  {@render choices('Role', 'role', $role, ROLES)}
  <section class="panel">
    <h2>Adjust</h2>
    {#each SLIDERS as { name, label, unit, min, max } (name)}
      <label class="field">{label}: {values[name]}{unit}
        <input type="range" {min} {max} step="1" value={values[name]} data-slider={name} oninput={(event) => setPref(name, Number(event.currentTarget.value))} />
      </label>
    {/each}
    {#if !motionAllowed()}<p class="muted small">Your system asks for reduced motion, so the background stays still and panels appear at once.</p>{/if}
  </section>
{:else}
  <section class="panel">
    <h2>From swatch to pattern</h2>
    <ol>
      <li>Gauge Lab: count stitches and rows on a blocked swatch, then save it.</li>
      <li>Start a pattern with that gauge. Add measurements with ease; the stitch and row counts appear beside them.</li>
      <li>Add shaping lines to spread increases or decreases over your rows.</li>
      <li>Open in Chart Studio, paint the stitches and fix any row that does not use the stitches on the needle.</li>
      <li>Copy or export the written instructions, the SVG chart or the chart JSON.</li>
    </ol>
  </section>
  <section class="panel">
    <h2>How charts read</h2>
    <p>Row 1 is at the bottom. Right-side rows are worked from right to left, wrong-side rows from left to right. Symbols name the stitch you work on that row; wrong-side rows are not translated.</p>
    <p>X is no stitch. A cable takes 2, 3 or 4 cells. Mirror also swaps left and right cables; it does not swap paired decreases such as k2tog and ssk.</p>
  </section>
  <section class="panel">
    <h2>Shortcuts</h2>
    <table class="table">
      <tbody>
        {#each SHORTCUT_HELP as [key, effect] (key)}
          <tr><th scope="row">{key}</th><td>{effect}</td></tr>
        {/each}
      </tbody>
    </table>
    <details>
      <summary>Symbol keys</summary>
      <table class="table">
        <tbody>
          {#each keys as [key, code, name] (code)}
            <tr><th scope="row">{key}</th><td class="mono">{code}</td><td>{name}</td></tr>
          {/each}
        </tbody>
      </table>
    </details>
  </section>
  <section class="panel">
    <h2>Yarn figures are an ESTIMATE</h2>
    <p>The app multiplies your stitch total by an average factor for the stitch family and adds your safety margin. Needle size, yarn weight and tension change the real amount.</p>
    <table class="table">
      <thead><tr><th scope="col">Family</th><th scope="col" class="num">Metres per 1000 stitches</th></tr></thead>
      <tbody>
        {#each Object.entries(YARN_FACTORS) as [name, factor] (name)}
          <tr><th scope="row">{name}</th><td class="num">{factor}</td></tr>
        {/each}
      </tbody>
    </table>
  </section>
  <section class="panel">
    <h2>Limits</h2>
    <ul>
      <li>Charts: 500 rows, 300 columns, 100000 cells.</li>
      <li>Patterns: 24 measurements and 120 shaping lines each.</li>
      <li>Counts are arithmetic. They do not promise fit, drape or yardage.</li>
      <li>Grading adds the same step to each size.</li>
      <li>Darkroom Amber is a colour choice, not a safelight.</li>
    </ul>
  </section>
  <section class="panel">
    <h2>Your data</h2>
    <p>Everything stays on this device. There is no account, tracking or advertising. The app contacts a server only if you turn on sync with your own relay.</p>
    <p>Clearing the browser's site data deletes your work. Export a backup regularly.</p>
  </section>
{/if}

<style>
  .choices {
    display: grid;
    gap: 10px;
  }

  .choice {
    display: flex;
    align-items: start;
    gap: 10px;
    cursor: pointer;
  }

  .choice span {
    display: grid;
  }

  ol,
  ul {
    display: grid;
    gap: 6px;
    margin: 0;
    padding-left: 20px;
  }

  details {
    display: grid;
    gap: 8px;
  }
</style>
