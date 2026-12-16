import { caskkeepError } from '../errors.js';
import { readArray, readBoolean, readNullableString, readNumber, readObject, readString } from '../internal/json.js';

export type SiteDeploy = {
  readonly id: string;
  readonly shortId: string;
  readonly cid: string;
  readonly sizeBytes: number;
  readonly fileCount: number;
  readonly newBytes: number;
  readonly createdAt: string;
  readonly live: boolean;
  readonly previewUrl: string | null;
};

export type SiteHost = {
  readonly hostname: string;
  readonly kind: 'site' | 'custom';
  readonly ready: boolean;
};

export type Site = {
  readonly name: string;
  readonly bucket: string;
  readonly spaFallback: boolean;
  readonly url: string | null;
  readonly hosts: readonly SiteHost[];
  readonly live: SiteDeploy | null;
  readonly deployCount: number;
  readonly createdAt: string;
};

export type SiteDetail = Site & {
  readonly deploys: readonly SiteDeploy[];
  readonly history: { readonly deployLimit: number; readonly historyBytes: number; readonly budgetBytes: number };
};

export type DeployResult = {
  /** new: a new deploy; unchanged: same content as the live deploy; existing: same content as a kept deploy. */
  readonly result: 'new' | 'unchanged' | 'existing';
  readonly live: boolean;
  readonly deploy: SiteDeploy;
  readonly site: SiteDetail;
};

export function sitePath(name: string): string {
  return `/api/sites/${encodeURIComponent(name)}`;
}

export function readDeployResult(value: unknown): DeployResult {
  const record = readObject(value, 'Deploy result');
  const result = readString(record, 'result');
  if (result !== 'new' && result !== 'unchanged' && result !== 'existing') {
    throw caskkeepError(502, 'invalid_response', 'Deploy result was not valid.');
  }
  return {
    result,
    live: readBoolean(record, 'live'),
    deploy: readDeploy(record['deploy']),
    site: readSiteDetail(record['site']),
  };
}

function readSite(value: unknown): Site {
  const record = readObject(value, 'Site');
  const live = record['live'];
  return {
    name: readString(record, 'name'),
    bucket: readString(record, 'bucket'),
    spaFallback: readBoolean(record, 'spaFallback'),
    url: readNullableString(record, 'url'),
    hosts: readArray(record, 'hosts').map(readHost),
    live: live === null ? null : readDeploy(live),
    deployCount: readNumber(record, 'deployCount'),
    createdAt: readString(record, 'createdAt'),
  };
}

function readSiteDetail(value: unknown): SiteDetail {
  const record = readObject(value, 'Site');
  const history = readObject(record['history'], 'Site history');
  return {
    ...readSite(value),
    deploys: readArray(record, 'deploys').map(readDeploy),
    history: {
      deployLimit: readNumber(history, 'deployLimit'),
      historyBytes: readNumber(history, 'historyBytes'),
      budgetBytes: readNumber(history, 'budgetBytes'),
    },
  };
}

function readDeploy(value: unknown): SiteDeploy {
  const record = readObject(value, 'Deploy');
  return {
    id: readString(record, 'id'),
    shortId: readString(record, 'shortId'),
    cid: readString(record, 'cid'),
    sizeBytes: readNumber(record, 'sizeBytes'),
    fileCount: readNumber(record, 'fileCount'),
    newBytes: readNumber(record, 'newBytes'),
    createdAt: readString(record, 'createdAt'),
    live: readBoolean(record, 'live'),
    previewUrl: readNullableString(record, 'previewUrl'),
  };
}

function readHost(value: unknown): SiteHost {
  const record = readObject(value, 'Site host');
  const kind = readString(record, 'kind');
  if (kind !== 'site' && kind !== 'custom') throw caskkeepError(502, 'invalid_response', 'Site host kind was not valid.');
  return { hostname: readString(record, 'hostname'), kind, ready: readBoolean(record, 'ready') };
}
