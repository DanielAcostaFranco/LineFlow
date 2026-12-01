import { building } from '$app/env';
import * as env from '$app/env/private';
import { MongoClient, type Db } from 'mongodb';
import { ensureIndexes } from './mongo-stores';

function requiredEnvironmentValue(name: 'MONGODB_URI' | 'MONGODB_DB'): string {
	const value = env[name]?.trim();

	if (!value) {
		throw new Error(`Missing required environment variable: ${name}`);
	}

	return value;
}

// SvelteKit imports server modules while building to analyse the app. The build must not need
// database credentials, so it gets a placeholder; the client never connects during a build.
const mongoUri = building ? 'mongodb://build-placeholder.invalid' : requiredEnvironmentValue('MONGODB_URI');
const databaseName = building ? 'lineflow' : requiredEnvironmentValue('MONGODB_DB');

export const client = new MongoClient(mongoUri);
export const db = client.db(databaseName);

/**
 * Connects (or reconnects) and creates indexes for organizations, members, invitations, queues
 * and queue entries. Runs at startup; if it fails, the next request retries it.
 *
 * The explicit `connect()` matters: after a failed first connection (e.g. Atlas rejecting the
 * server's IP) the driver leaves the client closed, and every later query fails with
 * "Topology is closed". `connect()` opens a fresh connection instead.
 */
export async function ensureQueueIndexes(database: Db = db): Promise<void> {
	if (database === db) await client.connect();
	await ensureIndexes(database);
}
