import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {readFileSync} from 'node:fs'
import {adapter} from './storage.mjs'
import {service,daily} from './service.mjs'
import {invitation} from './password.mjs'
test('separate customer sessions, edits, alerts, account suspension and operator controls', async()=>{
 const s=new DatabaseSync(':memory:')
 s.exec(readFileSync(new URL('./schema.sql',import.meta.url),'utf8'))
 const DB=adapter({sql:{exec(q,...a){
   const stmt=s.prepare(q),args=q.includes('?1')?[Object.fromEntries(a.map((v,i)=>['?'+(i+1),v]))]:a
   const rows=stmt.all(...args)
   return {toArray:()=>rows,one:()=>rows[0]}
 }},transactionSync(fn){s.exec('BEGIN');try{const x=fn();s.exec('COMMIT');return x}catch(e){s.exec('ROLLBACK');throw e}}})
 const APP_ORIGIN='https://example.test',env={DB,APP_ORIGIN,LOGIN_LIMIT:{limit:()=>({success:true})}}
 const call=(c,path,body,method=body?'POST':'GET')=>service(new Request(APP_ORIGIN+path,{method,headers:{origin:APP_ORIGIN,cookie:c.cookie||'','content-type':'application/json','X-Workspace-Scope':c.scope||''},body:JSON.stringify(body)}),env)
 async function join(id){
  const email=id+'@example.test',{code,code_hash}=await invitation()
  s.prepare('INSERT INTO tenants VALUES(?,?,1)').run(id,id)
  s.prepare('INSERT INTO invites VALUES(?,?,?,unixepoch()+120)').run(code_hash,email,id)
  const res=await call({},'/auth/activate',{code,email,password:crypto.randomUUID()})
  assert.equal(res.status,200)
  const c={cookie:res.headers.get('set-cookie').split(';')[0]}
  c.scope=(await (await call(c,'/api/me')).json()).scope
  return c
 }
 const a=await join('one'),b=await join('two')
 const item={title:'Private review',system:'Email',owner:'IT',state:'Open',risk:'high',nextReview:'2025-01-01'}
 const result=await call(a,'/api/findings',item)
 assert.equal(result.status,201)
 const {finding}=await result.json(),path='/api/findings/'+finding.id
 assert.equal((await call(b,path,{...item,version:1},'PUT')).status,409)
 assert.equal((await call(b,'/api/invites',{})).status,403)
 assert.equal((await call({...b,scope:a.scope},'/api/findings')).status,403)
 assert.equal((await call(b,'/api/findings',{...item,tenant:'one'})).status,400)
 await daily(env)
 assert.equal((await (await call(a,'/api/alerts')).json()).alerts.length,2)
 assert.deepEqual(await (await call(b,'/api/alerts')).json(),{alerts:[]})
 assert.deepEqual(await (await call(b,'/api/findings')).json(),{findings:[]})
 const fix={...item,state:'Verified',proof:'Reviewed',nextReview:'',version:1}
 assert.equal((await call(a,path,fix,'PUT')).status,200)
 assert.equal((await call(a,path,fix,'PUT')).status,409)
 assert.deepEqual(await (await call(a,'/api/alerts')).json(),{alerts:[]})
 for(const field of ['system','risk','title','owner']){
  const edit={...fix,version:2,[field]:field==='risk'?'low':'Updated'}
  assert.equal((await call(a,path,edit,'PUT')).status,422)
 }
 for(const nextReview of ['2026-02-29','2026-04-31','0001-01-01']){
  assert.equal((await call(a,path,{...fix,version:2,nextReview},'PUT')).status,400)
 }
 assert.equal((await call(a,path,{...fix,version:2,system:'Updated',proof:'New evidence'},'PUT')).status,200)
 const endpoint='/api/reports/artex', report={reference:'Example',asset:'Shop',assessed:'2025-01-01',findings:[{title:'Vendor access',risk:'high'}]}
 assert.equal((await call(a,endpoint,report)).status,201)
 assert.equal((await call(a,endpoint,report)).status,409)
 assert.equal((await call(a,endpoint,{...report,reference:'Bad',findings:[...report.findings,{}]})).status,400)
 assert.deepEqual((await (await call(b,endpoint)).json()).items,[])
 const imported=(await (await call(a,endpoint)).json()).items
 assert.equal(imported.length,1)
 assert.equal((await call(b,'/api/findings/'+imported[0].finding,{...fix},'PUT')).status,409)
 assert.equal((await call(a,'/api/findings/'+imported[0].finding,{...fix},'PUT')).status,200)
 assert.equal((await (await call(a,'/api/alerts')).json()).alerts.length,0)
 s.exec("UPDATE tenants SET active=0 WHERE id='one'")
 assert.equal((await call(a,'/api/findings')).status,403)
 assert.equal((await call({},'/api/findings')).status,401)
 const op=await join('operator')
 assert.equal((await call(op,'/api/invites',{email:'new@example.test',name:'New'})).status,201)
})
