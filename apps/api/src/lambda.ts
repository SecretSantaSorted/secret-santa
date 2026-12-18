import { DynamoStore } from './dynamo.ts';
import { missing, unauthorized } from './errors.ts';
import { authenticated, failure } from './http.ts';

/** Minimal shape of HTTP API payload 2.0; only the gateway may invoke this function.
 * Gateway verifies Cognito signatures, issuer, audience, timestamps and scope.
 * We additionally bind the access token to this client and ignore body/header identities.
 */
export interface GatewayEvent {
  version?: string;
  rawPath?: string;
  headers?: Record<string,string | undefined>;
  queryStringParameters?: Record<string,string | undefined>;
  body?: string;
  isBase64Encoded?: boolean;
  requestContext?: {
    http?: {method?: string};
    authorizer?: {jwt?: {claims?: Record<string,unknown>; scopes?: string[]}};
  };
}

export function principal(event: GatewayEvent): string {
  const issuer = process.env.COGNITO_ISSUER;
  const clientId = process.env.COGNITO_CLIENT_ID;
  const jwt = event?.requestContext?.authorizer?.jwt;
  const c = jwt?.claims;
  if (!issuer || !clientId || !c || event.version !== '2.0' ||
      c.token_use !== 'access' || c.client_id !== clientId || c.iss !== issuer ||
      typeof c.sub !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(c.sub) ||
      !Number.isSafeInteger(Number(c.exp)) || Number(c.exp) <= Math.floor(Date.now() / 1000) ||
      !Array.isArray(jwt.scopes) || !jwt.scopes.includes('openid') ||
      typeof c.scope !== 'string' || !c.scope.split(/\s+/).includes('openid')) unauthorized();
  return c.sub;
}

let store: DynamoStore | undefined;
export async function handler(event: GatewayEvent) {
  try {
    const subject = principal(event);
    const path = event.rawPath;
    const method = event.requestContext?.http?.method;
    if (!path || !method || !path.startsWith('/api/') || path.startsWith('/api/local/')) missing();
    if (!process.env.TABLE_NAME) throw new Error('Missing data store configuration.');
    store ??= new DynamoStore(process.env.TABLE_NAME);
    return await authenticated(store, subject, {
      method, path,
      contentType: event.headers?.['content-type'] ?? event.headers?.['Content-Type'],
      body: event.isBase64Encoded ? Buffer.from(event.body ?? '', 'base64').toString('utf8') : event.body,
      cursor: event.queryStringParameters?.cursor,
    }, 'aws');
  } catch (error) {
    return failure(error);
  }
}
