import { generateToken, hashToken, verifyTokenHash } from './crypto.util.js';

describe('refresh token utility', () => {
  it('generates a random opaque token each time', () => {
    const first = generateToken();
    const second = generateToken();

    expect(first).toEqual(expect.any(String));
    expect(first.length).toBeGreaterThan(32);
    expect(first).not.toBe(second);
  });

  it('hashes deterministically and verifies a matching token', () => {
    const token = generateToken();
    const hash = hashToken(token);

    expect(hash).toMatch(/^[a-f0-9]{64}$/);
    expect(hashToken(token)).toBe(hash);
    expect(verifyTokenHash(token, hash)).toBe(true);
  });

  it('rejects a different token and a malformed hash', () => {
    const token = generateToken();
    const hash = hashToken(token);

    expect(verifyTokenHash(`${token}-tampered`, hash)).toBe(false);
    expect(verifyTokenHash(token, 'not-a-sha256-hash')).toBe(false);
  });
});
