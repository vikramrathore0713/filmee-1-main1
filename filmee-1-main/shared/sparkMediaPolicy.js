// Each document stays below the deployed 220,000-character base64 limit.
// A bounded multi-document image keeps detailed photos on the existing Spark
// path without forcing them into a thumbnail or changing production rules.
export const MEDIA_PART_BYTES = 160_000;
export const MAX_MEDIA_PARTS = 16;
export const MAX_POST_IMAGE_BYTES = MEDIA_PART_BYTES * MAX_MEDIA_PARTS;
export const POST_IMAGE_MAX_EDGE = 2560;
