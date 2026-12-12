import {readFileSync} from 'node:fs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {auth,createSession,identity} from './auth.mjs';
const origin='https://app.example.test';
const req=(path, cookie='', opts={})=>new Request(origin+path,{method:opts.method||'GET',headers:{Cookie:cookie,Origin:opts.origin||origin}});
const b64=v=>Buffer.from(JSON.stringify(v)).toString('base64url');
function setup(){
  const db=new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'));
  const DB={prepare(sql){const s=db.prepare(sql);return {bind(...a){return {first:()=>s.get(...a)??null,run:()=>s.run(...a)}}}},batch(writes){writes.forEach(s=>s.run())}};
  return {db,env:{APP_ORIGIN:origin, GOOGLE_CLIENT_ID:'client',GOOGLE_CLIENT_SECRET:'secret',DB}};
}
test('No credentials, wrong state or origin fail closed before token exchange',async()=>{
  const {env}=setup();
  assert.equal(await auth(req('/'),env),null);
  assert.equal((await auth(req('/auth/login'),{...env,GOOGLE_CLIENT_SECRET:''})).status,503);
  assert.equal((await auth(req('/auth/callback?code=foo&state=bar'),env)).status,401);
  assert.equal((await auth(new Request('https://other.example.test/auth/login'),env)).status,403);
});
test('Google code flow with simulated token endpoint, PKCE, signed ID token and D1',async t=>{
  const {env,db}=setup();
  env.OAUTH_ORIGIN='https://shield.ghostop.ai';
  const login=await auth(req('/auth/login'),env);
  const url=new URL(login.headers.get('location'));
  const params=url.searchParams;
  assert.equal(url.origin,'https://accounts.google.com');
  assert.equal(params.get('redirect_uri'),env.OAUTH_ORIGIN+'/auth/callback');
  assert.equal(params.get('code_challenge_method'),'S256');
  const cookie=login.headers.get('set-cookie').split(';')[0];
  const callback='/auth/callback?state='+params.get('state')+'&code=abc';
  const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,
    hash:'SHA-256',publicExponent:new Uint8Array([1,0,1])},true,['sign','verify']);
  const key={...await crypto.subtle.exportKey('jwk',keys.publicKey),kid:'abc',use:'sig'};
  const now=Math.floor(Date.now()/1000);
  const claims={sub:'123',aud:'client',iss:url.origin,nonce:params.get('nonce'),
    iat:now,exp:now+600,email_verified:true,email:'User@example.test'};
  let edits={},corrupt=false,pkce=false;
  t.mock.method(globalThis,'fetch',async (endpoint,init)=>{
    if(endpoint==='https://www.googleapis.com/oauth2/v3/certs')return Response.json({keys:[key]});
    assert.equal(endpoint,'https://oauth2.googleapis.com/token');
    assert.equal(init.body.get('redirect_uri'),env.OAUTH_ORIGIN+'/auth/callback');
    const digest=await crypto.subtle.digest('SHA-256',Buffer.from(init.body.get('code_verifier')));
    pkce=Buffer.from(digest).toString('base64url')===params.get('code_challenge');
    const data=b64({alg:'RS256',kid:'abc'})+'.'+b64({...claims,...edits});
    const sig=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,Buffer.from(data));
    return Response.json({id_token:data+'.'+(corrupt?'AA':Buffer.from(sig).toString('base64url'))});
  });
  for(edits of [{aud:'other'},{azp:'other'},{nonce:'wrong'},{email_verified:false},{iss:'other'},{exp:now-1}])
    assert.equal((await auth(req(callback,cookie),env)).status,401);
  edits={};corrupt=true;
  assert.equal((await auth(req(callback,cookie),env)).status,401);
  corrupt=false;
  db.exec("INSERT INTO tenants VALUES('a','A',1); INSERT INTO accounts VALUES('user@example.test','local:123','a',NULL,NULL)");
  assert.equal((await auth(req(callback,cookie),env)).headers.get('location'),'/?google=unlinked');
  assert.equal((await auth(req('/auth/connect','',{method:'POST'}),env)).status,403);
  const local=(await createSession(env,'local:123','user@example.test')).split(';')[0];
  const link=await auth(req('/auth/connect',local,{method:'POST'}),env);
  const flow=link.headers.get('set-cookie').split(';')[0];
  const next=new URL((await link.json()).target).searchParams;
  edits={nonce:next.get('nonce')};
  const finish='/auth/callback?state='+next.get('state')+'&code=abc';
  assert.equal((await auth(req(finish,flow),env)).status,401);
  assert.equal((await auth(req(finish,flow+'; '+local),env)).headers.get('location'),'/');
  edits={};
  const signed=await auth(req(callback,cookie),env);
  assert.equal(signed.status,303);
  assert.ok(pkce);
  const header=signed.headers.getSetCookie().find(v=>v.startsWith('__Host-ghostop='));
  assert.match(header,/Secure; HttpOnly; SameSite=Lax/);
  const session=header.split(';')[0];
  assert.notEqual(db.prepare('SELECT token_hash FROM sessions').get().token_hash,session.split('=')[1]);
  assert.deepEqual({...await identity(req('/',session),env)},{sub:'local:123',email:'user@example.test'});
  const post={method:'POST'};
  assert.equal((await auth(req('/auth/logout',session,{...post,origin:'https://other.example.test'}),env)).status,403);
  assert.equal((await auth(req('/auth/logout',session,post),env)).status,303);
  assert.equal(await identity(req('/',session),env),null);
});
test('session rotation and expiry',async()=>{
  const {db,env}=setup();
  const issue=async old=>(await createSession(env,'local:abc','a@example.test',req('/',old))).split(';')[0];
  const a=await issue(), b=await issue(a);
  assert.equal(await identity(req('/',a),env),null);
  assert.equal((await identity(req('/',b),env)).sub,'local:abc');
  db.exec('UPDATE sessions SET expires=0');
  assert.equal(await identity(req('/',b),env),null);
});
