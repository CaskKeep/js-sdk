import type { Bytes } from '../resources/objects.js';

export function byteCount(body: Bytes): number {
  return body instanceof Uint8Array ? body.byteLength : body.size;
}

export async function sliceBytes(body: Bytes, start: number, end: number): Promise<Uint8Array> {
  if (body instanceof Uint8Array) return body.subarray(start, end);
  return new Uint8Array(await body.slice(start, end).arrayBuffer());
}
