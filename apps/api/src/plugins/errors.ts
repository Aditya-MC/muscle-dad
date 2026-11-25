import type { FastifyError, FastifyInstance } from 'fastify';
import {
  hasZodFastifySchemaValidationErrors,
  isResponseSerializationError,
} from 'fastify-type-provider-zod';
import { AppError } from '../lib/errors.js';

/** Every error leaves the API as `{ error: { code, message, details? } }`. */
export function registerErrorHandling(app: FastifyInstance): void {
  app.setErrorHandler((err: FastifyError, req, reply) => {
    if (hasZodFastifySchemaValidationErrors(err)) {
      return reply.status(400).send({
        error: {
          code: 'validation_error',
          message: 'Request is invalid',
          details: err.validation.map((v) => ({
            path: v.instancePath || v.params.issue.path.join('.'),
            message: v.message,
          })),
        },
      });
    }
    if (err instanceof AppError) {
      return reply.status(err.statusCode).send({
        error: {
          code: err.code,
          message: err.message,
          ...(err.details === undefined ? {} : { details: err.details }),
        },
      });
    }
    if (isResponseSerializationError(err)) {
      req.log.error({ err: err.cause.issues, url: err.url }, 'response serialization failed');
      return reply
        .status(500)
        .send({ error: { code: 'internal', message: 'Something went wrong' } });
    }
    if (err.statusCode === 429) {
      return reply.status(429).send({
        error: { code: 'rate_limited', message: 'Too many requests. Try again shortly.' },
      });
    }
    if (err.statusCode && err.statusCode >= 400 && err.statusCode < 500) {
      return reply.status(err.statusCode).send({
        error: { code: err.code?.toLowerCase() ?? 'bad_request', message: err.message },
      });
    }
    req.log.error({ err }, 'unhandled error');
    return reply.status(500).send({ error: { code: 'internal', message: 'Something went wrong' } });
  });
}
