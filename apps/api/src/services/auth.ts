import { randomUUID } from 'node:crypto';
import argon2 from 'argon2';
import type { RegisterBody, LoginBody, User } from '@muscle-dad/shared';
import { AppError, unauthorized } from '../lib/errors.js';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_TTL_DAYS,
  type TokenSigner,
  hashToken,
  newRefreshToken,
} from '../lib/tokens.js';
import type { RefreshTokensRepo } from '../repositories/refresh-tokens.js';
import type { UserRow, UsersRepo } from '../repositories/users.js';

/**
 * If a rotated token is presented again within this window we assume a benign race (two tabs
 * refreshing at once) and just reject it. Outside the window it's treated as theft and the
 * whole token family is revoked.
 */
const REUSE_GRACE_MS = 30_000;

const ARGON2_OPTIONS = { type: argon2.argon2id, memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export interface Session {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  refreshExpiresAt: Date;
  user: User;
}

export function toUserDto(row: UserRow): User {
  return {
    id: row.id,
    email: row.email,
    timezone: row.timezone,
    createdAt: row.createdAt.toISOString(),
  };
}

export function createAuthService(deps: {
  users: UsersRepo;
  refreshTokens: RefreshTokensRepo;
  signer: TokenSigner;
  onUserCreated?: (userId: string) => Promise<void>;
}) {
  const { users, refreshTokens, signer } = deps;
  // Verifying against a dummy hash keeps login timing similar for unknown emails.
  const dummyHash = argon2.hash('not-a-real-password', ARGON2_OPTIONS);

  async function issueSession(
    user: UserRow,
    familyId: string = randomUUID(),
    predecessorId?: string,
  ): Promise<Session> {
    const refreshToken = newRefreshToken();
    const refreshExpiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 86_400_000);
    const id = await refreshTokens.insert({
      userId: user.id,
      tokenHash: hashToken(refreshToken),
      familyId,
      expiresAt: refreshExpiresAt,
    });
    if (predecessorId) await refreshTokens.setReplacedBy(predecessorId, id);
    return {
      accessToken: await signer.signAccess(user.id),
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
      refreshToken,
      refreshExpiresAt,
      user: toUserDto(user),
    };
  }

  return {
    async register(input: RegisterBody): Promise<Session> {
      const passwordHash = await argon2.hash(input.password, ARGON2_OPTIONS);
      const user = await users.create({
        email: input.email,
        passwordHash,
        timezone: input.timezone ?? 'UTC',
      });
      if (!user)
        throw new AppError(409, 'email_taken', 'An account with this email already exists');
      await deps.onUserCreated?.(user.id);
      return issueSession(user);
    },

    async login(input: LoginBody): Promise<Session> {
      const user = await users.findByEmail(input.email);
      const ok = user
        ? await argon2.verify(user.passwordHash, input.password)
        : await argon2.verify(await dummyHash, input.password).then(() => false);
      if (!user || !ok) {
        throw new AppError(401, 'invalid_credentials', 'Email or password is incorrect');
      }
      await refreshTokens.purgeStale(user.id);
      return issueSession(user);
    },

    /**
     * Rotates the refresh token: the presented one is revoked and a new one issued.
     *
     * Lost-response recovery: if a rotated token comes back and the token it was rotated into
     * has never been used, the client never received that response (connection dropped
     * mid-refresh, common on mobile). We rotate again from it instead of logging the user out.
     * If the successor was already used, this is genuine reuse: outside a short grace window
     * (two tabs racing) the whole family is revoked.
     */
    async refresh(token: string | undefined): Promise<Session> {
      if (!token) throw unauthorized('No session');
      const row = await refreshTokens.findByHash(hashToken(token));
      if (!row) throw unauthorized('Session not found');
      if (row.expiresAt.getTime() <= Date.now()) throw unauthorized('Session expired');

      if (row.revokedAt) {
        const successor = row.replacedBy ? await refreshTokens.findById(row.replacedBy) : undefined;
        if (
          successor &&
          !successor.revokedAt &&
          (await refreshTokens.revokeIfActive(successor.id))
        ) {
          const user = await users.findById(row.userId);
          if (!user) throw unauthorized('Session not found');
          return issueSession(user, row.familyId, row.id);
        }
        if (Date.now() - row.revokedAt.getTime() > REUSE_GRACE_MS) {
          await refreshTokens.revokeFamily(row.familyId);
        }
        throw unauthorized('Session revoked');
      }

      if (!(await refreshTokens.revokeIfActive(row.id))) throw unauthorized('Session revoked');
      const user = await users.findById(row.userId);
      if (!user) throw unauthorized('Session not found');
      return issueSession(user, row.familyId, row.id);
    },

    /** Revokes the whole family so every token from this login stops working. */
    async logout(token: string | undefined): Promise<void> {
      if (!token) return;
      const row = await refreshTokens.findByHash(hashToken(token));
      if (row) await refreshTokens.revokeFamily(row.familyId);
    },
  };
}
export type AuthService = ReturnType<typeof createAuthService>;
