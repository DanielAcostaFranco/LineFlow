import { json, type RequestEvent } from '@sveltejs/kit';
import { QueueError, type Actor } from './queue-domain';

export function actorFrom(event: RequestEvent): Actor {
  if (!event.locals.user) throw new QueueError(401, 'UNAUTHENTICATED', 'Authentication is required.');
  const { id, name, email, emailVerified } = event.locals.user;
  const membership = event.locals.membership ?? null;
  return {
    id,
    name,
    email,
    role: membership?.role ?? 'customer',
    verifiedEmail: emailVerified,
    organizationId: membership?.organizationId ?? null
  };
}

export function handleApiError(error: unknown): Response {
  if (error instanceof QueueError) return json({ error: { code: error.code, message: error.message } }, { status: error.status });
  console.error(error);
  return json({ error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred.' } }, { status: 500 });
}

/** Reads the JSON body; an empty body is treated as `{}`. Validation happens in the domain layer. */
export async function body(event: RequestEvent): Promise<unknown> {
  const text = await event.request.text();
  if (!text.trim()) return {};
  try { return JSON.parse(text) as unknown; }
  catch { throw new QueueError(400, 'INVALID_JSON', 'Request body must be valid JSON.'); }
}

/** Wraps a handler so domain errors become consistent JSON error responses. */
export function endpoint(handler: (event: RequestEvent) => Promise<Response>) {
  return async (event: RequestEvent) => {
    try {
      return await handler(event);
    } catch (error) {
      return handleApiError(error);
    }
  };
}

/** Reads a required route parameter. */
export function param(event: RequestEvent, name: string): string {
  const value = event.params[name as keyof typeof event.params];
  if (!value) throw new QueueError(400, 'MISSING_PARAMETER', `Missing route parameter: ${name}`);
  return value;
}

/**
 * The signed-in user, or else a guest identified by cookie. With `createGuest`, a guest cookie
 * is issued when missing (joining); without it, a visitor with no cookie gets a 401.
 */
export async function actorOrGuest(
  event: RequestEvent,
  { createGuest = false, allowAnonymous = false }: { createGuest?: boolean; allowAnonymous?: boolean } = {}
): Promise<Actor> {
  if (event.locals.user) return actorFrom(event);
  const { guestActor } = await import('./guest');
  const guest = guestActor(event.cookies, { create: createGuest });
  if (guest) return guest;
  // Read-only public views (queue list/summary) for a visitor who hasn't joined anything yet.
  if (allowAnonymous) return { id: 'anonymous', role: 'customer', verifiedEmail: false, organizationId: null, isGuest: true };
  throw new QueueError(401, 'UNAUTHENTICATED', 'Authentication is required.');
}
