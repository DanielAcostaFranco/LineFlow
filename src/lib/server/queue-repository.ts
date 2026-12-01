import { db } from './db';
import { createMongoOrganizationRepository, createMongoQueueRepository, createMongoUserDirectory } from './mongo-stores';
import type { OrganizationDeps } from './organization-domain';

/** MongoDB-backed repositories shared by every API route. */
export const deps: OrganizationDeps = {
  queues: createMongoQueueRepository(db),
  organizations: createMongoOrganizationRepository(db),
  users: createMongoUserDirectory(db)
};
