/** Same-origin API requests; no credentials or database code reach the browser. */
export async function hostRequest<T>(url: string, options: RequestInit = {}, request: typeof fetch = fetch): Promise<T> {
  const response = await request(url, { ...options, headers: { 'Content-Type': 'application/json', ...options.headers } });
  const payload = await response.json().catch(() => null);
  if (!response.ok) throw new Error(payload?.error?.message ?? `Request failed (${response.status}). Please try again.`);
  if (!payload) throw new Error('The server returned an unreadable response. Please refresh.');
  return payload as T;
}
