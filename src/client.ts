import { Agent, fetch as undiciFetch } from 'undici';

import { caskkeepError } from './errors.js';
import { DEFAULT_ORIGIN } from './internal/limits.js';

const HOUR_MS = 60 * 60 * 1000;

/** Node's default fetch stops waiting for response headers after 5 minutes. Sealing a large folder takes longer than that. */
const agent = new Agent({
  connectTimeout: 30_000,
  headersTimeout: HOUR_MS,
  bodyTimeout: HOUR_MS,
});

function defaultFetch(input: Parameters<typeof fetch>[0], init?: Parameters<typeof fetch>[1]): Promise<Response> {
  const request = { ...(init ?? {}), dispatcher: agent };
  return undiciFetch(
    input as Parameters<typeof undiciFetch>[0],
    request as Parameters<typeof undiciFetch>[1],
  ) as unknown as Promise<Response>;
}

export type Client = {
  readonly origin: string;
  readonly apiKey: string;
  readonly fetchImpl: typeof fetch;
};

export type ClientOptions = {
  readonly apiKey: string;
  readonly origin?: string;
  readonly fetchImpl?: typeof fetch;
};

export function createClient(options: ClientOptions): Client {
  const apiKey = options.apiKey.trim();
  if (!apiKey.startsWith('ck_live_') || apiKey.length < 24) {
    throw caskkeepError(0, 'invalid_api_key', 'Pass the API key from the Developers page. It starts with ck_live_.');
  }
  const origin = (options.origin ?? DEFAULT_ORIGIN).replace(/\/+$/, '');
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    throw caskkeepError(0, 'invalid_origin', 'The API origin must be an http or https URL.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw caskkeepError(0, 'invalid_origin', 'The API origin must be an http or https URL.');
  }
  return { origin, apiKey, fetchImpl: options.fetchImpl ?? defaultFetch };
}
