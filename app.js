const VERSION='1.0.3-gh-geo';
const $=s=>document.querySelector(s), $$=s=>Array.from(document.querySelectorAll(s));
const els={tabs:$$('.tab'),panels:$$('.panel'),installHint:$('#installHint'),
locBtn:$('#locBtn'),lat:$('#lat'),lon:$('#lon'),alt:$('#alt'),applyPos:$('#applyPos'),diagBtn:$('#diagBtn'),
catalog:$('#catalog'),search:$('#search'),refreshTLE:$('#refreshTLE'),tleStatus:$('#tleStatus'),rate:$('#rate'),
nightOnly:$('#nightOnly'),above20:$('#above20'),obsText:$('#obsText'),timeText:$('#timeText'),sunAlt:$('#sunAlt'),
tbody:document.querySelector('#satTable tbody'),empty:$('#empty'),passesList:$('#passesList'),
hours:$('#hours'),computePasses:$('#computePasses'),favsList:$('#favsList'),twilightOk:$('#twilightOk'),cacheTLE:$('#cacheTLE'),
installBtn:$('#installBtn'),resetBtn:$('#resetBtn'),ver:$('#ver'),geoError:$('#geoError')};
if(els.ver) els.ver.textContent=VERSION;
els.tabs.forEach(b=>b.addEventListener('click',()=>{els.tabs.forEach(x=>x.classList.remove('active'));els.panels.forEach(p=>p.classList.remove('active'));b.classList.add('active');document.getElementById(b.dataset.tab).classList.add('active')}));

let observer={lat:null,lon:null,alt:50}, tleSet=[], favs=new Set(JSON.parse(localStorage.getItem('favs')||'[]')), updateMs=+els.rate.value, timer=null;
const deg=r=>r*180/Math.PI, rad=d=>d*Math.PI/180, fmt=(n,d=1)=>isFinite(n)?(+n).toFixed(d):'—', clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
function compassFromAz(az){const d=['N','NNE','NE','ENE','E','ESE','SE','SSE','S','SSW','SW','WSW','W','WNW','NW','NNW'];return d[Math.round(((az%360)+360)%360/22.5)%16]}
function parseNorad(name){const m=name.match(/\((\d{5})\)|\b(\d{5})\b/);return m?(m[1]||m[2]):null}
function showError(msg){els.geoError.textContent=msg;els.geoError.hidden=false} function clearError(){els.geoError.hidden=true}

async function getIPFallback(){try{let r=await fetch('https://ipapi.co/json/');let j=await r.json();if(j?.latitude&&j?.longitude)return{lat:j.latitude,lon:j.longitude,alt:+els.alt.value||50,source:'ipapi.co'};}catch(e){} try{let r=await fetch('https://ipwho.is/');let j=await r.json();if(j?.latitude&&j?.longitude)return{lat:j.latitude,lon:j.longitude,alt:+els.alt.value||50,source:'ipwho.is'};}catch(e){} return null}

async function requestLocation(){
  if(!('geolocation'in navigator)){showError('Geolocation API not available.');return null;}
  try{ if(navigator.permissions?.query){const p=await navigator.permissions.query({name:'geolocation'}); if(p.state==='denied'){showError('Location permission is denied. On iOS: aA → Website Settings → Location: Allow. For PWA: Settings → [App] → Location.'); return null;}} }catch(_){}
  return new Promise(resolve=>{
    navigator.geolocation.getCurrentPosition(
      pos=>resolve({lat:pos.coords.latitude,lon:pos.coords.longitude,alt:pos.coords.altitude??(+els.alt.value||50),precise:true}),
      async err=>{showError(`GPS failed: ${err.message}. Trying IP location…`); const ip=await getIPFallback(); if(ip){resolve({...ip,precise:false})} else {showError('Could not get location (GPS blocked and IP fallback failed).'); resolve(null)} },
      {enableHighAccuracy:true,timeout:12000,maximumAge:0}
    );
  });
}

els.locBtn.addEventListener('click', async ()=>{
  clearError();
  if(location.protocol!=='https:'){showError('This page is not HTTPS. On GitHub Pages it should be. Confirm the URL starts with https://'); return;}
  const res=await requestLocation(); if(!res) return;
  observer.lat=res.lat; observer.lon=res.lon; observer.alt=res.alt;
  els.lat.value=observer.lat.toFixed(6); els.lon.value=observer.lon.toFixed(6); els.alt.value=observer.alt.toFixed(0);
  if(!res.precise) showError('Using coarse IP-based location (OK for testing; allow GPS for precision).');
  startLoop();
});

els.applyPos.addEventListener('click',()=>{const la=parseFloat(els.lat.value),lo=parseFloat(els.lon.value),al=parseFloat(els.alt.value);
if(isFinite(la)&&isFinite(lo)){observer.lat=la;observer.lon=lo;observer.alt=isFinite(al)?al:50; startLoop()} else alert('Enter valid coordinates.')});

