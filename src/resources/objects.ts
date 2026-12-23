import { type Client } from '../client.js';
import { caskkeepError, isCaskkeepError } from '../errors.js';
import { byteCount, sliceBytes } from '../internal/bytes.js';
import { readObject, readString } from '../internal/json.js';
import { MAX_OBJECT_BYTES, SINGLE_PUT_LIMIT } from '../internal/limits.js';
import { metadataHeader } from '../internal/metadata.js';
import { partRanges } from '../internal/parts.js';
import { objectPath, withQuery } from '../internal/paths.js';
import { requestJson, requestPublic, requestStorage, requestStorageStream, storageResponseError, storageText } from '../internal/request.js';
import { xmlObjects, xmlParts, xmlUploadId } from '../internal/xml.js';
import { readDeployResult, sitePath, type DeployResult } from './sites.js';

export type Bytes = Uint8Array | Blob;

export type ListedObject = {
  readonly key: string;
  readonly cid: string;
  readonly sizeBytes: number;
};

export type ListedPart = {
  readonly partNumber: number;
  readonly etag: string;
  readonly sizeBytes: number;
};

export type ObjectRef = {
  readonly bucket: string;
  readonly key: string;
  readonly cid: string;
  readonly sizeBytes: number;
};

export type ObjectHead = {
  readonly cid: string;
  readonly sizeBytes: number;
};

export type ObjectBody = ObjectHead & {
  readonly bytes: Uint8Array;
};

export type ObjectStream = ObjectHead & {
  readonly body: ReadableStream<Uint8Array>;
};

export type PutObjectInput = {
  readonly bucket: string;
  readonly key: string;
  readonly body: Bytes;
  readonly contentType?: string;
  readonly metadata?: Readonly<Record<string, string>>;
};

export async function putFile(client: Client, input: PutObjectInput): Promise<ObjectRef> {
  const size = byteCount(input.body);
  assertSize(size);
  if (size <= SINGLE_PUT_LIMIT) return putSmallFile(client, input, size);
  return putMultipartFile(client, input, size);
}

export async function importCar(client: Client, input: PutObjectInput): Promise<ObjectRef> {
  const size = byteCount(input.body);
  assertSize(size);
  if (size < 1) throw caskkeepError(400, 'invalid_car', 'The CAR file is empty.');
  const key = carImportName(input.key);
  const bytes = await sliceBytes(input.body, 0, size);
  const response = await requestStorage(client, {
    method: 'PUT',
    path: withQuery(objectPath(input.bucket, key), { car: '' }),
    headers: {
      'content-type': 'application/vnd.ipld.car',
      'x-caskkeep-size': String(size),
      ...metadataHeader(input.metadata),
    },
    body: bytes,
  });
  return { bucket: input.bucket, key, cid: requireCid(response.headers), sizeBytes: size };
}

function carImportName(key: string): string {
  const slash = key.lastIndexOf('/');
  const directory = slash === -1 ? '' : key.slice(0, slash + 1);
  const base = slash === -1 ? key : key.slice(slash + 1);
  if (!base.toLowerCase().endsWith('.car')) return key;
  const stripped = base.slice(0, -4);
  if (stripped.length === 0 || stripped === '.' || stripped === '..') return key;
  return directory + stripped;
}

export async function headObject(client: Client, bucket: string, key: string): Promise<ObjectHead | null> {
  const response = await client.fetchImpl(client.origin + objectPath(bucket, key), {
    method: 'HEAD',
    headers: { authorization: `Bearer ${client.apiKey}` },
  });
  if (response.status === 404) return null;
  if (!response.ok) throw await storageResponseError(response);
  return { cid: requireCid(response.headers), sizeBytes: contentLength(response.headers) };
}

export async function getObject(client: Client, bucket: string, key: string): Promise<ObjectBody> {
  const response = await requestStorage(client, { method: 'GET', path: objectPath(bucket, key) });
  return { cid: requireCid(response.headers), sizeBytes: response.bytes.byteLength, bytes: response.bytes };
}

/** Streams the object body. Use this when the file should not sit in memory. */
export async function getObjectStream(client: Client, bucket: string, key: string): Promise<ObjectStream> {
  const response = await requestStorageStream(client, { method: 'GET', path: objectPath(bucket, key) });
  if (!response.body) throw caskkeepError(502, 'invalid_response', 'The storage response had no body.');
  return {
    cid: requireCid(response.headers),
    sizeBytes: contentLength(response.headers),
    body: response.body,
  };
}

