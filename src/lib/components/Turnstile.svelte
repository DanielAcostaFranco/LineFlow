<script lang="ts">
  import { onMount } from 'svelte';

  /**
   * Cloudflare Turnstile captcha. Binds `token` (send it as `captchaToken` when joining as a guest).
   * With no `siteKey` (development) it renders nothing and sets a placeholder token the
   * development server accepts.
   *
   *   <Turnstile siteKey={data.turnstileSiteKey} bind:token={captchaToken} />
   */
  let { siteKey, token = $bindable('') }: { siteKey: string | null; token?: string } = $props();

  type TurnstileApi = { render: (el: HTMLElement, options: Record<string, unknown>) => string; remove: (id: string) => void };
  let container = $state<HTMLDivElement>();
  const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';

  function loadScript(): Promise<TurnstileApi> {
    const w = window as unknown as { turnstile?: TurnstileApi };
    if (w.turnstile) return Promise.resolve(w.turnstile);
    return new Promise((resolve, reject) => {
      const existing = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT_SRC}"]`);
      const script = existing ?? Object.assign(document.createElement('script'), { src: SCRIPT_SRC, async: true });
      script.addEventListener('load', () => (w.turnstile ? resolve(w.turnstile) : reject(new Error('turnstile'))));
      script.addEventListener('error', () => reject(new Error('turnstile')));
      if (!existing) document.head.append(script);
    });
  }

  onMount(() => {
    if (!siteKey) {
      token = 'dev-captcha-skip';
      return;
    }
    let widgetId: string | undefined;
    let api: TurnstileApi | undefined;
    loadScript()
      .then((loaded) => {
        api = loaded;
        if (!container) return;
        widgetId = loaded.render(container, {
          sitekey: siteKey,
          callback: (value: string) => (token = value),
          'expired-callback': () => (token = ''),
          'error-callback': () => (token = '')
        });
      })
      .catch(() => (token = ''));
    return () => { if (api && widgetId) api.remove(widgetId); };
  });
</script>

{#if siteKey}<div bind:this={container} class="min-h-16"></div>{/if}
