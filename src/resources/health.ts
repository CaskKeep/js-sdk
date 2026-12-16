import { caskkeepError } from '../errors.js';
import { readObject, readString } from '../internal/json.js';
import { DEFAULT_ORIGIN } from '../internal/limits.js';

export type Health = {
  readonly status: 'ok';
  readonly cache: 'ok' | 'disabled';
};

export async function health(origin = DEFAULT_ORIGIN, fetchImpl: typeof fetch = globalThis.fetch): Promise<Health> {
  const response = await fetchImpl(`${origin.replace(/\/+$/, '')}/api/health`);
  const text = await response.text();
  if (!response.ok) throw caskkeepError(response.status, 'unhealthy', text.trim().slice(0, 300) || 'Health check failed.');
  let parsed: unknown = null;
  try {
    parsed = JSON.parse(text) as unknown;
  } catch {
    throw caskkeepError(502, 'invalid_response', 'Health check did not return JSON.');
  }
  const body = readObject(parsed, 'Health');
  const status = readString(body, 'status');
  const cache = readString(body, 'cache');
  if (status !== 'ok') throw caskkeepError(502, 'invalid_response', 'Health status was not ok.');
  if (cache !== 'ok' && cache !== 'disabled') throw caskkeepError(502, 'invalid_response', 'Health cache was not valid.');
  return { status, cache };
}
