// A minimal WebSocket server (RFC 6455) on node:http "upgrade", so the server keeps zero dependencies.
// Enough for Twilio Media Streams (in) and the app's live call audio (out): text, binary, ping, close.
import crypto from 'node:crypto';
import type http from 'node:http';
import type { Duplex } from 'node:stream';

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_FRAME = 1 << 20;

export class WSocket {
  private buf: Buffer = Buffer.alloc(0);
  private parts: Buffer[] = [];
  private partOp = 0;
  private closed = false;
  private pinger: NodeJS.Timeout;
  onMessage: (data: string | Buffer) => void = () => {};
  onClose: () => void = () => {};

  private socket: Duplex;

  constructor(socket: Duplex, head?: Buffer) {
    this.socket = socket;
    socket.on('data', (d: Buffer) => this.read(d));
    socket.on('close', () => this.finish());
    socket.on('error', () => this.finish());
    // Keeps proxies (Railway) from closing a quiet socket, e.g. while the phone is still ringing.
    this.pinger = setInterval(() => this.frame(0x9, Buffer.alloc(0)), 20_000);
    this.pinger.unref?.();
    if (head && head.length) this.read(head);
  }

  get isOpen() { return !this.closed; }
  /** Bytes waiting to go out: callers drop audio for slow listeners instead of piling it up. */
  get backlog() { return (this.socket as any).writableLength ?? 0; }

  send(data: string | Buffer) {
    if (typeof data === 'string') this.frame(0x1, Buffer.from(data, 'utf8'));
    else this.frame(0x2, data);
  }

  close(code = 1000) {
    if (this.closed) return;
    const b = Buffer.alloc(2);
    b.writeUInt16BE(code);
    this.frame(0x8, b);
    this.socket.end();
    this.finish();
  }

  private finish() {
    if (this.closed) return;
    this.closed = true;
    clearInterval(this.pinger);
    try { this.socket.destroy(); } catch {}
    this.onClose();
  }

  private frame(op: number, payload: Buffer) {
    if (this.closed) return;
    const n = payload.length;
    let head: Buffer;
    if (n < 126) head = Buffer.from([0x80 | op, n]);
    else if (n < 65536) { head = Buffer.alloc(4); head[0] = 0x80 | op; head[1] = 126; head.writeUInt16BE(n, 2); }
    else { head = Buffer.alloc(10); head[0] = 0x80 | op; head[1] = 127; head.writeBigUInt64BE(BigInt(n), 2); }
    try { this.socket.write(Buffer.concat([head, payload])); } catch { this.finish(); }
  }

  private read(d: Buffer) {
    this.buf = this.buf.length ? Buffer.concat([this.buf, d]) : d;
    for (;;) {
      if (this.buf.length < 2) return;
      const b0 = this.buf[0]!, b1 = this.buf[1]!;
      const fin = (b0 & 0x80) !== 0, op = b0 & 0x0f, masked = (b1 & 0x80) !== 0;
      let len = b1 & 0x7f, off = 2;
      if (len === 126) { if (this.buf.length < 4) return; len = this.buf.readUInt16BE(2); off = 4; }
      else if (len === 127) { if (this.buf.length < 10) return; len = Number(this.buf.readBigUInt64BE(2)); off = 10; }
      if (len > MAX_FRAME) return this.close(1009);
      const need = off + (masked ? 4 : 0) + len;
      if (this.buf.length < need) return;
      let payload = this.buf.subarray(off + (masked ? 4 : 0), need);
      if (masked) {
        const mask = this.buf.subarray(off, off + 4);
        payload = Buffer.from(payload);
        for (let i = 0; i < payload.length; i++) payload[i]! ^= mask[i & 3]!;
      }
      this.buf = this.buf.subarray(need);

      if (op === 0x8) return this.close();
      if (op === 0x9) { this.frame(0xa, payload); continue; }
      if (op === 0xa) continue;
      if (op === 0x1 || op === 0x2) { this.partOp = op; this.parts = []; }
      else if (op !== 0x0) continue;
      this.parts.push(Buffer.from(payload));
      if (!fin) continue;
      const all = Buffer.concat(this.parts);
      this.parts = [];
      try { this.onMessage(this.partOp === 0x1 ? all.toString('utf8') : all); } catch {}
    }
  }
}

/** Completes the WebSocket handshake. Returns null (and closes the socket) if the request is not a WebSocket upgrade. */
export function acceptWebSocket(req: http.IncomingMessage, socket: Duplex, head: Buffer): WSocket | null {
  const key = req.headers['sec-websocket-key'];
  if (String(req.headers.upgrade || '').toLowerCase() !== 'websocket' || typeof key !== 'string') {
    socket.end('HTTP/1.1 400 Bad Request\r\n\r\n');
    return null;
  }
  const accept = crypto.createHash('sha1').update(key + GUID).digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
  );
  (socket as any).setNoDelay?.(true);
  return new WSocket(socket, head);
}

export function rejectUpgrade(socket: Duplex, status = 404, text = 'Not Found') {
  try { socket.end(`HTTP/1.1 ${status} ${text}\r\nConnection: close\r\n\r\n`); } catch {}
}
