const previewMode=location.protocol==='file:';
const $ = id => document.getElementById(id);
const icons = {
  history:'M3 4v6h6M3 10a9 9 0 1 1 2 8M12 7v5l3 2',
  grid:'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z',
  download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
  bell:'M5 10a7 7 0 0 1 14 0v4l2 3H3l2-3ZM10 20q2 3 4 0',
  chip:'M5 5h14v14H5ZM9 9h6v6H9ZM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3M19 9h3m-3 6h3',
  prev:'m15 5-7 7 7 7',next:'m9 5 7 7-7 7',
  hand:'M7 13V6a1.5 1.5 0 0 1 3 0v5-7a1.5 1.5 0 0 1 3 0v7-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7a7 7 0 0 1-12 5l-4-6a1.6 1.6 0 0 1 2-2l2 2Z',
  measure:'M4 3h16M6 3v15q0 3 3 3h6q3 0 3-3V3M6 8h5M6 12h3M6 16h5',
  settings:'m10 2-.5 2A8 8 0 0 0 7 5.5l-2-.6-2 3.5L4.6 10a8 8 0 0 0 0 4L3 15.6l2 3.5 2-.6A8 8 0 0 0 9.5 20l.5 2h4l.5-2a8 8 0 0 0 2.5-1.5l2 .6 2-3.5-1.6-1.6a8 8 0 0 0 0-4L21 8.4l-2-3.5-2 .6A8 8 0 0 0 14.5 4L14 2ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  tune:'M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0m6 10a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  wifi:'M2 8a16 16 0 0 1 20 0M5.5 12a11 11 0 0 1 13 0M9 16a5 5 0 0 1 6 0M12 20h.01',
  chevron:'m6 9 6 6 6-6',
  drop:'M12 2C9 7 5 10 5 15a7 7 0 0 0 14 0c0-5-4-8-7-13ZM9 15q0 2 2 3',
  home:'M3 10 12 3l9 7v10a1 1 0 0 1-1 1h-5v-8H9v8H4a1 1 0 0 1-1-1z',
  bars:'M5 20v-7m7 7V4m7 16V9',
  pulse:'M2 12h5l3-9 4 18 3-9h5',
  power:'M12 2v10M6 5a9 9 0 1 0 12 0', stop:'M5 5h14v14H5z',
  auto:'M20 5v6h-6M4 19v-6h6M20 11a8 8 0 0 0-14-5M4 13a8 8 0 0 0 14 5',
  distance:'M2 7h20v10H2zM6 7v5m4-5v3m4-3v5m4-5v3',
  flow:'M2 6q3-3 6 0t6 0 7 0M2 12q3-3 6 0t6 0 7 0M2 18q3-3 6 0t6 0 7 0',
  close:'M6 6l12 12M18 6 6 18', play:'M7 4v16l13-8z'
};
document.querySelectorAll('[data-icon]').forEach(el=>{
  el.innerHTML='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[el.dataset.icon]+'"/></svg>';
});

const format = (n,digits=1) => n==null?'—':n.toLocaleString('id-ID',{maximumFractionDigits:digits});
const time = ms => new Date(ms).toLocaleTimeString('en-GB',{timeZone:'Asia/Jakarta',hour:'2-digit',minute:'2-digit'});
const buttons = [...document.querySelectorAll('[data-action]')];
let state={online:false}, records=[], demo=false, details=false, hours=1, limit=15;
let pending=null, message='', statusSeq=0, historySeq=0, chartPoints=[], lastReceived=0;
const arc = $('arc');
const arcLength = arc.getTotalLength();
const svgNS = 'http://www.w3.org/2000/svg';
for (let i=0; i<=40; i++) {
  const {x,y} = arc.getPointAtLength(arcLength*i/40);
  const tick = document.createElementNS(svgNS,'line');
  const inner = i%5===0 ? .79 : .84;
  tick.setAttribute('x1',125+(x-125)*inner);
  tick.setAttribute('y1',121+(y-121)*inner);
  tick.setAttribute('x2',125+(x-125)*.88);
  tick.setAttribute('y2',121+(y-121)*.88);
  $('ticks').append(tick);
}
// Coordinates follow the inside wall and the brass outlet in toren.webp.
const waterCanvas = $('water');
const water = waterCanvas.getContext('2d');
const wall = new Path2D(
  'M12 12 Q340 38 668 12 L668 625 Q668 655 636 663 '+
  'C515 696 161 696 42 664 Q12 656 12 625 Z '+
  'M639 596 Q652 571 679 580 L679 616 Q645 627 639 596 Z'
);
const stillMotion = matchMedia('(prefers-reduced-motion: reduce)');
let targetLevel=null, shownLevel=null, flowing=false, waterFrame=0, lastFrame=0;

