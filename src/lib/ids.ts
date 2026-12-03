import crypto from "node:crypto";

// Crockford base32 (no I, L, O, U) - avoids transcription mistakes on paper.
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

/**
 * Collision-resistant internal transaction ID, safe to generate OFFLINE on
 * worker phones: `EXP-2026-01J8Z3K9Q4M7`. 12 random base32 chars (~60 bits)
 * plus a uniqueness constraint at the server. Never derived from a supplier
 * invoice number or a per-device counter.
 */
export function newInternalId(date: Date = new Date()): string {
  const year = date.getUTCFullYear();
  const n = BigInt("0x" + crypto.randomBytes(8).toString("hex"));
  let s = "";
  let v = n;
  for (let i = 0; i < 12; i++) {
    s = ALPHABET[Number(v % 32n)] + s;
    v /= 32n;
  }
  return `EXP-${year}-${s}`;
}

export function isValidInternalId(id: string): boolean {
  return /^EXP-\d{4}-[0-9A-HJKMNP-TV-Z]{12}$/.test(id);
}

export function sha256Hex(data: Buffer | string): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

/** New opaque session / API token. */
export function newToken(): string {
  return crypto.randomBytes(32).toString("hex");
}
