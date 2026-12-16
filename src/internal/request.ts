import { type Client } from '../client.js';
import { caskkeepError, type CaskkeepError } from '../errors.js';
import { xmlError } from './xml.js';

export type JsonRequest = {
  readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly path: string;
  readonly body?: unknown;
};

export async function requestJson(client: Client, request: JsonRequest): Promise<unknown> {
  const headers = new Headers({ accept: 'application/json', authorization: `Bearer ${client.apiKey}` });
  let body: string | undefined;
  if (request.body !== undefined) {
    headers.set('content-type', 'application/json');
    body = JSON.stringify(request.body);
  }
  const response = await client.fetchImpl(client.origin + request.path, requestInit(request.method, headers, body));
  return readJsonBody(response);
}

export type StorageRequest = {
  readonly method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'HEAD';
  readonly path: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: Uint8Array | Blob | string;
  readonly apiKey?: string;
};

export type StorageResponse = {
  readonly status: number;
  readonly headers: Headers;
  readonly text: string;
  readonly bytes: Uint8Array;
};

export async function requestStorage(client: Client, request: StorageRequest): Promise<StorageResponse> {
  const headers = new Headers(request.headers);
  const token = request.apiKey ?? client.apiKey;
  if (token.length > 0) headers.set('authorization', `Bearer ${token}`);
  if (!headers.has('accept')) headers.set('accept', '*/*');
  const response = await client.fetchImpl(client.origin + request.path, requestInit(request.method, headers, request.body));
  const bytes = new Uint8Array(await response.arrayBuffer());
  const text = new TextDecoder().decode(bytes);
  if (!response.ok) throw storageFailure(response.status, text);
  return { status: response.status, headers: response.headers, text, bytes };
}

export async function requestPublic(url: string, body: Uint8Array, contentType: string, fetchImpl: typeof fetch): Promise<Headers> {
  const response = await fetchImpl(url, {
    method: 'PUT',
    headers: { 'content-type': contentType, 'x-caskkeep-size': String(body.byteLength) },
    body,
  });
  const text = await response.text();
  if (!response.ok) throw storageFailure(response.status, text);
  return response.headers;
}

async function readJsonBody(response: Response): Promise<unknown> {
  if (response.status === 204) return null;
  const text = await response.text();
  const parsed = text.length === 0 ? null : parseJson(text);
  if (response.ok) return parsed;
  throw jsonFailure(response.status, parsed, text);
}

function requestInit(method: string, headers: Headers, body: Uint8Array | Blob | string | undefined): RequestInit {
  if (body === undefined) return { method, headers };
  return { method, headers, body };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return null;
  }
}

function jsonFailure(status: number, parsed: unknown, text: string): CaskkeepError {
  if (isErrorBody(parsed)) return caskkeepError(status, parsed.error.code, parsed.error.message);
  const xml = xmlError(text);
  if (xml) return caskkeepError(status, xml.code, xml.message);
  return caskkeepError(status, 'request_failed', text.trim().slice(0, 300) || 'Request failed.');
}

function storageFailure(status: number, text: string): CaskkeepError {
  const xml = xmlError(text);
  if (xml) return caskkeepError(status, xml.code, xml.message);
  return jsonFailure(status, parseJson(text), text);
}

function isErrorBody(value: unknown): value is { error: { code: string; message: string } } {
  if (typeof value !== 'object' || value === null || !('error' in value)) return false;
  const error = value.error;
  if (typeof error !== 'object' || error === null) return false;
  return 'code' in error && typeof error.code === 'string' && 'message' in error && typeof error.message === 'string';
}
