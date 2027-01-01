<script lang="ts">
  // Hand out as a link (R63-10, model/showLink.ts): the show without its boxes in the app's address,
  // with a QR code for the board when it fits in one. Opening it is like opening the show's file.
  import qrcode from 'qrcode-generator';
  import Modal from './Modal.svelte';
  import Icon from './Icon.svelte';
  import { app } from '../app.svelte';
  import { ui } from './ui.svelte';
  import { LINK_MAX, QR_MAX, showLink } from '../model/showLink';

  let { onclose }: { onclose: () => void } = $props();
  const base = typeof location !== 'undefined' ? location.origin + location.pathname + location.search : '';
  const link = showLink(app.fileText(), base);
  const kb = (n: number) => `${Math.max(1, Math.round(n / 1000))} KB`;
  const qr = (() => {
    if (link.length > QR_MAX) return '';
    const q = qrcode(0, 'L');
    q.addData(link);
    q.make();
    return q.createSvgTag({ cellSize: 4, margin: 2, scalable: true });
  })();
  async function copy() {
    try { await navigator.clipboard.writeText(link); ui.toast('The link is copied: paste it where the class finds it', 4000); }
    catch { ui.toast("The browser didn't let the link be copied: select it in the field and copy it", 6000); }
  }
</script>

<Modal title="Hand out as a link" {onclose}>
  <div class="sl">
    {#if link.length > LINK_MAX}
      <p class="err" role="alert">"{app.show.meta.name}" is too big for a link ({kb(link.length)}): hand it out as a file (Save as file, or Save as a class handout).</p>
    {:else}
      <p class="muted">"{app.show.meta.name}" in one address, without your box: opened, it's on that laptop like a show file (a show of the same name there is asked about first). Nothing goes to a server: the show is in the part after the #.</p>
      {#if qr}
        <div class="qr" data-testid="show-qr" aria-label="QR code of the link" role="img">{@html qr}</div>
      {:else}
        <p class="warn" role="status">Too big for a QR code ({kb(link.length)} in the link, a QR code holds about {kb(QR_MAX)}): the link only. A show with fewer lights or looks fits.</p>
      {/if}
      <label class="row">Link <input readonly value={link} aria-label="Show link" onfocus={(e) => (e.target as HTMLInputElement).select()} /></label>
      <div class="row"><button class="primary" onclick={copy}><Icon name="link" />Copy the link</button><button class="ghost" onclick={onclose}>Close</button></div>
    {/if}
  </div>
</Modal>

<style>
  .sl { display: flex; flex-direction: column; gap: .5rem; max-width: 34rem; }
  p { margin: 0; }
  .qr { width: min(18rem, 70vw); align-self: center; background: #fff; border-radius: var(--radius); }
  .qr :global(svg) { display: block; width: 100%; height: auto; }
  .row { display: flex; gap: .4rem; align-items: center; }
  .row input { flex: 1; min-width: 0; }
  .err { color: var(--pink); }
  .warn { color: var(--orange); }
</style>
