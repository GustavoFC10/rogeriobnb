import { createPublicKey, createVerify } from 'node:crypto';
import { accessGroups } from './viagens.mjs';

const cookieName = 'rogeriobnb_grupo';
const decode = (part) => Buffer.from(part.replaceAll('-', '+').replaceAll('_', '/'), 'base64').toString('utf8');

export function signedGroup(cookieHeader = '', publicKeyB64) {
  if (!publicKeyB64) return null;
  const token = cookieHeader.split(';').map((entry) => entry.trim()).find((entry) => entry.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
  const match = /^([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/.exec(token ?? '');
  if (!match) return null;
  try {
    const header = JSON.parse(decode(match[1]));
    const claims = JSON.parse(decode(match[2]));
    if (header.alg !== 'RS256' || claims.iss !== 'rogeriobnb-grupo' || !Number.isInteger(claims.exp) || claims.exp <= Math.floor(Date.now() / 1000)) return null;
    const group = accessGroups.find(({ id }) => id === claims.group);
    if (!group) return null;
    const profileId = claims.profile ?? null;
    if (profileId !== null && !group.profiles?.some(({ id }) => id === profileId)) return null;
    const verifier = createVerify('RSA-SHA256');
    verifier.update(`${match[1]}.${match[2]}`);
    verifier.end();
    const publicKey = createPublicKey({ key: Buffer.from(publicKeyB64, 'base64'), format: 'der', type: 'spki' });
    return verifier.verify(publicKey, Buffer.from(match[3], 'base64url')) ? { ...group, profileId, sessionExpiresAt: claims.exp } : null;
  } catch {
    return null;
  }
}

export function setGroupCookie(res, token, sessionExpiresAt, req, env) {
  const secure = env.VERCEL || req.socket?.encrypted;
  const maxAge = Math.max(0, sessionExpiresAt - Math.floor(Date.now() / 1000));
  res.setHeader('Set-Cookie', `${cookieName}=${token}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`);
}

export function clearGroupCookie(res, req, env) {
  const secure = env.VERCEL || req.socket?.encrypted;
  res.setHeader('Set-Cookie', `${cookieName}=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`);
}

export async function readJsonBody(req, maxLength = 2048) {
  if (req.body != null) return typeof req.body === 'string' ? JSON.parse(req.body) : req.body;
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > maxLength) throw new Error('Payload too large');
  }
  return JSON.parse(text);
}

export function sameOrigin(req) {
  const origin = req.headers.origin;
  return !origin || new URL(origin).host === req.headers.host;
}
