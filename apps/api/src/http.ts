import { Problem } from './errors.ts';
import { exchangeApi } from './service.ts';
import type { Store } from './store.ts';
import { parseBody } from './validation.ts';

export interface WireRequest {
  path: string;
  method: string;
  cursor?: string;
  body?: string;
  contentType?: string;
}
export function reply(value: unknown, statusCode = 200) {
  return {
    statusCode,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'private, no-store, max-age=0',
      'pragma': 'no-cache',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'no-referrer',
      'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
    },
    body: JSON.stringify(value),
  };
}

export function failure(err: unknown) {
  if (err instanceof Problem) return reply({code:err.code, message:err.message}, err.status);
  // AWS SDK errors can contain item data; do not serialize, log or attach them to the response.
  return reply({code:'INTERNAL', message:'Something went wrong. Refresh and try again.'}, 500);
}

export async function authenticated(store: Store, subject: string, request: WireRequest, mode: 'aws' | 'local') {
  if (request.method === 'GET' && (request.path === '/api/session' || request.path === '/api/health')) {
    return reply({mode});
  }
  const body = request.method === 'POST' ? parseBody(request.body ?? '', request.contentType) : {};
  return reply(await exchangeApi(store, subject, {...request, body}));
}
