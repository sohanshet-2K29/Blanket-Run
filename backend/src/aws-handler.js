// AWS Lambda entry point (API Gateway HTTP API + Cognito + DynamoDB + S3 + SNS).
// It uses the same router/domain code as the local server. Per request it:
//   1. verifies the Cognito ID token and finds/creates the user profile,
//   2. loads the tables, runs the business logic, and
//   3. writes back ONLY the changed records using conditional (optimistic-lock) transactions,
//      so two people can never reserve the same blankets at once.
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, PutCommand, ScanCommand, TransactWriteCommand } from '@aws-sdk/lib-dynamodb';
import { S3Client, PutObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { SNSClient, PublishCommand } from '@aws-sdk/client-sns';
import { CognitoJwtVerifier } from 'aws-jwt-verify';
import { randomUUID } from 'node:crypto';
import { route } from './router.js';
import { diffDb, COLLECTIONS } from './diff.js';
import { publicStats, roles, httpError } from './domain.js';
import { AREAS } from './geo.js';

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });
const s3 = new S3Client({});
const sns = new SNSClient({});
const T = {
  users: process.env.USERS_TABLE, donations: process.env.DONATIONS_TABLE, requirements: process.env.REQUIREMENTS_TABLE,
  allocations: process.env.ALLOCATIONS_TABLE, deliveries: process.env.DELIVERIES_TABLE, notifications: process.env.NOTIFICATIONS_TABLE
};
const verifier = CognitoJwtVerifier.create({ userPoolId: process.env.COGNITO_USER_POOL_ID, tokenUse: 'id', clientId: process.env.COGNITO_CLIENT_ID });

const json = (statusCode, body) => ({
  statusCode,
  headers: {
    'content-type': 'application/json', 'access-control-allow-origin': process.env.ALLOWED_ORIGIN || '*',
    'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS'
  },
  body: JSON.stringify(body)
});

