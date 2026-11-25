import { describe, expect, it } from 'vitest';
import { TokenSigner, hashToken, newRefreshToken, safeEqual } from './tokens.js';

describe('tokens', () => {
  const signer = new TokenSigner('s'.repeat(40));

  it('round-trips an access token', async () => {
    const token = await signer.signAccess('3b241101-e2bb-4255-8caf-4136c566a962');
    expect(await signer.verifyAccess(token)).toBe('3b241101-e2bb-4255-8caf-4136c566a962');
  });

  it('rejects tokens signed with another key, tampered, or garbage', async () => {
    const other = new TokenSigner('o'.repeat(40));
    const token = await other.signAccess('u1');
    expect(await signer.verifyAccess(token)).toBeNull();
    expect(await signer.verifyAccess(`${token}x`)).toBeNull();
    expect(await signer.verifyAccess('garbage')).toBeNull();
  });

  it('creates unique refresh tokens and stable hashes', () => {
    const a = newRefreshToken();
    expect(a).not.toBe(newRefreshToken());
    expect(hashToken(a)).toBe(hashToken(a));
    expect(hashToken(a)).toHaveLength(64);
  });

  it('compares secrets safely', () => {
    expect(safeEqual('abc', 'abc')).toBe(true);
    expect(safeEqual('abc', 'abcd')).toBe(false);
  });
});
