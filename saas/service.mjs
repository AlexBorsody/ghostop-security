import {api,json} from './api.mjs'
import {identity,auth} from './auth.mjs'
import {password,invitation} from './password.mjs'
import {monitor} from './monitor.mjs'
import {ownerHash,emailHash} from './bootstrap.mjs'
const sha=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),x=>x.toString(16).padStart(2,'0')).join('')
const fail=(error,status=400)=>json({error},status)
export async function daily(env){
 await env.DB.batch(['sessions','invites'].map(t=>env.DB.prepare('DELETE FROM '+t+' WHERE expires<=unixepoch()')))
 await monitor(env)
 env.DB.prepare("INSERT OR REPLACE INTO health VALUES('daily',?)").bind(new Date().toISOString()).run()
}
export async function service(r,env){
 const db=env.DB,path=new URL(r.url).pathname
 if(path==='/api/health')return json({ok:true,lastRun:db.prepare("SELECT stamp FROM health WHERE name='daily'").first()?.stamp||null})
 if(path==='/auth/activate'&&r.method==='POST'){
  const b=await r.clone().json().catch(()=>null)
  const email=typeof b?.email==='string'?b.email.trim().toLowerCase():''
  if(typeof b?.code==='string'&&await sha(b.code.trim())===ownerHash&&await sha(email)===emailHash){
   // No bootstrap credential or email is stored in source. Never reissue after activation.
   db.batch([db.prepare("INSERT OR IGNORE INTO tenants(id,name) VALUES('operator','GhostOp Security')"),
    db.prepare("INSERT OR IGNORE INTO invites SELECT ?,?,'operator',unixepoch()+86400 WHERE NOT EXISTS(SELECT 1 FROM accounts WHERE tenant='operator')").bind(ownerHash,email)])
  }
 }
 if(path.startsWith('/auth/'))return (await password(r,env))||(await auth(r,env))||fail('Unknown endpoint',404)
 const user=await identity(r,env)
 if(!user)return api(r,env,null)
 const scope=await sha(user.sub)
 if(path==='/api/me'){
  const response=await api(r,env,user)
  if(!response.ok)return response
  return json({...await response.json(),scope,canConnect:!!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && !db.prepare('SELECT 1 FROM google_links WHERE account_id=?').bind(user.sub).first()),operator:!!db.prepare("SELECT 1 FROM accounts WHERE sub=? AND tenant='operator'").bind(user.sub).first()})
 }
 if(r.headers.get('X-Workspace-Scope')!==scope)return fail('Account changed. Refresh the page.',403)
 if(path==='/api/invites'&&r.method==='POST'){
  if(!db.prepare("SELECT 1 FROM accounts a JOIN tenants t ON t.id=a.tenant WHERE a.sub=? AND t.active=1 AND t.id='operator'").bind(user.sub).first())return fail('Access denied',403)
  const b=await r.json().catch(()=>null)
  const email=typeof b?.email==='string'?b.email.toLowerCase().trim():'', name=typeof b?.name==='string'?b.name.trim():''
  if(!name||name.length>100||email.length>254||!/^\S+@\S+\.\S+$/.test(email))return fail('Enter a business and email.')
  if(db.prepare('SELECT 1 FROM accounts WHERE email=?').bind(email).first())return fail('This address already has an account.',409)
  const {code,code_hash}=await invitation(),id=crypto.randomUUID()
  db.batch([db.prepare('INSERT INTO tenants(id,name) VALUES(?,?)').bind(id,name),db.prepare('DELETE FROM invites WHERE email=?').bind(email),db.prepare('INSERT INTO invites VALUES(?,?,?,unixepoch()+86400)').bind(code_hash,email,id)])
  return json({code},201)
 }
 return api(r,env,user)
}
