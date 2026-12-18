/**
 * Memory-only adapter for local development. No AWS credentials, persistent
 * accounts, plaintext passwords, impersonation header or Lambda fallback.
 */
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import type { IncomingMessage } from 'node:http';
import { isIP } from 'node:net';
import { pathToFileURL } from 'node:url';
import { demo } from './demo.ts';
import { bad, forbidden, missing, Problem, unauthorized } from './errors.ts';
import { authenticated, failure, reply } from './http.ts';
import { newId } from './model.ts';
import { MemoryStore } from './store.ts';
import { DAY, MAX_BODY, only, parseBody } from './validation.ts';
import type { Fields } from './validation.ts';

interface Account { subject: string; salt: Buffer; digest: Buffer }
interface Session { subject: string; expires: number }
const tokenDigest = (token: string) => createHash('sha256').update(token).digest('hex');
const derive = (password: string, salt: Buffer) => new Promise<Buffer>((resolve, reject) => {
  scrypt(password, salt, 32, {N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024}, (err,key) => err ? reject(err) : resolve(key));
});

class Accounts {
  accounts = new Map<string, Account>();
  sessions = new Map<string, Session>();
  attempts = new Map<string, {count: number; until: number}>();
  #dummySalt = randomBytes(16);

  issue(subject: string) {
    const token = randomBytes(32).toString('base64url');
    for (const [id, session] of this.sessions) {
      if (session.expires <= Date.now()) this.sessions.delete(id);
    }
    this.sessions.set(tokenDigest(token), {subject, expires:Date.now() + DAY});
    return token;
  }

  authorize(header?: string) {
    const token = /^Bearer ([\w-]{43})$/i.exec(header ?? '')?.[1];
    if (!token) unauthorized();
    const key = tokenDigest(token);
    const session = this.sessions.get(key);
    if (!session || session.expires <= Date.now()) {
      this.sessions.delete(key);
      unauthorized();
    }
    return {key, subject:session.subject};
  }

  async authenticate(fields: Fields, register: boolean) {
    only(fields, 'email', 'password');
    const email = typeof fields.email === 'string' ? fields.email.trim().toLowerCase() : '';
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) bad('Enter a valid email.');
    if (typeof fields.password !== 'string' || fields.password.length < 10 || fields.password.length > 128) {
      bad('Use a password of 10 to 128 characters.');
    }
    const prior = this.attempts.get(email);
    const limit = prior && prior.until > Date.now() ? prior : { count:0, until:Date.now() + 60_000 };
    this.attempts.set(email, limit);
    if (++limit.count > 10) throw new Problem(429, 'RATE_LIMIT', 'Please wait a minute before trying again.');

    const existing = this.accounts.get(email);
    const salt = register ? randomBytes(16) : existing?.salt ?? this.#dummySalt;
    const digest = await derive(fields.password, salt);
    if (register) {
      // Re-check after async hashing so simultaneous signups cannot replace an account.
      if (this.accounts.has(email)) throw new Problem(409, 'ALREADY_REGISTERED', 'This local email is already registered. Sign in instead.');
      const subject = 'local:' + newId();
      this.accounts.set(email, {subject, salt, digest});
      this.attempts.delete(email);
      return {token:this.issue(subject)};
    }
    if (!existing || !timingSafeEqual(digest, existing.digest)) {
      throw new Problem(401, 'INVALID_LOGIN', 'The email or password did not match.');
    }
    this.attempts.delete(email);
    return {token:this.issue(existing.subject)};
  }
}

async function payload(req: IncomingMessage) {
  const chunks: Buffer[] = [];
  let length = 0;
  for await (const chunk of req) {
    length += chunk.length;
    if (length > MAX_BODY) throw new Problem(413, 'TOO_LARGE', 'Request too large.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

export function createLocalServer() {
  if (process.env.AWS_LAMBDA_FUNCTION_NAME || process.env.AWS_LAMBDA_RUNTIME_API) {
    throw new Error('The local API is not a Lambda handler.');
  }
  const sessions = new Accounts();
  const store = new MemoryStore();

  async function api(req: IncomingMessage) {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname;
    const method = req.method ?? '';
    if (path === '/api/health' && method === 'GET') return reply({mode:'local'});
    const contentType = req.headers['content-type'];
    if (path.startsWith('/api/local/') && method === 'POST') {
      const fields = parseBody(await payload(req), contentType);
      if (path === '/api/local/register' || path === '/api/local/login') {
        return reply(await sessions.authenticate(fields, path === '/api/local/register'));
      }
      if (path === '/api/local/logout') {
        only(fields);
        const { key } = sessions.authorize(req.headers.authorization);
        sessions.sessions.delete(key);
        return reply({ok:true});
      }
      if (path === '/api/local/demo') {
        only(fields);
        const subject = 'demo:' + newId();
        const exchangeId = await demo(store, subject);
        return reply({token:sessions.issue(subject), exchangeId});
      }
      missing();
    }
    const {subject} = sessions.authorize(req.headers.authorization);
    return authenticated(store, subject, {
      path, method, body: method === 'POST' ? await payload(req) : undefined,
      contentType, cursor: url.searchParams.get('cursor') ?? undefined,
    }, 'local');
  }

  return createServer({requestTimeout: 10_000, headersTimeout: 10_000}, async (req, res) => {
    let result: ReturnType<typeof reply>;
    try {
      const remote = req.socket.remoteAddress ?? '';
      if (!isIP(remote) || !['127.0.0.1','::1','::ffff:127.0.0.1'].includes(remote)) forbidden();
      if (!/^(localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/.test(req.headers.host ?? '')) forbidden();
      const origin = req.headers.origin;
      if (origin) {
        if (!/^http:\/\/(localhost|127\.0\.0\.1|\[::1\]):\d{1,5}$/.test(origin)) forbidden();
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Vary', 'Origin');
        res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, Cache-Control, Pragma');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      }
      if (req.method === 'OPTIONS') {
        res.writeHead(204).end();
        return;
      }
      result = await api(req);
    } catch (err) {
      result = failure(err);
    }
    res.writeHead(result.statusCode, result.headers).end(result.body);
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.API_PORT ?? 8787);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('API_PORT must be a valid port number.');
  createLocalServer().listen(port, '127.0.0.1', () => {
    console.log('Local exchange API: http://127.0.0.1:' + port + ' (memory only; resets on exit)');
  });
}
