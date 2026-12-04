<script lang="ts">
  /**
   * The official LineFlow logo: an "L" drawn as a path that ends in a dot (the line reaching
   * your turn). Don't swap in other marks — see static/brand/README.md.
   * `variant="light"` is for dark backgrounds.
   * Its color follows the page's theme: LineFlow green by default, or a business's brand
   * color on pages that use one (see `src/lib/brand.ts`). The shape never changes.
   */
  let {
    size = 32,
    wordmark = true,
    variant = 'default',
    class: className = ''
  }: { size?: number; wordmark?: boolean; variant?: 'default' | 'light'; class?: string } = $props();
  let tile = $derived(variant === 'light' ? '#ffffff' : 'var(--color-sage)');
</script>

<span class={['inline-flex items-center gap-2.5', className]}>
  <svg width={size} height={size} viewBox="0 0 56 56" aria-hidden={wordmark} role={wordmark ? undefined : 'img'} aria-label={wordmark ? undefined : 'LineFlow'} class="shrink-0">
    <rect width="56" height="56" rx="14" style:fill={tile} />
    <path d="M14 15V41H32" fill="none" style:stroke="var(--color-action)" stroke-width="7" stroke-linecap="round" stroke-linejoin="round" />
    <circle cx="41" cy="41" r="4.5" style:fill="var(--color-action)" />
  </svg>
  {#if wordmark}
    <span class={['font-semibold tracking-tight', variant === 'light' ? 'text-white' : 'text-ink']} style={`font-size: ${Math.round(size * 0.68)}px`}>lineflow</span>
  {/if}
</span>
