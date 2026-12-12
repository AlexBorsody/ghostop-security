// Store only normalized summaries. No raw reports, external requests or tool execution.
export async function reports(request,db,tenant,actor){
 const fail=(error,status=400)=>Response.json({error},{status})
 if(request.method==='GET'){
  const {results}=await db.prepare(`SELECT a.id,a.reference,a.asset,a.assessed,i.finding
   FROM assessments a JOIN assessment_items i ON i.tenant=a.tenant AND i.report=a.id
   WHERE a.tenant=? AND a.source='ARTEX' ORDER BY a.assessed DESC,a.rowid DESC`).bind(tenant).all()
  return Response.json({items:results})
 }
 if(request.method!=='POST')return fail('Method unavailable',405)
 const b=await request.json().catch(()=>null)
 const valid=(v,max)=>typeof v==='string'&&v.trim()&&v.length<=max&&!v.includes('\0')
 if(!b||Object.keys(b).some(k=>!['reference','asset','assessed','findings'].includes(k))||
 !valid(b.reference,80)||!valid(b.asset,160)||!valid(b.assessed,10)||!/^\d{4}-\d{2}-\d{2}$/.test(b.assessed)||
 !Number.isFinite(Date.parse(b.assessed))||new Date(b.assessed).toISOString().slice(0,10)!==b.assessed||
 b.assessed>new Date().toISOString().slice(0,10))return fail('Provide a reference, system and valid assessment date.')
 if(!Array.isArray(b.findings)||!b.findings.length||b.findings.length>25||
 b.findings.some(x=>!valid(x?.title,300)||!['low','medium','high'].includes(x.risk)||Object.keys(x).length!==2))
 return fail('Include 1–25 findings with a title and a low, medium or high risk.')
 const id=crypto.randomUUID(),ref=b.reference.trim(),asset=b.asset.trim()
 const stmt=(sql,...args)=>db.prepare(sql).bind(...args)
 const ops=[stmt("INSERT INTO assessments VALUES(?,?,'ARTEX',?,?,?)",tenant,id,ref,asset,b.assessed)]
 for(const item of b.findings){
  const key=crypto.randomUUID()
  ops.push(stmt("INSERT INTO findings(id,tenant,system,title,risk,owner,proof,state,next_review,verified_on) VALUES(?,?,?,?,?,'','','Open','','')",key,tenant,asset,item.title.trim(),item.risk),
   stmt("INSERT INTO assessment_items VALUES(?,?,?)",tenant,id,key),
   stmt("INSERT INTO events(tenant,actor,finding_id,version,action) VALUES(?,?,?,1,'import')",tenant,actor,key))
  if(item.risk==='high')ops.push(stmt("INSERT INTO alerts VALUES(?,?,'high_priority',?)",tenant,key,new Date().toISOString()))
 }
 try{await db.batch(ops)}catch(e){
  if(await stmt("SELECT 1 FROM assessments WHERE tenant=? AND source='ARTEX' AND reference=?",tenant,ref).first())return fail('This report reference is already in your workspace.',409)
  throw e
 }
 return Response.json({id}, {status:201})
}
