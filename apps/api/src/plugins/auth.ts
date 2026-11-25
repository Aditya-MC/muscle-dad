import fp from 'fastify-plugin';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { unauthorized } from '../lib/errors.js';
import type { TokenSigner } from '../lib/tokens.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by `app.authenticate`. Always the identity from the verified JWT, never the client. */
    userId: string;
  }
  interface FastifyInstance {
    authenticate: (req: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}

export const authPlugin = fp<{ signer: TokenSigner }>(
  async (app, { signer }) => {
    app.decorateRequest('userId', '');
    app.decorate('authenticate', async (req: FastifyRequest) => {
      const header = req.headers.authorization;
      if (!header?.startsWith('Bearer ')) throw unauthorized();
      const userId = await signer.verifyAccess(header.slice(7));
      if (!userId) throw unauthorized('Invalid or expired access token');
      req.userId = userId;
    });
  },
  { name: 'auth' },
);
