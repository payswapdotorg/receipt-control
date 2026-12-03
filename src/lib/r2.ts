import crypto from "node:crypto";

const ACCOUNT_ID = process.env.CLOUDFLARE_ACCOUNT_ID;
const ACCESS_KEY = process.env.CLOUDFLARE_R2_ACCESS_KEY_ID;
const SECRET_KEY = process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY;
/** Dedicated prefix inside an existing R2 bucket; no public access, all reads go through presigned short-lived URLs. */
export const R2_BUCKET = process.env.R2_BUCKET || "payswap-evidence-prod";
const R2_PREFIX = process.env.R2_PREFIX || "receipt-control";
const R2_REGION = "auto";

function host(): string {
  return `${ACCOUNT_ID}.r2.cloudflarestorage.com`;
}

export function r2Configured(): boolean {
  return Boolean(ACCOUNT_ID && ACCESS_KEY && SECRET_KEY);
}

function hmac(key: crypto.BinaryLike | Buffer, data: string): Buffer {
  return crypto.createHmac("sha256", key).update(data, "utf8").digest();
}

function amzDates(d = new Date()): { amzDate: string; dateStamp: string } {
  const amzDate = d.toISOString().replace(/[:-]|\.\d{3}/g, "");
  return { amzDate, dateStamp: amzDate.slice(0, 8) };
}

function signingKey(dateStamp: string): Buffer {
  return hmac(hmac(hmac(hmac(`AWS4${SECRET_KEY}`, dateStamp), R2_REGION), "s3"), "aws4_request");
}

/** Bucket-relative path: /<bucket>/<key> for path-style S3 addressing. */
function objectPath(bucket: string, key: string): string {
  return `/${bucket}/${key}`;
}

export function buildObjectKey(companyId: string, expenseId: string, filename: string): string {
  const safe = filename.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(-80) || "file";
  const rand = crypto.randomBytes(6).toString("hex");
  return `${R2_PREFIX}/${companyId}/${expenseId}/${rand}-${safe}`;
}

/** Server-side upload (PUT) of an evidence file. */
export async function putObject(key: string, body: Buffer, contentType: string): Promise<void> {
  const { amzDate, dateStamp } = amzDates();
  const payloadHash = crypto.createHash("sha256").update(body).digest("hex");
  const p = objectPath(R2_BUCKET, key);
  const h = host();
  const headersList = [
    ["host", h],
    ["x-amz-content-sha256", payloadHash],
    ["x-amz-date", amzDate],
  ] as const;
  const signed = headersList.map(([k]) => k).join(";");
  const canonicalHeaders = headersList.map(([k, v]) => `${k}:${v}\n`).join("");
  const canonical = ["PUT", p, "", canonicalHeaders, signed, payloadHash].join("\n");
  const scope = `${dateStamp}/${R2_REGION}/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, crypto.createHash("sha256").update(canonical).digest("hex")].join("\n");
  const signature = crypto.createHmac("sha256", signingKey(dateStamp)).update(stringToSign, "utf8").digest("hex");

  const res = await fetch(`https://${h}${p}`, {
    method: "PUT",
    headers: {
      Authorization: `AWS4-HMAC-SHA256 Credential=${ACCESS_KEY}/${scope}, SignedHeaders=${signed}, Signature=${signature}`,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      "Content-Type": contentType,
      "Content-Length": String(body.length),
    },
    body: new Uint8Array(body),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`R2 PUT failed (HTTP ${res.status}): ${text.slice(0, 200)}`);
  }
}

/**
 * Short-lived presigned GET URL for secure download. Documents are never
 * public; the backend authorizes the user before issuing a URL.
 */
export function presignGetUrl(key: string, expiresSeconds = 60): string {
  const { amzDate, dateStamp } = amzDates();
  const p = objectPath(R2_BUCKET, key);
  const h = host();
  const credential = `${ACCESS_KEY}/${dateStamp}/${R2_REGION}/s3/aws4_request`;
  const query = [
    "X-Amz-Algorithm=AWS4-HMAC-SHA256",
    `X-Amz-Credential=${encodeURIComponent(credential)}`,
    `X-Amz-Date=${amzDate}`,
    `X-Amz-Expires=${expiresSeconds}`,
    "X-Amz-SignedHeaders=host",
  ].join("&");
  const canonical = ["GET", p, query, `host:${h}\n`, "host", "UNSIGNED-PAYLOAD"].join("\n");
  const scope = `${dateStamp}/${R2_REGION}/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, crypto.createHash("sha256").update(canonical).digest("hex")].join("\n");
  const signature = crypto.createHmac("sha256", signingKey(dateStamp)).update(stringToSign, "utf8").digest("hex");
  return `https://${h}${p}?${query}&X-Amz-Signature=${signature}`;
}

/** Read an object back (used for audit pack evidence bundling). */
export async function getObject(key: string): Promise<Buffer> {
  const { amzDate, dateStamp } = amzDates();
  const payloadHash = crypto.createHash("sha256").update("").digest("hex");
  const p = objectPath(R2_BUCKET, key);
  const h = host();
  const headersList = [
    ["host", h],
    ["x-amz-content-sha256", payloadHash],
    ["x-amz-date", amzDate],
  ] as const;
  const signed = headersList.map(([k]) => k).join(";");
  const canonicalHeaders = headersList.map(([k, v]) => `${k}:${v}\n`).join("");
  const canonical = ["GET", p, "", canonicalHeaders, signed, payloadHash].join("\n");
  const scope = `${dateStamp}/${R2_REGION}/s3/aws4_request`;
  const stringToSign = ["AWS4-HMAC-SHA256", amzDate, scope, crypto.createHash("sha256").update(canonical).digest("hex")].join("\n");
  const signature = crypto.createHmac("sha256", signingKey(dateStamp)).update(stringToSign, "utf8").digest("hex");
  const res = await fetch(`https://${h}${p}`, {
    headers: {
      Authorization: `AWS4-HMAC-SHA256 Credential=${ACCESS_KEY}/${scope}, SignedHeaders=${signed}, Signature=${signature}`,
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
    },
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`R2 GET failed (HTTP ${res.status})`);
  return Buffer.from(await res.arrayBuffer());
}
