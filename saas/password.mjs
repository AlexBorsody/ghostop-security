import { createSession } from './auth.mjs';

const utf8 = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, '0')).join('');
const hash = async s => hex(await crypto.subtle.digest('SHA-256', utf8.encode(s)));
const randomHex = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const reply = (status,error) => Response.json({error}, {status, headers:{'Cache-Control':'no-store'}});
const denied = () => reply(401,'Check your email and password or request a new invitation.');

// Operator helper. Deliver the raw code privately, retain only code_hash in D1.
export async function invitation() {
  const code = randomHex(32);
  return {code, code_hash:await hash(code)};
}

async function derive(password,salt) {
  const key = await crypto.subtle.importKey('raw',utf8.encode(password),'PBKDF2',false,['deriveBits']);
  // workerd limits PBKDF2 calls to 100,000 iterations. Version the stored
  // verifier so a future KDF migration can rehash on a successful login.
  const bits = await crypto.subtle.deriveBits({
    name:'PBKDF2', hash:'SHA-256', iterations:100000, salt:utf8.encode(salt)
  }, key, 256);
  return 'pbkdf2-sha256$100000$' + hex(bits);
}

function matches(a,b) {
  const x=utf8.encode(a), y=utf8.encode(b);
  if(x.length !== y.length) return false;
  if(crypto.subtle.timingSafeEqual) return crypto.subtle.timingSafeEqual(x,y);
  let diff=0;
  for(let i=0;i<x.length;i++) diff |= x[i] ^ y[i];
  return diff===0;
}

async function body(request) {
  const reader=request.body?.getReader();
  if(!reader) return null;
  const bytes=new Uint8Array(4096);
  let length=0;
  for (;;) {
    const {value,done}=await reader.read();
    if(done) break;
    if(length+value.length>bytes.length) { await reader.cancel(); return null; }
    bytes.set(value,length);
    length+=value.length;
  }
  return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,length)));
}

// The router checks the exact same-origin header before calling this handler.
export async function password(request,env) {
  const path=new URL(request.url).pathname;
  if(!['/auth/password','/auth/activate'].includes(path)) return null;
  if(request.method!=='POST') return reply(405,'Use POST.');
  if(!/^application\/json(?:;|$)/i.test(request.headers.get('content-type')||'')) return reply(415,'Expected JSON.');
  try {
    const limited=async key=>!(await env.LOGIN_LIMIT.limit({key})).success;
    const retry=()=>reply(429,'Too many attempts. Try again in a minute.');
    if(await limited(request.headers.get('CF-Connecting-IP')||'unknown')) return retry();
    const data=await body(request).catch(()=>null);
    const email=typeof data?.email==='string' ? data.email.trim().toLowerCase() : '';
    const secret=data?.password;
    if(!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)||email.length>254||
      typeof secret!=='string'||[...secret].length<14||[...secret].length>128||
      !secret.trim()||Object.keys(data).some(k=>!['email','password','code'].includes(k)))
      return reply(400,'Use an email address and a password of 14 to 128 characters.');
    if(await limited('account:'+await hash(email))) return retry();
    let sub;
    if(path==='/auth/activate') {
      const code=typeof data.code==='string'?data.code.trim():'';
      if(!/^[0-9a-f]{64}$/.test(code)) return denied();
      const codeHash=await hash(code);
      sub='local:'+crypto.randomUUID();
      const salt=randomHex(16), digest=await derive(secret,salt);
      // Atomic batch: the invite supplies the tenant. Concurrent attempts cannot
      // reuse a consumed invite or move an existing account to another tenant.
      const [insert]=await env.DB.batch([
        env.DB.prepare(`INSERT INTO accounts(email,sub,tenant,salt,digest)
          SELECT email,?,tenant,?,? FROM invites
          WHERE code_hash=? AND email=? AND expires>unixepoch()
          ON CONFLICT(email) DO NOTHING`).bind(sub,salt,digest,codeHash,email),
        env.DB.prepare(`DELETE FROM invites WHERE code_hash=? AND email=?
          AND EXISTS(SELECT 1 FROM accounts WHERE sub=? AND email=?)`).bind(codeHash,email,sub,email)
      ]);
      if(insert.meta.changes!==1) return denied();
    } else {
      const account=await env.DB.prepare('SELECT sub,salt,digest FROM accounts WHERE email=?').bind(email).first();
      const actual=await derive(secret,account?.salt??randomHex(16));
      if(!matches(actual,account?.digest??'0'.repeat(actual.length))||!account?.sub?.startsWith('local:')) return denied();
      sub=account.sub;
    }
    const cookie=await createSession(env,sub,email,request);
    return Response.json({ok:true},{headers:{'Set-Cookie':cookie,'Cache-Control':'no-store'}});
  } catch {
    return reply(503,'Sign-in is temporarily unavailable. Try again later.');
  }
}
