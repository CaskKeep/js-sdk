import { type Client } from '../client.js';
import { caskkeepError } from '../errors.js';
import { readArray, readBoolean, readNullableString, readNumber, readObject, readString } from '../internal/json.js';
import { requestJson } from '../internal/request.js';

export type GatewayDomain = {
  readonly hostname: string;
  readonly kind: 'dedicated' | 'custom';
  readonly status: 'pending' | 'active';
  readonly dnsVerified: boolean;
  readonly tlsReady: boolean;
  readonly servesBucket: string | null;
  readonly servesSite: string | null;
};

export type GatewaySettings = {
  readonly hostname: string | null;
  readonly slug: string | null;
  readonly planCode: string;
  readonly limits: {
    readonly requestsPerSecond: number;
    readonly bandwidthBytes: string;
    readonly imageOpsPerDay: number;
    readonly signTtlSeconds: number;
  };
  readonly ipAllowlist: readonly string[];
  readonly domainAllowlist: readonly string[];
  readonly corsOrigins: readonly string[];
  readonly rootCid: string | null;
  readonly spaFallback: boolean;
  readonly customDomainLimit: number;
  readonly domains: readonly GatewayDomain[];
};

export type GatewaySettingsUpdate = {
  readonly ipAllowlist?: readonly string[];
  readonly domainAllowlist?: readonly string[];
  readonly corsOrigins?: readonly string[];
  readonly rootCid?: string | null;
  readonly spaFallback?: boolean;
};

export type SignedGatewayLink = {
  readonly url: string;
  readonly expiresAt: string;
};

/** Reads the account gateway hostname, slug, and settings. A read-only key can call this. */
export async function readGateway(client: Client): Promise<GatewaySettings> {
  return readSettings(await requestJson(client, { method: 'GET', path: '/api/gateway' }));
}

/** Replaces the gateway fields you send. Needs an account key or a session, and read-write access. */
export async function saveGateway(client: Client, update: GatewaySettingsUpdate): Promise<GatewaySettings> {
  return readSettings(await requestJson(client, { method: 'PUT', path: '/api/gateway', body: update }));
}

/** Serves one public bucket by object key on that hostname. Pass null to turn readable URLs off. */
export async function setReadableUrls(client: Client, hostname: string, bucket: string | null): Promise<GatewaySettings> {
  return readSettings(
    await requestJson(client, {
      method: 'PUT',
      path: `/api/gateway/domains/${encodeURIComponent(hostname)}/bucket`,
      body: { bucket },
    }),
  );
}

/** Signs a private gateway read. The CID must already be stored on the account. */
export async function signGatewayLink(
  client: Client,
  input: { cid: string; path?: string; expiresIn?: number },
): Promise<SignedGatewayLink> {
  const body = readObject(
    await requestJson(client, {
      method: 'POST',
      path: '/api/gateway/sign',
      body: {
        cid: input.cid,
        ...(input.path === undefined ? {} : { path: input.path }),
        ...(input.expiresIn === undefined ? {} : { expiresIn: input.expiresIn }),
      },
    }),
    'Signed gateway link',
  );
  return { url: readString(body, 'url'), expiresAt: readString(body, 'expiresAt') };
}

/** Turns announce on or off for a public file. The id comes from listFiles. */
export async function setAnnounce(client: Client, fileId: string, announce: boolean): Promise<void> {
  await requestJson(client, {
    method: 'PUT',
    path: `/api/gateway/files/${encodeURIComponent(fileId)}/announce`,
    body: { announce },
  });
}

function readSettings(value: unknown): GatewaySettings {
  const body = readObject(value, 'Gateway settings');
  const limits = readObject(body['limits'], 'Gateway limits');
  return {
    hostname: readNullableString(body, 'hostname'),
    slug: readNullableString(body, 'slug'),
    planCode: readString(body, 'planCode'),
    limits: {
      requestsPerSecond: readNumber(limits, 'requestsPerSecond'),
      bandwidthBytes: readString(limits, 'bandwidthBytes'),
      imageOpsPerDay: readNumber(limits, 'imageOpsPerDay'),
      signTtlSeconds: readNumber(limits, 'signTtlSeconds'),
    },
    ipAllowlist: readStringList(body, 'ipAllowlist'),
    domainAllowlist: readStringList(body, 'domainAllowlist'),
    corsOrigins: readStringList(body, 'corsOrigins'),
    rootCid: readNullableString(body, 'rootCid'),
    spaFallback: readBoolean(body, 'spaFallback'),
    customDomainLimit: readNumber(body, 'customDomainLimit'),
    domains: readArray(body, 'domains').map(readDomain),
  };
}

function readDomain(value: unknown): GatewayDomain {
  const body = readObject(value, 'Gateway domain');
  const kind = readString(body, 'kind');
  const status = readString(body, 'status');
  if (kind !== 'dedicated' && kind !== 'custom') throw caskkeepError(502, 'invalid_response', 'Gateway domain kind was missing.');
  if (status !== 'pending' && status !== 'active') throw caskkeepError(502, 'invalid_response', 'Gateway domain status was missing.');
  return {
    hostname: readString(body, 'hostname'),
    kind,
    status,
    dnsVerified: readBoolean(body, 'dnsVerified'),
    tlsReady: readBoolean(body, 'tlsReady'),
    servesBucket: readNullableString(body, 'servesBucket'),
    servesSite: readNullableString(body, 'servesSite'),
  };
}

function readStringList(record: Record<string, unknown>, key: string): readonly string[] {
  return readArray(record, key).map((entry) => {
    if (typeof entry !== 'string') throw caskkeepError(502, 'invalid_response', `Response field ${key} was missing.`);
    return entry;
  });
}
