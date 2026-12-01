import { QueueError } from './queue-domain';

/**
 * Sliding-window limiter kept in memory. Good enough for a single server; with several
 * instances each keeps its own count (a shared store like Redis would be needed then).
 */
export function createRateLimiter({ limit, windowMs, now = () => Date.now() }: { limit: number; windowMs: number; now?: () => number }) {
	const hits = new Map<string, number[]>();
	return {
		/** Records a hit for `key`; throws 429 when the limit is exceeded. */
		hit(key: string): void {
			const time = now();
			const recent = (hits.get(key) ?? []).filter((at) => time - at < windowMs);
			if (recent.length >= limit) {
				hits.set(key, recent);
				throw new QueueError(429, 'TOO_MANY_REQUESTS', 'Too many attempts. Wait a few minutes and try again.');
			}
			recent.push(time);
			hits.set(key, recent);
			if (hits.size > 10_000) {
				for (const [k, times] of hits) if (times.every((at) => time - at >= windowMs)) hits.delete(k);
			}
		}
	};
}

/** Guest joins: 10 per IP every 10 minutes. */
export const guestJoinLimiter = createRateLimiter({ limit: 10, windowMs: 10 * 60_000 });