function drawWater(level, t) {
  const ctx=water;
  ctx.clearRect(0,0,680,700);
  if (!level) return;
  const height=638*level/100;
  const y=664-height;
  const amplitude=Math.min(1,height/28)*(flowing ? 8 : 3.5);
  const depth=Math.min(22,height*.48);
  const wave = x => amplitude*(Math.sin(x*.016+t*1.5)+.38*Math.sin(x*.029-t*2.1));
  function edge(x, side) {
    const u=(x-340)/328;
    const curve=Math.sqrt(Math.max(0,1-u*u));
    return y+side*depth*curve+wave(x);
  }
  ctx.save();
  ctx.clip(wall,'evenodd');
  const surface=new Path2D();
  surface.moveTo(12,edge(12,1));
  for(let x=16;x<=668;x+=4) surface.lineTo(x,edge(x,1));
  const body=new Path2D(surface);
  body.lineTo(668,700);
  body.lineTo(12,700);
  body.closePath();
  const liquid=ctx.createLinearGradient(0,y,0,696);
  liquid.addColorStop(0,'rgba(13,190,190,.77)');
  liquid.addColorStop(.46,'rgba(3,153,169,.78)');
  liquid.addColorStop(1,'rgba(4,94,122,.88)');
  ctx.fillStyle=liquid;
  ctx.fill(body);

  ctx.save();
  ctx.clip(body);
  const reflection=ctx.createLinearGradient(12,0,668,0);
  reflection.addColorStop(0,'#00526438');
  reflection.addColorStop(.055,'#e3ffff50');
  reflection.addColorStop(.18,'#ffffff12');
  reflection.addColorStop(.58,'#00445a12');
  reflection.addColorStop(.91,'#00273b4d');
  reflection.addColorStop(1,'#c0ffff30');
  ctx.fillStyle=reflection;
  ctx.fillRect(0,0,680,700);
  // Carry the raised rings on the wall through the translucent fill.
  for(const rib of [86,225,357,492]) {
    ctx.beginPath();
    ctx.moveTo(12,rib);
    ctx.bezierCurveTo(160,rib+12,514,rib+12,668,rib);
    ctx.strokeStyle='#d7ffff42';
    ctx.lineWidth=7;
    ctx.stroke();
    ctx.translate(0,16);
    ctx.strokeStyle='#0039452b';
    ctx.lineWidth=9;
    ctx.stroke();
    ctx.translate(0,-16);
  }
  if(flowing && height>44) {
    for(let i=0;i<22;i++) {
      const phase=(i*.618+t*(.16+.025*(i%5)))%1;
      const x=64+(i*143)%546+Math.sin(t*2+i)*12;
      ctx.beginPath();
      ctx.arc(x,659-phase*height,2+i%6,0,Math.PI*2);
      ctx.strokeStyle='rgba(223,255,255,'+(.55*Math.sin(phase*Math.PI))+')';
      ctx.lineWidth=2;
      ctx.stroke();
    }
  }
  ctx.restore();
  for(let x=668;x>=12;x-=4) surface.lineTo(x,edge(x,-1));
  surface.closePath();
  const glint=ctx.createLinearGradient(0,y-depth,0,y+depth);
  glint.addColorStop(0,'#36c7c9e0');
  glint.addColorStop(.65,'#78ede2ec');
  glint.addColorStop(1,'#cbfff6ef');
  ctx.fillStyle=glint;
  ctx.fill(surface);
  ctx.strokeStyle='#e3fffacc';
  ctx.lineWidth=3;
  ctx.stroke(surface);
  ctx.restore();
}

function animateWater(now) {
  waterFrame=0;
  if (targetLevel===null || details || $('overview').hidden || document.hidden) return;
  const elapsed=Math.min(100,now-lastFrame);
  if (elapsed>=32 || stillMotion.matches) {
    lastFrame=now;
    const change=targetLevel-shownLevel;
    if (stillMotion.matches || Math.abs(change)<.04) shownLevel=targetLevel;
    else shownLevel+=change*(1-Math.exp(-elapsed/155));
    drawWater(shownLevel,stillMotion.matches ? 0 : now/1000);
  }
  if (!stillMotion.matches && (shownLevel>0 || targetLevel>0)) {
    waterFrame=requestAnimationFrame(animateWater);
  }
}

