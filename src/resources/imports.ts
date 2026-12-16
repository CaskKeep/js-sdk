import { type Client } from '../client.js';
import { caskkeepError } from '../errors.js';
import { readArray, readNullableString, readNumber, readObject, readString } from '../internal/json.js';
import { requestJson } from '../internal/request.js';

export type ImportStatus = 'queued' | 'stored' | 'duplicate' | 'rejected';

export type ImportResult = {
  readonly cid: string;
  readonly objectKey: string;
  readonly status: ImportStatus;
  readonly id: string | null;
  readonly error: string | null;
};

export type ImportJob = {
  readonly id: string;
  readonly cid: string;
  readonly objectKey: string;
  readonly visibility: 'public' | 'private';
  readonly state: 'queued' | 'fetching' | 'sealing' | 'stored' | 'failed' | 'cancelled';
  readonly errorCode: string | null;
  readonly error: string | null;
  readonly bytesReceived: number;
  readonly blockCount: number;
  readonly fileCount: number;
  readonly attempt: number;
  readonly createdAt: string;
};

export async function pinCids(
  client: Client,
  input: { readonly bucket: string; readonly items: readonly { readonly cid: string; readonly objectKey?: string; readonly metadata?: Readonly<Record<string, string>> }[] },
): Promise<readonly ImportResult[]> {
  const body = readObject(await requestJson(client, { method: 'POST', path: '/api/cid-imports', body: input }), 'Pin result');
  return readArray(body, 'results').map(readResult);
}

export async function listPins(client: Client): Promise<readonly ImportJob[]> {
  const body = readObject(await requestJson(client, { method: 'GET', path: '/api/cid-imports' }), 'Pin list');
  return readArray(body, 'imports').map(readJob);
}

export async function cancelPin(client: Client, id: string): Promise<void> {
  await requestJson(client, { method: 'DELETE', path: `/api/cid-imports/${encodeURIComponent(id)}` });
}

export async function retryPin(client: Client, id: string): Promise<ImportJob> {
  return readJob(await requestJson(client, { method: 'POST', path: `/api/cid-imports/${encodeURIComponent(id)}/retry` }));
}

function readResult(value: unknown): ImportResult {
  const record = readObject(value, 'Pin result');
  const status = readString(record, 'status');
  if (status !== 'queued' && status !== 'stored' && status !== 'duplicate' && status !== 'rejected') {
    throw caskkeepError(502, 'invalid_response', 'Pin status was not valid.');
  }
  return {
    cid: readString(record, 'cid'),
    objectKey: readString(record, 'objectKey'),
    status,
    id: readNullableString(record, 'id'),
    error: readNullableString(record, 'error'),
  };
}

function readJob(value: unknown): ImportJob {
  const record = readObject(value, 'Pin');
  const visibility = readString(record, 'visibility');
  if (visibility !== 'public' && visibility !== 'private') throw caskkeepError(502, 'invalid_response', 'Pin visibility was not valid.');
  return {
    id: readString(record, 'id'),
    cid: readString(record, 'cid'),
    objectKey: readString(record, 'objectKey'),
    visibility,
    state: readState(readString(record, 'state')),
    errorCode: readNullableString(record, 'errorCode'),
    error: readNullableString(record, 'error'),
    bytesReceived: readNumber(record, 'bytesReceived'),
    blockCount: readNumber(record, 'blockCount'),
    fileCount: readNumber(record, 'fileCount'),
    attempt: readNumber(record, 'attempt'),
    createdAt: readString(record, 'createdAt'),
  };
}

function readState(value: string): ImportJob['state'] {
  if (value === 'queued' || value === 'fetching' || value === 'sealing' || value === 'stored' || value === 'failed' || value === 'cancelled') {
    return value;
  }
  throw caskkeepError(502, 'invalid_response', 'Pin state was not valid.');
}
