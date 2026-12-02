<script lang="ts">
  /** Dot-free brand options. The line mark is the default used in navigation. */
  let {
    size = 32,
    wordmark = true,
    variant = 'default',
    mark = 'line',
    class: className = ''
  }: { size?: number; wordmark?: boolean; variant?: 'default' | 'light'; mark?: 'line' | 'flow' | 'monogram'; class?: string } = $props();
  let tile = $derived(variant === 'light' ? '#ffffff' : '#eef3e9');
</script>

<span class={['inline-flex items-center gap-2.5', className]}>
  <svg width={size} height={size} viewBox="0 0 56 56" aria-hidden={wordmark} role={wordmark ? undefined : 'img'} aria-label={wordmark ? undefined : 'LineFlow'} class="shrink-0 rounded-control">
    <rect width="56" height="56" fill={tile} />
    {#if mark === 'line'}
      <path d="M17 14V40H40" fill="none" stroke="#244e3b" stroke-width="6" stroke-linecap="round" stroke-linejoin="round" />
    {:else if mark === 'flow'}
      <path d="M13 18H32Q42 18 42 28T32 38H14M13 28H29" fill="none" stroke="#244e3b" stroke-width="5" stroke-linecap="round" />
    {:else}
      <path d="M13 15V41H25M30 41V15H44M30 27H41" fill="none" stroke="#244e3b" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" />
    {/if}
  </svg>
  {#if wordmark}
    <span class={['font-semibold tracking-tight', variant === 'light' ? 'text-white' : 'text-ink']} style={`font-size: ${Math.round(size * 0.68)}px`}>lineflow</span>
  {/if}
</span>
