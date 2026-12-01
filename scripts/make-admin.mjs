// Promotes an existing LineFlow account to admin of a new organization.
// Usage: npm run make-admin -- <email> "<Organization name>" [IANA timezone]
// The account must already exist (sign up first). Reads MONGODB_URI / MONGODB_DB from .env.
import { randomBytes, randomUUID } from 'node:crypto';
import { MongoClient } from 'mongodb';

const [email, orgName, timezone = 'America/Denver'] = process.argv.slice(2);
if (!email || !orgName) {
  console.error('Usage: npm run make-admin -- <email> "<Organization name>" [timezone]');
  process.exit(1);
}

const uri = process.env.MONGODB_URI?.trim();
const dbName = process.env.MONGODB_DB?.trim();
if (!uri || !dbName) {
  console.error('MONGODB_URI and MONGODB_DB must be set (see .env.example).');
  process.exit(1);
}

const client = new MongoClient(uri);
try {
  const db = client.db(dbName);
  const user = await db.collection('user').findOne({ email: email.trim().toLowerCase() });
  if (!user) throw new Error(`No account found for ${email}. Sign up first, then run this again.`);
  const userId = user._id.toHexString();

  const existing = await db.collection('organizationMembers').findOne({ userId, status: 'active' });
  if (existing) throw new Error(`${email} already belongs to organization ${existing.organizationId}.`);

  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const publicCode = Array.from(randomBytes(6), (byte) => alphabet[byte % alphabet.length]).join('');
  const now = new Date().toISOString();
  const organizationId = randomUUID();

  await db.collection('organizations').insertOne({
    _id: organizationId, name: orgName, publicCode, timezone, status: 'active', ownerId: userId, createdAt: now, updatedAt: now
  });
  await db.collection('organizationMembers').insertOne({
    _id: randomUUID(), organizationId, userId, role: 'admin', status: 'active', addedBy: userId, createdAt: now, updatedAt: now
  });
  await db.collection('user').updateOne({ _id: user._id }, { $set: { role: 'admin', updatedAt: new Date() } });

  console.log(`${email} is now the admin of "${orgName}" (organization ${organizationId}, code ${publicCode}).`);
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
} finally {
  await client.close();
}
