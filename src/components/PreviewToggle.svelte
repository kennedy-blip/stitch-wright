<script>
  import { preview } from '../state/store.js';
</script>

<div class="segmented" role="group" aria-label="Desktop | Mobile APK Frame Preview" data-preview-toggle>
  <button type="button" aria-pressed={!$preview} onclick={() => preview.set(false)}>Desktop</button><span class="divider">{' | '}</span><button type="button" aria-pressed={$preview} onclick={() => preview.set(true)}>Mobile APK Frame Preview</button>
</div>

<style>
  .segmented {
    display: flex;
    flex: none;
    align-items: stretch;
    height: calc(100% - 12px);
    max-height: 40px;
    padding: 2px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 11px;
    white-space: pre;
  }

  .divider {
    align-self: center;
    font-size: 12px;
    color: var(--muted);
  }

  button {
    padding: 0 11px;
    background: transparent;
    border: 0;
    border-radius: 8px;
    font-size: 13px;
    font-weight: 600;
    color: var(--muted);
    cursor: pointer;
  }

  button[aria-pressed="true"] {
    color: var(--accent-ink);
    background: var(--accent);
  }

  @container app (max-width: 700px) {
    .divider {
      font-size: 0;
    }

    button {
      padding: 0 5px;
      font-size: 10.5px;
      line-height: 1.1;
      letter-spacing: -0.01em;
      white-space: normal;
    }

    button:last-child {
      width: 92px;
    }
  }
</style>
