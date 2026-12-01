import type { LayoutLoad } from './$types';

/** Demo: no login. The sample join screens use this customer. */
export const load: LayoutLoad = () => ({ user: { id: 'demo-customer', name: 'Demo customer' } });
