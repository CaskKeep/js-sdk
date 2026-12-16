import { type Client } from '../client.js';
import { caskkeepError } from '../errors.js';
import { readNullableString, readObject, readString } from '../internal/json.js';
import { requestJson } from '../internal/request.js';

export type ApiKeyAccess = 'read' | 'read_write' | 'full';

export type ApiKeyScope = 'bucket' | 'account';

export type CallerAccess = {
  readonly access: ApiKeyAccess;
  readonly scope: ApiKeyScope;
  readonly bucketId: string | null;
  readonly bucketName: string | null;
};

/** Access, scope, and the bucket a key is limited to. An account key has null bucket fields. */
export async function readCaller(client: Client): Promise<CallerAccess> {
  const body = readObject(await requestJson(client, { method: 'GET', path: '/api/access' }), 'Access');
  const access = readString(body, 'access');
  const scope = readString(body, 'scope');
  if (access !== 'read' && access !== 'read_write' && access !== 'full') {
    throw caskkeepError(502, 'invalid_response', 'Access was not a known level.');
  }
  if (scope !== 'bucket' && scope !== 'account') throw caskkeepError(502, 'invalid_response', 'Access scope was not valid.');
  return {
    access,
    scope,
    bucketId: readNullableString(body, 'bucketId'),
    bucketName: readNullableString(body, 'bucketName'),
  };
}

/** The access level of the key in use. */
export async function readAccess(client: Client): Promise<ApiKeyAccess> {
  return (await readCaller(client)).access;
}
