import { Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EnvelopeEncryption } from '@org/crypto';

export const ENVELOPE_ENCRYPTION = 'ENVELOPE_ENCRYPTION';

export const envelopeEncryptionProvider: Provider = {
  provide: ENVELOPE_ENCRYPTION,
  inject: [ConfigService],
  useFactory: (config: ConfigService) =>
    new EnvelopeEncryption(
      config.get('CASE_DATA_MASTER_KEY', '0'.repeat(64))!,
    ),
};
