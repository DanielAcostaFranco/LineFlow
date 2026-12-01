import { json } from '@sveltejs/kit';
import { actorOrGuest, body, endpoint, param } from '#lib/server/api.ts';
import { verifyCaptcha } from '#lib/server/captcha.ts';
import { joinQueue } from '#lib/server/queue-domain.ts';
import { deps } from '#lib/server/queue-repository.ts';
import { guestJoinLimiter } from '#lib/server/rate-limit.ts';

/**
 * Join a started queue.
 * - Signed in: no body needed.
 * - Guest (only if the organization allows it): `{ name, captchaToken }`. A guest cookie is
 *   issued so the same browser can see and leave its ticket later.
 */
export const POST = endpoint(async (event) => {
  const input = await body(event);
  if (!event.locals.user) {
    guestJoinLimiter.hit(event.getClientAddress());
    const captchaToken = input && typeof input === 'object' && 'captchaToken' in input ? input.captchaToken : undefined;
    await verifyCaptcha(captchaToken, event.getClientAddress());
  }
  const actor = await actorOrGuest(event, { createGuest: true });
  return json(await joinQueue(deps, actor, param(event, 'queueId'), input), { status: 201 });
});
