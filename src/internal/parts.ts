import { PART_BYTES } from './limits.js';

export type PartRange = {
  readonly partNumber: number;
  readonly start: number;
  readonly end: number;
};

export function partRanges(totalBytes: number): readonly PartRange[] {
  if (totalBytes <= 0) return [{ partNumber: 1, start: 0, end: 0 }];
  const ranges: PartRange[] = [];
  let start = 0;
  let partNumber = 1;
  while (start < totalBytes) {
    const end = Math.min(start + PART_BYTES, totalBytes);
    ranges.push({ partNumber, start, end });
    start = end;
    partNumber += 1;
  }
  return ranges;
}
