<script lang="ts">
  import { invalidateAll } from '$app/navigation';
  import Button from '#lib/components/Button.svelte';
  import FormAlert from '#lib/components/FormAlert.svelte';
  import ImagePicker from '#lib/components/ImagePicker.svelte';
  import TextField from '#lib/components/TextField.svelte';
  import { apiErrorMessage, networkErrorMessage, validateOrganizationName } from '#lib/client/auth-forms.ts';
  import { brandColorProblem, brandStyle, DEFAULT_BRAND_COLOR } from '#lib/brand.ts';

  /** The business's name, logo and brand color, as customers see them. Admins only. */
  let { business, canWrite }: {
    business: { name: string; publicCode: string; logo: string | null; brandColor: string | null };
    canWrite: boolean;
  } = $props();

  const section = 'rounded-control border border-line bg-white p-6';
  const initials = (name: string) =>
    name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || '?';

  async function patch(body: Record<string, unknown>, fallback: string): Promise<string | null> {
    try {
      const response = await fetch('/api/organization', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body)
      });
      if (!response.ok) return apiErrorMessage(response, fallback);
      await invalidateAll();
      return null;
    } catch {
      return networkErrorMessage();
    }
  }

  // ---- Logo ----
  const saveLogo = (logo: string | null) => patch({ logo }, 'We couldn’t save the logo.');

  // ---- Business name ----
  // svelte-ignore state_referenced_locally
  let businessName = $state(business.name);
  let businessNameError = $state<string | undefined>();
  let businessNameStatus = $state('');
  let savingBusinessName = $state(false);

  async function saveBusinessName(event: SubmitEvent) {
    event.preventDefault();
    businessNameStatus = '';
    businessNameError = validateOrganizationName(businessName);
    if (businessNameError) return;
    savingBusinessName = true;
    const problem = await patch({ name: businessName.trim() }, 'We couldn’t save the name.');
    savingBusinessName = false;
    if (problem) { businessNameError = problem; return; }
    businessName = businessName.trim();
    businessNameStatus = 'Name saved.';
  }

  // ---- Brand color (customer join and ticket pages, and the staff screens) ----
  // svelte-ignore state_referenced_locally
  let brandColor = $state(business.brandColor ?? DEFAULT_BRAND_COLOR);
  let savedColor = $derived(business.brandColor ?? DEFAULT_BRAND_COLOR);
  let colorProblem = $derived(brandColorProblem(brandColor));
  let savingColor = $state(false);
  let colorMessage = $state('');
  let colorStatus = $state('');

  async function saveBrandColor(color: string | null) {
    savingColor = true;
    colorMessage = '';
    colorStatus = '';
    const problem = await patch({ brandColor: color }, 'We couldn’t save the color.');
    savingColor = false;
    if (problem) { colorMessage = problem; return; }
    brandColor = color ?? DEFAULT_BRAND_COLOR;
    colorStatus = color ? 'Color saved.' : 'Back to LineFlow green.';
  }
</script>

<section aria-labelledby="settings-heading" class="space-y-6">
  <div>
    <p class="text-xs font-medium tracking-[0.12em] text-muted uppercase">Business</p>
    <h1 id="settings-heading" class="mt-1 text-3xl font-medium tracking-tight">Settings</h1>
    <p class="mt-1 text-sm text-muted">How your business looks to customers. Organization code <strong class="text-ink tracking-wider">{business.publicCode}</strong></p>
  </div>

  <section class={section} aria-labelledby="logo-heading">
    <h2 id="logo-heading" class="text-lg font-medium">Logo</h2>
    <div class="mt-4">
      <ImagePicker id="business-logo" label={`${business.name} logo`} image={business.logo} fallback={initials(business.name)} shape="logo" onchange={saveLogo} />
      <p class="mt-2 text-sm text-muted">Square, wide or tall: your logo keeps its shape. A PNG with a transparent background looks best.</p>
    </div>
  </section>

  <section class={section} aria-labelledby="name-heading">
    <h2 id="name-heading" class="text-lg font-medium">Business name</h2>
    <form novalidate class="mt-4 space-y-3" onsubmit={saveBusinessName}>
      <TextField id="business-name" label="Business name" autocomplete="organization" bind:value={businessName} error={businessNameError}
        oninput={() => { businessNameError = undefined; businessNameStatus = ''; }} />
      <p class="text-sm text-muted">Customers see this name when they join your lines. Your organization code stays the same.</p>
      <div class="flex items-center gap-3">
        <Button type="submit" variant="secondary" loading={savingBusinessName} loadingLabel="Saving…" disabled={!canWrite || businessName.trim() === business.name}>Save name</Button>
        {#if businessNameStatus}<p role="status" class="text-sm text-action">{businessNameStatus}</p>{/if}
      </div>
    </form>
  </section>

  <section class={section} aria-labelledby="color-heading">
    <h2 id="color-heading" class="text-lg font-medium"><label for="brand-color">Brand color</label></h2>
    <p class="mt-1 text-sm text-muted">Your logo and this color appear on the pages customers see when they join a line, so it looks like your own app. Your team’s screens use it too.</p>
    <div class="mt-3 flex flex-wrap items-center gap-3">
      <input id="brand-color" type="color" bind:value={brandColor} aria-describedby="brand-color-problem"
        class="h-11 w-16 cursor-pointer rounded-control border border-line bg-white p-1" />
      <span class="font-mono text-sm uppercase">{brandColor}</span>
      <span style={brandStyle(brandColor)} aria-hidden="true"
        class="inline-flex min-h-11 items-center rounded-control bg-action px-4 text-sm font-medium text-white">Join the line</span>
    </div>
    {#if colorProblem}<p id="brand-color-problem" class="mt-2 text-sm text-red-700">{colorProblem}</p>{/if}
    <div class="mt-3"><FormAlert message={colorMessage} /></div>
    <div class="mt-3 flex flex-wrap items-center gap-3">
      <Button variant="secondary" loading={savingColor} loadingLabel="Saving…" disabled={!canWrite || !!colorProblem || brandColor === savedColor}
        onclick={() => saveBrandColor(brandColor)}>Save color</Button>
      {#if business.brandColor}
        <button type="button" class="min-h-11 text-sm underline underline-offset-4" disabled={!canWrite || savingColor} onclick={() => saveBrandColor(null)}>Use LineFlow green</button>
      {/if}
      {#if colorStatus}<p role="status" class="text-sm text-action">{colorStatus}</p>{/if}
    </div>
  </section>
</section>
