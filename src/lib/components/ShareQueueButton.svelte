<script lang="ts">
  import Button from './Button.svelte';
  /** `joinPath` is the page the shared link opens (the demo shares /demo/join/…). */
  let { queueId, queueName, variant = 'secondary', joinPath = '/join' }: { queueId: string; queueName: string; variant?: 'primary' | 'secondary'; joinPath?: string } = $props();
  let message = $state('');

  // Shared by the customer ticket and host queue pages: system share sheet, or copy the join link.
  async function share() {
    const url = new URL(`${joinPath}/${encodeURIComponent(queueId)}`, location.origin).href;
    message = '';
    try {
      if (navigator.share) await navigator.share({ title: queueName, url });
      else { await navigator.clipboard.writeText(url); message = 'Queue link copied.'; }
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return; // user closed the share sheet
      message = 'Couldn’t share. Copy this link: ' + url;
    }
  }
</script>

<Button {variant} onclick={share}>Share queue</Button>
{#if message}<p role="status" class="basis-full min-w-0 break-all text-sm text-muted">{message}</p>{/if}
