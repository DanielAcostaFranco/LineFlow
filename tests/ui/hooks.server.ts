import type { Handle } from '@sveltejs/kit/hooks';

// No backend calls or fake privileged sessions. Only public frontend screens are served.
export const handle: Handle = ({ event, resolve }) => {
  const path = event.url.pathname;
  if (!(path === '/' || path === '/preview' || path === '/login' || path === '/signup' || path === '/demo' || path.startsWith('/demo/'))) {
    return new Response('Unavailable in the frontend review harness', { status: 404 });
  }
  event.locals.user = null;
  event.locals.session = null;
  event.locals.membership = null;
  return resolve(event);
};
