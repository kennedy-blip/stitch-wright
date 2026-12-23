<script module>
  // Every cell on the straight line between two cells, without the first one.
  export function cellsBetween(from, to) {
    const steps = Math.max(Math.abs(to.row - from.row), Math.abs(to.col - from.col));
    return Array.from({ length: steps }, (_, i) => ({
      row: from.row + Math.round(((to.row - from.row) * (i + 1)) / steps),
      col: from.col + Math.round(((to.col - from.col) * (i + 1)) / steps)
    }));
  }
</script>

<script>
  import { HEADER, RULER, cellSize, drawChart, hitTest, layoutOf } from '../render/chart-renderer.js';
  import { prefs } from '../state/prefs.js';
  import { analysis, chart, chartOffset, cursor, editing } from '../state/store.js';
  import { vars } from '../styles/inline.js';

  // `clear` and `side` are the pixels that floating controls cover at the bottom and the right.
  let { paintStroke, place, clear = 0, side = 0 } = $props();

  const { zoom, theme } = prefs;
  const COLORS = {
    panel: '--surface', header: '--panel', raised: '--raised', text: '--ink', muted: '--muted', danger: '--danger', accent: '--accent',
    cell: '--chart-cell', grid: '--chart-grid', glyph: '--chart-glyph', quiet: '--chart-quiet', empty: '--chart-empty', error: '--chart-error'
  };

  let scroller;
  let canvas;
  let size = $state.raw({ width: 0, height: 0 });
  let scroll = $state.raw({ left: 0, top: 0 });
  let ratio = $state(1);
  let colors = $state.raw(null);
  let stroke = null;
  let strokes = 0;
  let pan = null;
  const pointers = new Map();

  const layout = $derived(layoutOf($chart.rows, $zoom));
  const errorRows = $derived(new Set($analysis.errors.map(({ row }) => row)));

  $effect(() => {
    if (!$theme) return;
    const styles = getComputedStyle(canvas);
    colors = Object.fromEntries(Object.entries(COLORS).map(([key, name]) => [key, styles.getPropertyValue(name).trim()]));
  });

  $effect(() => {
    const observer = new ResizeObserver(() => {
      const first = !size.height;
      size = { width: scroller.clientWidth, height: scroller.clientHeight };
      ratio = Math.min(globalThis.devicePixelRatio || 1, 3);
      if (first) scroller.scrollTop = scroller.scrollHeight;
    });
    observer.observe(scroller);
    return () => observer.disconnect();
  });

  $effect(() => {
    if (!colors || !size.width || !size.height) return undefined;
    const view = {
      rows: $chart.rows, ledger: $analysis.ledger, errorRows, zoom: $zoom, scroll, ...size, cursor: $cursor, colors,
      repeatCols: $chart.repeatCols?.multiple >= 2 && $chart.repeatCols.min != null ? $chart.repeatCols : null,
      firstRowSide: $chart.firstRowSide, rowsBefore: $chartOffset, ratio
    };
    const frame = requestAnimationFrame(() => drawChart(canvas, view));
    return () => cancelAnimationFrame(frame);
  });

  // Keep the cursor cell in the visible part of the chart.
  $effect(() => {
    const { row, col } = $cursor;
    if (stroke || !size.width) return;
    const cell = cellSize($zoom);
    const x = col * cell;
    const y = ($chart.rows.length - 1 - row) * cell;
    const room = { width: size.width - HEADER - side, height: size.height - RULER - clear };
    if (x < scroller.scrollLeft) scroller.scrollLeft = x;
    else if (x + cell > scroller.scrollLeft + room.width) scroller.scrollLeft = x + cell - room.width;
    if (y < scroller.scrollTop) scroller.scrollTop = y;
    else if (y + cell > scroller.scrollTop + room.height) scroller.scrollTop = y + cell - room.height;
  });

  function cellAt(event) {
    const box = canvas.getBoundingClientRect();
    const shrink = box.width / canvas.offsetWidth || 1;
    return hitTest($chart.rows, $zoom, scroll, (event.clientX - box.left) / shrink, (event.clientY - box.top) / shrink);
  }

  function begin(cell) {
    strokes += 1;
    stroke = { id: `stroke-${Date.now()}-${strokes}`, last: cell };
    paintStroke([cell], stroke.id);
  }

  function onpointerdown(event) {
    if (event.button !== 0) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.size > 1) {
      stroke = null;
      pan = true;
      return;
    }
    const cell = cellAt(event);
    if (!cell) return;
    if (!$editing) {
      place(cell);
      return;
    }
    canvas.setPointerCapture?.(event.pointerId);
    if (event.pointerType === 'touch') stroke = { waiting: cell };
    else begin(cell);
  }

  function onpointermove(event) {
    const before = pointers.get(event.pointerId);
    if (!before) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pan) {
      scroller.scrollLeft -= (event.clientX - before.x) / pointers.size;
      scroller.scrollTop -= (event.clientY - before.y) / pointers.size;
      return;
    }
    const cell = stroke && cellAt(event);
    if (!cell) return;
    if (stroke.waiting) {
      if (cell.row === stroke.waiting.row && cell.col === stroke.waiting.col) return;
      begin(stroke.waiting);
    }
    if (cell.row === stroke.last.row && cell.col === stroke.last.col) return;
    paintStroke(cellsBetween(stroke.last, cell), stroke.id);
    stroke.last = cell;
  }

  function onpointerup(event) {
    pointers.delete(event.pointerId);
    if (stroke?.waiting && event.type === 'pointerup') begin(stroke.waiting);
    stroke = null;
    if (!pointers.size) pan = null;
  }
</script>

<!-- The grid is one keyboard-driven widget, so the application element itself takes focus. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<div
  class="scroller"
  bind:this={scroller}
  onscroll={() => { scroll = { left: scroller.scrollLeft, top: scroller.scrollTop }; }}
  tabindex="0"
  role="application"
  aria-label={`Stitch chart, ${$chart.rows.length} rows by ${$chart.rows[0].length} columns. Arrow keys move, Space paints, Enter opens the symbols.`}
>
  <div class="extent" {@attach vars({ '--chart-width': `${layout.width + side}px`, '--chart-height': `${layout.height + clear}px` })}>
    <canvas
      bind:this={canvas}
      class={{ painting: $editing }}
      data-chart-grid
      data-cursor={`${$cursor.row},${$cursor.col}`}
      {onpointerdown}
      {onpointermove}
      {onpointerup}
      onpointercancel={onpointerup}
      {@attach vars({ '--view-width': `${size.width}px`, '--view-height': `${size.height}px` })}
    ></canvas>
  </div>
</div>

<style>
  .scroller {
    position: absolute;
    inset: 0;
    overflow: auto;
    background: var(--surface);
    border-radius: 12px;
    scrollbar-color: var(--line) transparent;
  }

  .extent {
    width: var(--chart-width);
    min-width: 100%;
    height: var(--chart-height);
    min-height: 100%;
  }

  canvas {
    position: sticky;
    top: 0;
    left: 0;
    display: block;
    width: var(--view-width);
    height: var(--view-height);
    cursor: default;
  }

  canvas.painting {
    cursor: crosshair;
    touch-action: none;
  }

  .scroller:focus-visible {
    outline-offset: -3px;
  }
</style>