async function scanAll(table) {
  const items = []; let ExclusiveStartKey;
  do {
    const r = await ddb.send(new ScanCommand({ TableName: table, ExclusiveStartKey }));
    items.push(...(r.Items || [])); ExclusiveStartKey = r.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return items;
}
async function loadDb() {
  const entries = await Promise.all(Object.keys(COLLECTIONS).map(async (c) => [c, await scanAll(T[c])]));
  const db = Object.fromEntries(entries);
  db.notifications.sort((a, b) => b.createdAt.localeCompare(a.createdAt)); // newest first, like the domain expects
  for (const c of ['donations', 'requirements', 'allocations', 'deliveries']) db[c].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return db;
}

const ADMIN_EMAILS = (process.env.ADMIN_EMAILS || '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);

async function authenticate(event) {
  const token = (event.headers?.authorization || event.headers?.Authorization || '')
    .replace(/^Bearer\s+/i, '');

  if (!token) throw httpError(401, 'Missing sign-in token.');

  let claims;

  try {
    claims = await verifier.verify(token);
  } catch {
    throw httpError(401, 'Invalid or expired sign-in token.');
  }

  const key = { userId: claims.sub };
  const email = String(claims.email || '').trim().toLowerCase();
  const isAdmin = ADMIN_EMAILS.includes(email);

  let { Item } = await ddb.send(
    new GetCommand({
      TableName: T.users,
      Key: key,
      ConsistentRead: true
    })
  );

  // Existing user
  if (Item) {
    if (Item.active === false) {
      throw httpError(403, 'This account has been deactivated. Contact an administrator.');
    }

    // Promote allowlisted accounts to ADMIN.
    if (isAdmin && Item.role !== 'ADMIN') {
      const updatedItem = {
        ...Item,
        role: 'ADMIN',
        version: (Number(Item.version) || 0) + 1,
        updatedAt: new Date().toISOString()
      };

      await ddb.send(
        new PutCommand({
          TableName: T.users,
          Item: updatedItem,
          ConditionExpression: Item.version !== undefined
            ? '#v = :oldVersion'
            : 'attribute_not_exists(#v)',
          ExpressionAttributeNames: {
            '#v': 'version'
          },
          ...(Item.version !== undefined
            ? {
                ExpressionAttributeValues: {
                  ':oldVersion': Item.version
                }
              }
            : {})
        })
      );

      Item = updatedItem;
    }

    return Item;
  }

  // First sign-in: allowlisted email ALWAYS gets ADMIN.
  let role = isAdmin ? 'ADMIN' : claims['custom:role'];

  if (!roles.includes(role)) {
    throw httpError(403, 'Your account has no valid role. Register as Donor, NGO or Volunteer.');
  }

  const area = AREAS[claims['custom:area']]
    ? claims['custom:area']
    : 'Indiranagar';

  Item = {
    userId: claims.sub,
    name: claims.name || claims.email || 'New user',
    email: claims.email,
    role,
    area,
    phone: claims['custom:phone'] || '',
    address: claims.address || `${area}, Bengaluru`,
    ...AREAS[area],
    active: true,
    ...(role === 'SHELTER' ? { verified: false } : {}),
    createdAt: new Date().toISOString(),
    version: 1
  };

  try {
    await ddb.send(
      new PutCommand({
        TableName: T.users,
        Item,
        ConditionExpression: 'attribute_not_exists(userId)'
      })
    );
  } catch (e) {
    if (e.name !== 'ConditionalCheckFailedException') throw e;

    ({ Item } = await ddb.send(
      new GetCommand({
        TableName: T.users,
        Key: key,
        ConsistentRead: true
      })
    ));
  }

  if (!Item || Item.active === false) {
    throw httpError(403, 'This account is deactivated or its profile could not be loaded. Contact an administrator.');
  }

  return Item;
}

async function commit(writes) {
  // A logical operation must be committed atomically. Splitting it into multiple
  // TransactWrite calls can leave a partially allocated inventory if a later
  // chunk fails. DynamoDB supports at most 100 actions per transaction.
  if (writes.length > 100) {
    throw httpError(422, 'This operation changes too many records to commit atomically. Narrow the allocation and try again.');
  }
  if (!writes.length) return;

  await ddb.send(new TransactWriteCommand({
    TransactItems: writes.map((w) => ({
      Put: {
        TableName: T[w.coll], Item: w.item,
        ...(w.expected === null
          ? { ConditionExpression: 'attribute_not_exists(#k)', ExpressionAttributeNames: { '#k': w.key } }
          : { ConditionExpression: 'attribute_not_exists(version) OR version = :v', ExpressionAttributeValues: { ':v': w.expected } })
      }
    }))
  }));
}

async function publishNotifications(writes) {
  if (!process.env.NOTIFICATION_TOPIC_ARN) return;
  const fresh = writes.filter((w) => w.coll === 'notifications').slice(0, 20);
  await Promise.allSettled(fresh.map((w) => sns.send(new PublishCommand({
    TopicArn: process.env.NOTIFICATION_TOPIC_ARN, Subject: w.item.title.slice(0, 90), Message: w.item.message,
    MessageAttributes: { userId: { DataType: 'String', StringValue: w.item.userId } }
  }))));
}

// Replace "s3:<key>" references with short-lived signed URLs before returning data to the browser.
async function resolvePhotos(node) {
  if (Array.isArray(node)) return Promise.all(node.map(resolvePhotos));
  if (node && typeof node === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(node)) {
      out[k] = (k === 'photoUrl' || k === 'proofPhotoUrl') && typeof v === 'string' && v.startsWith('s3:')
        ? await getSignedUrl(s3, new GetObjectCommand({ Bucket: process.env.PHOTO_BUCKET, Key: v.slice(3) }), { expiresIn: 3600 })
        : await resolvePhotos(v);
    }
    return out;
  }
  return node;
}

const EXT = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
async function presign(user, body) {
  if (!['donation', 'proof'].includes(body.kind) || !EXT[body.contentType]) throw httpError(400, 'Upload must be a JPEG, PNG or WebP image.');
  const key = `${body.kind}/${user.userId}/${randomUUID()}.${EXT[body.contentType]}`;
  const uploadUrl = await getSignedUrl(s3, new PutObjectCommand({ Bucket: process.env.PHOTO_BUCKET, Key: key, ContentType: body.contentType }), { expiresIn: 300 });
  return { uploadUrl, photoUrl: `s3:${key}` };
}

export async function handler(event) {
  const method = event.requestContext?.http?.method || event.httpMethod;
  if (method === 'OPTIONS') return json(204, {});
  try {
    const path = (event.rawPath || event.path || '').replace(/^\/api/, '');
    if (path === '/health') return json(200, { ok: true, mode: 'aws' });
    if (path === '/public/stats') return json(200, { stats: publicStats(await loadDb()) });
    const user = await authenticate(event);
    let body = {};
    if (event.body) { try { body = JSON.parse(event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString() : event.body); } catch { throw httpError(400, 'Invalid JSON body.'); } }
    if (method === 'POST' && path === '/uploads/presign') return json(200, await presign(user, body));
    const db = await loadDb();
    const before = structuredClone(db);
    const live = db.users.find((u) => u.userId === user.userId) || user;
    const out = route(db, live, method, path, body);
    if (out.mutated) {
      const writes = diffDb(before, db);
      await commit(writes);
      await publishNotifications(writes);
    }
    return json(out.status, await resolvePhotos(out.body));
  } catch (e) {
    if (e.name === 'TransactionCanceledException') return json(409, { message: 'Someone else just changed this record. Refresh and try again.' });
    if (!e.statusCode) console.error(e);
    return json(e.statusCode || 500, { message: e.statusCode ? e.message : 'Unexpected server error.' });
  }
}
