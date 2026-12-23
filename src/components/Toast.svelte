<script>
  import { dismissToast, toasts } from '../state/store.js';
  import { rise } from '../styles/inline.js';
</script>

<div class="toasts" role="status" aria-live="polite">
  {#each $toasts as { id, text, tone } (id)}
    <div class="toast rise {tone}" data-toast={tone} {@attach rise}>
      <span>{text}</span>
      <button type="button" onclick={() => dismissToast(id)} aria-label="Dismiss message">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7L17 17M17 7L7 17" /></svg>
      </button>
    </div>
  {/each}
</div>

<style>
  .toasts {
    position: absolute;
    z-index: 3;
    right: 12px;
    bottom: 84px;
    left: 12px;
    display: grid;
    justify-items: center;
    gap: 8px;
    pointer-events: none;
  }

  .toast {
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: 520px;
    padding: 8px 8px 8px 14px;
    background: var(--raised);
    border: 1px solid var(--line);
    border-radius: 12px;
    font-size: 14px;
    pointer-events: auto;
  }

  .error {
    border-color: var(--danger);
  }

  button {
    display: grid;
    flex: none;
    place-items: center;
    width: 32px;
    height: 32px;
    padding: 0;
    background: transparent;
    border: 0;
    border-radius: 8px;
    cursor: pointer;
  }

  svg {
    width: 18px;
    fill: none;
    stroke: var(--muted);
    stroke-width: 2;
    stroke-linecap: round;
  }
</style>
