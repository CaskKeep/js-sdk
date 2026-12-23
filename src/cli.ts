#!/usr/bin/env node

import { createWriteStream, openAsBlob } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

import { createClient, type Client } from './client.js';
import { isCaskkeepError } from './errors.js';
import { DEFAULT_ORIGIN } from './internal/limits.js';
import { readCaller } from './resources/access.js';
import { readStorage } from './resources/analytics.js';
import { createBucket, deleteBucket, listBuckets, renameBucket } from './resources/buckets.js';
import { deleteFile, listFiles, moveFile, renameFile } from './resources/files.js';
import { health } from './resources/health.js';
import { cancelPin, listPins, pinCids, retryPin } from './resources/imports.js';
import { readGateway, setAnnounce, setReadableUrls, signGatewayLink } from './resources/gateway.js';
import { createIpns, deleteIpns, listIpns, pointIpns } from './resources/ipns.js';
import { deleteObject, getObjectStream, headObject, importCar, listObjects, putSignedUrl } from './resources/objects.js';
import { upload } from './resources/upload.js';
import { searchFiles, setFileMetadata } from './resources/search.js';
import { listUploadLinks, revokeUploadLink, signUpload } from './resources/sign.js';

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const command = args[0];
  if (!command || command === 'help' || command === '--help') {
    process.stdout.write(helpText());
    return;
  }
  try {
    if (command === 'health') {
      const report = await health(origin());
      process.stdout.write(`${report.status} ${report.cache}\n`);
      return;
    }
    await run(client(), command, args.slice(1));
  } catch (error) {
    process.stderr.write(`${messageOf(error)}\n`);
    process.exitCode = 1;
  }
}

async function run(cask: Client, command: string, args: readonly string[]): Promise<void> {
  if (command === 'access') {
    writeJson(await readCaller(cask));
    return;
  }
  if (command === 'usage') return usage(cask, args);
  if (command === 'buckets') return buckets(cask, args);
  if (command === 'files') return files(cask, args);
  if (command === 'upload') return uploadPath(cask, args);
  if (command === 'put') return put(cask, args);
  if (command === 'put-dir') return putDir(cask, args);
  if (command === 'car') return car(cask, args);
  if (command === 'get') return get(cask, args);
  if (command === 'head') return head(cask, args);
  if (command === 'delete') return removeObject(cask, args);
  if (command === 'ls') return ls(cask, args);
  if (command === 'sign') return sign(cask, args);
  if (command === 'links') return links(cask, args);
  if (command === 'put-signed') return putSigned(args);
  if (command === 'pins') return pins(cask, args);
  if (command === 'ipns') return ipns(cask, args);
  if (command === 'gateway') return gateway(cask, args);
  throw new Error(`Unknown command ${command}. Run caskkeep help.`);
}

async function usage(cask: Client, args: readonly string[]): Promise<void> {
  const from = args[0];
  const to = args[1];
  writeJson(await readStorage(cask, { ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }) }));
}

async function buckets(cask: Client, args: readonly string[]): Promise<void> {
  const action = args[0];
  if (action === 'list' || action === undefined) {
    writeJson(await listBuckets(cask));
    return;
  }
  if (action === 'create') {
    const name = required(args[1], 'bucket name');
    const visibility = args[2] === 'public' ? 'public' : 'private';
    writeJson(await createBucket(cask, name, visibility));
    return;
  }
  if (action === 'rename') {
    writeJson(await renameBucket(cask, required(args[1], 'bucket id'), required(args[2], 'new name')));
    return;
  }
  if (action === 'delete') {
    await deleteBucket(cask, required(args[1], 'bucket id'));
    return;
  }
  throw new Error('Use buckets list, create <name> [public|private], rename <id> <name>, or delete <id>.');
}

async function files(cask: Client, args: readonly string[]): Promise<void> {
  if (args[0] === 'delete') {
    await deleteFile(cask, required(args[1], 'file id'));
    return;
  }
  if (args[0] === 'search') {
    writeJson(await searchFiles(cask, { q: required(args[1], 'search text') }));
    return;
  }
  if (args[0] === 'move') {
    writeJson(await moveFile(cask, required(args[1], 'file id'), required(args[2], 'bucket')));
    return;
  }
  if (args[0] === 'rename') {
    writeJson(await renameFile(cask, required(args[1], 'file id'), required(args[2], 'new name')));
    return;
  }
  if (args[0] === 'metadata') {
    writeJson(await setFileMetadata(cask, required(args[1], 'pin id'), metadataArgs(args.slice(2)) ?? {}));
    return;
  }
  writeJson(await listFiles(cask));
}

async function uploadPath(cask: Client, args: readonly string[]): Promise<void> {
  const bucket = required(args[0], 'bucket');
  const path = required(args[1], 'file or folder');
  const named = args[2] !== undefined && !args[2].includes('=');
  const key = named ? args[2] : undefined;
  const metadata = metadataArgs(args.slice(named ? 3 : 2));
  writeJson(await upload(cask, { bucket, path, ...(key === undefined ? {} : { key }), ...(metadata ? { metadata } : {}) }));
}

