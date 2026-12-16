import { type Client } from '../client.js';
import { caskkeepError } from '../errors.js';
import { readArray, readBoolean, readNullableString, readNumber, readObject, readString, readStringRecord } from '../internal/json.js';
import { requestJson } from '../internal/request.js';

export type StoredFile = {
  readonly id: string;
  readonly name: string;
  readonly visibility: 'public' | 'private';
  readonly bucketId: string;
  readonly bucketName: string;
  readonly kind: 'file' | 'directory';
  readonly status: 'stored' | 'uploading' | 'completing' | 'incomplete';
  readonly sizeBytes: number;
  readonly bytesReceived: number;
  readonly fileCount: number;
  readonly cid: string | null;
  readonly mimeType: string;
  readonly announce: boolean | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly metadata: Readonly<Record<string, string>>;
};

export type FileList = {
  readonly storageEnabled: boolean;
  readonly files: readonly StoredFile[];
};

export async function listFiles(client: Client): Promise<FileList> {
  const body = readObject(await requestJson(client, { method: 'GET', path: '/api/files' }), 'File list');
  return {
    storageEnabled: readBoolean(body, 'storageEnabled'),
    files: readArray(body, 'files').map(readFile),
  };
}

export async function deleteFile(client: Client, id: string): Promise<void> {
  await requestJson(client, { method: 'DELETE', path: `/api/files/${encodeURIComponent(id)}` });
}

export type MovedFile = {
  readonly bucketId: string;
  readonly bucketName: string;
  readonly visibility: 'public' | 'private';
  readonly announce: boolean;
};

export type RenamedFile = {
  readonly name: string;
  readonly mimeType: string;
};

/** Moves a stored file into another bucket. The file id is the id from `listFiles`, not the pin id. Needs read-write access. A key for one bucket can move only into that same bucket. */
export async function moveFile(client: Client, id: string, bucket: string): Promise<MovedFile> {
  const body = readObject(
    await requestJson(client, { method: 'POST', path: `/api/files/${encodeURIComponent(id)}/move`, body: { bucket } }),
    'Moved file',
  );
  const visibility = readString(body, 'visibility');
  if (visibility !== 'public' && visibility !== 'private') throw caskkeepError(502, 'invalid_response', 'File visibility was not valid.');
  return {
    bucketId: readString(body, 'bucketId'),
    bucketName: readString(body, 'bucketName'),
    visibility,
    announce: readBoolean(body, 'announce'),
  };
}

/** Renames a stored file. `name` is the new object key. The file id is the id from `listFiles`. Needs read-write access. */
export async function renameFile(client: Client, id: string, name: string): Promise<RenamedFile> {
  const body = readObject(
    await requestJson(client, { method: 'POST', path: `/api/files/${encodeURIComponent(id)}/rename`, body: { name } }),
    'Renamed file',
  );
  return { name: readString(body, 'name'), mimeType: readString(body, 'mimeType') };
}

function readFile(value: unknown): StoredFile {
  const record = readObject(value, 'File');
  const visibility = readString(record, 'visibility');
  const kind = readString(record, 'kind');
  const status = readString(record, 'status');
  if (visibility !== 'public' && visibility !== 'private') throw caskkeepError(502, 'invalid_response', 'File visibility was not valid.');
  if (kind !== 'file' && kind !== 'directory') throw caskkeepError(502, 'invalid_response', 'File kind was not valid.');
  if (status !== 'stored' && status !== 'uploading' && status !== 'completing' && status !== 'incomplete') {
    throw caskkeepError(502, 'invalid_response', 'File status was not valid.');
  }
  return {
    id: readString(record, 'id'),
    name: readString(record, 'name'),
    visibility,
    bucketId: readString(record, 'bucketId'),
    bucketName: readString(record, 'bucketName'),
    kind,
    status,
    sizeBytes: readNumber(record, 'sizeBytes'),
    bytesReceived: readNumber(record, 'bytesReceived'),
    fileCount: readNumber(record, 'fileCount'),
    cid: readNullableString(record, 'cid'),
    mimeType: readString(record, 'mimeType'),
    announce: readNullableBoolean(record, 'announce'),
    createdAt: readString(record, 'createdAt'),
    updatedAt: readString(record, 'updatedAt'),
    metadata: readStringRecord(record, 'metadata'),
  };
}

function readNullableBoolean(record: Record<string, unknown>, key: string): boolean | null {
  const value = record[key];
  if (value === null) return null;
  return readBoolean(record, key);
}
