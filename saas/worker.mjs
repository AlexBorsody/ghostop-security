import {DurableObject} from 'cloudflare:workers'
import schema from './schema.sql'
import {adapter} from './storage.mjs'
import {service,daily} from './service.mjs'
export class WorkspaceStore extends DurableObject {
 constructor(ctx,env){
  super(ctx,env)
  ctx.storage.sql.exec(schema)
  this.runtime={...env,LOGIN_LIMIT:env.LOGIN_LIMIT,APP_ORIGIN:env.APP_ORIGIN,DB:adapter(ctx.storage)}
 }
 async fetch(request){return service(request,this.runtime)}
 async tick(){await daily(this.runtime)}
}
const store=env=>env.STORE.getByName('customers-v1')
async function route(request,env){
 const {origin,pathname}=new URL(request.url)
 if(origin!==env.APP_ORIGIN)return new Response(null,{status:403})
 if(!['GET','HEAD','POST','PUT'].includes(request.method))return new Response(null,{status:405})
 if(!['GET','HEAD'].includes(request.method)){
  if(request.headers.get('Origin')!==origin||request.headers.get('Content-Type')?.split(';')[0]!=='application/json')return new Response(null,{status:403})
  if(!request.headers.has('content-length')||Number(request.headers.get('content-length'))>16384)return new Response(null,{status:413})
 }
 if(pathname.startsWith('/api/')||pathname.startsWith('/auth/'))return store(env).fetch(request)
 return env.ASSETS.fetch(request)
}
export default {
 async fetch(request,env){
  let res
  try{res=await route(request,env)}catch(e){console.error(e.name,e.message?.slice(0,80));res=Response.json({error:'Workspace unavailable'},{status:503})}
  const out=new Response(res.body,res)
  out.headers.set('Cache-Control','private, no-store')
  out.headers.set('X-Content-Type-Options','nosniff')
  out.headers.set('Referrer-Policy','no-referrer')
  out.headers.set('Content-Security-Policy',"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'; form-action 'self'")
  return out
 },
 async scheduled(event,env){await store(env).tick()}
}
