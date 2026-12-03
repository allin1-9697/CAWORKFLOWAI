import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';

export interface AuthenticatedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string;
}

export interface AuthenticatedRequest extends Request {
  authUser?: AuthenticatedUser;
}

let cachedCerts: Record<string, string> = {};
let certsExpiryMs = 0;

function getFirebaseProjectId(): string {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  const raw = fs.readFileSync(configPath, 'utf-8');
  const parsed = JSON.parse(raw) as { projectId?: string };
  if (!parsed.projectId) {
    throw new Error('Missing projectId in firebase-applet-config.json');
  }
  return parsed.projectId;
}

async function fetchGoogleCerts(): Promise<Record<string, string>> {
  if (Date.now() < certsExpiryMs && Object.keys(cachedCerts).length > 0) {
    return cachedCerts;
  }
  const res = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!res.ok) {
    throw new Error(`Failed to load Firebase public certificates (${res.status})`);
  }
  const cacheControl = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  cachedCerts = (await res.json()) as Record<string, string>;
  certsExpiryMs = Date.now() + maxAgeSec * 1000;
  return cachedCerts;
}

function decodeBase64Url(input: string): Buffer {
  const normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  return Buffer.from(normalized + pad, 'base64');
}

export async function verifyFirebaseToken(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required. Please sign in to CA360 AI.' });
      return;
    }

    const token = authHeader.slice(7).trim();
    const parts = token.split('.');
    if (parts.length !== 3) {
      res.status(401).json({ error: 'Invalid authentication token format.' });
      return;
    }

    const [headerB64, payloadB64, signatureB64] = parts;
    const header = JSON.parse(decodeBase64Url(headerB64).toString('utf-8')) as {
      alg?: string;
      kid?: string;
    };
    const payload = JSON.parse(decodeBase64Url(payloadB64).toString('utf-8')) as {
      aud?: string;
      iss?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    if (header.alg !== 'RS256' || !header.kid) {
      res.status(401).json({ error: 'Unsupported token signing algorithm.' });
      return;
    }

    const certs = await fetchGoogleCerts();
    const cert = certs[header.kid];
    if (!cert) {
      res.status(401).json({ error: 'Token signing key expired or unrecognized.' });
      return;
    }

    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${headerB64}.${payloadB64}`);
    verifier.end();
    const signatureValid = verifier.verify(cert, decodeBase64Url(signatureB64));
    if (!signatureValid) {
      res.status(401).json({ error: 'Token signature verification failed.' });
      return;
    }

    const projectId = getFirebaseProjectId();
    const nowSec = Math.floor(Date.now() / 1000);
    if (payload.aud !== projectId) {
      res.status(401).json({ error: 'Token audience mismatch.' });
      return;
    }
    if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
      res.status(401).json({ error: 'Token issuer mismatch.' });
      return;
    }
    if (!payload.sub || !payload.exp || payload.exp <= nowSec) {
      res.status(401).json({ error: 'Authentication session expired. Please sign in again.' });
      return;
    }
    if (!payload.email_verified) {
      res.status(403).json({ error: 'Verified email required to access CA360 AI workspace APIs.' });
      return;
    }

    req.authUser = {
      uid: payload.sub,
      email: payload.email || '',
      emailVerified: Boolean(payload.email_verified),
      name: payload.name || payload.email || 'CA User',
    };
    next();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Authentication verification failed';
    res.status(401).json({ error: message });
  }
}
