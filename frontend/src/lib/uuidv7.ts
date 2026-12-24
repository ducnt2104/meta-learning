/**
 * RFC 9562 compliant monotonic UUIDv7 generator.
 * - 48-bit Unix timestamp in milliseconds (big-endian)
 * - 4-bit version (0111 = 7)
 * - 12-bit monotonic sub-millisecond counter (rand_a) for strict lexicographical ordering
 * - 2-bit RFC variant (10xx)
 * - 62-bit cryptographically random payload (rand_b)
 */

const HEX_TABLE: string[] = Array.from({ length: 256 }, (_, i) => i.toString(16).padStart(2, '0'));
const UUIDV7_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

let lastTimestampMs = 0;
let monotonicSeq = 0;

function fillRandomBytes(buf: Uint8Array): void {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(buf);
    return;
  }
  for (let i = 0; i < buf.length; i += 1) {
    buf[i] = Math.floor(Math.random() * 256);
  }
}

/**
 * Generates a strictly monotonic, lexicographically sortable UUIDv7 string.
 */
export function generateUuidV7(nowMs?: number): string {
  const bytes = new Uint8Array(16);
  fillRandomBytes(bytes);

  const requestedMs = Math.max(0, Math.floor(typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now()));

  let ts: number;
  if (requestedMs > lastTimestampMs) {
    ts = requestedMs;
    lastTimestampMs = ts;
    // Seed 12-bit counter in lower half (0..2047) to leave generous burst headroom within the same ms
    monotonicSeq = ((bytes[6] & 0x07) << 8) | bytes[7];
  } else {
    monotonicSeq = (monotonicSeq + 1) & 0x0fff;
    if (monotonicSeq === 0) {
      lastTimestampMs += 1;
    }
    ts = lastTimestampMs;
  }

  // Write 48-bit big-endian Unix ms timestamp into bytes[0..5]
  const high16 = Math.floor(ts / 0x100000000);
  const low32 = ts >>> 0;
  bytes[0] = (high16 >>> 8) & 0xff;
  bytes[1] = high16 & 0xff;
  bytes[2] = (low32 >>> 24) & 0xff;
  bytes[3] = (low32 >>> 16) & 0xff;
  bytes[4] = (low32 >>> 8) & 0xff;
  bytes[5] = low32 & 0xff;

  // Version 7 (0111) + 12-bit monotonic rand_a
  bytes[6] = 0x70 | ((monotonicSeq >>> 8) & 0x0f);
  bytes[7] = monotonicSeq & 0xff;

  // Variant 10xx (RFC 4122 / 9562)
  bytes[8] = (bytes[8] & 0x3f) | 0x80;

  return (
    HEX_TABLE[bytes[0]] +
    HEX_TABLE[bytes[1]] +
    HEX_TABLE[bytes[2]] +
    HEX_TABLE[bytes[3]] +
    '-' +
    HEX_TABLE[bytes[4]] +
    HEX_TABLE[bytes[5]] +
    '-' +
    HEX_TABLE[bytes[6]] +
    HEX_TABLE[bytes[7]] +
    '-' +
    HEX_TABLE[bytes[8]] +
    HEX_TABLE[bytes[9]] +
    '-' +
    HEX_TABLE[bytes[10]] +
    HEX_TABLE[bytes[11]] +
    HEX_TABLE[bytes[12]] +
    HEX_TABLE[bytes[13]] +
    HEX_TABLE[bytes[14]] +
    HEX_TABLE[bytes[15]]
  );
}

/**
 * Extracts the embedded 48-bit Unix millisecond timestamp from a valid UUIDv7.
 */
export function extractUuidV7TimestampMs(uuid: string): number | null {
  if (!isValidUuidV7(uuid)) return null;
  const hex = uuid.replace(/-/g, '').slice(0, 12);
  const high16 = parseInt(hex.slice(0, 4), 16);
  const low32 = parseInt(hex.slice(4, 12), 16);
  return high16 * 0x100000000 + low32;
}

/**
 * Checks whether a string conforms to canonical UUIDv7 format (version 7 + RFC variant).
 */
export function isValidUuidV7(uuid: string): boolean {
  return typeof uuid === 'string' && UUIDV7_REGEX.test(uuid);
}

/**
 * Resets internal monotonic state (for deterministic unit testing only).
 */
export function _resetUuidV7StateForTests(): void {
  lastTimestampMs = 0;
  monotonicSeq = 0;
}