function updateWater(level) {
  const known=Number.isFinite(level);
  flowing=state.pumpOn && state.flowConfirmed;
  targetLevel=known ? Math.max(0,Math.min(100,level)) : null;
  if (!known || shownLevel===null || targetLevel===0) {
    shownLevel=targetLevel;
    drawWater(shownLevel,0);
  }
  if (!waterFrame && known && !details && !$('overview').hidden) waterFrame=requestAnimationFrame(animateWater);
}

function showLevel(level) {
  const known = Number.isFinite(level);
  updateWater(level);
  $('levelControl').hidden=!demo;
  if (demo) {
    $('demoLevel').value=level;
    $('demoValue').textContent=format(level)+'%';
  }
  $('fill').setAttribute('visibility', known && level>0 ? 'visible' : 'hidden');
  $('pointer').setAttribute('visibility',known ? 'visible' : 'hidden');
  $('position').hidden = !known;
  if (!known) return;
  $('fill').setAttribute('stroke-dasharray',level+' 100');
  const point=arc.getPointAtLength(arcLength*level/100);
  $('pointer').setAttribute('cx',point.x);
  $('pointer').setAttribute('cy',point.y);
  $('position').style.left=level+'%';
}
let metric='level';
for(const b of document.querySelectorAll('[data-metric]'))b.onclick=()=>{
  metric=b.dataset.metric;
  document.querySelectorAll('[data-metric]').forEach(el=>{
    el.setAttribute('aria-pressed',el===b);
    el.classList.toggle('selected',el===b);
  });
  chart();
};
function chart(){
  renderEvents();
  renderQuick();
  if(document.querySelector('.chart').hidden)return;
  const el=$('curve'), w=el.clientWidth,h=el.clientHeight,dpr=window.devicePixelRatio||1;
  if(!w||!h)return;
  el.width=w*dpr;el.height=h*dpr;
  const c=el.getContext('2d');c.scale(dpr,dpr);
  const isFlow=metric==='flow';
  const unit=isFlow?' L/mnt':'%';
  const value=p=>!isFlow?p.level:p.flow==null||!factor(state.calibration)?null:p.flow*60/factor(state.calibration);
  $('metricHeading').textContent=isFlow?'Debit air':'Level air';
  el.setAttribute('aria-label',isFlow?'Riwayat debit air dalam liter per menit':'Riwayat persentase air');
  const topValue=isFlow?Math.max(1,...records.filter(p=>p.observed>Date.now()-hours*3600000).map(p=>Math.ceil(value(p)||0))):100;
  const left=isFlow?56:43,right=w-18,bottom=h-30,top=13,now=Date.now(),span=hours*3600000;
  c.font='12px Manrope, sans-serif';c.fillStyle='#616e67';c.textAlign='right';
  for(let i=0;i<5;i++){
    const y=bottom-(bottom-top)*i/4;
    c.fillText(format(i*topValue/4,2)+(isFlow?'':'%'),left-10,y+4);c.strokeStyle='#dce4dc';c.setLineDash([4,5]);
    c.beginPath();c.moveTo(left,y);c.lineTo(right,y);c.stroke();
  }
  const ticks=w<480?3:6;
  for(let i=0;i<=ticks;i++){
    c.textAlign='center';c.fillText(time(now-span+i*span/ticks),left+(right-left)*i/ticks,h-4);
  }
  c.setLineDash([]);chartPoints=[];
  const groups=[];
  let group=[];
  for (const p of records) {
    if(p.observed<now-span)continue;
    const v=value(p);
    if(v==null || (group.length && p.observed-group.at(-1).observed>100000)) group=[];
    if(v==null)continue;
    if(!group.length)groups.push(group);
    const point={...p,caption:format(v,isFlow?3:1)+unit,x:left+(right-left)*(1-(now-p.observed)/span),y:bottom-(bottom-top)*v/topValue};
    group.push(point);chartPoints.push(point);
  }
  $('tip').hidden=true;
  $('empty').hidden=chartPoints.length>0;
  const fill=c.createLinearGradient(0,top,0,bottom);fill.addColorStop(0,'#a1dc6b75');fill.addColorStop(1,'#b3e07808');
  for(const points of groups){
    c.beginPath();points.forEach(p=>c.lineTo(p.x,p.y));
    c.strokeStyle='#619941';c.lineWidth=2.5;c.stroke();
    const last=points.at(-1);
    c.lineTo(last.x,bottom);c.lineTo(points[0].x,bottom);c.closePath();c.fillStyle=fill;c.fill();
    c.beginPath();c.arc(last.x,last.y,4,0,Math.PI*2);c.fillStyle='#397e56';c.fill();
  }
  $('records').replaceChildren();
  if(details){
    for(const p of chartPoints.slice(-limit).reverse()){
      const row=$('records').insertRow();
      row.insertCell().textContent=new Date(p.observed).toLocaleDateString('id-ID',{day:'numeric',month:'short'})+' · '+time(p.observed);
      row.insertCell().textContent=p.caption;
    }
    $('more').hidden=limit>=chartPoints.length;
  }
}
$('curve').onpointermove=e=>{
  if(!chartPoints.length)return;
  const p=chartPoints.reduce((near,p)=>Math.abs(p.x-e.offsetX)<Math.abs(near.x-e.offsetX)?p:near);
  const tip=$('tip');tip.textContent=time(p.observed)+' · '+p.caption;tip.hidden=false;
  tip.style.left=Math.max(74,Math.min(e.currentTarget.clientWidth-74,p.x))+'px';
  tip.style.top=Math.max(25,p.y-32)+'px';
};
$('curve').onpointerleave=()=>$('tip').hidden=true;


