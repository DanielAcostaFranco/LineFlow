<script lang="ts">
  import { passwordRuleResults } from '#lib/password-rules.ts';

  /** Live checklist of the password rules; each one turns green as soon as it's met. */
  let { password, id }: { password: string; id?: string } = $props();

  let results = $derived(passwordRuleResults(password));
  let metCount = $derived(results.filter((rule) => rule.met).length);
</script>

<ul {id} class="mt-2 grid gap-1.5 text-sm sm:grid-cols-2" aria-label="Password requirements">
  {#each results as rule (rule.id)}
    <li class={['flex items-center gap-2 transition-colors', rule.met ? 'text-action' : 'text-muted']}>
      <span
        aria-hidden="true"
        class={[
          'grid size-4 shrink-0 place-content-center rounded-full border transition-colors',
          rule.met ? 'border-action bg-action text-white' : 'border-line bg-white'
        ]}
      >
        {#if rule.met}
          <svg viewBox="0 0 12 12" class="size-2.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 6.2 5 8.5l4.5-5" /></svg>
        {/if}
      </span>
      <span>{rule.label}<span class="sr-only">{rule.met ? ' (done)' : ' (missing)'}</span></span>
    </li>
  {/each}
</ul>
<!-- One short, polite announcement instead of reading every rule on each keystroke. -->
<p class="sr-only" aria-live="polite">{metCount === results.length ? 'All password requirements met.' : ''}</p>
