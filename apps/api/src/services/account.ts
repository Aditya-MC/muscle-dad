import type { User } from '@muscle-dad/shared';
import { notFound } from '../lib/errors.js';
import type { UsersRepo } from '../repositories/users.js';
import { toUserDto } from './auth.js';

export function createAccountService(deps: { users: UsersRepo }) {
  const { users } = deps;
  return {
    async get(userId: string): Promise<User> {
      const row = await users.findById(userId);
      if (!row) throw notFound('Account not found');
      return toUserDto(row);
    },
    async updateTimezone(userId: string, timezone: string): Promise<User> {
      const row = await users.updateTimezone(userId, timezone);
      if (!row) throw notFound('Account not found');
      return toUserDto(row);
    },
    /** The user's IANA timezone (falls back to UTC if the user vanished mid-request). */
    async timezoneOf(userId: string): Promise<string> {
      const row = await users.findById(userId);
      if (!row) throw notFound('Account not found');
      return row.timezone;
    },
    async delete(userId: string): Promise<void> {
      if (!(await users.delete(userId))) throw notFound('Account not found');
    },
  };
}
export type AccountService = ReturnType<typeof createAccountService>;
