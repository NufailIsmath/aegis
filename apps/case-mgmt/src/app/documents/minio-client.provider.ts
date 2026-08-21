import { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Client as MinioClient } from 'minio';

export const MINIO_CLIENT = 'MINIO_CLIENT';
export const EVIDENCE_BUCKET = 'EVIDENCE_BUCKET';

export const minioClientProvider: Provider = {
  provide: MINIO_CLIENT,
  inject: [ConfigService],
  useFactory: async (config: ConfigService) => {
    const client = new MinioClient({
      endPoint: config.get('MINIO_ENDPOINT', 'localhost')!,
      port: Number(config.get('MINIO_PORT', 9002)),
      useSSL: config.get('MINIO_USE_SSL', 'false') === 'true',
      accessKey: config.get('MINIO_ACCESS_KEY', 'aegis')!,
      secretKey: config.get('MINIO_SECRET_KEY', 'aegis_dev_password')!,
    });

    const bucket = config.get('MINIO_EVIDENCE_BUCKET', 'aegis-evidence')!;
    if (!(await client.bucketExists(bucket).catch(() => false))) {
      await client.makeBucket(bucket);
    }

    return client;
  },
};

export const evidenceBucketProvider: Provider = {
  provide: EVIDENCE_BUCKET,
  inject: [ConfigService],
  useFactory: (config: ConfigService) => config.get('MINIO_EVIDENCE_BUCKET', 'aegis-evidence'),
};
