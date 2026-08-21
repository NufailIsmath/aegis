import { createCipheriv, createDecipheriv, createHmac, randomBytes } from 'node:crypto';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

export interface EncryptedPayload {
  ciphertext: string; // base64
  iv: string; // base64
  authTag: string; // base64
  keyId: string;
}

/**
 * Dev-mode stand-in for Vault/HSM-issued envelope encryption (plan §7):
 * derives a per-case data key from a master key via HMAC, so column-level
 * encryption for sensitive case fields doesn't reuse one key everywhere.
 * Production swaps `deriveDataKey` for a real Vault transit/HSM call without
 * changing the encrypt/decrypt call sites.
 */
export class EnvelopeEncryption {
  constructor(private readonly masterKeyHex: string) {
    if (Buffer.from(masterKeyHex, 'hex').length !== 32) {
      throw new Error('CASE_DATA_MASTER_KEY must be a 32-byte hex string');
    }
  }

  private deriveDataKey(keyId: string): Buffer {
    return createHmac('sha256', Buffer.from(this.masterKeyHex, 'hex')).update(keyId).digest();
  }

  encrypt(plaintext: string, keyId: string): EncryptedPayload {
    const iv = randomBytes(IV_LENGTH);
    const key = this.deriveDataKey(keyId);
    const cipher = createCipheriv(ALGORITHM, key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);

    return {
      ciphertext: encrypted.toString('base64'),
      iv: iv.toString('base64'),
      authTag: cipher.getAuthTag().toString('base64'),
      keyId,
    };
  }

  decrypt(payload: EncryptedPayload): string {
    const key = this.deriveDataKey(payload.keyId);
    const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(payload.iv, 'base64'));
    decipher.setAuthTag(Buffer.from(payload.authTag, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(payload.ciphertext, 'base64')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  }
}
