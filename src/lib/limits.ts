// Limits the browser and the server must agree on. No imports, so both can read them.
export const MAX_IMAGES = 9;
// Room for an animated picture; other pictures are scaled down in the browser before they are sent.
export const MAX_UPLOAD_MB = 8;
// The longest side of the small copy a grid shows: three across a phone at full sharpness.
export const SMALL_PICTURE_SIDE = 640;
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
