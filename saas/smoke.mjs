// Run only against a disposable local Workers runtime with a throwaway bootstrap.
import assert from 'node:assert/strict'
const host='http://127.0.0.1:8787'
async function call(c,path,data,status=200,method=data?'POST':'GET'){
 const res=await fetch(host+path,{method,redirect:'manual',headers:{origin:host,'content-type':'application/json',cookie:c.cookie||'','x-workspace-scope':c.scope||''},body:JSON.stringify(data)})
 const result=await res.json().catch(()=>null)
 assert.equal(res.status,status,path+' returned '+res.status+' '+(result?.error||''))
 if(res.headers.get('set-cookie'))c.cookie=res.headers.get('set-cookie').split(';')[0]
 return result
}
const a={},b={},email='operator@example.test',password=crypto.randomUUID()
await call(a,'/auth/activate',{email,password,code:process.env.TEST_CODE})
const me=await call(a,'/api/me')
assert(me.operator)
a.scope=me.scope
const {code}=await call(a,'/api/invites',{email:'customer@example.test',name:'Test account'},201)
await call(b,'/auth/activate',{email:'customer@example.test',password,code})
const client=await call(b,'/api/me')
assert(!client.operator)
b.scope=client.scope
const record={title:'Example',state:'Open',risk:'high',system:'Test'}
const {finding}=await call(a,'/api/findings',record,201)
await call(b,'/api/findings/'+finding.id,{...record,version:1},409,'PUT')
assert.equal((await call(b,'/api/findings')).findings.length,0)
assert.equal((await call(a,'/api/alerts')).alerts.length,1)
assert.equal((await call(b,'/api/alerts')).alerts.length,0)
await call(a,'/api/findings/'+finding.id,{...record,version:1,state:'Verified',owner:'Test',proof:'OK'},200,'PUT')
assert.equal((await call(a,'/api/alerts')).alerts.length,0)
await call({},'/auth/password',{email,password})
const html=await (await fetch(host)).text()
const ids=[...html.matchAll(/ id="([^"]+)"/g)].map(m=>m[1])
assert(ids.includes('invite')&&ids.length===new Set(ids).size)
console.log('Local Worker activation, invitation, separation, verification, alerts, login and HTML passed')
const reportPath='/api/reports/artex'
const summary={reference:'Test-1',asset:'Example',assessed:'2025-01-01',findings:[{title:'Vendor review',risk:'high'}]}
await call(a,reportPath,summary,201)
await call(a,reportPath,summary,409)
await call(b,reportPath,{...summary,tenant:'operator'},400)
assert.deepEqual((await call(b,reportPath)).items,[])
assert.equal((await call(a,reportPath)).items.length,1)
assert.equal((await call(a,'/api/alerts')).alerts.length,1)
await call(b,reportPath,summary,201)
assert.notEqual((await call(a,reportPath)).items[0].finding,(await call(b,reportPath)).items[0].finding)
console.log('Isolated report import and duplicate checks passed')
if(process.env.TEST_BROWSER==='1')await (await import('./browser.qa.mjs')).qa({email:'customer@example.test',password})
