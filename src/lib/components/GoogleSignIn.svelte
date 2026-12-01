<script lang="ts">
  import { page } from '$app/state';
  import { authClient } from '#lib/client/auth.ts';
  import { homeUrl } from '#lib/client/oauth.ts';
  import Button from '#lib/components/Button.svelte';

  let { errorCallbackURL }: { errorCallbackURL: string } = $props();
  let pending = $state(false);
  let message = $state('');

  async function signIn() {
    pending = true;
    message = '';
    try {
      const { error } = await authClient.signIn.social({
        provider: 'google',
        callbackURL: homeUrl(page.url),
        errorCallbackURL
      });
      if (error) message = 'Unable to start Google sign-in. Please try again.';
    } catch {
      message = 'Unable to start Google sign-in. Please try again.';
    } finally {
      pending = false;
    }
  }
</script>

<div class="mt-6">
  <p class="mb-4 flex items-center gap-3 text-sm text-muted" aria-hidden="true">
    <span class="h-px flex-1 bg-line"></span>or<span class="h-px flex-1 bg-line"></span>
  </p>
  <Button variant="secondary" class="w-full" onclick={signIn} loading={pending} loadingLabel="Connecting to Google…">
    Continue with Google
  </Button>
  {#if message}<p role="alert" class="mt-2 text-sm text-red-800">{message}</p>{/if}
</div>
