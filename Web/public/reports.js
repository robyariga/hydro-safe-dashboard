let report=null, revision=0, choice=null, resetting=false;
const names={day:'Hari ini',week:'Minggu ini',month:'Bulan ini'};
const dateWIB=ms=>new Date(ms).toLocaleString('id-ID',{timeZone:'Asia/Jakarta',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
const today=ms=>Math.floor((ms+25200000)/86400000);
const shortDay=d=>new Date(d*86400000).toLocaleDateString('id-ID',{day:'numeric',month:'short',timeZone:'UTC'});
function summary(period){
  const day=today(report.now);
  const first=period==='week'?day-(day+3)%7:period==='month'?day-new Date(day*86400000).getUTCDate()+1:day;
  const mark=report.resets.find(m=>m.first===first&&m.period===period);
  const rows=report.days.filter(r=>r[0]>=first&&r[0]<=day);
  const pulses=rows.reduce((sum,[d,n])=>sum+Math.max(0,n-(mark?.base[d]||0)),0);
  const liters=rows.length?pulses/factor(report.calibration):null;
  const caption=mark?'Sejak reset · '+dateWIB(mark.at):first===day?shortDay(day):shortDay(first)+' – '+shortDay(day);
  return {period,first,previous:mark?.at||0,caption,liters};
}
function renderReport(){
  if(!report)return;
  const stats=Object.keys(names).map(summary);
  renderQuick();
  drawReport();
  if(!pplEdited&&document.activeElement!==$('ppl'))$('ppl').value=factor(report.calibration);
  $('resetOrigin').textContent=demo?'Simulasi · Data ESP32 tetap utuh':'ESP32 · Waktu Indonesia Barat';
  $('volumeNote').textContent=demo?'':
    report.days.length?'Hanya interval pengisian yang tercatat. Minggu dimulai Senin.':'Menunggu data pertama dari ESP32.';
  $('calSummary').textContent=format(factor(report.calibration),2)+' pulsa/L · '+(demo?'Simulasi':'Faktor konversi untuk rekap air masuk.');
  for(const stat of stats.slice(1)){
    const {period,caption,liters}=stat;
    if(!$('reset-'+period)){
      const row=document.createElement('div');
      row.className='row resetRow';
      row.innerHTML='<div><b>'+names[period]+'</b><span></span><strong></strong></div><button class="outline" id="reset-'+period+'">Reset '+(period==='week'?'mingguan':'bulanan')+'</button>';
      $('resetRows').append(row);
    }
    const b=$('reset-'+period);
    b.parentNode.querySelector('span').textContent=caption+(stat.previous?' WIB':'');
    b.parentNode.querySelector('strong').textContent=format(liters,3)+' L';
    b.disabled=saving||resetting||liters==null||liters===0;
    b.onclick=()=>{
      choice={...stat,demo};
      $('resetTitle').textContent='Reset total '+names[period].toLowerCase()+'?';
      $('resetQuestion').textContent=(demo?'Simulasi. ':'')+'Total '+format(liters,3)+' L akan dihitung ulang dari nol saat dikonfirmasi. '+(demo?'':'Perubahan tersimpan di server. ')+'Pompa dan rekap lain tidak berubah.';
      $('resetDialog').showModal();
    };
  }
}
function switchReportSource(){
  revision++;
  $('resetResult').textContent='';
  $('dayInfo').replaceChildren();
  $('resetOrigin').textContent='Memuat sumber…';
  $('src').textContent=demo?'Simulasi':'ESP32';
  $('resetRows').replaceChildren();
  $('volumeNote').textContent='Memuat rekap…';
  $('calSummary').textContent='';
  report=null;csvRows=[];
  $('saveCsv').disabled=true;$('resetMark').hidden=true;$('setTariff').hidden=true;
  $('total').textContent=$('price').textContent=$('cubic').textContent='—';
  for(const id of ['bars','lines','mark','point','coverage','range'])$(id).replaceChildren();
  anchor=null; selected=null;
  if(demo){
    const now=Date.now(),d=today(now);
    report={now,days:Array.from({length:63},(_,i)=>[d-i,i===0?123652:88000+(i*15361)%120000]),resets:[],calibration:{start:0,end:4320,liters:1}};
    renderReport();
  }else loadReport();
}
async function loadReport(){
  if(resetting||document.hidden||(!demo&&!sessionActive))return;
  if(demo){
    report.now=Date.now();
    if(report.days[0][0]!==today(report.now))report.days.unshift([today(report.now),0]);
    report.days[0][1]+=Math.max(0,state.pulses-(report.last??123652));
    report.last=state.pulses;
    report.calibration=state.calibration;
    return renderReport();
  }
  const seq=++revision;
  try{
    const data=await api('report');
    if(seq!==revision||demo)return;
    if($('resetResult').textContent.startsWith('Rekap tidak'))$('resetResult').textContent='';
    report=data;renderReport();
  }catch{
    if(seq!==revision)return;
    $('resetResult').textContent='Rekap tidak tersedia. Periksa koneksi.';
    $('volumeNote').textContent='Rekap gagal diperbarui. Mencoba kembali…';
    for(const b of $('resetRows').querySelectorAll('button'))b.disabled=true;
  }
}
$('cancelReset').onclick=()=>$('resetDialog').close();
$('doReset').onclick=async()=>{
  if(saving||resetting||!choice||choice.demo!==demo)return;
  const {period,first,previous}=choice;
  resetting=true;revision++;
  $('resetDialog').close();
  $('demo').disabled=true;
  $('resetResult').textContent='Menyimpan…';
  renderReport();
  try{
    if(demo){
      report.resets=report.resets.filter(m=>m.period!==period);
      report.days[0][1]+=Math.max(0,state.pulses-(report.last??123652));
      report.last=state.pulses;
      report.resets.push({period,first,at:Date.now(),base:Object.fromEntries(report.days)});
    }else{
      report=await api('reset',{method:'POST',headers:{'X-HydroSafe':'reset','Content-Type':'application/json'},body:JSON.stringify({period,first,previous})});
    }
    $('resetResult').textContent=(demo?'Simulasi · ':'')+'Total '+names[period].toLowerCase()+' dimulai kembali dari 0 L.';
  }catch(e){$('resetResult').textContent='Reset belum terkonfirmasi. Muat ulang dan periksa total.'}
  finally{resetting=false;$('demo').disabled=false;choice=null;renderReport();loadReport()}
};
$('settings').onclick=()=>{
  activate('settings');loadReport();
};
let period='week', anchor=null, selected=null, activePage='home',csvRows=[];
function activate(id){
  activePage=id;
  for(const el of document.querySelectorAll('nav button')){
    el.classList.toggle('active',el.id===id);
    if(el.id===id)el.setAttribute('aria-current','page');else el.removeAttribute('aria-current');
  }
  for(const [el,page] of Object.entries({recent:'home',activity:'history',overview:'home',recaps:'home',batch:'history',details:'history',options:'settings',reportPage:'reports',devicePage:'devices'}))$(el).hidden=id!==page;
  $('demo').hidden=true;
  $('export').hidden=!['home','history'].includes(id);
  document.querySelector('.chart').hidden=!['home','history'].includes(id);
  $('title').textContent={home:'Toren rumah',history:'Riwayat',reports:'Rekap air',devices:'Perangkat',settings:'Pengaturan'}[id];
  details=id==='history';
  window.scrollTo(0,0);
}
function money(v){
  const tariff=localStorage.hsTariff;
  return !tariff||v==null?'—':new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(v*Number(tariff)/1000);
}
function drawReport(){
  if(!report||activePage!=='reports')return;
  const d=today(report.now), a=anchor??d;
  const dt=new Date(a*86400000);
  const start=period==='day'?a:period==='week'?a-(a+3)%7:a-dt.getUTCDate()+1;
  const end=period==='day'?a+1:period==='week'?start+7:Date.UTC(dt.getUTCFullYear(),dt.getUTCMonth()+1,1)/86400000;
  const reset=report.resets.find(x=>x.period===period&&x.first===start);
  const data=new Map(report.days.map(r=>[r[0],r]));
  const rows=Array.from({length:end-start},(_,i)=>{
    const key=start+i,r=data.get(key);
    return {key,pulses:r?Math.max(0,r[1]-(reset?.base[key]||0)):null,v:r?Math.max(0,r[1]-(reset?.base[key]||0))/factor(report.calibration):null,
      gap:!demo&&r&&(r[4]||r[2]>key*86400000-25200000+60000||r[3]<Math.min(report.now,(key+1)*86400000-25200000)-60000)};
  });
  const actual=rows.filter(x=>x.v!=null),sum=actual.length?actual.reduce((s,r)=>s+r.v,0):null;
  $('range').textContent=period==='month'?dt.toLocaleString('id-ID',{month:'long',year:'numeric',timeZone:'UTC'}):
    shortDay(start)+(period==='day'?'':' – '+shortDay(end-1))+' '+new Date((end-1)*86400000).getUTCFullYear();
  $('prev').disabled=!report.days.length||start<=Math.min(...data.keys());
  $('next').disabled=end>d;
  $('prev').onclick=()=>{anchor=start-1;selected=null;drawReport()};
  $('next').onclick=()=>{anchor=end;selected=null;drawReport()};
  document.querySelectorAll('[data-period]').forEach(el=>el.setAttribute('aria-pressed',el.dataset.period===period));
  $('src').textContent=demo?'Simulasi':'ESP32';
  $('total').textContent=format(sum,3)+' L';
  $('cubic').textContent=format(sum==null?null:sum/1000,6)+' m³';
  $('setTariff').hidden=!!localStorage.hsTariff||sum==null;
  $('price').textContent=$('setTariff').hidden?money(sum):'';
  $('resetMark').hidden=!reset;
  $('resetMark').textContent=reset?'Sejak reset '+dateWIB(reset.at)+' WIB':'';
  $('mark').textContent=(demo?'Simulasi · ':state.provisional?'Faktor sementara · ':'ZJ-S401 · ')+format(factor(report.calibration),2)+' pulsa/L · WIB';
  const elapsed=rows.filter(r=>r.key<=d);
  const partial=actual.some(r=>r.gap)||actual.length<elapsed.length;
  $('coverage').textContent=actual.length+' dari '+elapsed.length+' hari tercatat'+(partial?' · Data sebagian':end>d?' · Berjalan':'');
  $('bars').hidden=period==='day';$('dayInfo').hidden=period!=='day';
  $('dayInfo').textContent=sum==null?'Belum ada data':format(rows[0].pulses,0)+' pulsa pengisian';
  $('point').hidden=period==='day';
  $('mark').textContent+=' · '+(localStorage.hsTariff?money(1000)+'/m³':'Tarif belum diisi');
  $('barsTitle').textContent=period==='day'?'Detail pengisian':'Liter per hari';
  const max=Math.max(.0001,...actual.map(r=>r.v));
  const ymd=k=>new Date(k*86400000).toISOString().slice(0,10);
  csvRows=elapsed.map(r=>[ymd(r.key),demo?'Simulasi':'ESP32',r.pulses??'',factor(report.calibration),r.v==null?'':r.v.toFixed(6),localStorage.hsTariff||'',r.v==null||!localStorage.hsTariff?'':(r.v*Number(localStorage.hsTariff)/1000).toFixed(2),r.v==null?'kosong':r.gap?'sebagian':r.key===d?'berjalan':'lengkap']);
  $('saveCsv').disabled=!actual.length;
  const bars=$('bars');
  const prevFocus=document.activeElement?.dataset.day;
  bars.replaceChildren();
  for(const {key,v} of rows){
    const bar=document.createElement('button');
    bar.dataset.day=key;
    bar.disabled=v==null;
    bar.setAttribute('aria-pressed',key===(selected??d));
    bar.title=shortDay(key)+' · '+format(v,3)+' L';
    bar.setAttribute('aria-label',bar.title);
    const label=period==='week'?['Sen','Sel','Rab','Kam','Jum','Sab','Min'][(key+3)%7]:period==='day'?shortDay(key):(key-start)%5===0?key-start+1:'';
    const fill=document.createElement('span');
    fill.style.height=(v==null?3:6+110*v/max)+'px';
    bar.append(fill,String(label||'\u00a0'));
    bar.onclick=()=>{selected=key;drawReport()};
    bars.append(bar);
    if(String(key)===prevFocus)bar.focus({preventScroll:true});
  }
  const chosen=actual.find(x=>x.key===selected)??actual.at(-1);
  $('point').textContent=chosen?shortDay(chosen.key)+' · '+format(chosen.v,3)+' L':'Belum ada data untuk periode ini.';
  $('lines').replaceChildren();
  for(const r of elapsed.reverse()){
    const row=$('lines').insertRow();
    for(const v of [shortDay(r.key),format(r.v,3)+' L',money(r.v)])row.insertCell().textContent=v;
  }
}
function openReport(p){
  period=p;anchor=null;selected=null;
  activate('reports');drawReport();loadReport();
}
$('reports').onclick=()=>openReport('week');
document.querySelectorAll('[data-period]').forEach(b=>b.onclick=()=>openReport(b.dataset.period));
$('devices').onclick=()=>{activate('devices');renderDevices()};
$('check').onclick=()=>$('device').click();
$('bell').onclick=()=>{
  $('alertText').textContent=!state.online?'ESP32 belum terhubung. Buka Perangkat untuk memeriksa koneksi.':
    state.fault!=='TIDAK ADA'?state.fault:state.levelPercent==null?'Menunggu pembacaan sensor.':
    state.levelPercent<10?'Level air di bawah 10%.':state.levelPercent>=97?'Toren sudah penuh.':'';
  seenAt=records.at(-1)?.observed||Date.now();renderEvents();$('alerts').showModal();
};
$('dismiss').onclick=()=>$('alerts').close();
function renderDevices(){
  $('boardState').textContent=demo?'Simulasi di browser':state.online?'Terhubung melalui Render':'Menunggu ESP32';
  $('pulsesInfo').textContent='Total pulsa ZJ · '+format(state.pulses,0);
  const items=[['Ultrasonik','HC-SR04 · GPIO 26/27',format(state.distanceCm,2)+' cm','pulse'],
    ['Sensor aliran','ZJ-S401 · GPIO 33',format(state.flowHz)+' Hz','flow'],
    ['Pompa air','Relay · GPIO 23',state.pumpOn?'Menyala':'Mati','power'],
    ['LCD 1602','I²C · GPIO 21/22','','grid']];
  $('components').innerHTML=items.map(([name,pin,value,icon])=>'<article class="card"><h2><i><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="'+icons[icon]+'"/></svg></i>'+name+'</h2><p>'+pin+'</p><b>'+(!value?'':state.online?value:'—')+'</b></article>').join('');
}
$('capacity').value=localStorage.hsCapacity||20;
$('tariff').value=localStorage.hsTariff||'';
$('setTariff').onclick=$('editPrice').onclick=()=>{$('settings').click();$('tariff').focus()};
function download(rows,name){
  const url=URL.createObjectURL(new Blob([rows.map(r=>r.join(',')).join('\r\n')],{type:'text/csv'}));
  const link=document.createElement('a');
  link.href=url;link.download='HydroSafe-'+(demo?'simulasi-':'')+name+'.csv';link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}
$('saveCsv').onclick=()=>download([['tanggal_wib','sumber','pulsa','pulsa_per_liter','liter','tarif_rp_m3','estimasi_rp','status'],...csvRows],period);
$('export').onclick=()=>download([['Waktu ISO','Level (%)','Jarak (cm)','Frekuensi (Hz)','Debit (L/min)','Pompa','Mode','Gangguan'],...records.map(r=>[new Date(r.observed).toISOString(),r.level?.toFixed(1),r.distance?.toFixed(2),r.flow,r.flow==null||!factor(state.calibration)?'':(r.flow*60/factor(state.calibration)).toFixed(2),r.pump?'ON':'OFF',r.auto?'Auto':'Manual',r.fault])],'sensor');
let filter='all',eventLimit=15,seenAt=0,pplEdited=false;
function renderEvents(){
  const events=[];
  const push=(p,type,msg)=>{events.push([p.observed,type,msg])};
  for(let i=0;i<records.length;i++){
    const p=records[i],prev=records[i-1];
    if(p.fault&&p.fault!=='TIDAK ADA'&&p.fault!==prev?.fault)push(p,'fault',p.fault);
    if(!prev||p.observed-prev.observed>60000)push(p,'system','Sistem terhubung');
    if(!prev)continue;
    if(prev.auto!==p.auto)push(p,'pump',p.auto?'Mode otomatis aktif':'Mode manual aktif');
    if(prev.pump!==p.pump)push(p,'pump',p.pump?'Pompa menyala':'Pompa berhenti');
    if(prev.fault&&prev.fault!=='TIDAK ADA'&&p.fault==='TIDAK ADA')push(p,'fault','Gangguan teratasi');
    if(p.level==null||prev.level==null)continue;
    if(p.level<10&&prev.level>=10)push(p,'level','Level air di bawah 10%');
    if(p.level>=97&&prev.level<97)push(p,'level','Level air mencapai 97%');
    if(p.level>=50&&prev.level<50)push(p,'level','Level air mencapai 50%');
  }
  events.reverse();
  $('bell').classList.toggle('alert',!!events.length&&events[0][0]>seenAt);
  const filtered=events.filter(e=>filter==='all'||filter===e[1]);
  $('moreEvents').hidden=filtered.length<=eventLimit;
  if(details)feed($('events'),filtered.slice(0,eventLimit));
  if(activePage==='home')feed($('recentEvents'),events.slice(0,5));
  feed($('notifications'),events.slice(0,6));
}
function feed(list,events){
  const key=JSON.stringify(events);
  if(list.dataset.events===key)return;
  list.dataset.events=key;
  list.replaceChildren();
  if(!events.length)list.textContent='Belum ada aktivitas.';
  for(const [t,type,msg] of events){
    const row=document.createElement('div');
    row.className='event '+type+'Event';
    const name=type==='system'?'wifi':type==='pump'?'power':type==='level'?'drop':'bell';
    row.innerHTML='<i><svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="2" fill="none"><path d="'+icons[name]+'"/></svg></i><span></span><time></time>';
    row.querySelector('span').textContent=msg;
    row.querySelector('time').textContent=new Date(t).toLocaleTimeString('en-GB',{timeZone:'Asia/Jakarta'})+'\n'+new Date(t).toLocaleDateString('en-GB',{timeZone:'Asia/Jakarta',day:'2-digit',month:'2-digit'});
    list.append(row);
  }
}
for(const b of document.querySelectorAll('[data-filter]'))b.onclick=()=>{
  filter=b.dataset.filter;eventLimit=15;
  document.querySelectorAll('[data-filter]').forEach(el=>el.setAttribute('aria-pressed',el===b));
  renderEvents();
};
$('moreEvents').onclick=()=>{eventLimit+=15;renderEvents()};

const clockWib=ms=>new Date(ms).toLocaleTimeString('en-GB',{timeZone:'Asia/Jakarta'});
function renderQuick(){
  if(!state)return;
  const k=factor(state.calibration);
  $('quickFlow').textContent=state.online&&k?format(state.flowHz*60/k,2)+' L/menit':'—';
  $('flowClock').textContent=state.online?clockWib(demo?Date.now():state.observed)+' WIB':'Belum ada data';
  const tail=records.slice(-35),peak=Math.max(1,...tail.map(p=>p.flow));
  const line=tail.map((p,i)=>(i?'L':'M')+(i*160/Math.max(1,tail.length-1))+' '+(30-28*p.flow/peak)).join(' ');
  $('spark').innerHTML=tail.length?'<path d="'+line+' L160 32 H0 Z" fill="#e3f3e4"/><path d="'+line+'" fill="none" stroke="#397d61" stroke-width="2"/>':'';
  const day=report?summary('day'):null;
  $('quickToday').textContent=day?.liters==null?'—':format(day.liters,3)+' L';
  $('dailyNote').textContent=day?.liters==null?'Belum ada data':localStorage.hsTariff?'Est. '+money(day.liters):'Lihat rekap';
  const vals=Array(7).fill(null);
  if(report){
    const first=summary('week').first;
    for(const [d,n] of report.days)if(d>=first&&d<first+7)vals[d-first]=n;
  }
  const max=Math.max(1,...vals);
  $('miniWeek').replaceChildren(...vals.map(n=>{
    const bar=document.createElement('i');bar.style.height=(3+27*n/max)+'px';
    bar.style.background=n==null?'#e6ece5':'#ed934b';return bar;
  }));
}
$('allEvents').onclick=()=>$('history').click();
$('moreAlerts').onclick=()=>{$('alerts').close();$('history').click()};
$('todayCard').onclick=()=>openReport('day');
let previousMetric='level',previousHours=1;
$('flowCard').onclick=$('tankFlow').onclick=()=>{
  previousMetric=metric;previousHours=hours;
  $('trend').append(document.querySelector('.chart'));
  $('trend').showModal();
  document.querySelector('[data-hours="1"]').click();
  document.querySelector('[data-metric="flow"]').click();
  chart();
};
$('tankFlow').onkeydown=e=>{if(['Enter',' '].includes(e.key)){e.preventDefault();$('tankFlow').click()}};
$('closeTrend').onclick=()=>$('trend').close();
$('trend').onclose=()=>{
  $('chartSlot').after(document.querySelector('.chart'));
  document.querySelector('[data-hours="'+previousHours+'"]').click();
  document.querySelector('[data-metric="'+previousMetric+'"]').click();
};
function renderSource(){
  $('sessionInfo').textContent=previewMode?'Pratinjau offline. Untuk data ESP32, buka dashboard yang sudah dipasang di Render.':
    !sessionActive?'Masukkan token web dari Render untuk mengakses ESP32.':
    demo?'Simulasi aktif. Kontrol tidak dikirim ke pompa.':state.online?'ESP32 terhubung melalui server.':'Sesi aktif. Menunggu pembacaan ESP32.';
  $('logout').hidden=!sessionActive;
  $('connectForm').hidden=sessionActive||previewMode;
  $('linkState').textContent=demo?'Simulasi aktif':state.online?'ESP32 terhubung':'Menunggu ESP32';
  $('guide').textContent=previewMode?'Pratinjau offline memakai data contoh. Untuk ESP32 asli, buka dashboard di Render.':'Beralih sumber hanya mengubah tampilan. Pompa asli tetap mengikuti mode terakhir.';
  $('deviceHint').textContent=previewMode?'Tersedia di versi server':sessionActive?'Data dari server HydroSafe':'Masukkan token di Pengaturan';
  $('exitDemo').disabled=previewMode||resetting||saving;
  $('pickDemo').disabled=!!pending||resetting||saving;
  $('pickDemo').setAttribute('aria-pressed',String(demo));
  $('exitDemo').setAttribute('aria-pressed',String(!demo));
  $('retry').disabled=demo;
}
$('pickDemo').onclick=()=>{
  $('connection').close();
  if(!demo)$('demo').click();
};
$('exitDemo').onclick=()=>{
  $('connection').close();
  if(!sessionActive){$('settings').click();$('access').focus();return}
  if(demo)$('demo').click();
};
$('connectForm').onsubmit=async e=>{
  e.preventDefault();
  const token=$('access').value.trim();
  $('access').value='';
  try{
    await api('session',{method:'POST',headers:{Authorization:'Bearer '+token,'X-HydroSafe':'login'}});
    location.reload();
  }catch{$('authNote').textContent='Token tidak diterima. Periksa token web dan koneksi.'}
};
$('logout').onclick=async()=>{
  try{await api('logout',{method:'POST',headers:{'X-HydroSafe':'logout'}});location.reload()}
  catch{$('authNote').textContent='Gagal keluar. Periksa koneksi.'}
};
$('ppl').oninput=()=>{pplEdited=true};
$('prefs').onsubmit=async e=>{
  e.preventDefault();
  if(saving||resetting||!report)return;
  const value=$('ppl').valueAsNumber;
  const changedFactor=pplEdited&&Math.abs(value-factor(report.calibration))>1e-8;
  if(changedFactor&&!demo&&!window.confirm('Terapkan '+format(value,4)+' pulsa/L pada seluruh rekap ESP32?'))return;
  const settings={capacity:$('capacity').value,tariff:$('tariff').value};
  saving=true;
  $('savePrefs').disabled=$('editCal').disabled=$('device').disabled=$('demo').disabled=true;
  $('prefNote').textContent='Menyimpan…';
  try{
    if(changedFactor){
      const cal={start:0,end:1000000,liters:1000000/value};
      revision++;statusSeq++;
      state.calibration=demo?cal:await api('calibration',{method:'POST',headers:{'Content-Type':'application/json','X-HydroSafe':'calibration'},body:JSON.stringify(cal)});
      report.calibration=state.calibration;
      state.provisional=false;
    }
    localStorage.hsCapacity=settings.capacity;
    localStorage.hsTariff=settings.tariff;
    pplEdited=false;
    $('prefNote').textContent=demo?'Tersimpan. Kalibrasi simulasi berlaku selama sesi ini.':'Pengaturan tersimpan.';
    renderReport();render();chart();
  }catch{$('prefNote').textContent='Belum tersimpan. Periksa koneksi dan penyimpanan browser.'}
  finally{
    saving=false;
    $('savePrefs').disabled=$('editCal').disabled=$('device').disabled=$('demo').disabled=false;
    renderSource();renderReport();
  }
};
new ResizeObserver(chart).observe($('plot'));
function startDemo(){
  activate('home');
  $('demo').click();
  setInterval(simulate,1000);
  setInterval(loadReport,2000);
}
if(previewMode)startDemo();
else api('session').then(s=>s.web?startSession():startDemo()).catch(()=>{
  startDemo();$('authNote').textContent='Server belum terjangkau. Periksa koneksi.';
});
