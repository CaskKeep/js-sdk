import { type Client } from '../client.js';
import { caskkeepError } from '../errors.js';
import { readArray, readNullableString, readNumber, readObject, readString } from '../internal/json.js';
import { requestJson } from '../internal/request.js';

export type ReuploadMode = 'replace' | 'add';

export type UploadLinkState = 'open' | 'used' | 'expired';

export type UploadLink = {
  readonly id: string;
  readonly url: string | null;
  readonly bucket: string;
  readonly key: string;
  readonly sizeBytes: number;
  readonly sizeMode: 'exact' | 'max';
  readonly maxUploads: number;
  readonly uploadCount: number;
  readonly uploadsLeft: number;
  readonly reupload: ReuploadMode;
  readonly mimeTypes: readonly string[];
  readonly embedOrigin: string | null;
  readonly state: UploadLinkState;
  readonly expiresAt: string;
  readonly createdAt: string;
  readonly lastUsedAt: string | null;
};

export type SignedUpload = UploadLink & { readonly url: string };

export type UploadLinkPage = {
  readonly links: readonly UploadLink[];
  readonly nextCursor: string | null;
  readonly liveLinks: number;
  readonly liveLimit: number;
  readonly maxUploadsLimit: number;
};

export async function signUpload(
  client: Client,
  input: {
    readonly bucket: string;
    readonly key: string;
    readonly sizeBytes: number;
    readonly sizeMode?: 'exact' | 'max';
    readonly expiresIn?: number;
    /** How many uploads the link accepts. Defaults to 1. */
    readonly maxUploads?: number;
    /** What a later upload does: replace the file at the key, or add a numbered copy. Defaults to replace. */
    readonly reupload?: ReuploadMode;
    /** Allowed content types. `image/*` allows every image. Omit it to allow every type. */
    readonly mimeTypes?: readonly string[];
    /** `https://host` allowed to frame the upload. `http://localhost` is accepted for local development. */
    readonly embedOrigin?: string;
  },
): Promise<SignedUpload> {
  const body: {
    key: string;
    bucket: string;
    sizeBytes: number;
    sizeMode?: 'exact' | 'max';
    expiresIn?: number;
    maxUploads?: number;
    reupload?: ReuploadMode;
    mimeTypes?: readonly string[];
    embedOrigin?: string;
  } = {
    key: input.key,
    bucket: input.bucket,
    sizeBytes: input.sizeBytes,
  };
  if (input.sizeMode === 'max') body.sizeMode = 'max';
  if (input.expiresIn !== undefined) body.expiresIn = input.expiresIn;
  if (input.maxUploads !== undefined) body.maxUploads = input.maxUploads;
  if (input.reupload !== undefined) body.reupload = input.reupload;
  if (input.mimeTypes !== undefined) body.mimeTypes = input.mimeTypes;
  if (input.embedOrigin !== undefined) body.embedOrigin = input.embedOrigin;
  const link = readUploadLink(await requestJson(client, { method: 'POST', path: '/api/upload-links', body }));
  if (link.url === null) throw caskkeepError(502, 'invalid_response', 'Response field url was missing.');
  return { ...link, url: link.url };
}

export async function listUploadLinks(client: Client, cursor?: string): Promise<UploadLinkPage> {
  const query = cursor === undefined ? '' : `?cursor=${encodeURIComponent(cursor)}`;
  const response = readObject(await requestJson(client, { method: 'GET', path: `/api/upload-links${query}` }), 'Upload links');
  return {
    links: readArray(response, 'links').map(readUploadLink),
    nextCursor: readNullableString(response, 'nextCursor'),
    liveLinks: readNumber(response, 'liveLinks'),
    liveLimit: readNumber(response, 'liveLimit'),
    maxUploadsLimit: readNumber(response, 'maxUploadsLimit'),
  };
}

export async function revokeUploadLink(client: Client, id: string): Promise<void> {
  await requestJson(client, { method: 'DELETE', path: `/api/upload-links/${encodeURIComponent(id)}` });
}

function readUploadLink(value: unknown): UploadLink {
  const link = readObject(value, 'Upload link');
  return {
    id: readString(link, 'id'),
    url: readNullableString(link, 'url'),
    bucket: readString(link, 'bucket'),
    key: readString(link, 'key'),
    sizeBytes: readNumber(link, 'sizeBytes'),
    sizeMode: readString(link, 'sizeMode') === 'max' ? 'max' : 'exact',
    maxUploads: readNumber(link, 'maxUploads'),
    uploadCount: readNumber(link, 'uploadCount'),
    uploadsLeft: readNumber(link, 'uploadsLeft'),
    reupload: readString(link, 'reupload') === 'add' ? 'add' : 'replace',
    mimeTypes: readArray(link, 'mimeTypes').map((item) => {
      if (typeof item !== 'string') throw caskkeepError(502, 'invalid_response', 'Response field mimeTypes was missing.');
      return item;
    }),
    embedOrigin: readNullableString(link, 'embedOrigin'),
    state: readState(readString(link, 'state')),
    expiresAt: readString(link, 'expiresAt'),
    createdAt: readString(link, 'createdAt'),
    lastUsedAt: readNullableString(link, 'lastUsedAt'),
  };
}

function readState(value: string): UploadLinkState {
  if (value === 'open' || value === 'used' || value === 'expired') return value;
  throw caskkeepError(502, 'invalid_response', 'Response field state was not a known link state.');
}