async function put(cask: Client, args: readonly string[]): Promise<void> {
  const bucket = required(args[0], 'bucket');
  const key = required(args[1], 'object key');
  const path = required(args[2], 'file path');
  const metadata = metadataArgs(args.slice(3));
  writeJson(await upload(cask, { bucket, path, key, ...(metadata ? { metadata } : {}) }));
}

async function putDir(cask: Client, args: readonly string[]): Promise<void> {
  const bucket = required(args[0], 'bucket');
  const key = required(args[1], 'folder key');
  const path = required(args[2], 'directory');
  writeJson(await upload(cask, { bucket, path, key }));
}

async function car(cask: Client, args: readonly string[]): Promise<void> {
  const bucket = required(args[0], 'bucket');
  const key = required(args[1], 'object key');
  const path = required(args[2], 'car path');
  writeJson(await importCar(cask, { bucket, key, body: await openAsBlob(path) }));
}

async function get(cask: Client, args: readonly string[]): Promise<void> {
  const object = await getObjectStream(cask, required(args[0], 'bucket'), required(args[1], 'object key'));
  const output = args[2];
  const source = Readable.fromWeb(object.body as import('node:stream/web').ReadableStream);
  if (output) await pipeline(source, createWriteStream(output));
  else await pipeline(source, process.stdout);
  process.stderr.write(`${object.cid}\n`);
}

async function head(cask: Client, args: readonly string[]): Promise<void> {
  writeJson(await headObject(cask, required(args[0], 'bucket'), required(args[1], 'object key')));
}

async function removeObject(cask: Client, args: readonly string[]): Promise<void> {
  await deleteObject(cask, required(args[0], 'bucket'), required(args[1], 'object key'));
}

async function ls(cask: Client, args: readonly string[]): Promise<void> {
  writeJson(await listObjects(cask, required(args[0], 'bucket'), args[1] ?? ''));
}

async function sign(cask: Client, rawArgs: readonly string[]): Promise<void> {
  const { args, uploads, add } = readSignFlags(rawArgs);
  const sizeBytes = Number(required(args[2], 'size in bytes'));
  const expiresText = args[3] === 'max' || args[3] === 'exact' ? undefined : args[3];
  const sizeMode = args[3] === 'max' || args[4] === 'max' ? 'max' : 'exact';
  writeJson(
    await signUpload(cask, {
      bucket: required(args[0], 'bucket'),
      key: required(args[1], 'object key'),
      sizeBytes,
      ...(sizeMode === 'max' ? { sizeMode } : {}),
      ...(expiresText === undefined ? {} : { expiresIn: Number(expiresText) }),
      ...(uploads === undefined ? {} : { maxUploads: uploads }),
      ...(add ? { reupload: 'add' as const } : {}),
    }),
  );
}

function readSignFlags(rawArgs: readonly string[]): { args: string[]; uploads: number | undefined; add: boolean } {
  const args: string[] = [];
  let uploads: number | undefined;
  let add = false;
  for (let index = 0; index < rawArgs.length; index += 1) {
    const arg = rawArgs[index];
    if (arg === '--add') add = true;
    else if (arg === '--uploads') {
      uploads = Number(required(rawArgs[index + 1], 'number of uploads'));
      if (!Number.isSafeInteger(uploads) || uploads < 1) throw new Error('--uploads takes a whole number of at least 1.');
      index += 1;
    } else if (arg !== undefined) args.push(arg);
  }
  return { args, uploads, add };
}

async function links(cask: Client, args: readonly string[]): Promise<void> {
  if (args[0] === 'revoke') {
    await revokeUploadLink(cask, required(args[1], 'upload link id'));
    return;
  }
  if (args[0] === 'list' || args[0] === undefined) {
    writeJson(await listUploadLinks(cask, args[1]));
    return;
  }
  throw new Error('Use links list [cursor] or links revoke <id>.');
}

async function putSigned(args: readonly string[]): Promise<void> {
  const url = required(args[0], 'signed url');
  const path = required(args[1], 'file path');
  const body = new Uint8Array(await readFile(path));
  process.stdout.write(`${await putSignedUrl(url, body)}\n`);
}

async function pins(cask: Client, args: readonly string[]): Promise<void> {
  const action = args[0];
  if (action === 'list' || action === undefined) {
    writeJson(await listPins(cask));
    return;
  }
  if (action === 'add') {
    const bucket = required(args[1], 'bucket');
    const cid = required(args[2], 'cid');
    const objectKey = args[3];
    writeJson(await pinCids(cask, { bucket, items: [objectKey === undefined ? { cid } : { cid, objectKey }] }));
    return;
  }
  if (action === 'cancel') {
    await cancelPin(cask, required(args[1], 'pin id'));
    return;
  }
  if (action === 'retry') {
    writeJson(await retryPin(cask, required(args[1], 'pin id')));
    return;
  }
  throw new Error('Use pins list, add <bucket> <cid> [name], cancel <id>, or retry <id>.');
}

