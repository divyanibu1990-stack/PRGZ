import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

const SESSION_SECRET =
  process.env.SESSION_SECRET && process.env.SESSION_SECRET.trim().length >= 16
    ? process.env.SESSION_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const TOKEN_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours

export interface TokenPayload {
  sub: string;
  jti: string;
  role: 'customer' | 'admin';
  email: string;
  name: string;
  username?: string;
  tv?: number;
  exp: number;
}

const revokedTokenIds = new Map<string, number>();

function pruneRevokedTokens(): void {
  const now = Date.now();
  for (const [jti, exp] of revokedTokenIds.entries()) {
    if (exp <= now) revokedTokenIds.delete(jti);
  }
}

export interface AuthenticatedRequest extends Request {
  user?: TokenPayload;
}

const TEMP_UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const TEMP_LOWER = 'abcdefghijkmnopqrstuvwxyz';
const TEMP_DIGITS = '23456789';
const TEMP_SYMBOLS = '!@#$%&*-_';
const TEMP_ALL = TEMP_UPPER + TEMP_LOWER + TEMP_DIGITS + TEMP_SYMBOLS;

export function generateStrongTemporaryPassword(length = 16): string {
  const safeLength = Math.max(12, Math.min(32, Math.floor(length)));
  const chars: string[] = [
    TEMP_UPPER[crypto.randomInt(TEMP_UPPER.length)],
    TEMP_LOWER[crypto.randomInt(TEMP_LOWER.length)],
    TEMP_DIGITS[crypto.randomInt(TEMP_DIGITS.length)],
    TEMP_SYMBOLS[crypto.randomInt(TEMP_SYMBOLS.length)],
  ];
  while (chars.length < safeLength) {
    chars.push(TEMP_ALL[crypto.randomInt(TEMP_ALL.length)]);
  }
  // Fisher-Yates shuffle with CSPRNG
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = crypto.randomInt(i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join('');
}

export function hashActionToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export function generateActionToken(): { rawToken: string; tokenHash: string } {
  const rawToken = crypto.randomBytes(32).toString('hex');
  return { rawToken, tokenHash: hashActionToken(rawToken) };
}

export class ActionRateLimiter {
  private readonly cooldownMs: number;
  private readonly maxPerWindow: number;
  private readonly windowMs: number;
  private readonly lastSent = new Map<string, number>();
  private readonly hits = new Map<string, number[]>();

  constructor(options: { cooldownMs: number; maxPerWindow: number; windowMs: number }) {
    this.cooldownMs = options.cooldownMs;
    this.maxPerWindow = options.maxPerWindow;
    this.windowMs = options.windowMs;
  }

  checkAndConsume(key: string, now = Date.now()): { allowed: boolean; retryAfterSec: number } {
    const prevLast = this.lastSent.get(key) ?? 0;
    if (this.cooldownMs > 0 && now - prevLast < this.cooldownMs) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((this.cooldownMs - (now - prevLast)) / 1000)),
      };
    }

    const windowStart = now - this.windowMs;
    const recent = (this.hits.get(key) || []).filter((ts) => ts > windowStart);
    if (recent.length >= this.maxPerWindow) {
      const oldest = recent[0] ?? now;
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((oldest + this.windowMs - now) / 1000)),
      };
    }

    recent.push(now);
    this.hits.set(key, recent);
    this.lastSent.set(key, now);

    // Opportunistic pruning
    if (this.hits.size > 5000) {
      for (const [k, list] of this.hits.entries()) {
        const kept = list.filter((ts) => ts > windowStart);
        if (kept.length === 0) {
          this.hits.delete(k);
          this.lastSent.delete(k);
        } else {
          this.hits.set(k, kept);
        }
      }
    }

    return { allowed: true, retryAfterSec: 0 };
  }
}

export function hashPassword(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(plain: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  if (!salt || !keyHex) return false;
  try {
    const keyBuf = Buffer.from(keyHex, 'hex');
    const derived = crypto.scryptSync(plain, salt, 64);
    if (keyBuf.length !== derived.length) return false;
    return crypto.timingSafeEqual(keyBuf, derived);
  } catch {
    return false;
  }
}

export function safeCompareStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) {
    // Compare against dummy to avoid leaking length quickly
    const hashA = crypto.createHash('sha256').update(bufA).digest();
    const hashB = crypto.createHash('sha256').update(bufB).digest();
    crypto.timingSafeEqual(hashA, hashB);
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + '='.repeat(padLen), 'base64').toString('utf8');
}

export function signToken(payload: Omit<TokenPayload, 'exp' | 'jti'>): string {
  const fullPayload: TokenPayload = {
    ...payload,
    jti: crypto.randomBytes(16).toString('hex'),
    exp: Date.now() + TOKEN_TTL_MS,
  };
  const encoded = base64UrlEncode(JSON.stringify(fullPayload));
  const sig = base64UrlEncode(
    crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest()
  );
  return `${encoded}.${sig}`;
}

export function verifyToken(token: string): TokenPayload | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  const expectedSig = base64UrlEncode(
    crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest()
  );
  if (!safeCompareStrings(sig, expectedSig)) return null;
  try {
    const parsed = JSON.parse(base64UrlDecode(encoded)) as TokenPayload;
    if (!parsed || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    if (parsed.role !== 'customer' && parsed.role !== 'admin') return null;
    if (!parsed.sub || !parsed.email || !parsed.jti) return null;
    pruneRevokedTokens();
    if (revokedTokenIds.has(parsed.jti)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function revokeToken(token: string): void {
  const payload = verifyToken(token);
  if (!payload) return;
  pruneRevokedTokens();
  revokedTokenIds.set(payload.jti, payload.exp);
}

export function extractBearerToken(req: Request): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) return null;
  return header.slice(7).trim() || null;
}

export function optionalAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): void {
  const token = extractBearerToken(req);
  if (token) {
    const payload = verifyToken(token);
    if (payload) {
      req.user = payload;
    }
  }
  next();
}

export function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired. Please sign in again.' });
    return;
  }
  req.user = payload;
  next();
}

export function requireAdmin(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): void {
  const token = extractBearerToken(req);
  if (!token) {
    res.status(401).json({ error: 'Admin sign-in required.' });
    return;
  }
  const payload = verifyToken(token);
  if (!payload || payload.role !== 'admin') {
    res.status(403).json({ error: 'Administrator privileges required.' });
    return;
  }
  req.user = payload;
  next();
}
