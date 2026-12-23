# Caskkeep SDK

Store files, import CAR archives, pin CIDs from the IPFS network, and publish IPNS names. Create the API key on the Developers page. The SDK sends it as `Authorization: Bearer ck_live_…`. The key's access limits what these calls can do.

The function list is on [docs.caskkeep.com/sdk](https://docs.caskkeep.com/sdk). Bugs go to [caskkeep.com/contact](https://caskkeep.com/contact).

Provide, admin, webhooks, site management, and previews are not part of this package. Provide is an internal process. Webhooks are set up on the Developers page. The private key of an IPNS name stays on the Developers session in the dashboard.

## Install

Node.js 22 or newer. This package is ESM and runs in Node. It is not a browser build.

```sh
npm install @caskkeep/sdk
```

```sh
npm install -g @caskkeep/sdk
```

## Upload and download

```ts
import { writeFile } from 'node:fs/promises';
import { createClient, deleteObject, getObject, listFiles, upload } from '@caskkeep/sdk';

const cask = createClient({ apiKey: process.env.CASKKEEP_API_KEY ?? '' });

const stored = await upload(cask, { bucket: 'default', path: 'photos/a.bin', key: 'photos/a.bin' });

const downloaded = await getObject(cask, stored.bucket, stored.key);
await writeFile('downloaded.bin', downloaded.bytes);

const { files } = await listFiles(cask);

await deleteObject(cask, stored.bucket, stored.key);
```

`upload` stores a file or a folder from a local path. A file up to 16 MiB is one request. A larger file is sent in parts, and calling `upload` again with the same key and size continues parts already stored. `getObject` holds the bytes in memory. `getObjectStream` returns the response body as a stream for a large file. `caskkeep get` writes that stream to disk.

## Signed upload link

A signed upload link lets a browser store one object without an API key.

```ts
import { createClient, putSignedUrl, signUpload } from '@caskkeep/sdk';
import { readFile } from 'node:fs/promises';

const cask = createClient({ apiKey: process.env.CASKKEEP_API_KEY ?? '' });
const signed = await signUpload(cask, { bucket: 'default', key: 'inbox/report.bin', sizeBytes: 2048 });
await putSignedUrl(signed.url, new Uint8Array(await readFile('report.bin')));
```

`signUpload` with `sizeMode: 'max'` accepts any file up to `sizeBytes`. Omit it, or pass `exact`, when the file must be that size.

## Other calls

`putFile` stores bytes already in memory. `searchFiles` finds files by name, CID, or metadata. `pinCids` asks Caskkeep to fetch CIDs from the public network. `listBuckets` and `createBucket` manage buckets. `listIpns` publishes names. `readGateway` returns the account hostname. `setReadableUrls` serves a public bucket by file name.

The default origin is `https://api.caskkeep.com`. Pass `origin` to `createClient` for another host.

## Access

Each key is `read`, `read_write`, or `full`. The Developers page sets this when the key is created and can change it later. The secret stays the same. Bearer calls and AWS signatures made with that key share the limit.

| Access | Can |
| --- | --- |
| `read` | List and download buckets, objects, files, metadata, pins, IPNS names, and usage |
| `read_write` | Also store, update, import, and sign an upload link. Aborting an open multipart upload is included. Cannot delete stored data |
| `full` | Also delete objects, files, buckets, pins, and IPNS names |

`readCaller` returns the level, `scope` (`bucket` or `account`), and the bucket a key is limited to. An account key has null bucket fields. `readAccess` is the level alone. A call outside that level fails with status `403`. JSON routes use code `forbidden`. Storage routes use `AccessDenied`.

## CLI

```sh
export CASKKEEP_API_KEY=ck_live_…

caskkeep upload default ./photos/a.bin photos/a.bin
caskkeep sign default inbox/report.bin 2048
caskkeep get default photos/a.bin downloaded.bin
caskkeep files
caskkeep files search spring
caskkeep delete default photos/a.bin
```

Commands print JSON. `get` writes the bytes to the output file, or to stdout when no file is given, and prints the CID on stderr. Commands that only remove or cancel something print nothing when they succeed. `CASKKEEP_ORIGIN` overrides the host. `caskkeep health` does not use the API key.

The full command list is on [docs.caskkeep.com/cli](https://docs.caskkeep.com/cli).
