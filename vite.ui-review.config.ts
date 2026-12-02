import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';

// Explicit local-only frontend harness. Production continues using vite.config.ts.
export default defineConfig({
  envDir: 'tests/ui',
  plugins: [tailwindcss(), sveltekit({ files: { hooks: { server: 'tests/ui/hooks.server' } } })]
});
