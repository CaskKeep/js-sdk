export function encodeObjectKey(key: string): string {
  return key.split('/').map((segment) => encodeURIComponent(segment)).join('/');
}

export function objectPath(bucket: string, key: string): string {
  const encodedBucket = encodeURIComponent(bucket);
  if (key.length === 0) return `/api/s3/${encodedBucket}`;
  return `/api/s3/${encodedBucket}/${encodeObjectKey(key)}`;
}

export function withQuery(path: string, query: Readonly<Record<string, string | undefined>>): string {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (value !== undefined) params.set(name, value);
  }
  const text = params.toString();
  if (text.length === 0) return path;
  return `${path}?${text}`;
}
