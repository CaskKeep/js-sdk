import { type Client } from '../client.js';
import { caskkeepError } from '../errors.js';
import { readArray, readObject, readString } from '../internal/json.js';
import { requestJson } from '../internal/request.js';

export type BucketVisibility = 'public' | 'private';

export type Bucket = {
  readonly id: string;
  readonly name: string;
  readonly visibility: BucketVisibility;
  readonly createdAt: string;
};

export async function listBuckets(client: Client): Promise<readonly Bucket[]> {
  const body = readObject(await requestJson(client, { method: 'GET', path: '/api/buckets' }), 'Bucket list');
  return readArray(body, 'buckets').map(readBucket);
}

/** Creates a bucket. The key needs account scope and at least read-write access. A key for one bucket is refused. */
export async function createBucket(client: Client, name: string, visibility: BucketVisibility): Promise<Bucket> {
  const body = await requestJson(client, { method: 'POST', path: '/api/buckets', body: { name, visibility } });
  return readBucket(body);
}

/** Renames a bucket. A key for one bucket can rename only that bucket. An account key can rename any bucket. Needs read-write access. */
export async function renameBucket(client: Client, id: string, name: string): Promise<Bucket> {
  const body = await requestJson(client, { method: 'PATCH', path: `/api/buckets/${encodeURIComponent(id)}`, body: { name } });
  return readBucket(body);
}

/** Deletes an empty bucket. The key needs account scope and full access. A key for one bucket is refused. */
export async function deleteBucket(client: Client, id: string): Promise<void> {
  await requestJson(client, { method: 'DELETE', path: `/api/buckets/${encodeURIComponent(id)}` });
}

function readBucket(value: unknown): Bucket {
  const record = readObject(value, 'Bucket');
  const visibility = readString(record, 'visibility');
  if (visibility !== 'public' && visibility !== 'private') {
    throw caskkeepError(502, 'invalid_response', 'Bucket visibility was not public or private.');
  }
  return {
    id: readString(record, 'id'),
    name: readString(record, 'name'),
    visibility,
    createdAt: readString(record, 'createdAt'),
  };
}
