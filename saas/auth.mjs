// Server-side Google OIDC. Only opaque host-bound cookies reach the browser.
const SESSION = '__Host-ghostop', FLOW = '__Host-ghostop-flow';
const TTL = 8 * 3600, LOGIN_TTL = 600;
const encode = s => new TextEncoder().encode(s);
const b64 = data => btoa(String.fromCharCode(...new Uint8Array(data)))
  .replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
const decode = s => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0));
const parse = s => JSON.parse(new TextDecoder().decode(decode(s)));
const now = () => Math.floor(Date.now() / 1000);
const random = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const hash = async s => b64(await crypto.subtle.digest('SHA-256', encode(s)));
function read(req, name) {
  return req.headers.get('Cookie')?.split(/;\s*/).find(c => c.startsWith(name + '='))?.slice(name.length + 1);
}
function cookie(name, value = '', seconds = 0) {
  return name + '=' + value + '; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=' + seconds;
}
function reply(status, body, location, ...cookies) {
  const headers = new Headers({'Cache-Control':'no-store', 'Referrer-Policy':'no-referrer',
    'Content-Type':'text/plain; charset=utf-8', 'X-Content-Type-Options':'nosniff'});
  if (location) headers.set('Location', location);
  for (const value of cookies) headers.append('Set-Cookie', value);
  return new Response(body, {status, headers});
}
async function json(url, init) {
  const res = await fetch(url, {...init, redirect:'error', signal:AbortSignal.timeout(10000)});
  if (!res.ok) throw new Error('Google sign-in unavailable');
  return res.json();
}
async function verify(jwt, client, nonce) {
  const parts = jwt.split('.');
  if (parts.length !== 3) throw new Error('Bad ID token');
  const [head, payload, sig] = parts;
  const {alg, kid} = parse(head);
  if (alg !== 'RS256' || !kid) throw new Error('Bad signature parameters');
  const {keys} = await json('https://www.googleapis.com/oauth2/v3/certs');
  const jwk = keys.find(k => k.kid === kid && k.kty === 'RSA' && k.use === 'sig' && k.alg === alg);
  const rsa = {name:'RSASSA-PKCS1-v1_5', hash:'SHA-256'};
  const key = await crypto.subtle.importKey('jwk', jwk, rsa, false, ['verify']);
  if (!await crypto.subtle.verify(rsa, key, decode(sig), encode(head + '.' + payload)))
    throw new Error('Invalid signature');
  const c = parse(payload);
  if (!['https://accounts.google.com','accounts.google.com'].includes(c.iss) ||
      c.aud !== client || (c.azp !== undefined && c.azp !== client) || c.nonce !== nonce ||
      !Number.isInteger(c.exp) || c.exp <= now() || !Number.isInteger(c.iat) ||
      c.iat > now() + 60 || c.iat < now() - LOGIN_TTL - 60 ||
      typeof c.sub !== 'string' || !c.sub || c.sub.length > 255 ||
      c.email_verified !== true || typeof c.email !== 'string' || !c.email.includes('@'))
    throw new Error('Invalid identity');
  return {sub:"google:" + c.sub, email:c.email.toLowerCase()};
}
async function sessionHash(req) {
  const token = read(req, SESSION);
  return token && /^[\w-]{43}$/.test(token) ? hash(token) : null;
}
export async function identity(request, env) {
  if (new URL(request.url).origin !== env.APP_ORIGIN) return null;
  const id = await sessionHash(request);
  if (!id) return null;
  return env.DB.prepare('SELECT sub,email FROM sessions WHERE token_hash=? AND expires>?')
    .bind(id, now()).first();
}
export async function auth(request, env) {
  const {origin, pathname, searchParams} = new URL(request.url);
  if (!['/auth/connect','/auth/login','/auth/callback','/auth/logout'].includes(pathname)) return null;
  if (origin !== env.APP_ORIGIN || !origin.startsWith('https://')) return reply(403, 'Unexpected origin');
  if (pathname === '/auth/logout') {
    if (request.method !== 'POST' || request.headers.get('Origin') !== origin) return reply(403, 'Invalid logout');
    const id = await sessionHash(request);
    if (id) await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(id).run();
    return reply(303, null, '/', cookie(SESSION), cookie(FLOW));
  }
  const connecting = pathname === '/auth/connect';
  if (connecting && (request.method !== 'POST' || request.headers.get('Origin') !== origin || !await identity(request,env))) return reply(403,'Sign in first');
  if (!connecting && request.method !== 'GET') return reply(405, 'GET required');
  const client_id = env.GOOGLE_CLIENT_ID, client_secret = env.GOOGLE_CLIENT_SECRET;
  if (!client_id || !client_secret || !env.DB) return reply(503, 'Sign-in is unavailable');
  // The Pages proxy forwards to the Worker. OAuth must return to the host that owns the flow cookie.
  const redirect_uri = (env.OAUTH_ORIGIN || origin) + '/auth/callback';
  if (connecting || pathname === '/auth/login') {
    const verifier = random(), nonce = random(), state = random();
    const params = new URLSearchParams({response_type:'code', scope:'openid email',
      client_id, redirect_uri, nonce, state, code_challenge_method:'S256', code_challenge:await hash(verifier)});
    const target='https://accounts.google.com/o/oauth2/v2/auth?' + params;
    if(connecting) {
      const response=Response.json({target});
      response.headers.append('Set-Cookie',cookie(FLOW,[state,verifier,nonce,now(),await sessionHash(request)].join('.'),LOGIN_TTL));
      return response;
    }
    return reply(303, null, target,
      cookie(FLOW, [state, verifier, nonce, now()].join('.'), LOGIN_TTL));
  }
  const [state, verifier, nonce, issued, linkSession] = (read(request,FLOW) || '').split('.');
  const code = searchParams.get('code');
  const denied = () => reply(401, 'Sign-in failed. Return to the homepage and try again.', null, cookie(FLOW));
  if (!code || !state || searchParams.get('state') !== state || !verifier || !nonce ||
      !Number.isInteger(+issued) || +issued > now() || now() - +issued >= LOGIN_TTL) return denied();
  let user;
  try {
    const tokens = await json('https://oauth2.googleapis.com/token', {method:'POST',
      body:new URLSearchParams({grant_type:'authorization_code', code, client_id,
        client_secret, redirect_uri, code_verifier:verifier})});
    user = await verify(tokens.id_token, client_id, nonce);
  } catch { return denied(); }
  if(linkSession){
    const current=await identity(request,env);
    if(!current || linkSession!==await sessionHash(request) || current.email!==user.email) return denied();
    await env.DB.prepare('INSERT OR IGNORE INTO google_links SELECT ?,a.sub FROM accounts a JOIN tenants t ON t.id=a.tenant WHERE a.sub=? AND a.email=? AND t.active=1').bind(user.sub,current.sub,user.email).run();
  }
  const account=await env.DB.prepare('SELECT a.sub FROM google_links g JOIN accounts a ON a.sub=g.account_id JOIN tenants t ON t.id=a.tenant WHERE g.google_id=? AND a.email=? AND t.active=1').bind(user.sub,user.email).first();
  if(!account || (linkSession && account.sub!==(await identity(request,env))?.sub)) return reply(303,null,'/?google=unlinked',cookie(FLOW));
  return reply(303, null, '/', cookie(FLOW), await createSession(env, account.sub, user.email, request));
}
export async function createSession(env, sub, email, request) {
  const token = random(), previous = request ? await sessionHash(request) : null;
  const writes = [env.DB.prepare('INSERT INTO sessions(token_hash,sub,email,expires) VALUES(?,?,?,?)')
    .bind(await hash(token), sub, email, now() + TTL)];
  if (previous) writes.push(env.DB.prepare('DELETE FROM sessions WHERE token_hash=?').bind(previous));
  await env.DB.batch(writes);
  return cookie(SESSION, token, TTL);
}
