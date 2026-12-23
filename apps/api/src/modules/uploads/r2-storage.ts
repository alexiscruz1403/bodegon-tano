import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { type ConfigService } from '@nestjs/config';
import { type Env } from '../../config/env';

export type R2Config = Pick<
  Env,
  | 'R2_ACCOUNT_ID'
  | 'R2_ACCESS_KEY_ID'
  | 'R2_SECRET_ACCESS_KEY'
  | 'R2_BUCKET'
  | 'R2_PUBLIC_URL'
  | 'R2_PREFIX'
>;

/** El bucket de Cloudflare R2 (API de S3). Lo usan la subida de imágenes y los datos demo. */
export class R2Storage {
  private constructor(
    private readonly client: S3Client,
    private readonly bucket: string,
    private readonly publicUrl: string,
    /** Carpeta del proyecto dentro del bucket compartido, con "/" final. */
    readonly prefix: string,
  ) {}

  /** null si falta alguna variable: las imágenes son opcionales. */
  static from(config: R2Config): R2Storage | null {
    const { R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_URL } =
      config;
    if (
      !R2_ACCOUNT_ID ||
      !R2_ACCESS_KEY_ID ||
      !R2_SECRET_ACCESS_KEY ||
      !R2_BUCKET ||
      !R2_PUBLIC_URL
    ) {
      return null;
    }
    const client = new S3Client({
      region: 'auto',
      endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: { accessKeyId: R2_ACCESS_KEY_ID, secretAccessKey: R2_SECRET_ACCESS_KEY },
    });
    return new R2Storage(client, R2_BUCKET, R2_PUBLIC_URL.replace(/\/+$/, ''), config.R2_PREFIX);
  }

  urlOf(key: string): string {
    return `${this.publicUrl}/${key}`;
  }

  presignPut(key: string, contentType: string, size: number, expiresIn: number): Promise<string> {
    return getSignedUrl(
      this.client,
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        ContentType: contentType,
        ContentLength: size,
      }),
      { expiresIn },
    );
  }

  async put(key: string, body: Buffer, contentType: string): Promise<void> {
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.bucket,
        Key: key,
        Body: body,
        ContentType: contentType,
        CacheControl: 'public, max-age=31536000, immutable',
      }),
    );
  }

  async list(prefix: string): Promise<string[]> {
    const keys: string[] = [];
    let token: string | undefined;
    do {
      const page = await this.client.send(
        new ListObjectsV2Command({ Bucket: this.bucket, Prefix: prefix, ContinuationToken: token }),
      );
      for (const o of page.Contents ?? []) if (o.Key) keys.push(o.Key);
      token = page.NextContinuationToken;
    } while (token);
    return keys;
  }

  async remove(key: string): Promise<void> {
    await this.client.send(new DeleteObjectCommand({ Bucket: this.bucket, Key: key }));
  }

  async removeMany(keys: readonly string[]): Promise<void> {
    // La API acepta hasta 1000 claves por pedido.
    for (let i = 0; i < keys.length; i += 1000) {
      const result = await this.client.send(
        new DeleteObjectsCommand({
          Bucket: this.bucket,
          Delete: { Objects: keys.slice(i, i + 1000).map((Key) => ({ Key })), Quiet: true },
        }),
      );
      if (result.Errors?.length) {
        throw new Error(`R2 no pudo borrar ${result.Errors.length} imágenes.`);
      }
    }
  }
}

export function r2From(config: ConfigService<Env, true>): R2Storage | null {
  const get = <K extends keyof R2Config>(key: K) => config.get(key, { infer: true }) as R2Config[K];
  return R2Storage.from({
    R2_ACCOUNT_ID: get('R2_ACCOUNT_ID'),
    R2_ACCESS_KEY_ID: get('R2_ACCESS_KEY_ID'),
    R2_SECRET_ACCESS_KEY: get('R2_SECRET_ACCESS_KEY'),
    R2_BUCKET: get('R2_BUCKET'),
    R2_PUBLIC_URL: get('R2_PUBLIC_URL'),
    R2_PREFIX: get('R2_PREFIX'),
  });
}
