import { EnvelopeEncryption } from './envelope-encryption.js';

describe('EnvelopeEncryption', () => {
  const masterKey = '11'.repeat(32);

  it('round-trips plaintext through encrypt/decrypt', () => {
    const enc = new EnvelopeEncryption(masterKey);
    const payload = enc.encrypt('sensitive case note', 'case-123');
    expect(enc.decrypt(payload)).toBe('sensitive case note');
  });

  it('derives different keys per keyId', () => {
    const enc = new EnvelopeEncryption(masterKey);
    const a = enc.encrypt('same text', 'case-a');
    const b = enc.encrypt('same text', 'case-b');
    expect(a.ciphertext).not.toBe(b.ciphertext);
  });

  it('rejects a master key of the wrong length', () => {
    expect(() => new EnvelopeEncryption('deadbeef')).toThrow();
  });
});
