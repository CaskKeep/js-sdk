import { type Client } from '../client.js';
import { caskkeepError } from '../errors.js';
import { readArray, readBoolean, readNullableString, readNumber, readObject, readString, readStringRecord } from '../internal/json.js';
import { requestJson } from '../internal/request.js';

export type IndexedFile = {
  readonly pinId: string;
  readonly fileId: string | null;
  readonly name: string;
  readonly cid: string;
  readonly bucketId: string;
  readonly bucketName: string;
  readonly visibility: 'public' | 'private';
  readonly kind: 'file' | 'directory';
  readonly sizeBytes: number;
  readonly fileCount: number;
  readonly announce: boolean;
  readonly createdAt: string;
  readonly metadata: Readonly<Record<string, string>>;
};

export type FileQuery = {
  readonly q?: string;
  readonly cid?: string;
  readonly name?: string;
  readonly bucket?: string;
  readonly key?: string;
  readonly value?: string;
  readonly cursor?: string;
  readonly limit?: number;
};

export type FilePage = {
  readonly files: readonly IndexedFile[];
  readonly nextCursor: string | null;
};

export async function searchFiles(client: Client, query: string | FileQuery = {}): Promise<FilePage> {
  const fields: FileQuery = typeof query === 'string' ? { q: query } : query;
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(fields)) {
    if (value !== undefined && value !== '') params.set(name, String(value));
  }
  const suffix = params.size > 0 ? `?${params.toString()}` : '';
  const body = readObject(await requestJson(client, { method: 'GET', path: `/api/files/search${suffix}` }), 'File search');
  return {
    files: readArray(body, 'files').map(readIndexedFile),
    nextCursor: readNullableString(body, 'nextCursor'),
  };
}

/** Replaces the metadata on a stored pin. `pinId` comes from `searchFiles`, not the file id from `listFiles`. An empty object clears the pairs. Needs read-write access. */
export async function setFileMetadata(client: Client, pinId: string, metadata: Readonly<Record<string, string>>): Promise<Readonly<Record<string, string>>> {
  const body = readObject(
    await requestJson(client, { method: 'PUT', path: `/api/files/${encodeURIComponent(pinId)}/metadata`, body: { metadata } }),
    'Metadata',
  );
  return readStringRecord(readObject(body, 'Metadata'), 'metadata');
}

function readIndexedFile(value: unknown): IndexedFile {
  const record = readObject(value, 'File');
  const visibility = readString(record, 'visibility');
  const kind = readString(record, 'kind');
  if (visibility !== 'public' && visibility !== 'private') throw caskkeepError(502, 'invalid_response', 'File visibility was not valid.');
  if (kind !== 'file' && kind !== 'directory') throw caskkeepError(502, 'invalid_response', 'File kind was not valid.');
  return {
    pinId: readString(record, 'pinId'),
    fileId: readNullableString(record, 'fileId'),
    name: readString(record, 'name'),
    cid: readString(record, 'cid'),
    bucketId: readString(record, 'bucketId'),
    bucketName: readString(record, 'bucketName'),
    visibility,
    kind,
    sizeBytes: readNumber(record, 'sizeBytes'),
    fileCount: readNumber(record, 'fileCount'),
    announce: readBoolean(record, 'announce'),
    createdAt: readString(record, 'createdAt'),
    metadata: readStringRecord(record, 'metadata'),
  };
}
