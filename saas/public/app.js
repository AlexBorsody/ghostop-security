'use strict';
let scope='';
const $ = id => document.getElementById(id);
const access = $('access'), form = $('record'), dialog = $('editor');
const filters = [...document.querySelectorAll('[data-view]')];
const alertNames = {review_due:'Review due', review_overdue:'Review overdue', high_priority:'High priority'};
let findings = [], alerts = [], view = 'all', editing = null, activating = false;
// Refresh stale tabs when another tab switches customers. Never broadcast account data.
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('ghostop-auth') : null;
if (channel) channel.onmessage=()=>{dialog.close();$('desk').hidden=true;location.reload()};
const sessionChanged=()=>{ channel?.postMessage('changed'); location.reload(); };
const day = () => new Date().toISOString().slice(0,10);

async function api(url, method='GET', data) {
  const res = await fetch(url, {
    method, cache:'no-store', credentials:'same-origin',
    headers:{'X-Workspace-Scope':scope,'Content-Type':'application/json'}, body:JSON.stringify(data)
  });
  const value = await res.json().catch(()=> ({}));
  if(!res.ok) {
    if(url.startsWith('/api/') && url !== '/api/me' && [401,403].includes(res.status)){dialog.close();$('desk').hidden=true;location.reload()}
    throw Object.assign(new Error(value.error || 'Request failed. Please try again.'), {status:res.status, value});
  }
  return value;
}
function flash(message){
  $('message').textContent=message;
  setTimeout(()=>{if($('message').textContent===message)$('message').textContent=''},3200);
}
function node(parent, tag, text, style='') {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = style;
  parent.append(el);
  return el;
}
// ISO dates sort chronologically. Missing dates come last in every browser locale.
function reviewOrder(a,b){
  const x=a.nextReview||'9999-99-99',y=b.nextReview||'9999-99-99';
  return x===y?0:x<y?-1:1;
}
function render() {
  const match = {
    all:()=>true,
    high:x=>x.risk==='high' && x.state!=='Verified',
    due:x=>x.nextReview && x.nextReview<=day(),
    done:x=>x.state==='Verified'
  };
  for(const btn of filters) {
    const key = btn.dataset.view;
    btn.querySelector('b').textContent = findings.filter(match[key]).length;
    btn.setAttribute('aria-pressed', String(key===view));
  }
  const box = $('list'), q = $('search').value.trim().toLowerCase();
  box.replaceChildren();
  const priority=x=>x.nextReview && x.nextReview<=day()?0:x.state==='Verified'?4:({high:1,medium:2,low:3})[x.risk];
  const visible=findings.filter(match[view]).sort((a,b)=>priority(a)-priority(b)||reviewOrder(a,b));
  for(const x of visible) {
    if(![x.system,x.title,x.owner].join(' ').toLowerCase().includes(q)) continue;
    const row = node(box,'button','','entry');
    node(row,'span',x.risk,'badge '+x.risk);
    node(row,'span',x.state);
    node(row,'strong',x.title);
    node(row,'small',x.system+' · '+(x.owner || 'Unassigned'));
    const review = !x.nextReview ? 'No review date' :
      (x.nextReview < day() ? 'Overdue since ' : 'Review due ')+x.nextReview;
    node(row,'small',review+(x.verifiedOn ? ' · Verified '+x.verifiedOn : ''));
    row.onclick = ()=>openFinding(x);
  }
  $('clearFilter').hidden=!q && view==='all';
  $('search').hidden=!findings.length;
  $('resultCount').textContent=!findings.length?'':q||view!=='all'?box.children.length+' of '+findings.length+' shown':'Due reviews first';
  if(!findings.length){
    node(box,'p','Start with one issue from your assessment. Assign it to the person responsible and choose a review date.','empty');
    const first=node(box,'button','Add your first finding','primary');
    first.onclick=()=>openFinding(null);
  }else if(!box.children.length)node(box,'p','No findings match these filters.','empty');
  const feed = $('alerts');
  feed.replaceChildren();
  if(!alerts){node(feed,'small','Alerts unavailable. Refresh to retry.');return}
  const records=new Map(findings.map(x=>[x.id,x]));
  const grouped=new Map();
  for(const a of alerts){
    const previous=grouped.get(a.id);
    if(previous && a.kind==='high_priority'){previous.high=true;continue}
    grouped.set(a.id,{...a,high:a.kind==='high_priority'||!!previous});
  }
  for(const a of [...grouped.values()].sort(reviewOrder)) {
    const row = node(feed,'button','','entry');
    const record=records.get(a.id);
    row.disabled=!record;
    row.onclick=()=>openFinding(record);
    node(row,'span',alertNames[a.kind] || 'Review alert','badge '+(a.kind==='review_due'?'medium':'high'));
    if(a.high && a.kind!=='high_priority')node(row,'span','High priority','badge high');
    node(row,'strong',a.title);
    node(row,'small',a.system+(a.kind==='high_priority'?' · Flagged '+a.created.slice(0,10):' · Due '+a.nextReview));
  }
  if(!alerts.length) node(feed,'small','No open alerts.');
}
let revision=0;
async function load() {
  const ticket=++revision;
  $('refresh').disabled=true;
  try {
    const [f,a,reports,health] = await Promise.all([api('/api/findings'),api('/api/alerts').catch(()=>null),
      api('/api/reports/artex').catch(()=>null),api('/api/health').catch(()=>null)]);
    if(ticket!==revision)return;
    findings=f.findings;
    alerts=a?.alerts;
    if(reports)renderReports(reports.items);
    else {
      $('history').replaceChildren();
      $('reportCount').textContent='Report history unavailable. Refresh to retry.';
    }
    const time=Date.parse(health?.lastRun);
    const stale=!Number.isFinite(time)||Date.now()-time>26*3600000;
    $('sync').textContent=stale?'Daily check unconfirmed. Review dates manually.':'Last daily check · '+new Date(time).toLocaleString();
    $('sync').classList.toggle('warn',stale);
    render();
  } finally { if(ticket===revision)$('refresh').disabled=false; }
}
$('refresh').onclick=async()=>{
  $('message').textContent='Refreshing…';
  try { await load(); $('message').textContent=''; }
  catch(e) { $('message').textContent=e.message; }
};
for(const btn of filters) btn.onclick=()=>{ view=btn.dataset.view; render(); };
$('search').oninput=render;
$('clearFilter').onclick=()=>{view='all';$('search').value='';render();$('search').focus()};
function openFinding(x) {
  editing=x;
  form.reset();
  $('heading').textContent=x?'Edit finding':'Add finding';
  $('error').textContent='';
  if(x) for(const field of form.elements) if(field.name) field.value=x[field.name] || '';
  $('reviewHint').hidden=true;
  form.dataset.saved=JSON.stringify([...new FormData(form)]);
  dialog.showModal();
  dialog.scrollTop=0;
}
$('new').onclick=()=>openFinding(null);
form.oninput=()=>{
  if(!editing || editing.state!=='Verified')return;
  const changed=['title','system','owner','risk'].some(k=>form.elements[k].value.trim()!==editing[k]);
  if(changed && form.elements.state.value==='Verified' && form.elements.proof.value.trim()===editing.proof){
    form.elements.state.value='Ready for review';
    $('reviewHint').hidden=false;
  }
};
function discard(){
  return !$('save').disabled && (form.dataset.saved===JSON.stringify([...new FormData(form)]) || confirm('Discard your unsaved changes?'));
}
$('cancel').onclick=()=>{if(discard())dialog.close()};
dialog.oncancel=e=>{if(!discard())e.preventDefault()};
window.addEventListener('beforeunload',e=>{
  if(dialog.open && !$('save').disabled && form.dataset.saved!==JSON.stringify([...new FormData(form)])){
    e.preventDefault();e.returnValue=true;
  }
});
form.onsubmit=async e=>{
  e.preventDefault();
  const data=Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,v.trim()]));
  if(data.state==='Verified' && (!data.owner || !data.proof)) {
    $('error').textContent='Enter an owner and verification note first.';
    return;
  }
  if($('save').disabled)return;
  if(editing) data.version=editing.version;
  $('save').disabled=$('cancel').disabled=true;
  $('error').textContent='';
  try {
    const url='/api/findings'+(editing?'/'+encodeURIComponent(editing.id):'');
    await api(url,editing?'PUT':'POST',data);
    dialog.close();
    view='all';
    $('search').value='';
    flash('Finding saved.');
    try { await load(); } catch { $('message').textContent='Saved. Refresh to load the latest records.'; }
  } catch(err) {
    $('error').textContent=err.status===409?'A newer version exists. Cancel, refresh and reopen this finding.':err.message;
  } finally { $('save').disabled=$('cancel').disabled=false; }
};
function showPassword(show){
  access.elements.password.type=show?'text':'password';
  $('showPassword').textContent=show?'Hide':'Show';
  $('showPassword').setAttribute('aria-pressed',String(show));
}
$('showPassword').onclick=()=>showPassword(access.elements.password.type==='password');
$('switch').onclick=()=>{
  activating=!activating;
  $('sso').hidden=activating || !googleEnabled;
  showPassword(false);
  $('welcome').textContent=activating?'Activate your account':'Sign in';
  $('intro').textContent=activating?'Enter the email and code from your invitation, then choose a password.':'Access your security admin panel.';
  $('accessError').textContent='';
  $('code').hidden=access.elements.code.disabled=!activating;
  access.elements.code.required=activating;
  access.elements.password.autocomplete=activating?'new-password':'current-password';
  access.elements.password.minLength=activating?14:1;
  $('passwordLabel').textContent=activating?'New password (14–128 characters)':'Password';
  $('enter').textContent=activating?'Activate account':'Sign in';
  $('switch').textContent=activating?'Back to sign in':'Activate an invitation';
  $('accessError').textContent='';
  access.elements.password.value='';
  access.elements.code.value='';
};
access.onsubmit=async e=>{
  e.preventDefault();
  $('enter').disabled=$('switch').disabled=true;
  $('accessError').textContent='';
  try {
    const fields=Object.fromEntries(new FormData(access));
    fields.email=fields.email.trim();
    if(fields.code) fields.code=fields.code.trim();
    await api(activating?'/auth/activate':'/auth/password','POST',fields);
    access.reset();
    sessionChanged();
  } catch(err) {
    $('accessError').textContent=err.message;
    $('enter').disabled=$('switch').disabled=false;
  }
};
$('logout').onclick=async()=>{
  try {
    const response=await fetch('/auth/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}',redirect:'manual'});
    if(response.type!=='opaqueredirect'&&!response.ok)throw Error('Sign out failed');
    sessionChanged();
  }
  catch { $('message').textContent='Could not sign out. Please retry.'; }
};
$('connect').onclick=async()=>{
  $('connect').disabled=true;
  try {
    const {target}=await api('/auth/connect','POST',{});
    if(new URL(target).origin!=='https://accounts.google.com')throw Error();
    location.assign(target);
  } catch {flash('Could not connect Google. Try again.');$('connect').disabled=false;}
};
const googleHost=location.origin==='https://shield.ghostop.ai';
let googleEnabled=false;
async function start() {
  try {
    const me=await api('/api/me');
    $('connect').hidden=!googleHost || !me.canConnect;
    scope=me.scope; $('operator').hidden=!me.operator;
    $('email').textContent=me.email;
    $('customer').textContent=me.workspace.name || me.workspace;
    $('user').hidden=false;
    await load();
    $('message').textContent='';
    $('desk').hidden=false;
  } catch(e) {
    if(e.status===401 || e.status===403) {
      $('message').textContent='';
      $('login').hidden=false;
      googleEnabled=googleHost && e.status===401 && e.value.google===true;
      $('sso').hidden=!googleEnabled;
      if(googleEnabled && location.search==='?google=unlinked'){
        $('accessError').textContent='Sign in with your password first, then select Connect Google.';
        history.replaceState(null,'','/');
      }
      if(e.status===403) {
        $('welcome').textContent='Workspace invitation required';
        $('intro').textContent='Contact your workspace administrator to request access.';
        $('user').hidden=false;
        $('signin').hidden=$('access').hidden=$('loginHint').hidden=true;
      }
    } else {
      $('message').textContent='Could not load your workspace. ';
      node($('message'),'button','Retry').onclick=()=>location.reload();
    }
  }
}
window.addEventListener('pageshow',e=>{ if(e.persisted) location.reload(); });
start();
$('invite').onsubmit=async e=>{
  e.preventDefault();
  const f=e.currentTarget;
  $('issued').textContent='';
  f.querySelector('button').disabled=true;
  try{
    const {code}=await api('/api/invites','POST',{name:f.elements.business.value,email:f.elements.address.value});
    $('issued').textContent='Share privately with the customer. Expires in 24 hours. '+code;
    f.reset();
  }catch(err){$('issued').textContent=err.message}
  finally{f.querySelector('button').disabled=false}
};

