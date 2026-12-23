# Changelog

## 0.1.1

- Point homepage at https://docs.caskkeep.com/sdk and bugs at https://caskkeep.com/contact.
- Keep license, repository, and `publishConfig.access` on the published package.
- Export `readGateway`, `saveGateway`, `setReadableUrls`, `signGatewayLink`, and `setAnnounce`.
- Add `getObjectStream` for downloads that should not sit in memory. `caskkeep get` writes that stream to disk.
- Keep object bytes as bytes. Text is decoded only for errors and XML listings.
- `headObject` returns the storage error code, including `AccessDenied`, when the HEAD body is empty.
- Drop source maps from the published package.
- Document signed upload links and the rest of the function list in the README.

## 0.1.0

First public release. Upload, download, list, delete, signed upload links, search, pins, IPNS, and buckets.
