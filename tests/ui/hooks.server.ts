import type { Handle } from '@sveltejs/kit/hooks';

// Explicit UI-review harness only; API requests are blocked. Host fixtures require the test header.
export const handle: Handle = ({ event, resolve }) => {
  const path = event.url.pathname;
  if (path.startsWith('/host') && event.request.headers.get('x-lineflow-ui-fixture') === 'host') {
    event.locals.user = { id: 'ui-host', name: 'Test Host', email: 'host@example.test', emailVerified: true, role: 'host', createdAt: new Date(), updatedAt: new Date() };
    event.locals.session = null;
    event.locals.membership = { organizationId: 'ui-org', role: 'host' };
    return resolve(event);
  }
  if (!(path === '/' || path === '/preview' || path === '/login' || path === '/signup' || path === '/demo' || path.startsWith('/demo/'))) {
    return new Response('Unavailable in the frontend review harness', { status: 404 });
  }
  event.locals.user = null;
  event.locals.session = null;
  event.locals.membership = null;
  return resolve(event);
};