function renderReports(items){
  const byId=new Map(findings.map(x=>[x.id,x])), groups=new Map();
  for(const item of items){
    if(!groups.has(item.id))groups.set(item.id,{...item,rows:[]});
    if(byId.has(item.finding))groups.get(item.id).rows.push(byId.get(item.finding));
  }
  const history=$('history'), expanded=new Set([...history.querySelectorAll('details[open]')].map(el=>el.dataset.id));
  history.replaceChildren();
  const open=items.filter(i=>byId.get(i.finding)?.state!=='Verified').length;
  $('reportCount').textContent=groups.size?groups.size+(groups.size===1?' report':' reports')+' · '+open+' open':'Import a summary';
  for(const g of groups.values()){
    const box=node(history,'details','');
    box.dataset.id=g.id;
    box.open=expanded.has(g.id);
    const done=g.rows.filter(x=>x.state==='Verified').length;
    node(box,'summary',g.asset+' · '+g.reference+' · '+g.assessed+' · '+done+'/'+g.rows.length+' verified');
    for(const x of g.rows){
      const row=node(box,'button','','entry');
      node(row,'span',x.risk,'badge '+x.risk);
      node(row,'strong',x.title);
      node(row,'small',x.state+' · '+(x.owner||'Unassigned'));
      row.onclick=()=>openFinding(x);
    }
  }
}
let reviewed='';
function resetPreview(){
  reviewed='';
  $('preview').replaceChildren();
  $('importBtn').textContent='Review summary';
}
$('reportForm').oninput=resetPreview;
$('reportForm').onchange=resetPreview;
$('reportForm').onsubmit=async e=>{
  e.preventDefault();
  const f=e.currentTarget, fields=new FormData(f), file=fields.get('summary'), btn=f.querySelector('button');
  btn.disabled=true;
  const status=$('reportStatus');
  status.textContent='';
  try{
    if(file.size>16000)throw Error('Use a summary under 16 KB.');
    const data=JSON.parse(await file.text());
    if(!Array.isArray(data?.findings)||Object.keys(data).length!==1||data.findings.some(x=>!x||Object.keys(x).some(k=>!['title','risk'].includes(k))))throw Error('Use the summary template. Only title and risk are accepted.');
    const body={reference:fields.get('reference'),asset:fields.get('asset'),assessed:fields.get('assessed'),findings:data.findings};
    if(new Blob([JSON.stringify(body)]).size>16384)throw Error('Shorten the summary to fit 16 KB.');
    const rows=data.findings;
    if(!rows.length||rows.length>25||rows.some(x=>typeof x.title!=='string'||!x.title.trim()||x.title.length>300||!['low','medium','high'].includes(x.risk)))throw Error('Include 1–25 titled findings with low, medium or high risk.');
    if(body.assessed>day())throw Error('Use the date of a completed assessment.');
    if(reviewed!==JSON.stringify(body)){
      resetPreview();
      node($('preview'),'strong',body.reference+' · '+body.asset+' · '+body.assessed);
      const list=node($('preview'),'ul','');
      for(const x of rows)node(list,'li',x.risk+' · '+x.title);
      reviewed=JSON.stringify(body);
      btn.textContent='Confirm import ('+rows.length+')';
      status.textContent='Check these items before adding them to the workspace.';
      return;
    }
    await api('/api/reports/artex','POST',body);
    resetPreview();
    f.reset();
    status.textContent='Report imported. Select a finding below to assign or verify it.';
    try{await load()}catch{status.textContent='Report saved. Refresh to see it.'}
  }catch(err){status.textContent=err instanceof SyntaxError?'Invalid JSON. Use the summary template.':err.message}
  finally{btn.disabled=false}
};
