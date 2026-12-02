<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { onMount, tick } from 'svelte';
  import AuthCard from './AuthCard.svelte';
  import Button from './Button.svelte';
  import TextField from './TextField.svelte';
  import { demoDestination, demoSession } from '#lib/demo-session.svelte.ts';
  import { hostSession } from '#lib/mock-host.svelte.ts';
  let { register = false }: { register?: boolean } = $props();
  let host = $derived(page.url.searchParams.get('role') === 'host');
  let destination = $derived(demoDestination(page.url.searchParams.get('redirectTo'), host));
  let name = $state('');
  let email = $state('');
  let password = $state('');
  let ready = $state(false);
  onMount(() => { ready = true; });
  let pending = $state(false);
  let message = $state('');
  let errors = $state<{ name?: string; email?: string; password?: string }>({});
  let title = $derived(register ? 'Create a demo account' : host ? 'Host demo login' : 'Customer demo login');
  let alternate = $derived(`/demo/${register ? 'login' : 'signup'}?${new URLSearchParams({ redirectTo: destination, role: host ? 'host' : 'customer' })}`);
  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (pending) return;
    errors = {};
    message = '';
    if (register && !name.trim()) errors.name = 'Enter your name.';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = 'Enter an email address.';
    if (password.length < 8) errors.password = 'Use at least 8 characters.';
    if (Object.keys(errors).length) {
      await tick();
      document.getElementById(Object.keys(errors)[0])?.focus();
      return;
    }
    pending = true;
    await new Promise((done) => setTimeout(done, 500));
    if (!navigator.onLine || email.endsWith('@error.test')) {
      message = !navigator.onLine ? 'You’re offline. Reconnect and try again.' : 'Couldn’t log in. Try a different demo email.';
      pending = false;
      return;
    }
    const displayName = name.trim() || (host ? 'Demo host' : 'Demo customer');
    if (host) hostSession.name = displayName;
    else demoSession.name = displayName;
    await goto(destination);
  }
</script>
<svelte:head><title>{title} | LineFlow</title></svelte:head>
<AuthCard {title} intro="Sample data only. Use made-up details.">
  <form novalidate onsubmit={submit} class="mt-6 space-y-5">
    {#if register}<div><TextField id="name" label="Your name" bind:value={name} error={errors.name} autocomplete="off" /></div>{/if}
    <div><TextField id="email" label="Email address" type="email" bind:value={email} error={errors.email} autocomplete="off" /></div>
    <div><TextField id="password" label="Demo password" type="password" bind:value={password} error={errors.password} autocomplete="off" hint="Any 8 characters. Do not use a real password." /></div>
    {#if message}<p role="alert" class="text-sm text-red-800">{message}</p>{/if}
    <Button type="submit" disabled={!ready} loading={pending} class="w-full">{register ? 'Create account' : 'Log in'}</Button>
  </form>
  {#snippet footer()}
    <a href={alternate} class="inline-flex min-h-11 items-center underline">{register ? 'Log in instead' : 'Create an account'}</a>
    <a href="/demo" class="inline-flex min-h-11 items-center underline">Cancel</a>
  {/snippet}
</AuthCard>