function tleUrlFor(g){return 'https://celestrak.org/NORAD/elements/gp.php?FORMAT=tle&GROUP='+(g||'visual')}
async function loadTLEs(){els.tleStatus.textContent='Fetching…'; try{const r=await fetch(tleUrlFor(els.catalog.value),{cache:'no-cache'}); const t=await r.text(); if(/<!doctype html>/i.test(t)) throw new Error('HTML');
const L=t.trim().split(/[\r\n]+/), out=[]; for(let i=0;i<L.length;i+=3){const n=L[i],l1=L[i+1],l2=L[i+2]; if(n&&l1&&l2) out.push({name:n,l1,l2,norad:parseNorad(n)})} tleSet=out; els.tleStatus.textContent=`Loaded ${tleSet.length} satellites.`;
if(els.cacheTLE.checked) localStorage.setItem('tleCache',JSON.stringify({when:Date.now(),group:els.catalog.value,data:tleSet.slice(0,2000)}))}catch(e){const c=localStorage.getItem('tleCache'); if(c){const o=JSON.parse(c); tleSet=o.data||[]; els.tleStatus.textContent=`Offline: using cached ${tleSet.length} TLEs.`} else {els.tleStatus.textContent='Error fetching TLEs.'; tleSet=[]}}}

function sunAlt(now){ const s=SunCalc.getPosition(now,observer.lat,observer.lon); return deg(s.altitude) }
function visibleGate(now,el){ const s=sunAlt(now); $('#sunAlt').textContent=fmt(s,1)+'°'; const limit=$('#twilightOk').checked?0:-6; let ok=true; if($('#nightOnly').checked) ok=ok&&(s<=limit); if($('#above20').checked) ok=ok&&(el>=20); return ok }

function updateLoop(){
  if(observer.lat==null){ els.tbody.innerHTML=''; els.empty.textContent='Set your location to start tracking.'; return; }
  const now=new Date(); els.timeText.textContent=now.toLocaleString(); els.obsText.textContent=`${observer.lat.toFixed(5)}, ${observer.lon.toFixed(5)} @ ${observer.alt|0} m`;
  const gmst=satellite.gstime(now), q=els.search.value.trim().toLowerCase(); const ogd={longitude:rad(observer.lon),latitude:rad(observer.lat),height:observer.alt/1000}; const rows=[];
  for(const tle of tleSet){ if(q && !tle.name.toLowerCase().includes(q) && !(tle.norad||'').includes(q)) continue; try{const satrec=satellite.twoline2satrec(tle.l1,tle.l2); const pv=satellite.propagate(satrec,now); if(!pv.position) continue;
  const posEcf=satellite.eciToEcf(pv.position,gmst); const look=satellite.ecfToLookAngles(ogd,posEcf); const az=deg(look.azimuth), el=deg(look.elevation); if(el<=0) continue;
  const obsEcf=satellite.geodeticToEcf(ogd); const rx=posEcf.x-obsEcf.x, ry=posEcf.y-obsEcf.y, rz=posEcf.z-obsEcf.z; const rng=Math.sqrt(rx*rx+ry*ry+rz*rz);
  let rr=0; if(pv.velocity){ const velEcf=satellite.eciToEcf(pv.velocity,gmst); rr=(rx*velEcf.x+ry*velEcf.y+rz*velEcf.z)/rng } rows.push({tle,az,el,rng,rr,vis:visibleGate(now,el)}) }catch(e){} }
  rows.sort((a,b)=>b.el-a.el);
  els.tbody.innerHTML = rows.map(r=>{ const id=r.tle.norad||r.tle.name; const starOn=favs.has(id)?'on':''; return `<tr data-id="${id}"><td class="star"><button class="starBtn ${starOn}">★</button></td>
  <td>${r.tle.name}</td><td>${fmt(r.az)}° ${compassFromAz(r.az)}</td><td>${fmt(r.el)}°</td><td>${fmt(r.rng,0)}</td><td>${fmt(r.rr,2)}</td><td>${r.vis?'Yes':'Unlikely'}</td><td><button class="mini predictBtn">Predict</button></td></tr>`}).join('');
  els.empty.textContent=rows.length?'':'No satellites meet your filters.';
}
function startLoop(){ if(timer) clearInterval(timer); timer=setInterval(updateLoop, +els.rate.value); updateLoop() }

['refreshTLE','catalog','rate','search','nightOnly','above20','twilightOk','cacheTLE'].forEach(id=>{const el=els[id]; if(!el) return; const ev=id==='search'?'input':'change';
el.addEventListener(ev, async ()=>{ if(id==='refreshTLE'||id==='catalog') await loadTLEs(); if(id==='rate'){ if(timer){ clearInterval(timer); timer=setInterval(updateLoop, +els.rate.value);} } updateLoop(); });});
els.resetBtn?.addEventListener('click',()=>{ if(!confirm('Reset settings and cached data?')) return; localStorage.clear(); location.reload(); });

if('serviceWorker'in navigator){ window.addEventListener('load',()=>navigator.serviceWorker.register('sw.js')); }

(async function init(){ const cache=localStorage.getItem('tleCache'); if(cache){ try{ const obj=JSON.parse(cache); tleSet=obj.data||[]; els.tleStatus.textContent=`Cached ${tleSet.length} TLEs.` }catch(_){ await loadTLEs(); } } else { await loadTLEs(); } updateLoop(); })();
