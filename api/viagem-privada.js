import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { discoverTrips, tripPayload } from '../scripts/viagens.mjs';

const cookieName = (id) => `rogeriobnb_viagem_${id}`;
const digest = (value) => createHash('sha256').update(value).digest();
const sign = (id, value, secret) => createHmac('sha256', secret).update(`${id}:${value}`).digest('base64url');

function authorized(id, header = '', secret) {
  const cookie = cookieName(id);
  const token = header.split(';').map((entry) => entry.trim()).find((entry) => entry.startsWith(`${cookie}=`))?.slice(cookie.length + 1);
  const match = /^(\d{13}\.[a-f0-9]{24})\.([A-Za-z0-9_-]{43})$/.exec(token ?? '');
  return !!match && Number(match[1].split('.')[0]) > Date.now()
    && timingSafeEqual(digest(match[2]), digest(sign(id, match[1], secret)));
}

async function readCode(req) {
  if (req.body != null) return typeof req.body === 'string' ? JSON.parse(req.body).code : req.body.code;
  let text = '';
  for await (const chunk of req) {
    text += chunk;
    if (text.length > 512) throw new Error('Payload too large');
  }
  return JSON.parse(text).code;
}

function sendJson(res, data) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

export default async function handler(req, res, env = process.env) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const end = (status) => { res.statusCode = status; res.end(); };
  const secret = env.SEGREDO_SESSAO_VIAGEM;
  if (!secret || secret.length < 32) return end(req.method === 'GET' ? 401 : 503);

  try {
    const trips = discoverTrips(process.cwd(), ['privadas']);
    if (req.method === 'POST') {
      const origin = req.headers.origin;
      if (origin && new URL(origin).host !== req.headers.host) return end(403);
      let input;
      try { input = await readCode(req); } catch { return end(400); }
      if (typeof input !== 'string' || input.length > 100 || !input.trim()) return end(401);
      const supplied = digest(input);
      const matches = [...trips.values()].filter(({ id }) => {
        const name = `CODIGO_VIAGEM_${id.toUpperCase().replaceAll('-', '_')}`;
        const code = env[name];
        return code && timingSafeEqual(supplied, digest(code));
      });
      if (matches.length !== 1) return end(401);
      const [trip] = matches;
      const value = `${Date.now() + 12 * 60 * 60 * 1000}.${randomBytes(12).toString('hex')}`;
      const secure = env.VERCEL || req.socket?.encrypted;
      res.setHeader('Set-Cookie', `${cookieName(trip.id)}=${value}.${sign(trip.id, value, secret)}; Path=/api/viagem-privada; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`);
      return sendJson(res, tripPayload(trip));
    }
    if (req.method !== 'GET') return end(405);
    const query = new URL(req.url, 'http://localhost').searchParams;
    const asset = query.get('arquivo');
    if (!asset) {
      const available = [...trips.values()].filter(({ id }) => authorized(id, req.headers.cookie, secret));
      return sendJson(res, { trips: available.map(tripPayload) });
    }
    const trip = trips.get(query.get('viagem'));
    if (!trip || !authorized(trip.id, req.headers.cookie, secret)) return end(401);
    const entry = /^(fotos|capturas|avaliacoes)\/(\d{1,25})$/.exec(asset);
    const gallery = asset === 'galerias';
    const rootImages = { capa: 'capa.jpg', revelacao: 'revelacao.jpg' };
    const image = Object.hasOwn(rootImages, asset) ? rootImages[asset] : null;
    if (!image && !gallery && !entry) return end(404);
    const json = gallery || entry?.[1] === 'avaliacoes';
    const file = gallery ? 'galerias.json' : image ?? `${entry[1]}/${entry[2]}.${json ? 'json' : 'jpg'}`;
    const data = await readFile(join(trip.site, file));
    res.setHeader('Content-Type', json ? 'application/json; charset=utf-8' : 'image/jpeg');
    res.end(data);
  } catch (error) {
    end(error.code === 'ENOENT' ? 404 : 500);
  }
}
