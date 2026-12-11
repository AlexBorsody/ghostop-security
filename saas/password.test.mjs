import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import { invitation,password } from './password.mjs';
import { identity } from './auth.mjs';

function setup() {
  const sql=new DatabaseSync(':memory:');
  sql.exec(`CREATE TABLE sessions(token_hash TEXT PRIMARY KEY, sub TEXT, email TEXT, expires INTEGER);
    CREATE TABLE accounts(email TEXT PRIMARY KEY,sub TEXT UNIQUE,tenant TEXT,salt TEXT,digest TEXT);
    CREATE TABLE invites(code_hash TEXT PRIMARY KEY,email TEXT,tenant TEXT,expires INTEGER)`);
  const DB={
    prepare(query){
      const s=sql.prepare(query);
      return {bind:(...args)=>({first:()=>s.get(...args),run:()=>({meta:s.run(...args)})})};
    },
    batch(writes){
      sql.exec('BEGIN');
      try {const out=writes.map(w=>w.run());sql.exec('COMMIT');return out}
      catch(e){sql.exec('ROLLBACK');throw e}
    }
  };
  const env={DB,APP_ORIGIN:'https://app.example.org',LOGIN_LIMIT:{limit:async()=>({success:true})}};
  const email='one@example.com',client={email,password:'example password for tests'};
  const submit=(path,input,cookie='')=>password(new Request(env.APP_ORIGIN+'/auth/'+path,{
    method:'POST',headers:{'Content-Type':'application/json',Cookie:cookie},body:JSON.stringify(input)}),env);
  const invite=async (seconds=600,tenant='a')=>{
    const {code,code_hash}=await invitation();
    assert.match(code,/^[a-f0-9]{64}$/);
    assert.equal(code_hash,createHash('sha256').update(code).digest('hex'));
    sql.prepare('INSERT INTO invites VALUES (?,?,?,unixepoch()+?)').run(code_hash,email,tenant,seconds);
    return {...client,code};
  };
  return {sql,env,client,submit,invite};
}

test('activation enforces invitation email, expiry, tenant and one-use even under concurrent requests',async()=>{
  const {sql,submit,invite}=setup();
  assert.equal((await submit('activate',await invite(-1))).status,401);
  const activation=await invite();
  assert.equal((await submit('activate',{...activation,email:'wrong@example.com'})).status,401);
  assert.equal((await submit('activate',{...activation,tenant:'b'})).status,400);
  const pair=await Promise.all([submit('activate',activation),submit('activate',activation)]);
  assert.deepEqual(pair.map(r=>r.status).sort(),[200,401]);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM invites WHERE expires>unixepoch()').get().n,0);
  assert.equal((await submit('activate',await invite(600,'b'))).status,401);
  const record=sql.prepare('SELECT * FROM accounts').get();
  assert.equal(record.tenant,'a');
  assert.match(record.sub,/^local:/);
  assert.match(record.salt,/^[0-9a-f]{32}$/);
  assert.ok(!record.digest.includes(activation.password));
});

test('valid session, generic rejection, new login rotates session',async()=>{
  const {env,client,submit,invite}=setup();
  const lookup=cookie=>identity(new Request(env.APP_ORIGIN,{headers:{Cookie:cookie}}),env);
  const signup=await submit('activate',await invite());
  assert.equal(signup.status,200);
  const cookie=signup.headers.get('set-cookie');
  assert.match(cookie,/Secure; HttpOnly/);
  assert.equal((await lookup(cookie)).email,client.email);
  const bad=await submit('password',{...client,password:'another long password'});
  const unknown=await submit('password',{...client,email:'missing@example.org'});
  assert.equal(bad.status,401);
  assert.equal(unknown.status,401);
  assert.equal(await unknown.text(),await bad.text());
  const login=await submit('password',{...client,email:client.email.toUpperCase()},cookie);
  assert.deepEqual(await login.json(),{ok:true});
  assert.equal((await lookup(login.headers.get('set-cookie'))).email,client.email);
  assert.ok(!await lookup(cookie));
});

test('invalid input and throttling fail closed',async()=>{
  const {env,submit,client}=setup();
  assert.equal((await submit('password',{...client,password:'short'})).status,400);
  assert.equal((await submit('password',{...client,password:'a'.repeat(4097)})).status,400);
  env.LOGIN_LIMIT.limit=async()=>({success:false});
  assert.equal((await submit('password',client)).status,429);
  delete env.LOGIN_LIMIT;
  assert.equal((await submit('password',client)).status,503);
});
