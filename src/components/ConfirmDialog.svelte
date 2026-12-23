<script>
  import { trapFocus } from '../a11y/focus.js';
  import { dialog } from '../state/store.js';
</script>

<div class="layer">
  <div class="box" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" aria-describedby="confirm-body" {@attach trapFocus}>
    <h2 id="confirm-title">{$dialog.title}</h2>
    <p id="confirm-body" class="muted">{$dialog.body}</p>
    <div class="row actions">
      <button type="button" class="button" data-autofocus onclick={() => $dialog.answer(false)}>Cancel</button>
      <button type="button" class="button {$dialog.danger ? 'danger' : 'primary'}" data-confirm onclick={() => $dialog.answer(true)}>{$dialog.confirmLabel}</button>
    </div>
  </div>
</div>

<style>
  .layer {
    position: absolute;
    z-index: 3;
    inset: 0;
    display: grid;
    place-items: center;
    padding: 16px;
    background: rgb(0 0 0 / 55%);
  }

  .box {
    display: grid;
    gap: 12px;
    width: min(420px, 100%);
    padding: 20px;
    background: var(--panel);
    border: 1px solid var(--line);
    border-radius: 16px;
  }

  .box:focus {
    outline: none;
  }

  .actions {
    justify-content: flex-end;
    margin-top: 6px;
  }
</style>