export async function deleteObject(client: Client, bucket: string, key: string): Promise<void> {
  await requestStorage(client, { method: 'DELETE', path: objectPath(bucket, key) });
}

export async function listObjects(client: Client, bucket: string, prefix = '', maxKeys = 1000): Promise<readonly ListedObject[]> {
  const response = await requestStorage(client, {
    method: 'GET',
    path: withQuery(objectPath(bucket, ''), { prefix, 'max-keys': String(maxKeys) }),
  });
  return xmlObjects(storageText(response.bytes));
}

async function createUpload(
  client: Client,
  input: { readonly bucket: string; readonly key: string; readonly size: number; readonly directory: boolean; readonly contentType?: string; readonly metadata?: Readonly<Record<string, string>> },
): Promise<{ readonly uploadId: string; readonly parts: readonly ListedPart[] }> {
  const headers: Record<string, string> = { 'x-caskkeep-size': String(input.size), ...metadataHeader(input.metadata) };
  if (input.directory) headers['x-caskkeep-kind'] = 'directory';
  if (input.contentType) headers['content-type'] = input.contentType;
  const response = await requestStorage(client, {
    method: 'POST',
    path: withQuery(objectPath(input.bucket, input.key), { uploads: '' }),
    headers,
  });
  const text = storageText(response.bytes);
  return { uploadId: xmlUploadId(text), parts: xmlParts(text) };
}

async function uploadPart(
  client: Client,
  input: {
    readonly bucket: string;
    readonly key: string;
    readonly uploadId: string;
    readonly partNumber: number;
    readonly body: Uint8Array;
    readonly relativePath?: string;
  },
): Promise<string> {
  const headers: Record<string, string> = { 'content-type': 'application/octet-stream' };
  if (input.relativePath !== undefined) {
    headers['x-caskkeep-path'] = encodeURIComponent(input.relativePath);
    headers['x-caskkeep-path-encoding'] = 'uri';
  }
  const response = await requestStorage(client, {
    method: 'PUT',
    path: withQuery(objectPath(input.bucket, input.key), {
      uploadId: input.uploadId,
      partNumber: String(input.partNumber),
    }),
    headers,
    body: input.body,
  });
  return requireEtag(response.headers);
}

async function completeUpload(
  client: Client,
  input: { readonly bucket: string; readonly key: string; readonly uploadId: string; readonly parts: readonly { readonly partNumber: number; readonly etag: string }[] },
): Promise<string> {
  const response = await requestStorage(client, {
    method: 'POST',
    path: withQuery(objectPath(input.bucket, input.key), { uploadId: input.uploadId }),
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ parts: input.parts }),
  });
  return requireCid(response.headers);
}

async function abortUpload(client: Client, bucket: string, key: string, uploadId: string): Promise<void> {
  await requestStorage(client, {
    method: 'DELETE',
    path: withQuery(objectPath(bucket, key), { uploadId }),
  });
}

export async function putDirectory(
  client: Client,
  input: {
    readonly bucket: string;
    readonly key: string;
    readonly files: readonly { readonly relativePath: string; readonly body: Bytes }[];
    readonly metadata?: Readonly<Record<string, string>>;
  },
): Promise<ObjectRef> {
  let size = 0;
  for (const file of input.files) size += byteCount(file.body);
  assertSize(size);
  const expectedSizes = input.files.map((file) => byteCount(file.body));
  const cid = await finishUpload(
    client,
    {
      bucket: input.bucket,
      key: input.key,
      size,
      directory: true,
      ...(input.metadata === undefined ? {} : { metadata: input.metadata }),
    },
    expectedSizes,
    async (uploadId, stored) => {
    const parts: { partNumber: number; etag: string }[] = [];
    for (let index = 0; index < input.files.length; index += 1) {
      const file = input.files[index];
      const length = expectedSizes[index];
      if (!file || length === undefined) continue;
      const partNumber = index + 1;
      const existing = stored.get(partNumber);
      if (existing && existing.sizeBytes === length) {
        parts.push({ partNumber, etag: existing.etag });
        continue;
      }
      const body = await sliceBytes(file.body, 0, length);
      const etag = await uploadPart(client, {
        bucket: input.bucket,
        key: input.key,
        uploadId,
        partNumber,
        body,
        relativePath: file.relativePath,
      });
      parts.push({ partNumber, etag });
    }
    return parts;
  });
  return { bucket: input.bucket, key: input.key, cid, sizeBytes: size };
}

