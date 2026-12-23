<script>
  import { onMount } from 'svelte';
  import { tweened } from 'svelte/motion';
  import { motionAllowed } from '../state/prefs.js';
  import { vars } from '../styles/inline.js';

  let { onfinish } = $props();

  const LIMIT_MS = 1200;
  const drawn = tweened(0, { duration: motionAllowed() ? 900 : 0 });

  onMount(() => {
    drawn.set(1);
    const timer = setTimeout(onfinish, motionAllowed() ? LIMIT_MS : 500);
    return () => clearTimeout(timer);
  });
</script>

<svelte:window onkeydown={onfinish} />

<button type="button" class="splash" onclick={onfinish} {@attach vars({ '--drawn': $drawn })} data-splash>
  <svg viewBox="0 0 240 110" aria-hidden="true">
    <path class="row" pathLength="1" d="M20 20L45 66L70 20M70 20L95 66L120 20M120 20L145 66L170 20M170 20L195 66L220 20" />
    <path class="row second" pathLength="1" d="M20 46L45 92L70 46M70 46L95 92L120 46M120 46L145 92L170 46M170 46L195 92L220 46" />
  </svg>
  <strong>STITCH-WRIGHT</strong>
  <span>Count every stitch before you cast on.</span>
  <small>Tap or press any key to skip</small>
</button>

<style>
  .splash {
    position: absolute;
    z-index: 3;
    inset: 0;
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 8px;
    color: var(--ink);
    background: var(--base);
    border: 0;
    cursor: pointer;
  }

  svg {
    width: 220px;
    margin-bottom: 10px;
  }

  .row {
    fill: none;
    stroke: var(--yarn);
    stroke-width: 11;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-dasharray: 1;
    stroke-dashoffset: calc(1 - var(--drawn));
  }

  .second {
    stroke: var(--accent);
  }

  strong {
    font-size: 24px;
    letter-spacing: 0.04em;
  }

  span,
  small {
    color: var(--muted);
  }

  small {
    margin-top: 18px;
  }
</style>
