<script>
  import { blankYarn, deleteYarn, saveYarn } from '../db/yarn.js';
  import { attempt, confirmAction, readNumber, refresh, sync, toast, vault, yarn } from '../state/store.js';
  import { rise } from '../styles/inline.js';

  let draft = $state.raw(null);
  let search = $state('');

  const wanted = $derived(search.trim().toLowerCase());
  const shown = $derived(wanted
    ? $yarn.filter((lot) => [lot.colourway, lot.brand, lot.line, lot.dyeLot, lot.weightClass, ...lot.tags].join(' ').toLowerCase().includes(wanted))
    : $yarn);
  const title = (lot) => [lot.brand, lot.line].filter(Boolean).join(' ');

  const TEXT = [['colourway', 'Colourway', 80], ['dyeLot', 'Dye lot', 40], ['brand', 'Brand', 80], ['line', 'Yarn line', 80], ['weightClass', 'Weight class', 40], ['needleHint', 'Needle', 40]];
  const WHOLE = [['metresTotal', 'Total metres'], ['metresUsed', 'Metres used'], ['grams', 'Grams']];

  const set = (key, value) => { draft = { ...draft, [key]: value }; };
  const setWhole = (event, key) => {
    const value = readNumber(event);
    if (value !== undefined) set(key, value);
  };

  async function changed(message) {
    await refresh();
    $sync?.kick();
    toast(message);
  }

  const save = (event) => {
    event.preventDefault();
    attempt(async () => {
      const saved = await saveYarn($vault, { ...draft, grams: draft.grams ?? 0, metresUsed: draft.metresUsed ?? 0 });
      draft = null;
      await changed(`Saved ${saved.colourway}.`);
    });
  };

  const remove = (lot) => attempt(async () => {
    const sure = await confirmAction({ title: `Delete ${lot.colourway}?`, body: 'This removes the lot from this device.', confirmLabel: 'Delete', danger: true });
    if (!sure) return;
    await deleteYarn($vault, lot.id);
    if (draft?.id === lot.id) draft = null;
    await changed(`Deleted ${lot.colourway}.`);
  });
</script>

{#if draft}
  <form class="editor rise" {@attach rise} onsubmit={save} data-yarn-form>
    <div class="fields">
      {#each TEXT as [key, label, max] (key)}
        <label class="field">{label}
          <input type="text" name={key} maxlength={max} required={key === 'colourway'} value={draft[key]} oninput={(event) => set(key, event.currentTarget.value)} />
        </label>
      {/each}
      {#each WHOLE as [key, label] (key)}
        <label class="field">{label}
          <input type="number" name={key} inputmode="numeric" min="0" max="1000000" required={key === 'metresTotal'} value={draft[key] ?? ''} oninput={(event) => setWhole(event, key)} />
        </label>
      {/each}
    </div>
    <label class="field">Notes
      <textarea maxlength="20000" value={draft.notes} oninput={(event) => set('notes', event.currentTarget.value)}></textarea>
    </label>
    <label class="field">Tags, separated by commas
      <input type="text" value={draft.tags.join(', ')} onchange={(event) => set('tags', event.currentTarget.value.split(',').map((tag) => tag.trim()).filter(Boolean))} />
    </label>
    <div class="row">
      <button type="submit" class="button primary">Save lot</button>
      <button type="button" class="button" onclick={() => { draft = null; }}>Cancel</button>
    </div>
  </form>
{:else}
  <div class="row">
    <button type="button" class="button primary" onclick={() => { draft = blankYarn(); }}>Add yarn</button>
    {#if $yarn.length > 6}
      <label class="find"><span class="visually-hidden">Search yarn</span><input type="search" placeholder="Search yarn" bind:value={search} /></label>
    {/if}
  </div>
{/if}

{#if !$yarn.length && !draft}
  <p class="muted">No yarn saved yet. Add a lot with its metres to plan a project.</p>
{:else if !shown.length && !draft}
  <p class="muted">No lot matches that search.</p>
{/if}

<ul class="lots" data-stash-list>
  {#each shown as lot (lot.id)}
    {const left = $derived(lot.metresTotal - lot.metresUsed)}
    <li>
      <div class="about">
        <strong>{lot.colourway}</strong>
        <span class="muted small">{[title(lot), lot.dyeLot ? `dye lot ${lot.dyeLot}` : 'no dye lot', lot.weightClass].filter(Boolean).join(', ')}</span>
      </div>
      <div class="amount">
        <span class="mono"><b>{left} m</b> <span class="muted">of {lot.metresTotal}</span></span>
        <meter min="0" max={Math.max(1, lot.metresTotal)} value={left} aria-label={`${left} of ${lot.metresTotal} metres left`}></meter>
      </div>
      <span class="row">
        <button type="button" class="button plain" onclick={() => { draft = { ...lot }; }} aria-label={`Edit ${lot.colourway}`}>Edit</button>
        <button type="button" class="button plain" onclick={() => remove(lot)} aria-label={`Delete ${lot.colourway}`}>Delete</button>
      </span>
    </li>
  {/each}
</ul>

<style>
  .editor {
    display: grid;
    gap: 12px;
    padding-bottom: 14px;
    border-bottom: 1px solid var(--line);
  }

  .find {
    flex: 1 1 160px;
  }

  .lots {
    display: grid;
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .lots li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 16px;
    padding: 10px 2px;
    border-bottom: 1px solid var(--line);
  }

  .lots li:last-child {
    border-bottom: 0;
  }

  .about {
    display: grid;
    flex: 2 1 190px;
  }

  .amount {
    display: grid;
    flex: 1 1 130px;
    gap: 4px;
  }

  meter {
    width: 100%;
    height: 8px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 5px;
    overflow: hidden;
    appearance: none;
  }

  meter::-webkit-meter-bar {
    background: transparent;
    border: 0;
  }

  meter::-webkit-meter-optimum-value {
    background: var(--accent);
  }

  meter::-moz-meter-bar {
    background: var(--accent);
  }
</style>