const DEPLOY_CONCURRENCY = 4;
const MAX_DEPLOY_FILES = 10_000;

/** Uploads a folder as a new deploy of a site. Unchanged files are stored once, so a redeploy only adds what changed. */
export async function deploySite(
  client: Client,
  input: { readonly site: string; readonly files: readonly { readonly relativePath: string; readonly body: Bytes }[]; readonly live?: boolean },
): Promise<DeployResult> {
  if (input.files.length === 0) throw caskkeepError(400, 'invalid_part', 'The folder has no files to deploy.');
  if (input.files.length > MAX_DEPLOY_FILES) throw caskkeepError(413, 'too_many_files', `A deploy holds at most ${MAX_DEPLOY_FILES} files.`);
  let size = 0;
  for (const file of input.files) size += byteCount(file.body);
  assertSize(size);
  const path = sitePath(input.site);
  const opened = readObject(await requestJson(client, { method: 'POST', path: `${path}/deploys`, body: { sizeBytes: size } }), 'Deploy');
  const deployPath = `${path}/deploys/${encodeURIComponent(readString(opened, 'deployId'))}`;
  const parts: { partNumber: number; etag: string }[] = new Array(input.files.length);
  let next = 0;
  const worker = async (): Promise<void> => {
    while (next < input.files.length) {
      const index = next;
      next += 1;
      const file = input.files[index];
      if (!file) continue;
      const response = await requestStorage(client, {
        method: 'PUT',
        path: withQuery(`${deployPath}/files`, { partNumber: String(index + 1) }),
        headers: {
          'content-type': 'application/octet-stream',
          'x-caskkeep-path': encodeURIComponent(file.relativePath),
          'x-caskkeep-path-encoding': 'uri',
        },
        body: await sliceBytes(file.body, 0, byteCount(file.body)),
      });
      parts[index] = { partNumber: index + 1, etag: readString(readObject(JSON.parse(storageText(response.bytes)) as unknown, 'Deploy file'), 'etag') };
    }
  };
  await Promise.all(Array.from({ length: Math.min(DEPLOY_CONCURRENCY, input.files.length) }, worker));
  return readDeployResult(
    await requestJson(client, { method: 'POST', path: `${deployPath}/complete`, body: { parts, live: input.live ?? true } }),
  );
}

export async function putSignedUrl(url: string, body: Uint8Array, contentType = 'application/octet-stream', fetchImpl: typeof fetch = globalThis.fetch): Promise<string> {
  const headers = await requestPublic(url, body, contentType, fetchImpl);
  return requireCid(headers);
}

async function putSmallFile(client: Client, input: PutObjectInput, size: number): Promise<ObjectRef> {
  const body = await sliceBytes(input.body, 0, size);
  const response = await requestStorage(client, {
    method: 'PUT',
    path: objectPath(input.bucket, input.key),
    headers: {
      'content-type': input.contentType ?? 'application/octet-stream',
      'x-caskkeep-size': String(size),
      ...metadataHeader(input.metadata),
    },
    body,
  });
  return { bucket: input.bucket, key: input.key, cid: requireCid(response.headers), sizeBytes: size };
}

async function putMultipartFile(client: Client, input: PutObjectInput, size: number): Promise<ObjectRef> {
  const ranges = partRanges(size);
  const cid = await finishUpload(
    client,
    {
      bucket: input.bucket,
      key: input.key,
      size,
      directory: false,
      ...(input.contentType === undefined ? {} : { contentType: input.contentType }),
      ...(input.metadata === undefined ? {} : { metadata: input.metadata }),
    },
    ranges.map((range) => range.end - range.start),
    async (uploadId, stored) => {
      const parts: { partNumber: number; etag: string }[] = [];
      for (const range of ranges) {
        const length = range.end - range.start;
        const existing = stored.get(range.partNumber);
        if (existing && existing.sizeBytes === length) {
          parts.push({ partNumber: range.partNumber, etag: existing.etag });
          continue;
        }
        const body = await sliceBytes(input.body, range.start, range.end);
        const etag = await uploadPart(client, {
          bucket: input.bucket,
          key: input.key,
          uploadId,
          partNumber: range.partNumber,
          body,
        });
        parts.push({ partNumber: range.partNumber, etag });
      }
      return parts;
    },
  );
  return { bucket: input.bucket, key: input.key, cid, sizeBytes: size };
}

