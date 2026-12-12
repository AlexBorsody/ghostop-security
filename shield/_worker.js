// A fixed upstream keeps the portal on its existing Worker and persistent store.
// GoDaddy hosts the parent zone. Only Shield may serve authenticated requests.
const upstream = 'https://ghostop-workspace.asborsody.workers.dev'
const publicOrigin = 'https://shield.ghostop.ai'
export default {
 async fetch(request){
  const url=new URL(request.url)
  if(url.origin!==publicOrigin){
   if(url.protocol==='http:' && url.host==='shield.ghostop.ai' && request.method==='GET')
    return Response.redirect(publicOrigin+url.pathname,308)
   if(url.pathname!=='/api/health'||request.method!=='GET')return new Response('Use shield.ghostop.ai',{status:404})
   return fetch(upstream+'/api/health')
  }
  const origin=request.headers.get('Origin')
  if((origin&&origin!==publicOrigin)||(!['GET','HEAD'].includes(request.method)&&origin!==publicOrigin))
   return new Response(null,{status:403})
  // Assign the path separately. No user input selects a different upstream host.
  const target=new URL(upstream)
  target.pathname=url.pathname
  target.search=url.search
  const headers=new Headers(request.headers)
  headers.delete('host')
  if(origin)headers.set('Origin',upstream)
  const result=await fetch(target,{method:request.method,headers,body:request.body,redirect:'manual'})
  const response=new Response(result.body,result)
  response.headers.set('Cache-Control','private, no-store')
  response.headers.set('Strict-Transport-Security','max-age=86400')
  const location=response.headers.get('Location')
  if(location?.startsWith(upstream+'/'))response.headers.set('Location',publicOrigin+location.slice(upstream.length))
  return response
 }
}
