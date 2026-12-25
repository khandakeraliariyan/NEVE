import { S3Client } from "@aws-sdk/client-s3";
import { env } from "./env.js";

const r2Configured = [
    env.R2_ACCOUNT_ID,
    env.R2_ACCESS_KEY_ID,
    env.R2_SECRET_ACCESS_KEY,
    env.R2_BUCKET_NAME,
].every(Boolean);

export const isR2Configured = r2Configured;

// By default the SDK signs a checksum into upload links, but a link is made
// before its file exists, so that would be the checksum of an empty file.
export function createR2Client({ accountId, accessKeyId, secretAccessKey, region = "auto" }) {
    return new S3Client({
        region,
        endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
        credentials: { accessKeyId, secretAccessKey },
        requestChecksumCalculation: "WHEN_REQUIRED",
        responseChecksumValidation: "WHEN_REQUIRED",
    });
}

export const r2Client = r2Configured
    ? createR2Client({
          accountId: env.R2_ACCOUNT_ID,
          accessKeyId: env.R2_ACCESS_KEY_ID,
          secretAccessKey: env.R2_SECRET_ACCESS_KEY,
          region: env.R2_REGION,
      })
    : null;

export const requireR2 = () => {
    if (!r2Client || !env.R2_BUCKET_NAME) {
        const error = new Error("File storage is not configured.");
        error.status = 503;
        throw error;
    }

    return {
        client: r2Client,
        bucket: env.R2_BUCKET_NAME,
    };
};