async function ipns(cask: Client, args: readonly string[]): Promise<void> {
  const action = args[0];
  if (action === 'list' || action === undefined) {
    writeJson(await listIpns(cask));
    return;
  }
  if (action === 'create') {
    writeJson(await createIpns(cask, required(args[1], 'label')));
    return;
  }
  if (action === 'point') {
    writeJson(await pointIpns(cask, required(args[1], 'name id'), required(args[2], 'cid')));
    return;
  }
  if (action === 'delete') {
    await deleteIpns(cask, required(args[1], 'name id'));
    return;
  }
  throw new Error('Use ipns list, create <label>, point <id> <cid>, or delete <id>.');
}

async function gateway(cask: Client, args: readonly string[]): Promise<void> {
  const action = args[0];
  if (action === undefined || action === 'show') {
    writeJson(await readGateway(cask));
    return;
  }
  if (action === 'readable') {
    const hostname = required(args[1], 'hostname');
    const bucket = required(args[2], 'bucket or off');
    writeJson(await setReadableUrls(cask, hostname, bucket === 'off' ? null : bucket));
    return;
  }
  if (action === 'sign') {
    const cid = required(args[1], 'cid');
    const path = args[2];
    const expires = args[3] === undefined ? undefined : Number(args[3]);
    if (expires !== undefined && !Number.isInteger(expires)) throw new Error('expires seconds must be an integer.');
    writeJson(await signGatewayLink(cask, { cid, ...(path === undefined ? {} : { path }), ...(expires === undefined ? {} : { expiresIn: expires }) }));
    return;
  }
  if (action === 'announce') {
    const fileId = required(args[1], 'file id');
    const flag = required(args[2], 'on or off');
    if (flag !== 'on' && flag !== 'off') throw new Error('Use gateway announce <file id> on|off.');
    await setAnnounce(cask, fileId, flag === 'on');
    return;
  }
  throw new Error('Use gateway, gateway readable <hostname> <bucket|off>, gateway sign <cid> [path] [expires], or gateway announce <file id> on|off.');
}

function client(): Client {
  const apiKey = process.env['CASKKEEP_API_KEY'];
  if (!apiKey) throw new Error('Set CASKKEEP_API_KEY to the key from the Developers page.');
  return createClient({ apiKey, origin: origin() });
}

function origin(): string {
  return process.env['CASKKEEP_ORIGIN'] ?? DEFAULT_ORIGIN;
}

function required(value: string | undefined, label: string): string {
  if (!value) throw new Error(`Missing ${label}.`);
  return value;
}

function writeJson(value: unknown): void {
  process.stdout.write(`${JSON.stringify(value, null, 2)}\n`);
}

function messageOf(error: unknown): string {
  if (isCaskkeepError(error)) return `${error.code}: ${error.message}`;
  if (error instanceof Error) return error.message;
  return 'Command failed.';
}

function helpText(): string {
  return `Caskkeep CLI

Set CASKKEEP_API_KEY. CASKKEEP_ORIGIN defaults to ${DEFAULT_ORIGIN}.
The key's access on the Developers page decides which commands succeed.

  caskkeep health
  caskkeep access
  caskkeep usage [from YYYY-MM-DD] [to YYYY-MM-DD]
  caskkeep buckets list
  caskkeep buckets create <name> [public|private]
  caskkeep buckets rename <id> <name>
  caskkeep buckets delete <id>
  caskkeep files
  caskkeep files search <name, CID, or metadata>
  caskkeep files delete <file id>
  caskkeep files move <file id> <bucket>
  caskkeep files rename <file id> <new name>
  caskkeep files metadata <pin id> [key=value ...]
  caskkeep upload <bucket> <file or folder> [key] [key=value ...]
  caskkeep put <bucket> <key> <file> [key=value ...]
  caskkeep put-dir <bucket> <key> <directory>
  caskkeep car <bucket> <key> <file.car>
  caskkeep get <bucket> <key> [output file]
  caskkeep head <bucket> <key>
  caskkeep delete <bucket> <key>
  caskkeep ls <bucket> [prefix]
  caskkeep sign <bucket> <key> <size bytes> [expires seconds] [max] [--uploads N] [--add]
  caskkeep links [list [cursor] | revoke <id>]
  caskkeep put-signed <url> <file>
  caskkeep pins list
  caskkeep pins add <bucket> <cid> [name]
  caskkeep pins cancel <id>
  caskkeep pins retry <id>
  caskkeep ipns list
  caskkeep ipns create <label>
  caskkeep ipns point <id> <cid>
  caskkeep ipns delete <id>
  caskkeep gateway
  caskkeep gateway readable <hostname> <bucket|off>
  caskkeep gateway sign <cid> [path] [expires seconds]
  caskkeep gateway announce <file id> on|off
`;
}

function metadataArgs(args: readonly string[]): Record<string, string> | undefined {
  if (args.length === 0) return undefined;
  const metadata: Record<string, string> = {};
  for (const arg of args) {
    const separator = arg.indexOf('=');
    if (separator < 1) throw new Error(`Metadata must look like key=value. Received ${arg}.`);
    metadata[arg.slice(0, separator)] = arg.slice(separator + 1);
  }
  return metadata;
}

await main();
