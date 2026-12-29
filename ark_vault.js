/* ark_vault.js — خزنة ARK: كل بيانات ARK (رواتب، حضور، دفاتر، مخالفات) بتتحفظ في السحابة أول بأول.
   - أي متصفح أو جهاز يفتح بنفس الحساب يلاقي نفس البيانات.
   - شخصين يشتغلوا مع بعض: التعديلات بتتدمج سطر بسطر ومحدش بيمسح شغل التاني.
   - كل تعديل ليه نسخ سابقة تقدر ترجع لها.
   localStorage بقى مجرد نسخة سريعة، مش مصدر الحقيقة. */
(function(){
'use strict';
if(window.ARK_VAULT) return;
var SKIP=/^sl_(bell_on|filter|pay_syncq|drv_synced|delq|veh1|veh_del|acc_work|audit$|fly_)/, U, K;
var V=window.ARK_VAULT={dirty:{},base:{},ready:false,stale:null,last:null,err:null,busy:false};
var rawSet=Storage.prototype.setItem, rawDel=Storage.prototype.removeItem;
function mine(k){ return /^sl_/.test(k)&&!SKIP.test(k); }
/* ── التقاط كل حفظ ── */
Storage.prototype.setItem=function(k,v){
  if(this!==window.localStorage) return rawSet.call(this,k,v);
  try{ rawSet.call(this,k,v); }
  catch(e){ V.err='ذاكرة المتصفح ممتلئة'; paint(); if(mine(k)){ try{ alert('⛔ ذاكرة المتصفح ممتلئة والحفظ مااتعملش.\nماتقفلش الصفحة، وبلّغ الدعم.'); }catch(_){ } } throw e; }
  if(mine(k)) mark(k);
};
Storage.prototype.removeItem=function(k){ rawDel.call(this,k); };
var T=null;
function mark(k){ if(V.quiet) return; V.dirty[k]=1; if(V.ready){ paint(); clearTimeout(T); T=setTimeout(flush,2500); } }
/* ── قاعدة صغيرة للنسخة الأساسية (IndexedDB) ── */
function idb(){ return V._db||(V._db=new Promise(function(ok,no){ var r=indexedDB.open('ark_vault',1); r.onupgradeneeded=function(){ r.result.createObjectStore('b',{keyPath:'k'}); }; r.onsuccess=function(){ok(r.result);}; r.onerror=function(){no(r.error);}; })); }
function dbAll(){ return idb().then(function(d){ return new Promise(function(ok,no){ var q=d.transaction('b').objectStore('b').getAll(); q.onsuccess=function(){ok(q.result);}; q.onerror=function(){no(q.error);}; }); }); }
/* div = نسخة السيرفر فيها تعديلات زميل لسه مش ظاهرة في الشاشة دي: ممنوع نكتب فوقها من غير دمج */
function dbPut(k,rev,v,div){ V.base[k]={k:k,rev:rev,v:v,div:!!div}; return idb().then(function(d){ return new Promise(function(ok,no){ var t=d.transaction('b','readwrite'); t.objectStore('b').put(V.base[k]); t.oncomplete=function(){ok();}; t.onerror=function(){no(t.error);}; }); }); }
/* ── دمج ثلاثي: الأصل، نسختي، نسخة السحابة ── */
function eq(a,b){ return a===b||JSON.stringify(a)===JSON.stringify(b); }
function isO(x){ return x&&typeof x==='object'&&!Array.isArray(x); }
function ids(a){ if(!Array.isArray(a)) return false; var s={}; for(var i=0;i<a.length;i++){ var x=a[i]; if(!isO(x)||x.id==null||s['$'+x.id]) return false; s['$'+x.id]=1; } return true; }
function merge(b,m,t){
  if(eq(m,t)||eq(t,b)) return m; if(eq(m,b)) return t;
  if(ids(m)&&ids(t)){ var B={},M={},S={},o=[]; (ids(b)?b:[]).forEach(function(x){B['$'+x.id]=x;}); m.forEach(function(x){M['$'+x.id]=x;});
    t.forEach(function(x){ var k='$'+x.id; S[k]=1; if(M[k]) o.push(merge(B[k],M[k],x)); else if(!B[k]||!eq(B[k],x)) o.push(x); });
    var add=m.filter(function(x){ var k='$'+x.id; return !S[k]&&(!B[k]||!eq(B[k],x)); }); return add.concat(o); }
  if(isO(m)&&isO(t)){ var bb=isO(b)?b:{},r={}; Object.keys(t).forEach(function(k){ if(k in m) r[k]=merge(bb[k],m[k],t[k]); else if(!(k in bb)||!eq(bb[k],t[k])) r[k]=t[k]; }); Object.keys(m).forEach(function(k){ if(!(k in t)&&(!(k in bb)||!eq(bb[k],m[k]))) r[k]=m[k]; }); return r; }
  if(Array.isArray(m)&&Array.isArray(t)){ var bs=(Array.isArray(b)?b:[]).map(function(x){return JSON.stringify(x);}),ts=t.map(function(x){return JSON.stringify(x);}),ms=m.map(function(x){return JSON.stringify(x);}); return t.filter(function(x,i){ return ms.indexOf(ts[i])>=0||bs.indexOf(ts[i])<0; }).concat(m.filter(function(x,i){ return ts.indexOf(ms[i])<0&&bs.indexOf(ms[i])<0; })); }
  return b===undefined?t:m;
}
function mergeText(b,m,t){ if(m===t) return m; if(m==null) return t; var P=function(s){ return s==null?undefined:JSON.parse(s); }; try{ return JSON.stringify(merge(P(b),P(m),P(t))); }catch(e){ return b==null?t:m; } }
V._merge=merge;
/* ── السيرفر ── */
function req(path,body,opt){ var h={apikey:K,Authorization:'Bearer '+K,'Content-Type':'application/json'}; return fetch(U+'/rest/v1/'+path,Object.assign({method:body?'POST':'GET',headers:h,body:body?JSON.stringify(body):undefined},opt||{})).then(function(r){ return r.text().then(function(x){ if(!r.ok){ var e=new Error(x.slice(0,160)||('HTTP '+r.status)); e.status=r.status; throw e; } return x?JSON.parse(x):null; }); }); }
function push(k,tries){
  var v=localStorage.getItem(k); if(v==null){ delete V.dirty[k]; return Promise.resolve(); }
  var b=V.base[k]; if(b&&b.v===v){ delete V.dirty[k]; return Promise.resolve(); }
  var send=V._send&&V._send[k]&&V._send[k].v===v?V._send[k].d:v, rev=V._send&&V._send[k]&&V._send[k].v===v?V._send[k].rev:(b?(b.div?-1:b.rev):0);
  return req('rpc/ark_state_put',{p_key:k,p_data:send,p_rev:rev}).then(function(r){
    if(r.ok){ if(V._send) delete V._send[k]; if(localStorage.getItem(k)===v) delete V.dirty[k]; if(send!==v) V.stale=V.stale||'زميلك'; return dbPut(k,r.rev,v,send!==v); }
    if((tries||0)>4) throw new Error('تعارض متكرر في '+k);
    V._send=V._send||{}; V._send[k]={v:v,d:mergeText(b?b.v:null,v,r.data),rev:r.rev}; V.stale=r.by||'زميلك'; return push(k,(tries||0)+1);
  });
}
function flush(){
  if(!V.ready||V.busy) return Promise.resolve(); var ks=Object.keys(V.dirty); if(!ks.length){ paint(); return Promise.resolve(); }
  V.busy=true; paint();
  return ks.reduce(function(p,k){ return p.then(function(){ return push(k); }); },Promise.resolve()).then(function(){ V.err=null; V.last=new Date(); }).catch(function(e){ V.err=navigator.onLine===false?'مفيش نت':String(e.message||e); console.warn('[vault]',e); }).then(function(){ V.busy=false; paint(); if(Object.keys(V.dirty).length){ clearTimeout(T); T=setTimeout(flush,V.err?15000:1500); } });
}
V.flush=flush;
/* ── أول ما الدخول يتأكد: قارن بالسحابة ── */
function cover(on){ var c=document.getElementById('av-cover'); if(on&&!c){ c=document.createElement('div'); c.id='av-cover'; c.style.cssText='position:fixed;inset:0;z-index:2147482000;background:#0b2b3d;color:#fff;display:flex;align-items:center;justify-content:center;font:800 17px Cairo,Tahoma,sans-serif;direction:rtl'; c.textContent='بيحمّل بياناتك من السحابة…'; document.body.appendChild(c); } if(!on&&c) c.remove(); }
function start(){
  if(V._started) return; V._started=1; U=typeof SUPA_URL!=='undefined'?SUPA_URL:''; K=typeof SUPA_KEY!=='undefined'?SUPA_KEY:''; if(!U) return;
  chip(); cover(true); var bail=setTimeout(function(){ cover(false); },9000);
  dbAll().then(function(a){ a.forEach(function(x){V.base[x.k]=x;}); return req('ark_state?select=key,rev'); }).then(function(rows){
    var need=rows.filter(function(r){ var b=V.base[r.key]; return !b||b.div||b.rev!==r.rev||localStorage.getItem(r.key)==null; }).map(function(r){return r.key;});
    var got=need.length?req('ark_state?select=key,rev,data&key=in.('+need.map(encodeURIComponent).join(',')+')'):Promise.resolve([]);
    return got.then(function(full){
      var changed=0, p=Promise.resolve();
      full.forEach(function(r){ var b=V.base[r.key], loc=localStorage.getItem(r.key), v=(loc==null||(b&&b.v===loc))?r.data:mergeText(b?b.v:null,loc,r.data);
        if(v!==loc){ V.quiet=1; try{ localStorage.setItem(r.key,v); }finally{ V.quiet=0; } changed++; }
        p=p.then(function(){ return dbPut(r.key,r.rev,r.data); }); if(v!==r.data) V.dirty[r.key]=1; });
      for(var i=0;i<localStorage.length;i++){ var k=localStorage.key(i); if(mine(k)&&(!V.base[k]||V.base[k].v!==localStorage.getItem(k))&&!full.some(function(f){return f.key===k;})) V.dirty[k]=1; }
      return p.then(function(){ return changed; });
    });
  }).then(function(changed){
    clearTimeout(bail); V.ready=true; V.last=new Date();
    var n=+(sessionStorage.getItem('av_reload')||0);
    if(changed&&n<2){ sessionStorage.setItem('av_reload',n+1); return flush().then(function(){ location.reload(); }); }
    sessionStorage.removeItem('av_reload'); cover(false); return flush();
  }).catch(function(e){ clearTimeout(bail); cover(false); V.err=e.status===403||e.status===401?'حسابك مالوش صلاحية الحفظ':'السحابة مش متصلة'; console.warn('[vault] start',e); paint(); if(e.status!==403){ V._started=0; setTimeout(start,20000); } });
}
/* تعديلات من جهاز تاني */
var idle=Date.now(); ['pointerdown','keydown','wheel'].forEach(function(n){ addEventListener(n,function(){ idle=Date.now(); },{passive:true,capture:true}); });
setInterval(function(){ if(!V.ready||V.busy||document.hidden) return;
  if(V.stale&&!Object.keys(V.dirty).length&&Date.now()-idle>90000&&!/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement||{}).tagName||'')){ location.reload(); return; }
  req('ark_state?select=key,rev,updated_name').then(function(rows){ rows.forEach(function(r){ var b=V.base[r.key]; if(!b||r.rev>b.rev) V.stale=r.updated_name||'زميلك'; }); paint(); }).catch(function(){});
},45000);
document.addEventListener('visibilitychange',function(){ if(document.hidden) flush(); });
addEventListener('online',flush);
addEventListener('beforeunload',function(e){ if(V.ready&&Object.keys(V.dirty).length){ flush(); e.preventDefault(); e.returnValue=''; } });
/* ── الشارة واللوحة ── */
var el;
function chip(){ if(el) return; el=document.createElement('button'); el.id='av-chip'; el.type='button'; el.style.cssText='position:fixed;left:14px;bottom:62px;z-index:9980;border:0;border-radius:99px;padding:7px 13px;font:800 12px Cairo,Tahoma,sans-serif;color:#fff;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.18);direction:rtl'; el.onclick=function(){ V.stale&&!Object.keys(V.dirty).length?location.reload():panel(); }; document.body.appendChild(el); paint(); }
function paint(){ if(!el) return; var d=Object.keys(V.dirty).length,s=V.err?['#b91c1c','مش محفوظ في السحابة: '+V.err]:V.busy||d?['#b45309','بيحفظ في السحابة…']:V.stale?['#1d4ed8','فيه تعديلات من '+V.stale+' — اضغط للتحديث']:V.ready?['#047857','محفوظ في السحابة']:['#475569','بيتصل بالسحابة…']; el.style.background=s[0]; el.textContent=s[1]; }
var esc=function(s){ return String(s==null?'':s).replace(/[&<>"]/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c];}); };
var NAMES={sl_drv2:'السواقين',sl_par2:'الشركاء',sl_sal2:'الرواتب',sl_att2:'الحضور',sl_vio2:'المخالفات',sl_inc:'الإيرادات',sl_exp:'المصروفات',sl_sched2:'الجدول',sl_pay_run:'المسيّرات',sl_pay_line:'سطور المسيّر',sl_acc_je:'القيود اليدوية',sl_acc_locks:'إقفال الشهور',sl_pay_loan:'السلف',sl_pay_inp:'مدخلات الرواتب',sl_pay_asg:'هياكل الرواتب'};
function panel(){
  var o=document.createElement('div'); o.id='av-panel'; o.style.cssText='position:fixed;inset:0;z-index:2147481000;background:rgba(11,18,32,.55);display:flex;align-items:center;justify-content:center;direction:rtl;font-family:Cairo,Tahoma,sans-serif;padding:16px';
  o.innerHTML='<div style="background:#fff;color:#0f172a;border-radius:18px;width:min(720px,100%);max-height:88vh;overflow:auto;padding:22px"><div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:19px">صحة النظام</b><button data-x style="border:0;background:#f1f5f9;border-radius:10px;padding:8px 14px;font:800 13px inherit;cursor:pointer">إغلاق</button></div><div data-b style="margin-top:14px">بيحمّل…</div></div>';
  o.onclick=function(e){ if(e.target===o||e.target.hasAttribute('data-x')) o.remove(); }; document.body.appendChild(o); var B=o.querySelector('[data-b]');
  Promise.all([req('rpc/ark_health',{}),req('ark_state_history?select=id,key,updated_name,saved_at&order=saved_at.desc&limit=60')]).then(function(r){
    var h=r[0],bytes=0; for(var i=0;i<localStorage.length;i++){ var k=localStorage.key(i); bytes+=(k.length+(localStorage.getItem(k)||'').length)*2; } var pc=Math.round(bytes/10485760*100);
    var row=function(t,v,bad){ return '<div style="display:flex;justify-content:space-between;gap:12px;padding:9px 2px;border-bottom:1px solid #eef2f7;font-size:14px"><span>'+t+'</span><b style="color:'+(bad?'#b91c1c':'#047857')+';text-align:left">'+esc(v)+'</b></div>'; };
    var dt=function(x){ return x?new Date(x).toLocaleString('ar-KW-u-nu-latn',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'لسه'; };
    B.innerHTML=row('آخر حفظ في السحابة',dt(h.saved),!h.saved)+row('آخر نسخة احتياطية ليلية',h.snapshot||'لسه',!h.snapshot)+row('مساحة قاعدة البيانات',h.db_mb+' من 500 ميجا',h.db_mb>400)+row('ذاكرة المتصفح',pc+'%',pc>70)+row('أعطال آخر 24 ساعة',h.errors,h.errors>0)
      +row('سواقين فعّلوا فلاي',h.activated+' من '+h.drivers,h.activated<h.drivers)+row('تقارير امبارح',h.reports_yday+' من '+h.drivers,h.reports_yday<h.drivers)+row('صور طلبات محتاجة مراجعة',h.review,h.review>0)
      +row('من غير تليفون',h.no_phone,h.no_phone>0)+row('من غير رقم مدني',h.no_civil,h.no_civil>0)+row('من غير IBAN',h.no_iban,h.no_iban>0)+row('من غير عربية',h.no_car,h.no_car>0)
      +(h.missing.length?'<details style="margin-top:10px;font-size:13px"><summary style="cursor:pointer;font-weight:800">مابعتوش تقرير امبارح ('+h.missing.length+')</summary><div style="padding:8px;line-height:2">'+h.missing.map(function(m){return esc(m.id)+' '+esc(m.name);}).join('<br>')+'</div></details>':'')
      +'<button data-dl style="margin-top:14px;border:0;background:#0f3a52;color:#fff;border-radius:12px;padding:11px 16px;font:800 13px inherit;cursor:pointer">نزّل نسخة كاملة على الجهاز</button>'
      +'<details style="margin-top:14px;font-size:13px"><summary style="cursor:pointer;font-weight:800">النسخ السابقة ('+r[1].length+')</summary>'+r[1].map(function(v){ return '<div style="display:flex;justify-content:space-between;align-items:center;padding:7px 0;border-bottom:1px solid #eef2f7"><span>'+esc(NAMES[v.key]||v.key)+' · '+dt(v.saved_at)+' · '+esc(v.updated_name||'')+'</span><button data-r="'+v.id+'" data-k="'+esc(v.key)+'" style="border:1px solid #cbd5e1;background:#fff;border-radius:9px;padding:5px 11px;font:800 12px inherit;cursor:pointer">ارجع لها</button></div>'; }).join('')+'</details>';
    B.querySelector('[data-dl]').onclick=function(){ V.download(this); };
    B.querySelectorAll('[data-r]').forEach(function(b){ b.onclick=function(){ if(typeof canDelete==='function'&&!canDelete()){ alert('للمدير بس'); return; } if(!confirm('ترجّع «'+(NAMES[b.dataset.k]||b.dataset.k)+'» للنسخة دي؟\nالنسخة الحالية هتفضل محفوظة في النسخ السابقة.')) return; V.restore(+b.dataset.r).catch(function(e){ alert('مقدرتش أرجّعها: '+e.message); }); }; });
  }).catch(function(e){ B.textContent='مقدرتش أجيب البيانات: '+e.message; });
}
V.panel=panel;
V.restore=function(id){ return flush().then(function(){ return req('ark_state_history?select=key,data&id=eq.'+id); }).then(function(r){ var x=r[0]; if(!x) throw new Error('مش موجودة'); return req('ark_state?select=rev,data&key=eq.'+encodeURIComponent(x.key)).then(function(c){ return req('rpc/ark_state_put',{p_key:x.key,p_data:x.data,p_rev:c[0].rev}).then(function(q){ if(!q.ok) throw new Error('حد عدّل دلوقتي، جرّب تاني'); V.quiet=1; localStorage.setItem(x.key,x.data); V.quiet=0; return dbPut(x.key,q.rev,x.data); }); }); }).then(function(){ location.reload(); }); };
V.download=function(b){ var out={at:new Date().toISOString(),browser:{},tables:{}},t=['drivers','ark_vehicles','vehicle_custody','daily_reports','deductions','schedules','fuel_logs','oil_changes','accidents','custody_txn','payroll_runs','payroll_run_lines','finance_months','finance_loans','finance_assets','traffic_fines','fine_ledger','ark_state']; b.disabled=true; b.textContent='بيجهّز…';
  for(var i=0;i<localStorage.length;i++){ var k=localStorage.key(i); if(mine(k)) out.browser[k]=localStorage.getItem(k); }
  t.reduce(function(p,n){ return p.then(function(){ return V.all(n+'?select=*').then(function(r){ out.tables[n]=r; }).catch(function(e){ out.tables[n]={error:e.message}; }); }); },Promise.resolve()).then(function(){ var a=document.createElement('a'); a.href=URL.createObjectURL(new Blob([JSON.stringify(out)],{type:'application/json'})); a.download='reval_backup_'+out.at.slice(0,10)+'.json'; a.click(); b.disabled=false; b.textContent='نزلت ✓'; }); };
/* قراية كل الصفوف: السيرفر بيقف عند 1000 صف، وكان ده بيقصّ الأرقام في صمت */
V.all=function(path){ var out=[]; function go(o){ return req(path+(path.indexOf('?')<0?'?':'&')+'limit=1000&offset='+o).then(function(r){ out=out.concat(r); return r.length===1000?go(o+1000):out; }); } return go(0); };
/* الأعطال بتتسجل بدل ما تضيع في صمت */
var sent=0; function rep(m,s){ if(!V._started||sent>=8||!m) return; sent++; try{ req('rpc/log_error',{p_app:'ARK',p_msg:String(m),p_src:String(s||''),p_ua:navigator.userAgent}).catch(function(){}); }catch(e){} }
addEventListener('error',function(e){ rep(e.message,(e.filename||'').split('/').pop()+':'+e.lineno); }); addEventListener('unhandledrejection',function(e){ rep('promise: '+((e.reason&&e.reason.message)||e.reason),''); });
addEventListener('ark-auth-ready',function(){ setTimeout(start,50); });
})();
