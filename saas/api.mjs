import {reports} from './reports.mjs'
export const json=(data,status=200)=>Response.json(data,{status})
const error=(message,status)=>json({error:message},status)
const columns='id,system,title,risk,owner,proof,state,next_review AS nextReview,verified_on AS verifiedOn,version'
const states=['Open','In progress','Ready for review','Verified']
function validate(body){
 const limits={system:160,title:300,owner:120,proof:500,nextReview:10,state:20,risk:6}
 if(!body||Object.keys(body).some(k=>!Object.hasOwn(limits,k)&&k!=='version'))return
 const out={}
 for(const [k,n] of Object.entries(limits)){
  const v=body[k]??''
  if(typeof v!=='string'||v.length>n||v.includes('\0'))return
  out[k]=v.trim()
 }
 const {system,title,risk,state,owner,proof,nextReview:d}=out
 if(!system||!title||!states.includes(state)||!['low','medium','high'].includes(risk))return
 if(state==='Verified'&&(!owner||!proof))return
 if(d&&(!/^\d{4}-\d\d-\d\d$/.test(d)||d<'1000-01-01'||!Number.isFinite(Date.parse(d))||new Date(d).toISOString().slice(0,10)!==d))return
 return out
}
export async function api(request,env,user){
 const db=env.DB,path=new URL(request.url).pathname,method=request.method
 if(!user)return json({error:'Sign in required',google:!!(env.GOOGLE_CLIENT_ID&&env.GOOGLE_CLIENT_SECRET)},401)
 // Resolve membership on every request so suspended tenants immediately lose access.
 const membership=await db.prepare('SELECT t.id AS tenant,t.name FROM accounts a JOIN tenants t ON a.tenant=t.id WHERE a.sub=? AND t.active=1').bind(user.sub).first()
 if(!membership)return error('Workspace access unavailable',403)
 const {tenant,name}=membership
 if(path==='/api/reports/artex')return reports(request,db,tenant,user.sub)
 const list=async sql=>(await db.prepare(sql).bind(tenant).all()).results
 if(method==='GET'){
  if(path==='/api/me')return json({email:user.email,workspace:name})
  if(path==='/api/findings')return json({findings:await list('SELECT '+columns+' FROM findings WHERE tenant=? ORDER BY rowid DESC')})
  if(path==='/api/alerts')return json({alerts:await list('SELECT f.id,f.title,f.system,f.next_review AS nextReview,a.kind,a.created FROM alerts a JOIN findings f ON f.tenant=a.tenant AND f.id=a.finding_id WHERE a.tenant=? ORDER BY a.created DESC')})
 }
 const create=method==='POST'&&path==='/api/findings'
 const id=create?crypto.randomUUID():method==='PUT'&&path.match(/^\/api\/findings\/([0-9a-f-]{36})$/)?.[1]
 if(!id)return error('Not found',404)
 const b=await request.json().catch(()=>null),v=validate(b)
 if(!v||(!create&&!Number.isSafeInteger(b.version)))return error('Check the fields, review date and verification details.',400)
 const {system,title,risk,owner,proof,state,nextReview}=v
 // A previous check cannot certify a different issue, owner or risk classification.
 if(!create && state==='Verified'){
  const old=await db.prepare('SELECT * FROM findings WHERE tenant=? AND id=? AND version=?').bind(tenant,id,b.version).first()
  if(!old)return error('Record unavailable or changed. Refresh and try again.',409)
  if(old.proof && proof===old.proof && (old.state!=='Verified'||old.system!==system||old.title!==title||old.risk!==risk||old.owner!==owner))
   return error('Add a fresh verification note or choose Ready for review.',422)
 }
 const verified=state==='Verified'?new Date().toISOString().slice(0,10):''
 const fields=[system,title,risk,owner,proof,state,nextReview,verified]
 const write=create?db.prepare('INSERT INTO findings(system,title,risk,owner,proof,state,next_review,verified_on,tenant,id) VALUES(?,?,?,?,?,?,?,?,?,?) RETURNING '+columns).bind(...fields,tenant,id):
 db.prepare(`UPDATE findings SET system=?,title=?,risk=?,owner=?,proof=?,state=?,next_review=?,
 verified_on=CASE WHEN ?='' THEN '' WHEN state='Verified' AND owner=? AND proof=? AND system=? AND title=? THEN verified_on ELSE ? END,
 version=version+1 WHERE tenant=? AND id=? AND version=? RETURNING `+columns).bind(...fields,owner,proof,system,title,verified,tenant,id,b.version)
 const today=new Date().toISOString().slice(0,10)
 // Keep in-app alerts current between scheduled runs. Every statement is tenant scoped.
 const [result]=await db.batch([write,
 db.prepare("INSERT INTO events(tenant,actor,finding_id,version,action) SELECT tenant,?,id,version,? FROM findings WHERE tenant=? AND id=? AND changes()=1").bind(user.sub,create?'create':'update',tenant,id),
 db.prepare(`DELETE FROM alerts WHERE tenant=? AND finding_id=? AND NOT EXISTS (SELECT 1 FROM findings f WHERE f.tenant=alerts.tenant AND f.id=alerts.finding_id AND ((kind='high_priority' AND risk='high' AND state<>'Verified') OR (kind='review_due' AND next_review=?) OR (kind='review_overdue' AND next_review<>'' AND next_review<?)))`).bind(tenant,id,today,today),
 db.prepare(`INSERT OR IGNORE INTO alerts SELECT tenant,id,'high_priority',? FROM findings WHERE tenant=? AND id=? AND risk='high' AND state<>'Verified' UNION ALL SELECT tenant,id,CASE WHEN next_review=? THEN 'review_due' ELSE 'review_overdue' END,? FROM findings WHERE tenant=? AND id=? AND next_review<>'' AND next_review<=?`).bind(new Date().toISOString(),tenant,id,today,new Date().toISOString(),tenant,id,today)])
 if(!result.results.length)return error('Record unavailable or changed. Refresh and try again.',409)
 return json({finding:result.results[0]},create?201:200)
}
