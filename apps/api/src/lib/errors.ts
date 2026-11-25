export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const badRequest = (message: string, details?: unknown): AppError =>
  new AppError(400, 'bad_request', message, details);
export const unauthorized = (message = 'Authentication required'): AppError =>
  new AppError(401, 'unauthorized', message);
export const forbidden = (message = 'Forbidden'): AppError =>
  new AppError(403, 'forbidden', message);
export const notFound = (message = 'Not found'): AppError =>
  new AppError(404, 'not_found', message);
export const conflict = (message: string): AppError => new AppError(409, 'conflict', message);
export const serviceUnavailable = (message: string): AppError =>
  new AppError(503, 'service_unavailable', message);