const factor = c=>c?(c.end-c.start)/c.liters:null;
const amount = n=>n>0 && n<.001?'<0,001':format(n,3);
let captured=null, saving=false, batch=null;
function canCapture(){
  return state.online && !pending && !state.pumpOn && !state.settling && state.flowHz===0 &&
    (demo || Date.now()-lastReceived<10000);
}
function changed(c){
  return c.boot!==state.boot || c.epoch!==state.epoch || state.pulses<c.pulses;
}
function renderBatch(){
  const live=state.online, k=factor(state.calibration);
  if(batch && batch.end==null && live && changed(batch))batch={invalid:true};
  const active=batch && !batch.invalid && batch.end==null;
  const done=batch?.end!=null;
  const delta=done?batch.end-batch.pulses:active && live?state.pulses-batch.pulses:null;
  const ml=k && delta!=null?1000*delta/k:null;
  $('batchState').textContent=done?'Selesai':!live?'Offline':active?'Mengukur':'Siap';
  $('batchMl').textContent=ml==null?'—':format(ml,1);
  $('batchPulses').textContent=delta==null?'':format(delta,0)+' pulsa';
  $('batchFill').style.width=Math.min(100,(ml||0)/10)+'%';
  $('beginBatch').textContent=active?'Akhiri sesi':'Mulai pengukuran';
  $('beginBatch').disabled=!canCapture()||saving;
  $('useBatch').hidden=!done || !delta;
  $('useBatch').disabled=saving;
  $('batchHelp').textContent=batch?.invalid?'Penghitung direset. Mulai sesi baru.':
    done?'Angka mL adalah estimasi. Gunakan skala wadah untuk kalibrasi.':
    !live?'Tunggu ESP32 terhubung untuk memulai atau melanjutkan pengukuran.':
    active?'Matikan pompa secara terpisah, lalu tunggu aliran berhenti. Sesi ini tidak menghentikan pompa di 1 liter.':
    !canCapture()?'Matikan pompa dan tunggu aliran berhenti sebelum mulai.':
    'Mulai dengan wadah kosong. Pengukuran ini tidak menyalakan pompa atau menghapus total.';
}
$('beginBatch').onclick=()=>{
  if(!canCapture() || saving)return;
  if(batch && !batch.invalid && batch.end==null){
    if(changed(batch)){renderBatch();return;}
    batch.end=state.pulses;
  }else batch={boot:state.boot,epoch:state.epoch,pulses:state.pulses};
  renderBatch();
};
$('useBatch').onclick=()=>{
  if(batch?.end==null || saving)return;
  resetDraft();
  $('startCount').value=batch.pulses;
  $('endCount').value=batch.end;
  $('editCal').click();
  $('volume').focus();
};
function renderFlow(){
  renderBatch();
  const {online,pulses,calibration,flowHz}=state;
  const k=factor(calibration);
  $('flowLabel').textContent=k?'Debit':'Frekuensi';
  $('flowUnit').textContent=k?'L/mnt':'Hz';
  $('flow').textContent=!online?'—':k?format(flowHz*60/k,2):format(flowHz);
  $('liters').textContent=k && online?(pulses<k?amount(pulses/k):format(pulses/k,2)):'—';
  const raw=online?format(pulses,0)+' pulsa':'ESP32 offline';
  $('flowNote').textContent=k?'Estimasi sejak reset · '+raw:online?raw+' · Belum dikalibrasi':'Kalibrasi untuk melihat liter';
  $('counterInfo').textContent=!online?'Menunggu ESP32.':Number.isSafeInteger(state.rawPulses)?
    format(state.rawPulses-pulses,0)+' pulsa di luar waktu pompa menyala dan 2 detik sesudahnya dikecualikan.':
    'Penghitung ini belum memisahkan pulsa saat pompa mati.';
  $('fieldReport').hidden=demo;
  $('reading').textContent=raw;
  $('currentFactor').textContent=(demo?'Simulasi · ':state.provisional?'Sementara · ':'')+(k?amount(k)+' pulsa/L':'Belum dikalibrasi')+
    (online?' · '+format(flowHz)+' Hz':'');
  $('takeStart').disabled=$('takeEnd').disabled=saving||!canCapture();
  if(captured && online && changed(captured)){
    resetDraft();
    $('saveError').textContent='Penghitung berubah. Ambil ulang pulsa awal.';
  }
}
function resetDraft(){
  captured=null;
  $('calForm').reset();
  $('verifyRow').hidden=true;
  $('saveError').textContent=$('factorPreview').textContent='';
}
function measurement(){
  const start=$('startCount').value.trim(), end=$('endCount').value.trim();
  const liters=$('volume').value.trim().replace(',','.');
  const count=v=>/^\d+$/.test(v) && Number.isSafeInteger(Number(v));
  if(!count(start)||!count(end)||Number(end)<=Number(start))return null;
  const value=Number(liters)/Number($('volumeUnit').value);
  if(!/^\d*\.?\d+$/.test(liters)||value<.001||value>1000000)return null;
  const c={start:Number(start),end:Number(end),liters:value};
  return factor(c)>=1 && factor(c)<=1e9?c:null;
}
function previewFactor(clear=true){
  const c=measurement();
  const prev=factor(state.calibration);
  const diff=c && prev?100*(factor(c)/prev-1):0;
  if(clear)$('verifyCal').checked=false;
  $('verifyRow').hidden=Math.abs(diff)<=5;
  $('saveError').textContent='';
  $('factorPreview').textContent=c?format(c.end-c.start,0)+' pulsa · '+amount(factor(c))+' pulsa/L'+
    (prev?' ('+(diff>0?'+':'')+format(diff,1)+'%)':''):'';
}
$('calForm').oninput=e=>{
  if(e.target.id==='verifyCal')return;
  if(e.target.id==='startCount')captured=null;
  previewFactor();
};
$('calibrate').onclick=()=>{$('settings').click();$('ppl').focus()};
$('editCal').onclick=()=>{
  $('saveCal').textContent=demo?'Terapkan di simulasi':'Simpan kalibrasi';
  renderFlow();
  $('calibration').showModal();
};
$('closeCal').onclick=()=>$('calibration').close();
function takeCount(start){
  if(!canCapture())return;
  if(start){
    captured={boot:state.boot,epoch:state.epoch,pulses:state.pulses};
    $('endCount').value='';
  }
  $(start?'startCount':'endCount').value=String(state.pulses);
  previewFactor();
}
$('takeStart').onclick=()=>takeCount(true);
$('takeEnd').onclick=()=>takeCount(false);
$('calForm').onsubmit=async e=>{
  e.preventDefault();
  if(saving)return;
  previewFactor(false);
  if(!$('verifyRow').hidden && !$('verifyCal').checked){
    $('saveError').textContent='Faktor berubah lebih dari 5%. Periksa dan centang konfirmasi dahulu.';
    return;
  }
  const c=measurement();
  if(!c){
    $('saveError').textContent='Gunakan pulsa bulat tanpa titik, pulsa akhir lebih besar dari awal, dan volume minimal 0,001 L.';
    return;
  }
  saving=true;
  $('saveCal').disabled=$('calibrate').disabled=$('demo').disabled=true;
  try{
    const saved=demo?c:await api('calibration',{method:'POST',
      headers:{'Content-Type':'application/json','X-HydroSafe':'calibration'},body:JSON.stringify(c)});
    statusSeq++;
    state.calibration=saved;state.provisional=false;loadReport();chart();
    $('ppl').value=factor(saved);pplEdited=false;
    resetDraft();
    $('calibration').close();
  }catch{
    $('saveError').textContent='Kalibrasi belum tersimpan. Periksa koneksi dan coba lagi.';
  }finally{
    saving=false;
    $('saveCal').disabled=$('calibrate').disabled=$('demo').disabled=false;
    renderFlow();
  }
};

