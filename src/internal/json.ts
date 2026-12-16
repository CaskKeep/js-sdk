import { caskkeepError } from '../errors.js';

export function readObject(value: unknown, label: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw caskkeepError(502, 'invalid_response', `${label} was not an object.`);
  }
  return value as Record<string, unknown>;
}

export function readString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  if (typeof value !== 'string') throw caskkeepError(502, 'invalid_response', `Response field ${key} was missing.`);
  return value;
}

export function readNullableString(record: Record<string, unknown>, key: string): string | null {
  const value = record[key];
  if (value === null) return null;
  if (typeof value !== 'string') throw caskkeepError(502, 'invalid_response', `Response field ${key} was missing.`);
  return value;
}

export function readNumber(record: Record<string, unknown>, key: string): number {
  const value = record[key];
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw caskkeepError(502, 'invalid_response', `Response field ${key} was missing.`);
  }
  return value;
}

export function readBoolean(record: Record<string, unknown>, key: string): boolean {
  const value = record[key];
  if (typeof value !== 'boolean') throw caskkeepError(502, 'invalid_response', `Response field ${key} was missing.`);
  return value;
}

export function readArray(record: Record<string, unknown>, key: string): readonly unknown[] {
  const value = record[key];
  if (!Array.isArray(value)) throw caskkeepError(502, 'invalid_response', `Response field ${key} was missing.`);
  return value;
}

export function readStringRecord(record: Record<string, unknown>, key: string): Record<string, string> {
  const value = record[key];
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw caskkeepError(502, 'invalid_response', `Response field ${key} was missing.`);
  }
  const pairs: Record<string, string> = {};
  for (const [name, entry] of Object.entries(value)) {
    if (typeof entry !== 'string') throw caskkeepError(502, 'invalid_response', 'Metadata values must be text.');
    pairs[name] = entry;
  }
  return pairs;
}
