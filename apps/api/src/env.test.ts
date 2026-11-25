import { describe, expect, it } from 'vitest';
import { loadEnv } from './env.js';

const base = {
  DATABASE_URL: 'postgres://u:p@localhost:5432/db',
  JWT_SECRET: 'x'.repeat(32),
  CRON_SECRET: 'y'.repeat(24),
};

describe('loadEnv', () => {
  it('applies defaults for a minimal valid env', () => {
    const env = loadEnv(base);
    expect(env.PORT).toBe(3000);
    expect(env.NODE_ENV).toBe('development');
    expect(env.RUN_MIGRATIONS_ON_BOOT).toBe(true);
  });

  it('fails fast listing every invalid variable', () => {
    expect(() => loadEnv({ JWT_SECRET: 'short' })).toThrow(
      /DATABASE_URL[\s\S]*JWT_SECRET[\s\S]*CRON_SECRET/,
    );
  });

  it('requires VAPID keys and SSL in production', () => {
    expect(() => loadEnv({ ...base, NODE_ENV: 'production' })).toThrow(/VAPID[\s\S]*DATABASE_SSL/);
  });

  it('rejects only one VAPID key', () => {
    expect(() => loadEnv({ ...base, VAPID_PUBLIC_KEY: 'abc' })).toThrow(/VAPID_PRIVATE_KEY/);
  });
});