$('wifiChange').onclick=async()=>{
  $('wifiSteps').open=true;
  if(demo||!state.online||!state.wifi||Date.now()-lastReceived>10000){
    $('wifiReply').textContent='Gunakan tombol BOOT sesuai petunjuk di bawah.';
    return;
  }
  if(!window.confirm('Buka hotspot ESP32? Pompa akan berhenti dan ESP32 akan offline. Siapkan HP di dekat LCD.'))return;
  $('wifiChange').disabled=true;
  try{
    $('wifiReply').textContent=await api('pump',{method:'POST',headers:{'X-HydroSafe':'pump','Content-Type':'application/json'},body:JSON.stringify({action:'w'})});
  }catch(e){$('wifiReply').textContent=e.message}
  finally{$('wifiChange').disabled=false}
};
function render(){
  const s=state, live=s.online, level=live?s.levelPercent:null;
  $('wifiMeta').textContent=demo?'Simulasi · Pilih ESP32 asli untuk mengaktifkan hotspot.':
    !live?'ESP32 offline · Gunakan BOOT.':!s.wifi?'Kontrol jarak jauh perlu firmware 1.4.':
    s.wifi.ssid+' · '+s.wifi.rssi+' dBm · IP '+s.wifi.ip;
  const fault=live && s.fault!=='TIDAK ADA';
  $('network').textContent=demo?'Simulasi':live?'ESP32':'ESP32 offline';
  $('demoLevel').style.setProperty('--slider',level+'%');
  $('device').dataset.state=live?'online':'offline';
  $('updated').textContent=demo?'Simulasi · '+clockWib(Date.now())+' WIB':s.observed?(live?'Diperbarui':'Data terakhir')+' · '+clockWib(s.observed)+' WIB':'Menunggu data ESP32';
  $('demo').hidden=true;
  $('retry').hidden=demo;
  $('export').disabled=!records.length;
  document.body.classList.toggle('demo',demo);
  $('percent').textContent=format(level);
  $('condition').textContent=level==null?'Belum terbaca':level>=97?'Penuh':level<10?'Air rendah':s.pumpOn?'Sedang mengisi':'Level normal';
  $('condition').className='badge '+(level==null?'':level<10?'low':'ok');
  showLevel(level);
  $('distance').textContent=format(live?s.distanceCm:null,1);
  renderFlow();
  $('pump').textContent=live?(s.pumpOn?'Menyala':'Mati'):'Offline';
  $('pump').className='badge '+(live&&s.pumpOn?'ok':'');
  $('mode').textContent=live?'Mode '+(s.automatic?'otomatis':'manual')+(s.pumpOn?(s.flowConfirmed?' · Aliran terdeteksi':' · Memeriksa aliran'):''):'Menunggu perangkat';
  $('notice').hidden=!(fault || (live&&level==null));
  $('notice').textContent=fault?'Gangguan perangkat · '+s.fault+'. Periksa perangkat sebelum menghapus gangguan lewat Serial Monitor.':'Menunggu pembacaan jarak yang valid.';
  $('feedback').textContent=message || (!live?'Hubungkan ESP32 untuk mengontrol pompa.':fault?'Pompa terkunci oleh proteksi.':s.automatic?'Pilih Manual untuk menghentikan mode otomatis dan pompa.':!s.timedManual?'Tes perlu firmware baru.':level>=97?'Toren penuh. Tes pompa dinonaktifkan.':'Pompa berhenti otomatis setelah tes 3 detik.');
  $('testLabel').textContent=s.automatic?'Manual':'Tes 3 detik';
  $('testLabel').parentElement.querySelector('path').setAttribute('d',s.automatic?icons.hand:icons.power);
  for(const b of buttons){
    const a=b.dataset.action;
    b.disabled=!live || (a==='0'?pending?.action==='0':Boolean(pending)||fault||level==null||(a==='1'&&(level>=97||s.pumpOn||s.automatic||!s.timedManual))||(a==='a'&&s.automatic));
    if(live && a==='1'&&s.automatic)b.disabled=!!pending;
    if(live && a==='a'&&s.pumpOn)b.disabled=true;
    b.classList.toggle('selected',live&&a==='a'&&s.automatic);
  }
  renderSource();
  renderDevices();
  renderQuick();
  $('flowNote').textContent=level==null?'Isi belum terbaca':'Est. isi toren '+format(level*Number(localStorage.hsCapacity||20)/100,2)+' L';
  $('flowLabel').textContent=factor(s.calibration)?'Debit air':'Frekuensi';

}
async function api(path, options={}){
  const response=await fetch('/api/'+path,{cache:'no-store',signal:AbortSignal.timeout(5500),...options});
  if(response.status===401 && path!=='session' && sessionActive)location.reload();
  const data=await response.json();
  if(!response.ok)throw new Error(data.error||'Gagal terhubung.');
  return data;
}
async function poll(){
  if(demo||!sessionActive)return;
  const seq=++statusSeq;
  try{
    const next=await api('status');
    if(seq!==statusSeq||demo)return;
    const first=next.online&&!state.online;
    state=next;lastReceived=Date.now();
    if(pending?.action && next.observed>pending.after &&
      (pending.action==='a'?next.automatic:pending.action==='1'?next.pumpOn&&!next.automatic:!next.pumpOn&&!next.automatic)){
      message='Status ESP32 sesuai perintah.';
      pending=null;
    }
    if(next.observed&&next.observed>(records.at(-1)?.observed||0)){
      records.push({observed:next.observed,level:next.levelPercent,distance:next.distanceCm,auto:next.automatic,pump:next.pumpOn,flow:next.flowHz,fault:next.fault});
    }
    if(first||details)loadHistory();
    if(!first)chart();
  }catch{
    if(seq!==statusSeq||demo)return;
    state.online=false;
    message='Koneksi terputus. Mencoba kembali…';
  }
  if(pending && Date.now()-pending.start>12000){
    pending=null;message='Konfirmasi belum diterima. Periksa status perangkat.';
  }
  if(state.online && message.startsWith('Koneksi terputus'))message='';
  render();
}
async function loadHistory(){
  if(demo||!sessionActive)return;
  const seq=++historySeq;
  try{
    const points=await api('history');
    if(seq!==historySeq||demo)return;
    records=points;$('export').disabled=!records.length;$('empty').textContent='Belum ada data untuk rentang ini.';chart();
  }catch{
    if(seq===historySeq&&!demo){$('empty').textContent='Riwayat belum tersedia.';chart()}
  }
}
async function send(action){
  if(!state.online || buttons.find(b=>b.dataset.action===action).disabled)return;
  if(demo){
    state.automatic=action==='a';
    state.pumpOn=state.automatic?(state.pumpOn||state.levelPercent<10):action==='1';
    message='Simulasi · '+(state.automatic?'Mode otomatis aktif.':state.pumpOn?'Pengisian dimulai.':'Pompa dimatikan.');
    if(action==='1')demoStop=Date.now()+3000;
    simulate(false);return;
  }
  if(Date.now()-lastReceived>10000){await poll();return}
  const item={action,start:Date.now(),after:state.observed};
  pending=item;message='Menunggu konfirmasi ESP32…';render();
  try{
    const response=await api('pump',{method:'POST',headers:{'X-HydroSafe':'pump','Content-Type':'application/json'},body:JSON.stringify({action})});
    if(pending!==item)return;
    item.id=response.id;
  }catch(e){
    if(pending!==item)return;
    pending=null;message=e.message.includes('Periksa')?e.message:'Perintah belum terkonfirmasi. Periksa status pompa.';
  }
  await poll();
}
let demoStop=0;
function simulate(advance=true){
  if(!demo)return;
  if(!state.automatic&&state.pumpOn&&Date.now()>=demoStop){state.pumpOn=false;message='Simulasi · Tes selesai.'}
  if(state.automatic && state.levelPercent<10)state.pumpOn=true;
  if(state.pumpOn && advance && state.levelPercent<97)state.levelPercent=Math.min(97,state.levelPercent+.2);
  if(state.levelPercent>=97){state.pumpOn=false;message='Simulasi · Toren penuh.'}
  state.flowConfirmed=state.pumpOn;
  state.flowHz=state.pumpOn?Math.round(174+8*Math.sin(Date.now()/3700)+4*Math.sin(Date.now()/806)):0;
  if(advance)state.pulses+=state.flowHz;
  state.distanceCm=21.4-.164*state.levelPercent;
  const last=records.at(-1), row={observed:Date.now(),level:state.levelPercent,distance:state.distanceCm,auto:state.automatic,pump:state.pumpOn,fault:state.fault,flow:state.flowHz};
  if(!last||last.auto!==row.auto||last.pump!==row.pump||row.observed-last.observed>5000||last.level!==row.level)records.push(row);
  records=records.filter(x=>x.observed>=Date.now()-86400000);
  render();chart();
}
$('demoLevel').oninput=event=>{
  if(!demo)return;
  state.levelPercent=event.target.valueAsNumber;
  message='';
  simulate(false);
};
$('demo').onclick=()=>{
  if(resetting||saving||pending||demo&&!sessionActive)return;
  batch=null;pplEdited=false;seenAt=0;
  $('ppl').value='';$('prefNote').textContent='';
  resetDraft();
  demo=!demo;statusSeq++;historySeq++;message='';pending=null;records=[];
  switchReportSource();
  if(demo){
    state={online:true,timedManual:true,levelPercent:64.9,automatic:true,pumpOn:true,fault:'TIDAK ADA',pulses:123652,
      calibration:{start:0,end:4320,liters:1}};
    const now=Date.now();
    records=Array.from({length:2880},(_,i)=>{
      const j=2879-i,phase=(i+15)%124,pump=phase<60;
      const level=j===0?64.9:pump?9+88*phase/60:97-88*(phase-60)/64;
      return {observed:now-j*30000,level,distance:21.4-.164*level,auto:true,pump,flow:pump?Math.round(174+8*Math.sin(j*1.3)+4*Math.sin(j*.6)):0,fault:'TIDAK ADA'};
    });
    simulate(false);
  }else{
    state={online:false};render();chart();poll();loadHistory();
  }
};
let confirmAction=null;
for(const b of buttons)b.onclick=()=>{
  const action=b.dataset.action==='1'&&state.automatic?'0':b.dataset.action;
  if(demo)return send(action);
  confirmAction=action;
  $('confirmText').textContent=action==='1'?'Jalankan pompa selama 3 detik? Pastikan alat siap dan diawasi.':action==='a'?'Aktifkan mode otomatis pada perangkat asli? Jika level di bawah 10%, pompa bisa langsung menyala.':'Matikan pompa dan nonaktifkan mode otomatis?';
  $('confirm').showModal();
};
$('cancel').onclick=()=>$('confirm').close();
$('yes').onclick=()=>{$('confirm').close();if(!demo)send(confirmAction)};
$('connections').onclick=$('device').onclick=()=>$('connection').showModal();
$('close').onclick=()=>$('connection').close();
$('retry').onclick=async()=>{
  $('retry').disabled=true;$('linkState').textContent='Mencari perangkat…';
  await poll();
};
function view(show){
  activate(show?'history':'home');
  if(show)document.querySelector('[data-filter=all]').click();
  if(!show)updateWater(state.online?state.levelPercent:null);
  chart();loadHistory();
}
$('history').onclick=()=>view(true);$('home').onclick=()=>view(false);
$('more').onclick=()=>{limit+=30;chart()};
document.querySelectorAll('[data-hours]').forEach(button=>button.onclick=()=>{
  hours=Number(button.dataset.hours);limit=15;
  document.querySelectorAll('[data-hours]').forEach(b=>{
    b.classList.toggle('selected',b===button);
    b.setAttribute('aria-pressed',String(b===button));
  });
  chart();
});
async function refresh(){
  if(!document.hidden && !demo)await poll();
  setTimeout(refresh,pending?1100:3500);
}
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&sessionActive){poll();loadHistory();loadReport()}});
let sessionActive=false;
function startSession(){
  sessionActive=true;activate('home');
  setInterval(simulate,1000);setInterval(loadHistory,60000);
  render();refresh();loadHistory();loadReport();setInterval(loadReport,5000);
}
