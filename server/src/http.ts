// A small HTTP layer on node:http: routing with :params, JSON and form bodies,
// raw body kept for signature checks, CORS, and errors as JSON.
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { config } from './config.ts';
import { log } from './log.ts';
import { allow, clientIp } from './core/ratelimit.ts';

export type Req = {
  method: string;
  path: string;
  url: string; // path + query exactly as received (used for Twilio signatures)
  params: Record<string, string>;
  query: URLSearchParams;
  headers: http.IncomingHttpHeaders;
  rawBody: string;
  body: any; // parsed JSON object or form fields (Record<string,string>)
  form: Record<string, string>; // form fields when content-type is urlencoded, else {}
  ip: string; // the caller's IP (for rate limits)
};

export type Res =
  | { status?: number; json: unknown; headers?: Record<string, string> }
  | { status?: number; xml: string; headers?: Record<string, string> }
  | { status?: number; text: string; headers?: Record<string, string> }
  | { status?: number; data: Buffer; type: string; headers?: Record<string, string> };

export type Handler = (req: Req) => Promise<Res> | Res;

export class HttpError extends Error {
  status: number;
  code: string;
  extra?: Record<string, unknown>;
  constructor(status: number, code: string, message: string, extra?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.code = code;
    this.extra = extra;
  }
}

export const bad = (message: string, code = 'bad_request', extra?: Record<string, unknown>) =>
  new HttpError(400, code, message, extra);
export const notFound = (message = 'Not found') => new HttpError(404, 'not_found', message);
export const conflict = (message: string, code = 'conflict', extra?: Record<string, unknown>) =>
  new HttpError(409, code, message, extra);
export const forbidden = (message = 'Forbidden', code = 'forbidden') => new HttpError(403, code, message);
export const unauthorized = (message = 'Sign in first') => new HttpError(401, 'unauthorized', message);

type Route = { method: string; parts: string[]; handler: Handler };

export class Router {
  private routes: Route[] = [];

  on(method: string, pattern: string, handler: Handler) {
    this.routes.push({ method, parts: pattern.split('/').filter(Boolean), handler });
    return this;
  }
  get(p: string, h: Handler) { return this.on('GET', p, h); }
  post(p: string, h: Handler) { return this.on('POST', p, h); }
  patch(p: string, h: Handler) { return this.on('PATCH', p, h); }
  delete(p: string, h: Handler) { return this.on('DELETE', p, h); }

  match(method: string, path: string): { handler: Handler; params: Record<string, string> } | null {
    const segs = path.split('/').filter(Boolean);
    for (const r of this.routes) {
      if (r.method !== method || r.parts.length !== segs.length) continue;
      const params: Record<string, string> = {};
      let ok = true;
      for (let i = 0; i < segs.length; i++) {
        const p = r.parts[i]!;
        const s = segs[i]!;
        if (p.startsWith(':')) params[p.slice(1)] = decodeURIComponent(s);
        else if (p !== s) { ok = false; break; }
      }
      if (ok) return { handler: r.handler, params };
    }
    return null;
  }
}

const MAX_BODY = 1_000_000;

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        reject(new HttpError(413, 'too_large', 'Body too large'));
        req.destroy();
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function corsHeaders(origin: string | undefined): Record<string, string> {
  const allowed = config.appOrigins;
  let allow = '';
  if (allowed.includes('*')) allow = origin || '*';
  else if (origin && allowed.includes(origin)) allow = origin;
  if (!allow) return {};
  return {
    'access-control-allow-origin': allow,
    'access-control-allow-methods': 'GET,POST,PATCH,DELETE,OPTIONS',
    'access-control-allow-headers': 'authorization,content-type',
    'access-control-max-age': '600',
    vary: 'origin',
  };
}

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

