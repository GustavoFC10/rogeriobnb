import { readJsonBody, signedGroup } from '../scripts/grupo-sessao.mjs';

function sendJson(res, data) {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
}

function supabaseConfig(env) {
  if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY) return null;
  const base = new URL(env.SUPABASE_URL);
  if (base.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(base.hostname)) return null;
  return { base, key: env.SUPABASE_SECRET_KEY };
}

async function supabaseRequest(config, path, options = {}) {
  const response = await fetch(new URL(`/rest/v1/${path}`, config.base), {
    ...options,
    headers: {
      apikey: config.key,
      'Content-Type': 'application/json',
      ...options.headers,
    },
  });
  if (!response.ok) throw new Error(`Supabase returned ${response.status}`);
  return options.method ? null : response.json();
}

async function isMember(config, groupId, personId) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(personId ?? '')) return false;
  const params = new URLSearchParams({ select: 'person_id', group_id: `eq.${groupId}`, person_id: `eq.${personId}`, limit: '1' });
  const rows = await supabaseRequest(config, `group_memberships?${params}`);
  return rows.length === 1;
}

async function groupInteractions(config, groupId) {
  const rows = [];
  for (let offset = 0; ; offset += 1000) {
    const params = new URLSearchParams({ select: 'listing_id,person_id,liked,favorite', group_id: `eq.${groupId}`, order: 'listing_id,person_id' });
    const page = await supabaseRequest(config, `listing_interactions?${params}`, { headers: { Range: `${offset}-${offset + 999}`, 'Range-Unit': 'items' } });
    rows.push(...page);
    if (page.length < 1000) return rows;
  }
}

async function profileNames(config, ids) {
  if (!ids.length) return new Map();
  const params = new URLSearchParams({ select: 'id,name,initials', id: `in.(${ids.join(',')})` });
  const people = await supabaseRequest(config, `people?${params}`);
  return new Map(people.map(({ id, name, initials }) => [id, { id, name, initials }]));
}

export default async function handler(req, res, env = process.env) {
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  const group = signedGroup(req.headers.cookie, env.GROUP_SESSION_PUBLIC_KEY_B64);
  if (!group) { res.statusCode = 401; return res.end(); }

  try {
    const config = supabaseConfig(env);
    if (!config) { res.statusCode = 503; return res.end(); }
    if (req.method === 'GET') {
      const personId = new URL(req.url, 'http://localhost').searchParams.get('pessoa') ?? '';
      if (!await isMember(config, group.id, personId)) { res.statusCode = 403; return res.end(); }
      const all = await groupInteractions(config, group.id);
      const names = await profileNames(config, [...new Set(all.filter(({ favorite }) => favorite).map(({ person_id }) => person_id))]);
      const likeCounts = {};
      const favoriteProfiles = {};
      for (const row of all) {
        if (row.liked) likeCounts[row.listing_id] = (likeCounts[row.listing_id] ?? 0) + 1;
        if (row.favorite) (favoriteProfiles[row.listing_id] ??= []).push(names.get(row.person_id) ?? { id: row.person_id, name: row.person_id, initials: '?' });
      }
      const interactions = all.filter(({ person_id }) => person_id === personId)
        .map(({ listing_id, liked, favorite }) => ({ listing_id, liked, favorite }));
      return sendJson(res, { interactions, likeCounts, favoriteProfiles });
    }
    if (req.method !== 'PUT') { res.statusCode = 405; return res.end(); }
    let body;
    try { body = await readJsonBody(req, 1024); } catch { res.statusCode = 400; return res.end(); }
    const personId = body?.personId ?? '';
    if (!await isMember(config, group.id, personId)) { res.statusCode = 403; return res.end(); }
    if (!/^\d{1,25}$/.test(body?.listingId ?? '') || typeof body.liked !== 'boolean' || typeof body.favorite !== 'boolean') {
      res.statusCode = 400;
      return res.end();
    }
    if (body.favorite) {
      const clearParams = new URLSearchParams({ group_id: `eq.${group.id}`, person_id: `eq.${personId}`, favorite: 'eq.true' });
      await supabaseRequest(config, `listing_interactions?${clearParams}`, {
        method: 'PATCH',
        body: JSON.stringify({ favorite: false, updated_at: new Date().toISOString() }),
      });
    }
    const params = new URLSearchParams({ on_conflict: 'group_id,person_id,listing_id' });
    await supabaseRequest(config, `listing_interactions?${params}`, {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ group_id: group.id, person_id: personId, listing_id: body.listingId, liked: body.liked, favorite: body.favorite, updated_at: new Date().toISOString() }),
    });
    res.statusCode = 204;
    return res.end();
  } catch {
    res.statusCode = 503;
    return res.end();
  }
}