async function finishUpload(
  client: Client,
  opened: {
    readonly bucket: string;
    readonly key: string;
    readonly size: number;
    readonly directory: boolean;
    readonly contentType?: string;
    readonly metadata?: Readonly<Record<string, string>>;
  },
  expectedSizes: readonly number[],
  sendMissing: (uploadId: string, stored: ReadonlyMap<number, ListedPart>) => Promise<readonly { readonly partNumber: number; readonly etag: string }[]>,
): Promise<string> {
  let created = await createUpload(client, opened);
  let stored = partsByNumber(created.parts);
  if (sizesDiffer(stored, expectedSizes)) {
    await abortUpload(client, opened.bucket, opened.key, created.uploadId);
    created = await createUpload(client, opened);
    stored = new Map();
  }
  try {
    const parts = await sendMissing(created.uploadId, stored);
    return await sealUpload(client, opened.bucket, opened.key, created.uploadId, parts);
  } catch (error) {
    if (!(isCaskkeepError(error) && error.code === 'sealing')) await abortQuietly(client, opened.bucket, opened.key, created.uploadId);
    throw error;
  }
}

const SEAL_WAIT_MS = 60 * 60 * 1000;
const SEAL_POLL_MS = 2_000;

/** Complete keeps the connection open while CIDs are computed. A dropped connection does not mean the seal stopped. */
async function sealUpload(
  client: Client,
  bucket: string,
  key: string,
  uploadId: string,
  parts: readonly { readonly partNumber: number; readonly etag: string }[],
): Promise<string> {
  try {
    return await completeUpload(client, { bucket, key, uploadId, parts });
  } catch (error) {
    if (!shouldKeepWaiting(error)) throw error;
  }
  const deadline = Date.now() + SEAL_WAIT_MS;
  while (Date.now() < deadline) {
    const stored = await headObject(client, bucket, key).catch(() => null);
    if (stored) return stored.cid;
    await delay(Math.min(SEAL_POLL_MS, deadline - Date.now()));
  }
  throw caskkeepError(504, 'sealing', 'The upload is still being sealed. It stays in the bucket, and uploading the same folder again continues it.');
}

function shouldKeepWaiting(error: unknown): boolean {
  if (isCaskkeepError(error)) {
    return error.code === 'upload_busy' || error.code === 'sealing' || error.status === 408 || error.status === 502 || error.status === 504;
  }
  return error instanceof TypeError;
}

function delay(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => {
    setTimeout(resolve, ms);
  });
}

function partsByNumber(parts: readonly ListedPart[]): Map<number, ListedPart> {
  return new Map(parts.map((part) => [part.partNumber, part]));
}

function sizesDiffer(stored: ReadonlyMap<number, ListedPart>, expectedSizes: readonly number[]): boolean {
  for (const [partNumber, part] of stored) {
    if (expectedSizes[partNumber - 1] !== part.sizeBytes) return true;
  }
  return false;
}

async function abortQuietly(client: Client, bucket: string, key: string, uploadId: string): Promise<void> {
  try {
    await abortUpload(client, bucket, key, uploadId);
  } catch {
    // The caller receives the upload error. A failed abort must not replace it.
  }
}

function assertSize(size: number): void {
  if (!Number.isSafeInteger(size) || size < 0 || size > MAX_OBJECT_BYTES) {
    throw caskkeepError(400, 'object_too_large', 'Uploads are limited to 24 GiB.');
  }
}

function requireCid(headers: Headers): string {
  const cid = headers.get('x-ipfs-cid');
  if (!cid) throw caskkeepError(502, 'missing_cid', 'The storage response did not include a CID.');
  return cid;
}

function requireEtag(headers: Headers): string {
  const etag = headers.get('etag')?.replaceAll('"', '').trim();
  if (!etag) throw caskkeepError(502, 'missing_etag', 'The storage response did not confirm the part.');
  return etag;
}

function contentLength(headers: Headers): number {
  const length = Number(headers.get('content-length'));
  return Number.isSafeInteger(length) ? length : 0;
}
