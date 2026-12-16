import { type Client } from '../client.js';
import { caskkeepError } from '../errors.js';
import { readArray, readNumber, readObject, readString } from '../internal/json.js';
import { requestJson } from '../internal/request.js';

export type StorageBucketUsage = {
  readonly id: string;
  readonly name: string;
  readonly visibility: 'public' | 'private';
  readonly bytes: number;
  readonly files: number;
  readonly uploads: number;
};

export type StorageDay = {
  readonly day: string;
  readonly uploads: number;
  readonly bytes: number;
};

export type StorageUsage = {
  readonly from: string;
  readonly to: string;
  readonly planCode: string;
  readonly storedBytes: number;
  readonly storedFiles: number;
  /** Decimal digit string. It can be larger than a safe integer. */
  readonly byteLimit: string;
  readonly fileLimit: number;
  /** Decimal digit string. It can be larger than a safe integer. */
  readonly bandwidthLimit: string;
  readonly bandwidthMonthBytes: number;
  readonly buckets: readonly StorageBucketUsage[];
  readonly days: readonly StorageDay[];
};

/** Account storage totals. A key for one bucket still sees the whole account. `from` and `to` are `YYYY-MM-DD`. */
export async function readStorage(client: Client, range: { readonly from?: string; readonly to?: string } = {}): Promise<StorageUsage> {
  const params = new URLSearchParams();
  if (range.from !== undefined && range.from !== '') params.set('from', range.from);
  if (range.to !== undefined && range.to !== '') params.set('to', range.to);
  const suffix = params.size > 0 ? `?${params.toString()}` : '';
  return readUsage(await requestJson(client, { method: 'GET', path: `/api/analytics/storage${suffix}` }));
}

function readUsage(value: unknown): StorageUsage {
  const record = readObject(value, 'Storage usage');
  return {
    from: readString(record, 'from'),
    to: readString(record, 'to'),
    planCode: readString(record, 'planCode'),
    storedBytes: readNumber(record, 'storedBytes'),
    storedFiles: readNumber(record, 'storedFiles'),
    byteLimit: readDigits(record, 'byteLimit'),
    fileLimit: readNumber(record, 'fileLimit'),
    bandwidthLimit: readDigits(record, 'bandwidthLimit'),
    bandwidthMonthBytes: readNumber(record, 'bandwidthMonthBytes'),
    buckets: readArray(record, 'buckets').map(readBucket),
    days: readArray(record, 'days').map(readDay),
  };
}

function readBucket(value: unknown): StorageBucketUsage {
  const record = readObject(value, 'Bucket usage');
  const visibility = readString(record, 'visibility');
  if (visibility !== 'public' && visibility !== 'private') throw caskkeepError(502, 'invalid_response', 'Bucket visibility was not valid.');
  return {
    id: readString(record, 'id'),
    name: readString(record, 'name'),
    visibility,
    bytes: readNumber(record, 'bytes'),
    files: readNumber(record, 'files'),
    uploads: readNumber(record, 'uploads'),
  };
}

function readDay(value: unknown): StorageDay {
  const record = readObject(value, 'Storage day');
  return { day: readString(record, 'day'), uploads: readNumber(record, 'uploads'), bytes: readNumber(record, 'bytes') };
}

function readDigits(record: Record<string, unknown>, key: string): string {
  const value = readString(record, key);
  if (!/^\d+$/.test(value)) throw caskkeepError(502, 'invalid_response', `Response field ${key} was missing.`);
  return value;
}
