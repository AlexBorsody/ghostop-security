'use strict';
let scope='';
const $ = id => document.getElementById(id);
const access = $('access'), form = $('record'), dialog = $('editor');
const filters = [...document.querySelectorAll('[data-view]')];
const alertNames = {review_due:'Review due', review_overdue:'Review overdue', high_priority:'High priority'};
let findings = [], alerts = [], view = 'all', editing = null, activating = false;
// Refresh stale tabs when another tab switches customers. Never broadcast account data.
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('ghostop-auth') : null;
if (channel) channel.onmessage=()=>location.reload();
const sessionChanged=()=>{ channel?.postMessage('changed'); location.reload(); };
const day = () => new Date().toISOString().slice(0,10);

async function api(url, method='GET', data) {
  const res = await fetch(url, {
    method, cache:'no-store', credentials:'same-origin',
    headers:{'X-Workspace-Scope':scope,'Content-Type':'application/json'}, body:JSON.stringify(data)
  });
  const value = await res.json().catch(()=> ({}));
  if(!res.ok) {
    if(url.startsWith('/api/') && url !== '/api/me' && [401,403].includes(res.status)) location.reload();
    throw Object.assign(new Error(value.error || 'Request failed. Please try again.'), {status:res.status, value});
  }
  return value;
}
function node(parent, tag, text, style='') {
  const el = document.createElement(tag);
  el.textContent = text;
  el.className = style;
  parent.append(el);
  return el;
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
  for(const x of findings.filter(match[view])) {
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
  if(!box.children.length) node(box,'p',findings.length?'No matching findings.':'Add your first finding to start tracking fixes.','empty');
  const feed = $('alerts');
  feed.replaceChildren();
  for(const a of alerts) {
    const row = node(feed,'article','');
    node(row,'span',alertNames[a.kind] || 'Review alert','badge '+(a.kind==='review_due'?'medium':'high'));
    node(row,'strong',a.title);
    node(row,'small',a.system+' · '+a.created.slice(0,10));
  }
  if(!alerts.length) node(feed,'small','No monitoring alerts yet.');
}
async function load() {
  $('refresh').disabled=true;
  try {
    const [f,a,reports] = await Promise.all([api("/api/findings"),api("/api/alerts"),api("/api/reports/artex")]);
    findings=f.findings;
    alerts=a.alerts;
    renderReports(reports.items);
    render();
  } finally { $('refresh').disabled=false; }
}
$('refresh').onclick=async()=>{
  $('message').textContent='Refreshing…';
  try { await load(); $('message').textContent=''; }
  catch(e) { $('message').textContent=e.message; }
};
for(const btn of filters) btn.onclick=()=>{ view=btn.dataset.view; render(); };
$('search').oninput=render;
function openFinding(x) {
  editing=x;
  form.reset();
  $('heading').textContent=x?'Edit finding':'Add finding';
  $('error').textContent='';
  if(x) for(const field of form.elements) if(field.name) field.value=x[field.name] || '';
  dialog.showModal();
}
$('new').onclick=()=>openFinding(null);
$('cancel').onclick=()=>dialog.close();
dialog.oncancel=e=>{ if($('save').disabled)e.preventDefault(); };
form.onsubmit=async e=>{
  e.preventDefault();
  const data=Object.fromEntries([...new FormData(form)].map(([k,v])=>[k,v.trim()]));
  if(data.state==='Verified' && (!data.owner || !data.proof)) {
    $('error').textContent='Enter an owner and verification note first.';
    return;
  }
  if(editing) data.version=editing.version;
  $('save').disabled=$('cancel').disabled=true;
  $('error').textContent='';
  try {
    const url='/api/findings'+(editing?'/'+encodeURIComponent(editing.id):'');
    await api(url,editing?'PUT':'POST',data);
    dialog.close();
    view='all';
    $('search').value='';
    $('message').textContent='Finding saved.';
    try { await load(); } catch { $('message').textContent='Saved. Refresh to load the latest records.'; }
  } catch(err) {
    $('error').textContent=err.status===409?'A newer version exists. Cancel, refresh and reopen this finding.':err.message;
  } finally { $('save').disabled=$('cancel').disabled=false; }
};
$('switch').onclick=()=>{
  activating=!activating;
  $('code').hidden=access.elements.code.disabled=!activating;
  access.elements.code.required=activating;
  access.elements.password.autocomplete=activating?'new-password':'current-password';
  access.elements.password.minLength=activating?14:1;
  $('passwordLabel').textContent=activating?'New password (14–128 characters)':'Password';
  $('enter').textContent=activating?'Activate account':'Sign in';
  $('switch').textContent=activating?'Back to sign in':'Use invitation';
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
  try { await api('/auth/logout','POST',{}); sessionChanged(); }
  catch { $('message').textContent='Could not sign out. Please retry.'; }
};
async function start() {
  try {
    const me=await api('/api/me');
    scope=me.scope; document.getElementById('invite').hidden=!me.operator;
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
      $('signin').hidden=e.value.google!==true;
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
  $('reportCount').textContent=groups.size+' reports · '+items.filter(i=>byId.get(i.finding)?.state!=='Verified').length+' open findings';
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
    await api('/api/reports/artex','POST',body);
    f.reset();
    status.textContent='Report imported. Select a finding below to assign or verify it.';
    try{await load()}catch{status.textContent='Report saved. Refresh to see it.'}
  }catch(err){status.textContent=err instanceof SyntaxError?'Invalid JSON. Use the summary template.':err.message}
  finally{btn.disabled=false}
};
