import { AwsClient } from "aws4fetch";

interface R2Config {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
}

function getR2Config(): R2Config | null {
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim();
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim();
  const bucket = process.env.R2_BUCKET_NAME?.trim() || "smriti-assets";
  const explicitEndpoint = process.env.R2_ENDPOINT?.trim();
  const accountId = process.env.R2_ACCOUNT_ID?.trim();

  const endpoint =
    explicitEndpoint ||
    (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : "");

  if (!accessKeyId || !secretAccessKey || !endpoint || !bucket) {
    return null;
  }

  return {
    endpoint: endpoint.replace(/\/+$/, ""),
    bucket,
    accessKeyId,
    secretAccessKey,
  };
}

export function isR2Configured(): boolean {
  return getR2Config() !== null;
}

export function buildAssetStorageKey(
  userId: string,
  noteId: string,
  assetId: string,
): string {
  return `users/${userId}/notes/${noteId}/${assetId}`;
}

function createR2Client(config: R2Config): AwsClient {
  return new AwsClient({
    accessKeyId: config.accessKeyId,
    secretAccessKey: config.secretAccessKey,
    service: "s3",
    region: "auto",
  });
}

function buildObjectUrl(config: R2Config, key: string, expiresSeconds?: number): string {
  const encodedKey = key
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
  const base = `${config.endpoint}/${encodeURIComponent(config.bucket)}/${encodedKey}`;
  if (expiresSeconds) {
    return `${base}?X-Amz-Expires=${expiresSeconds}`;
  }
  return base;
}

export async function createPresignedUploadUrl(params: {
  key: string;
  contentType: string;
  expiresSeconds?: number;
}): Promise<string> {
  const config = getR2Config();
  if (!config) {
    throw new Error("Object storage (R2/S3) is not configured.");
  }

  const client = createR2Client(config);
  const url = buildObjectUrl(config, params.key, params.expiresSeconds ?? 300);
  const signed = await client.sign(
    new Request(url, {
      method: "PUT",
      headers: {
        "Content-Type": params.contentType || "application/octet-stream",
      },
    }),
    { aws: { signQuery: true } },
  );

  return signed.url;
}

export async function createPresignedDownloadUrl(params: {
  key: string;
  expiresSeconds?: number;
}): Promise<string> {
  const config = getR2Config();
  if (!config) {
    throw new Error("Object storage (R2/S3) is not configured.");
  }

  const client = createR2Client(config);
  const url = buildObjectUrl(config, params.key, params.expiresSeconds ?? 900);
  const signed = await client.sign(
    new Request(url, {
      method: "GET",
    }),
    { aws: { signQuery: true } },
  );

  return signed.url;
}

export async function deleteR2Object(key: string): Promise<void> {
  const config = getR2Config();
  if (!config || !key) return;

  const client = createR2Client(config);
  const url = buildObjectUrl(config, key);
  const response = await client.fetch(url, { method: "DELETE" });
  if (!response.ok && response.status !== 404) {
    console.warn(
      `Failed to delete R2 object ${key}: ${response.status} ${response.statusText}`,
    );
  }
}
