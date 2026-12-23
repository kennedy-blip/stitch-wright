<script>
  import { vars } from '../styles/inline.js';

  let { active, children } = $props();

  const WIDTH = 390;
  const HEIGHT = 844;
  const BEZEL = 12;
  const CAPTION = 44;

  let windowWidth = $state(0);
  let windowHeight = $state(0);

  const scale = $derived(Math.max(0.2, Math.min(
    1,
    (windowHeight - CAPTION - 16) / (HEIGHT + BEZEL * 2),
    (windowWidth - 16) / (WIDTH + BEZEL * 2)
  )));
</script>

<svelte:window bind:innerWidth={windowWidth} bind:innerHeight={windowHeight} />

<div class={['host', { active }]} data-preview={active ? 'mobile' : 'desktop'}>
  <div class="device" {@attach vars(active ? { '--frame-scale': scale } : {})}>
    <div class="screen">
      {@render children()}
    </div>
  </div>
  {#if active}
    <p class="caption">Preview - no native permissions are granted here.</p>
  {/if}
</div>

<style>
  .host,
  .device,
  .screen {
    width: 100%;
    height: 100%;
  }

  .host.active {
    position: relative;
    overflow: hidden;
    background: #20272c;
  }

  .active .device {
    position: absolute;
    top: 8px;
    left: 50%;
    width: 414px;
    height: 868px;
    padding: 12px;
    background: #07090b;
    border: 1px solid #4a565e;
    border-radius: 46px;
    transform: translateX(-50%) scale(var(--frame-scale));
    transform-origin: 50% 0;
  }

  .active .screen {
    width: 390px;
    height: 844px;
    overflow: hidden;
    border-radius: 35px;
  }

  .caption {
    position: absolute;
    right: 0;
    bottom: 10px;
    left: 0;
    margin: 0;
    color: #dce5ea;
    font: 500 13px/1.4 system-ui, sans-serif;
    text-align: center;
  }
</style>
