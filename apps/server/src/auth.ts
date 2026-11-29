import { SignJWT, jwtVerify } from 'jose';
import { config } from './config';

const secret = new TextEncoder().encode(config.jwtSecret);

const ISSUER = 'blockparty';
const AUDIENCE = 'blockparty-client';

export async function issueToken(userId: string): Promise<string> {
  return new SignJWT({})
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(userId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(config.tokenTtl)
    .sign(secret);
}

export async function verifyToken(token: unknown): Promise<string | null> {
  if (typeof token !== 'string' || token.length < 20) return null;
  try {
    const { payload } = await jwtVerify(token, secret, { issuer: ISSUER, audience: AUDIENCE });
    return typeof payload.sub === 'string' ? payload.sub : null;
  } catch {
    return null;
  }
}

/** Reads `Authorization: Bearer <token>` and returns the user id, if valid. */
export async function userIdFromHeader(header: string | undefined): Promise<string | null> {
  if (!header) return null;
  const [scheme, value] = header.split(' ');
  if (!scheme || scheme.toLowerCase() !== 'bearer' || !value) return null;
  return verifyToken(value);
}
