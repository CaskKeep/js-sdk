import { openAsBlob } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import { basename, join, relative } from 'node:path';

import { type Client } from '../client.js';
import { caskkeepError } from '../errors.js';
import { putDirectory, putFile, type ObjectRef } from './objects.js';

export type UploadInput = {
  readonly bucket: string;
  /** Local path to a file or a folder. */
  readonly path: string;
  /** Object key. Defaults to the file or folder name. */
  readonly key?: string;
  /** Sent for a file. A folder stores each file as it is. */
  readonly contentType?: string;
  /** Text pairs stored on the file or the folder. Omit it to leave metadata unchanged on a resumed file upload. */
  readonly metadata?: Readonly<Record<string, string>>;
};

/** Stores a local file or folder. A file of 16 MiB or less is one request. A larger file is sent in parts, and a later call with the same key and size continues the parts already stored. A folder becomes one object. */
export async function upload(client: Client, input: UploadInput): Promise<ObjectRef> {
  const key = input.key ?? basename(input.path);
  if (key.length === 0) throw caskkeepError(400, 'invalid_path', 'Name the object this path should be stored as.');
  const info = await statPath(input.path);
  if (info.isDirectory()) {
    const files = await filesIn(input.path);
    if (files.length === 0) throw caskkeepError(400, 'invalid_path', 'The folder has no files to upload.');
    return putDirectory(client, {
      bucket: input.bucket,
      key,
      files,
      ...(input.metadata === undefined ? {} : { metadata: input.metadata }),
    });
  }
  if (!info.isFile()) throw caskkeepError(400, 'invalid_path', 'The path is not a file or a folder.');
  const body = await openAsBlob(input.path);
  return putFile(client, {
    bucket: input.bucket,
    key,
    body,
    ...(input.contentType === undefined ? {} : { contentType: input.contentType }),
    ...(input.metadata === undefined ? {} : { metadata: input.metadata }),
  });
}

async function statPath(path: string): Promise<{ isFile(): boolean; isDirectory(): boolean }> {
  try {
    return await stat(path);
  } catch (error) {
    if (isMissing(error)) throw caskkeepError(400, 'invalid_path', 'That path does not exist.');
    throw error;
  }
}

async function filesIn(root: string): Promise<readonly { readonly relativePath: string; readonly body: Blob }[]> {
  const found: { relativePath: string; path: string }[] = [];
  await walk(root, root, found);
  found.sort((left, right) => (left.relativePath < right.relativePath ? -1 : left.relativePath > right.relativePath ? 1 : 0));
  const files: { relativePath: string; body: Blob }[] = [];
  for (const file of found) files.push({ relativePath: file.relativePath, body: await openAsBlob(file.path) });
  return files;
}

async function walk(root: string, directory: string, into: { relativePath: string; path: string }[]): Promise<void> {
  const entries = await readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) await walk(root, path, into);
    else if (entry.isFile()) into.push({ relativePath: relative(root, path).split('\\').join('/'), path });
  }
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
}
