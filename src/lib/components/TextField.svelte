<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements';

  let {
    label,
    id,
    value = $bindable(''),
    error,
    hint,
    type = 'text',
    ...props
  }: Omit<HTMLInputAttributes, 'value' | 'id' | 'type'> & {
    id: string;
    label: string;
    value?: string;
    error?: string;
    /** Helper text under the field; replaced by the error when there is one. */
    hint?: string;
    type?: 'text' | 'email' | 'password';
  } = $props();

  let isPassword = $derived(type === 'password');
  let reveal = $state(false);
  let capsLock = $state(false);

  let describedBy = $derived(
    [
      props['aria-describedby'],
      error ? id + '-error' : hint ? id + '-hint' : undefined,
      capsLock ? id + '-caps' : undefined
    ].filter(Boolean).join(' ') || undefined
  );

  function trackCapsLock(event: KeyboardEvent) {
    if (isPassword && typeof event.getModifierState === 'function') capsLock = event.getModifierState('CapsLock');
  }
</script>

<label for={id} class="block text-sm font-medium">{label}</label>
<div class="relative mt-2">
  <input
    {...props}
    {id}
    type={isPassword && reveal ? 'text' : type}
    bind:value
    aria-invalid={error ? true : props['aria-invalid']}
    aria-describedby={describedBy}
    onkeydown={(event) => { trackCapsLock(event); props.onkeydown?.(event); }}
    onkeyup={(event) => { trackCapsLock(event); props.onkeyup?.(event); }}
    onblur={(event) => { capsLock = false; props.onblur?.(event); }}
    class={[
      'block min-h-11 w-full rounded-control border bg-white px-3 py-2',
      error ? 'border-red-700' : 'border-muted',
      isPassword && 'pr-16',
      props.class
    ]}
  />
  {#if isPassword}
    <button
      type="button"
      class="absolute inset-y-0 right-0 min-w-14 px-3 text-sm text-muted hover:text-ink"
      aria-label={reveal ? 'Hide password' : 'Show password'}
      aria-pressed={reveal}
      onclick={() => (reveal = !reveal)}
    >{reveal ? 'Hide' : 'Show'}</button>
  {/if}
</div>
{#if error}
  <p id={id + '-error'} class="mt-1 text-sm text-red-800">{error}</p>
{:else if hint}
  <p id={id + '-hint'} class="mt-1 text-sm text-muted">{hint}</p>
{/if}
{#if capsLock}
  <p id={id + '-caps'} class="mt-1 text-sm text-amber-800" aria-live="polite">Caps Lock is on.</p>
{/if}
