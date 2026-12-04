/** Browser-only mock identity. Never grants access to real authenticated routes. */
export const demoSession = $state<{ name: string | null }>({ name: null });

export function demoDestination(value: string | null, host = false): string {
  const fallback = host ? '/demo/host' : '/demo/join';
  if (!value || !/^\/demo\/(join(?:\/[A-Za-z0-9_-]+)?|ticket|host(?:\/queues\/[A-Za-z0-9_-]+)?)$/.test(value)) return fallback;
  if (host !== value.startsWith('/demo/host')) return fallback;
  return value;
}
