<script lang="ts">
  import { asset, resolve } from '$app/paths';

  // What the video shows, for anyone who can't watch it (the captions are part of the picture).
  const transcript = [
    'Campus Coffee runs its line with LineFlow. Staff see the line on a computer; a customer uses their phone.',
    'A customer scans the QR code: no app to install, no account needed. They type their name and join.',
    'They get a live ticket with their place in line and the estimated wait, and the staff see them join right away.',
    'Staff call the next customer, and every phone in line updates by itself.',
    'When it’s their turn, the phone tells them, with sound and a notification.',
    'They’re served, and they can rate the visit with stars and a comment.',
    'Admins see customers, wait times and peak hours by day, week or month.'
  ];

  const tryIt = [
    { title: 'Join a line', detail: 'Be the customer: get a ticket and watch your place move.', href: resolve('/demo/login') },
    { title: 'Run a line', detail: 'Be the staff: call the next person, pause, see who’s waiting.', href: `${resolve('/demo/login')}?role=host` },
    { title: 'Guest join', detail: 'Join with just a name, no account.', href: resolve('/demo/guest-join') }
  ];
</script>

<svelte:head>
  <title>Demo | LineFlow</title>
  <meta name="description" content="Watch a one-minute walkthrough of LineFlow, then try it yourself." />
</svelte:head>

<section class="mx-auto max-w-4xl">
  <h1 class="text-3xl font-medium tracking-tight sm:text-4xl">Your place in line. Your time back.</h1>
  <p class="mt-2 max-w-2xl text-muted">See how a real visit works in one minute: a customer joins from their phone, the staff serve the line, and the business sees how it went.</p>

  <figure class="mt-8">
    <!-- Captions are burned into the video; the transcript below covers anyone who can't watch it. -->
    <!-- svelte-ignore a11y_media_has_caption -->
    <video
      class="aspect-video w-full rounded-control border border-line bg-sage"
      controls
      playsinline
      preload="metadata"
      poster={asset('demo/lineflow-demo-poster.jpg')}
      aria-describedby="demo-transcript"
    >
      <source src={asset('demo/lineflow-demo.mp4')} type="video/mp4" />
      Your browser can’t play this video. <a href={asset('demo/lineflow-demo.mp4')}>Download it</a> instead.
    </video>
    <figcaption class="mt-3">
      <details class="text-sm">
        <summary class="cursor-pointer text-muted hover:text-ink">Read what the video shows</summary>
        <ol id="demo-transcript" class="mt-3 list-decimal space-y-1.5 pl-5 text-muted">
          {#each transcript as line (line)}<li>{line}</li>{/each}
        </ol>
      </details>
    </figcaption>
  </figure>

  <section aria-labelledby="try-it" class="mt-14">
    <h2 id="try-it" class="text-2xl font-medium tracking-tight">Try it yourself</h2>
    <p class="mt-1 text-muted">Play with sample data. Nothing you do here reaches a real business.</p>
    <ul class="mt-5 grid gap-3 sm:grid-cols-3">
      {#each tryIt as item (item.title)}
        <li>
          <a href={item.href} class="group flex h-full flex-col justify-between gap-4 rounded-control border border-line bg-white p-5 hover:bg-sage focus-visible:bg-sage">
            <span>
              <span class="block font-medium">{item.title}</span>
              <span class="mt-1 block text-sm text-muted">{item.detail}</span>
            </span>
            <span aria-hidden="true" class="text-muted transition-transform group-hover:translate-x-0.5">→</span>
          </a>
        </li>
      {/each}
    </ul>
  </section>

  <section aria-labelledby="ready" class="mt-10 flex flex-wrap items-center justify-between gap-4 rounded-control border border-line bg-white p-6">
    <div>
      <h2 id="ready" class="text-lg font-medium">Ready for the real thing?</h2>
      <p class="mt-1 text-sm text-muted">Set up your business and your first line in a couple of minutes.</p>
    </div>
    <a href={resolve('/signup/business')} class="inline-flex min-h-11 items-center rounded-control bg-action px-4 font-medium text-white">Register your business</a>
  </section>
</section>