/** Reads a file of the website. Returns null for anything outside the folder or missing. */
export async function readStatic(dir: string, urlPath: string): Promise<{ data: Buffer; type: string } | null> {
  let rel: string;
  try {
    rel = decodeURIComponent(urlPath);
  } catch {
    return null;
  }
  if (rel.includes('\0')) return null;
  if (rel.endsWith('/')) rel += 'index.html';
  const file = path.resolve(dir, '.' + path.posix.normalize('/' + rel));
  if (file !== dir && !file.startsWith(dir + path.sep)) return null;
  if (path.basename(file).startsWith('.')) return null;
  try {
    const data = await fs.readFile(file);
    return { data, type: TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream' };
  } catch {
    return null;
  }
}

export function createServer(router: Router, opts: { staticDir?: string } = {}) {
  return http.createServer(async (req, res) => {
    const started = Date.now();
    const url = req.url || '/';
    const u = new URL(url, 'http://localhost');
    const method = (req.method || 'GET').toUpperCase();
    const cors = corsHeaders(req.headers.origin);

    const send = (status: number, headers: Record<string, string>, body: string | Buffer) => {
      res.writeHead(status, { ...cors, ...headers });
      res.end(body);
      if (u.pathname !== '/health') log.info(`${method} ${u.pathname} ${status} ${Date.now() - started}ms`);
    };

    if (method === 'OPTIONS') return send(204, {}, '');

    try {
      const m = router.match(method, u.pathname);
      if (!m && opts.staticDir && (method === 'GET' || method === 'HEAD')) {
        const file = await readStatic(opts.staticDir, u.pathname);
        if (file) {
          const head = {
            'content-type': file.type,
            'cache-control': 'no-cache',
            'x-content-type-options': 'nosniff',
            'referrer-policy': 'strict-origin-when-cross-origin',
            'accept-ranges': 'bytes',
          };
          // Byte ranges: Safari on iPhone only plays a video when the server answers them.
          const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range || ''));
          if (range && (range[1] || range[2])) {
            const size = file.data.length;
            let start = range[1] ? Number(range[1]) : size - Number(range[2]);
            let end = range[1] && range[2] ? Number(range[2]) : size - 1;
            start = Math.max(0, start);
            end = Math.min(end, size - 1);
            if (start > end) {
              res.writeHead(416, { ...head, 'content-range': `bytes */${size}` });
              res.end();
              return;
            }
            res.writeHead(206, { ...head, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': String(end - start + 1) });
            res.end(method === 'HEAD' ? undefined : file.data.subarray(start, end + 1));
            return;
          }
          res.writeHead(200, head);
          res.end(method === 'HEAD' ? undefined : file.data);
          return;
        }
      }
      if (!m) throw notFound(`No route for ${method} ${u.pathname}`);
      const ip = clientIp(req.headers, req.socket.remoteAddress);
      // Every request that changes something counts against the caller's IP. Provider webhooks are exempt
      // (they are signature-checked and come in bursts during a call).
      if (method !== 'GET' && !/^\/(twilio|elevenlabs|stripe)\//.test(u.pathname)) {
        if (!allow(`ip:${ip}`, Number(process.env.RATE_LIMIT_PER_MIN) || 120, 60_000)) {
          throw new HttpError(429, 'rate_limited', 'Too many requests. Please wait a minute and try again.');
        }
      }

      const rawBody = method === 'GET' || method === 'HEAD' ? '' : await readBody(req);
      const ctype = String(req.headers['content-type'] || '');
      let body: any = {};
      let form: Record<string, string> = {};
      if (rawBody) {
        if (ctype.includes('application/x-www-form-urlencoded')) {
          form = Object.fromEntries(new URLSearchParams(rawBody));
          body = form;
        } else if (ctype.includes('application/json') || /^[\s]*[{[]/.test(rawBody)) {
          try {
            body = JSON.parse(rawBody);
          } catch {
            throw bad('Body is not valid JSON');
          }
        }
      }

      const out = await m.handler({
        method,
        path: u.pathname,
        url,
        params: m.params,
        query: u.searchParams,
        headers: req.headers,
        rawBody,
        body: body ?? {},
        form,
        ip,
      });

      const status = out.status ?? 200;
      if ('xml' in out) return send(status, { 'content-type': 'text/xml; charset=utf-8', ...out.headers }, out.xml);
      if ('text' in out) return send(status, { 'content-type': 'text/plain; charset=utf-8', ...out.headers }, out.text);
      if ('data' in out) return send(status, { 'content-type': out.type, ...out.headers }, out.data);
      return send(status, { 'content-type': 'application/json; charset=utf-8', ...out.headers }, JSON.stringify(out.json));
    } catch (e) {
      if (e instanceof HttpError) {
        if (e.status >= 500 && e.status !== 501) log.error(e.message);
        return send(e.status, { 'content-type': 'application/json' }, JSON.stringify({ error: e.code, message: e.message, ...e.extra }));
      }
      log.error(`Unhandled error on ${method} ${u.pathname}:`, e);
      return send(500, { 'content-type': 'application/json' }, JSON.stringify({ error: 'server_error', message: 'Something went wrong' }));
    }
  });
}

// ---------- small validation helpers ----------
export function reqString(v: unknown, name: string, max = 2000): string {
  if (typeof v !== 'string' || !v.trim()) throw bad(`${name} is required`);
  if (v.length > max) throw bad(`${name} is too long (max ${max} characters)`);
  return v.trim();
}
export function optString(v: unknown, name: string, max = 2000): string | undefined {
  if (v === undefined || v === null || v === '') return undefined;
  return reqString(v, name, max);
}

export function xmlEscape(s: string): string {
  return s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);
}
