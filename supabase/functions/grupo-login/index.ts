const sessionLifetimeSeconds = 30 * 24 * 60 * 60;

const groups = [
  { id: 'rogeriozona', env: 'CODIGO_GRUPO_ROGERIOZONA' },
  { id: 'familia', env: 'CODIGO_GRUPO_FAMILIA' },
  { id: 'amigos-do-joao', env: 'CODIGO_GRUPO_AMIGOS_DO_JOAO' },
  { id: 'mateus', env: 'CODIGO_GRUPO_MATEUS' },
];

const encode = (value: string | Uint8Array) => {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
};

function constantTimeEqual(left: string, right: string) {
  const a = new TextEncoder().encode(left);
  const b = new TextEncoder().encode(right);
  let difference = a.length ^ b.length;
  for (let index = 0; index < Math.max(a.length, b.length); index++) {
    difference |= (a[index] ?? 0) ^ (b[index] ?? 0);
  }
  return difference === 0;
}

async function signSession(groupId: string, profileId: string | null, privateKeyB64: string) {
  const keyBytes = Uint8Array.from(atob(privateKeyB64), (char) => char.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', keyBytes, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const now = Math.floor(Date.now() / 1000);
  const header = encode(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const payload = encode(JSON.stringify({ iss: 'rogeriobnb-grupo', sub: profileId ?? groupId, group: groupId, profile: profileId, iat: now, exp: now + sessionLifetimeSeconds }));
  const input = `${header}.${payload}`;
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(input));
  return `${input}.${encode(new Uint8Array(signature))}`;
}

Deno.serve(async (request) => {
  if (request.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST' } });
  let body: { code?: unknown } | null;
  try {
    const text = await request.text();
    if (text.length > 512) return new Response(null, { status: 413 });
    body = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }

  const code = typeof body?.code === 'string' ? body.code.trim() : '';
  if (!code || code.length > 100) return new Response(null, { status: 401 });
  const matches = groups.filter(({ env }) => {
    const expected = Deno.env.get(env) ?? '';
    return expected.length > 0 && constantTimeEqual(code, expected);
  });
  if (matches.length !== 1) return new Response(null, { status: 401 });

  const privateKey = Deno.env.get('GROUP_SESSION_PRIVATE_KEY_B64');
  if (!privateKey) return new Response('Missing session signing key', { status: 500 });
  try {
    const token = await signSession(matches[0].id, null, privateKey);
    return Response.json({ token });
  } catch {
    return new Response('Invalid session signing key', { status: 500 });
  }
});
