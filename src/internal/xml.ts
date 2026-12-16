import type { ListedObject, ListedPart } from '../resources/objects.js';

export function xmlTag(xml: string, tag: string): string | null {
  const match = new RegExp(`<${tag}>([^<]*)</${tag}>`).exec(xml);
  const value = match?.[1];
  return value === undefined ? null : decodeXml(value);
}

export function xmlError(xml: string): { code: string; message: string } | null {
  if (!xml.includes('<Error>')) return null;
  return {
    code: xmlTag(xml, 'Code') ?? 'storage_error',
    message: xmlTag(xml, 'Message') ?? 'Storage request failed.',
  };
}

export function xmlUploadId(xml: string): string {
  const uploadId = xmlTag(xml, 'UploadId');
  if (!uploadId) throw new Error('The storage response did not include an upload id.');
  return uploadId;
}

export function xmlObjects(xml: string): readonly ListedObject[] {
  const objects: ListedObject[] = [];
  for (const block of xmlBlocks(xml, 'Contents')) {
    const key = xmlTag(block, 'Key');
    const cid = xmlTag(block, 'ETag');
    const size = xmlTag(block, 'Size');
    if (!key || !cid || !size) continue;
    const sizeBytes = Number(size);
    if (!Number.isSafeInteger(sizeBytes)) continue;
    objects.push({ key, cid: cid.replaceAll('"', ''), sizeBytes });
  }
  return objects;
}

export function xmlParts(xml: string): readonly ListedPart[] {
  const parts: ListedPart[] = [];
  for (const block of xmlBlocks(xml, 'Part')) {
    const partNumber = Number(xmlTag(block, 'PartNumber'));
    const etag = xmlTag(block, 'ETag')?.replaceAll('"', '') ?? '';
    const sizeBytes = Number(xmlTag(block, 'Size'));
    if (!Number.isInteger(partNumber) || etag.length === 0 || !Number.isSafeInteger(sizeBytes)) continue;
    parts.push({ partNumber, etag, sizeBytes });
  }
  return parts;
}

function xmlBlocks(xml: string, tag: string): readonly string[] {
  const blocks: string[] = [];
  const pattern = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'g');
  for (const match of xml.matchAll(pattern)) {
    const block = match[1];
    if (block !== undefined) blocks.push(block);
  }
  return blocks;
}

function decodeXml(value: string): string {
  return value
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&gt;', '>')
    .replaceAll('&lt;', '<')
    .replaceAll('&amp;', '&');
}
