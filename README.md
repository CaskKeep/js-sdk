# Caskkeep SDK

Store files, import CAR archives, pin CIDs from the IPFS network, and publish IPNS names.

Create the API key on the Developers page. The SDK sends it as `Authorization: Bearer ck_live_…`. The key's access limits what these calls can do.

## Install

Node.js 22 or newer.

Install the package in a project:

```sh
npm install @caskkeep/sdk
```

Install the CLI on your PATH:

```sh
npm install -g @caskkeep/sdk
```

## SDK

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

- `upload` stores a file or a folder from a local path. It returns the bucket, key, CID, and size.
- `getObject` reads those bytes back, with the CID and the size.
- `listFiles` returns every file stored on the account.
- `deleteObject` removes one object by bucket and key. It needs `full` access.

Each function is described in the [SDK docs](https://docs.caskkeep.com/sdk).

The default origin is `https://api.caskkeep.com`. Pass `origin` to `createClient` for another host.

## CLI

```sh
export CASKKEEP_API_KEY=ck_live_…

caskkeep upload default ./photos/a.bin photos/a.bin
caskkeep get default photos/a.bin downloaded.bin
caskkeep files
caskkeep delete default photos/a.bin
```

Commands print JSON. `get` writes the bytes to the output file, or to stdout when no file is given, and prints the CID on stderr. Commands that only remove or cancel something print nothing when they succeed.
