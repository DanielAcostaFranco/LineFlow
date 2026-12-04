<script lang="ts">
  import { fittedImageDataUrl, squareImageDataUrl } from '#lib/client/image-resize.ts';

  /**
   * Shows an image (or a fallback) with Change / Remove. Photos (`circle`, `square`) are cropped
   * to a square; a `logo` keeps its own shape. Images are resized in the browser; `onchange`
   * saves it (data URL) or removes it (null).
   */
  let {
    id,
    label,
    image,
    fallback,
    shape = 'circle',
    onchange
  }: {
    id: string;
    label: string;
    image: string | null;
    fallback: string;
    shape?: 'circle' | 'square' | 'logo';
    onchange: (value: string | null) => Promise<string | null>;
  } = $props();

  let pending = $state(false);
  let error = $state('');
  let input = $state<HTMLInputElement>();

  async function save(value: string | null) {
    pending = true;
    error = '';
    try {
      error = (await onchange(value)) ?? '';
    } finally {
      pending = false;
    }
  }

  async function picked(event: Event) {
    const file = (event.currentTarget as HTMLInputElement).files?.[0];
    (event.currentTarget as HTMLInputElement).value = '';
    if (!file) return;
    try {
      await save(await (shape === 'logo' ? fittedImageDataUrl(file) : squareImageDataUrl(file)));
    } catch (e) {
      error = e instanceof Error ? e.message : 'We couldn’t use that image.';
    }
  }
</script>

<div class="flex items-center gap-4">
  {#if shape === 'logo' && image}
    <img src={image} alt={label} class="h-16 w-auto max-w-48 shrink-0 object-contain" />
  {:else}
    <span class={['grid size-16 shrink-0 place-content-center overflow-hidden border border-line bg-sage text-xl font-medium text-action', shape === 'circle' ? 'rounded-full' : 'rounded-control']}>
      {#if image}<img src={image} alt={label} class="size-full object-cover" />{:else}<span aria-hidden="true">{fallback}</span>{/if}
    </span>
  {/if}
  <div>
    <p class="text-sm font-medium">{label}</p>
    <div class="mt-1 flex flex-wrap gap-3 text-sm">
      <label for={id} class={['cursor-pointer underline underline-offset-4', pending && 'pointer-events-none opacity-50']}>
        {pending ? 'Saving…' : image ? 'Change' : 'Upload'}
      </label>
      <input bind:this={input} {id} type="file" accept="image/png,image/jpeg,image/webp" class="sr-only" onchange={picked} disabled={pending} />
      {#if image}
        <button type="button" class="underline underline-offset-4 disabled:opacity-50" onclick={() => save(null)} disabled={pending}>Remove</button>
      {/if}
    </div>
    {#if error}<p role="alert" class="mt-1 text-sm text-red-800">{error}</p>{/if}
  </div>
</div>
