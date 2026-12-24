import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { accessGroups, discoverTrips, tripPayload } from '../scripts/viagens.mjs';
import { clearGroupCookie, readJsonBody, sameOrigin, setGroupCookie, signedGroup } from '../scripts/grupo-sessao.mjs';

function sendJson(res, data) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

async function groupPayload(group, env) {
  const image = join(process.cwd(), 'viagens', group.id, group.easterEggFile);
  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) throw new Error('Supabase is not configured');
  const base = env.SUPABASE_URL.replace(/\/$/, '');
  const headers = { apikey: env.SUPABASE_SECRET_KEY };
  const membersUrl = new URL(`${base}/rest/v1/group_memberships`);
  membersUrl.search = new URLSearchParams({ select: 'person_id,sort_order', group_id: `eq.${group.id}`, order: 'sort_order.asc' }).toString();
  const membersResponse = await fetch(membersUrl, { headers });
  if (!membersResponse.ok) throw new Error('Failed to load group members');
  const members = await membersResponse.json();
  const ids = members.map(({ person_id }) => person_id);
  let people = [];
  if (ids.length) {
    const peopleUrl = new URL(`${base}/rest/v1/people`);
    peopleUrl.search = new URLSearchParams({ select: 'id,name,initials', id: `in.(${ids.join(',')})` }).toString();
    const peopleResponse = await fetch(peopleUrl, { headers });
    if (!peopleResponse.ok) throw new Error('Failed to load people');
    people = await peopleResponse.json();
  }
  const byId = new Map(people.map((person) => [person.id, person]));
  const profiles = members.map(({ person_id }) => byId.get(person_id)).filter(Boolean);
  return { id: group.id, name: group.name, profiles, easterEgg: existsSync(image) ? '/api/grupos?arquivo=easter-egg' : null };
}

export default async function handler(req, res, env = process.env) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const end = (status) => { res.statusCode = status; res.end(); };
  const publicKey = env.GROUP_SESSION_PUBLIC_KEY_B64;

  try {
    if (req.method === 'POST') {
      if (!sameOrigin(req)) return end(403);
      let body;
      try { body = await readJsonBody(req, 512); } catch { return end(400); }
      if (typeof body?.code !== 'string' || !body.code.trim() || body.code.length > 100) return end(401);
      if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY || !publicKey) return end(503);
      const authResponse = await fetch(`${env.SUPABASE_URL.replace(/\/$/, '')}/functions/v1/grupo-login`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          apikey: env.SUPABASE_SECRET_KEY,
        },
        body: JSON.stringify({ code: body.code.trim() }),
      });
      if (authResponse.status === 401) return end(401);
      if (!authResponse.ok) return end(503);
      const { token } = await authResponse.json();
      const group = signedGroup(`rogeriobnb_grupo=${token}`, publicKey);
      if (!group) return end(503);
      const payload = await groupPayload(group, env);
      setGroupCookie(res, token, group.sessionExpiresAt, req, env);
      return sendJson(res, { group: payload });
    }
    if (req.method === 'DELETE') {
      clearGroupCookie(res, req, env);
      return end(204);
    }
    if (req.method !== 'GET') return end(405);

    const group = signedGroup(req.headers.cookie, publicKey);
    if (!group) return end(401);
    if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) return end(503);
    const trips = discoverTrips(process.cwd());
    const query = new URL(req.url, 'http://localhost').searchParams;
    const asset = query.get('arquivo');
    if (asset === 'easter-egg') {
      const file = join(process.cwd(), 'viagens', group.id, group.easterEggFile);
      const data = await readFile(file);
      res.setHeader('Content-Type', 'image/jpeg');
      return res.end(data);
    }
    if (!asset) {
      return sendJson(res, {
        group: await groupPayload(group, env),
        trips: [...trips.values()].filter((trip) => trip.groupId === group.id).map(tripPayload),
      });
    }

    const trip = trips.get(query.get('viagem'));
    if (!trip || trip.groupId !== group.id) return end(404);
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
