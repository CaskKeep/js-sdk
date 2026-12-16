import { type Client } from '../client.js';
import { caskkeepError } from '../errors.js';
import { readArray, readNullableString, readNumber, readObject, readString } from '../internal/json.js';
import { requestJson } from '../internal/request.js';

export type IpnsName = {
  readonly id: string;
  readonly name: string;
  readonly peerId: string;
  readonly ipnsName: string;
  readonly cid: string | null;
  readonly sequence: number;
  readonly createdAt: string;
  readonly updatedAt: string;
};

export type IpnsList = {
  readonly limit: number;
  readonly names: readonly IpnsName[];
};

export async function listIpns(client: Client): Promise<IpnsList> {
  const body = readObject(await requestJson(client, { method: 'GET', path: '/api/ipns' }), 'IPNS list');
  return { limit: readNumber(body, 'limit'), names: readArray(body, 'keys').map(readName) };
}

export async function createIpns(client: Client, name: string): Promise<IpnsName> {
  return readName(await requestJson(client, { method: 'POST', path: '/api/ipns', body: { name } }));
}

export async function pointIpns(client: Client, id: string, cid: string): Promise<IpnsName> {
  return readName(await requestJson(client, { method: 'PUT', path: `/api/ipns/${encodeURIComponent(id)}`, body: { cid } }));
}

export async function deleteIpns(client: Client, id: string): Promise<void> {
  await requestJson(client, { method: 'DELETE', path: `/api/ipns/${encodeURIComponent(id)}` });
}

function readName(value: unknown): IpnsName {
  const record = readObject(value, 'IPNS name');
  const sequence = readNumber(record, 'sequence');
  if (!Number.isSafeInteger(sequence) || sequence < 0) {
    throw caskkeepError(502, 'invalid_response', 'IPNS sequence was not valid.');
  }
  return {
    id: readString(record, 'id'),
    name: readString(record, 'name'),
    peerId: readString(record, 'peerId'),
    ipnsName: readString(record, 'ipnsName'),
    cid: readNullableString(record, 'cid'),
    sequence,
    createdAt: readString(record, 'createdAt'),
    updatedAt: readString(record, 'updatedAt'),
  };
}
