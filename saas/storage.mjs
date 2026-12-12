// Keep each SQL batch atomic, including consuming a single-use invitation.
export function adapter(storage){
 function prepare(sql,args=[]){
  const run=()=>{
   const rows=storage.sql.exec(sql,...args)
   const results=rows.toArray()
   return {results,meta:{changes:storage.sql.exec('SELECT changes() AS n').one().n}}
  }
  return {bind:(...values)=>prepare(sql,values),first:()=>run().results[0]??null,all:run,run}
 }
 return {prepare,batch:ops=>storage.transactionSync(()=>ops.map(op=>op.run()))}
}
