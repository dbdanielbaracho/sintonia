import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { S3Client, PutObjectCommand, DeleteObjectCommand, GetObjectCommand } from '@aws-sdk/client-s3';

// Fotos: usa um bucket S3-compatível (Railway Buckets, Cloudflare R2, AWS S3) se configurado;
// senão grava em disco local (ótimo para desenvolvimento).
const bucket = process.env.BUCKET_NAME ?? process.env.BUCKET;
const s3 = bucket
  ? new S3Client({
      region: process.env.BUCKET_REGION ?? process.env.REGION ?? 'auto',
      endpoint: process.env.BUCKET_ENDPOINT ?? process.env.ENDPOINT,
      forcePathStyle: process.env.BUCKET_FORCE_PATH_STYLE === 'true',
      credentials: {
        accessKeyId: process.env.BUCKET_ACCESS_KEY_ID ?? process.env.ACCESS_KEY_ID ?? '',
        secretAccessKey: process.env.BUCKET_SECRET_ACCESS_KEY ?? process.env.SECRET_ACCESS_KEY ?? '',
      },
    })
  : null;

export const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR ?? 'uploads');
if (!s3) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const EXT: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const ALLOWED_MIME = Object.keys(EXT);

export async function savePhoto(userId: string, buf: Buffer, mime: string, prefix = 'photos') {
  const key = `${prefix}/${userId}/${crypto.randomUUID()}.${EXT[mime] ?? 'jpg'}`;
  if (s3) {
    await s3.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: buf, ContentType: mime }));
  } else {
    const file = path.join(UPLOAD_DIR, key);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, buf);
  }
  // Sempre servimos pela API (/media/...) para que o bucket possa continuar privado.
  return { key, url: `/media/${key}` };
}

export async function deletePhoto(key: string | null) {
  if (!key) return;
  if (s3) await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key })).catch(() => {});
  else fs.rmSync(path.join(UPLOAD_DIR, key), { force: true });
}

export async function readPhoto(key: string): Promise<{ body: Buffer; type: string } | null> {
  if (key.includes('..')) return null;
  const type = Object.entries(EXT).find(([, e]) => key.endsWith(e))?.[0] ?? 'image/jpeg';
  if (s3) {
    try {
      const r = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
      return { body: Buffer.from(await r.Body!.transformToByteArray()), type };
    } catch {
      return null;
    }
  }
  const file = path.join(UPLOAD_DIR, key);
  if (!file.startsWith(UPLOAD_DIR) || !fs.existsSync(file)) return null;
  return { body: fs.readFileSync(file), type };
}
