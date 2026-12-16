export function metadataHeader(metadata: Readonly<Record<string, string>> | undefined): Record<string, string> {
  if (!metadata || Object.keys(metadata).length === 0) return {};
  return { 'x-caskkeep-metadata': JSON.stringify(metadata) };
}
