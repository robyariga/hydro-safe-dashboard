export const dayOf = ms => Math.floor((ms + 25200000) / 86400000);
export function first(period,day){
  if(period==='week')return day-(day+3)%7;
  if(period==='month')return day-new Date(day*86400000).getUTCDate()+1;
  return day;
}

const schema=[
 'CREATE TABLE IF NOT EXISTS hs_state (id int primary key, data jsonb not null)',
 'CREATE TABLE IF NOT EXISTS hs_samples (t bigint primary key, data jsonb not null)',
 'CREATE TABLE IF NOT EXISTS hs_days (day int primary key, pulses bigint not null, start_ms bigint not null, end_ms bigint not null, gap int not null)',
 'CREATE TABLE IF NOT EXISTS hs_resets (period text, start_day int, at_ms bigint, baseline jsonb, primary key(period,start_day))',
 "INSERT INTO hs_state(id,data) VALUES(1,'{}') ON CONFLICT DO NOTHING"
];
export async function init(db){
  for(const q of schema) await db.query(q);
}

// One transaction per operation. Serialize changes for this single tank.
export async function operation(db,method,body={},clock=Date.now){
  const query=async(sql,...params)=>(await db.query(sql,params)).rows;
  const [{data:s}]=await query('SELECT data FROM hs_state WHERE id=1 FOR UPDATE');
  const now=clock(), day=dayOf(now), last=s.last;
  const online=!!last && now-last.time<=10000;
  const save=()=>query('UPDATE hs_state SET data=$1 WHERE id=1',JSON.stringify(s));
  const cal=s.calibration??{start:0,end:62636,liters:1};
  const days=async()=> (await query('SELECT * FROM hs_days ORDER BY day DESC LIMIT 400'))
    .map(r=>[r.day,Number(r.pulses),Number(r.start_ms),Number(r.end_ms),r.gap]);
  const resets=async()=> (await query('SELECT * FROM hs_resets WHERE start_day>=$1',day-432))
    .map(r=>({period:r.period,first:r.start_day,at:Number(r.at_ms),base:r.baseline}));
  switch(method){
    case 'sample':{
      const {pulses,pumpOn,levelPercent,distanceCm,flowHz,automatic,fault,timedManual,direct}=body;
      const range=(x,max)=>Number.isFinite(x)&&x>=0&&x<=max;
      if(!Number.isSafeInteger(pulses)||pulses<0||!range(flowHz,1e7)||
         !(distanceCm===null?levelPercent===null:range(distanceCm,400)&&distanceCm>=2)||
         !(levelPercent===null||range(levelPercent,100))||
         ![pumpOn,automatic,timedManual,direct].every(x=>typeof x==='boolean')||
         !['TIDAK ADA','SENSOR JARAK','TIDAK ADA ALIRAN','ALIRAN HILANG'].includes(fault))
        return [400,'Paket sensor tidak valid'];
      if(last&&last.time>=now)return [409,'Waktu sampel tidak valid'];
      const gap=!!last&&(now-last.time>60000||pulses<last.pulses);
      const delta=last&&!gap&&(pumpOn||last.pumpOn)?pulses-last.pulses:0;
      if(gap)s.epoch=(s.epoch||0)+1;
      const item={pulses,pumpOn,levelPercent,distanceCm,flowHz,automatic,fault,timedManual,direct,time:now};
      await query(`INSERT INTO hs_days VALUES($1,$2,$3,$3,$4)
        ON CONFLICT(day) DO UPDATE SET pulses=hs_days.pulses+excluded.pulses,
        end_ms=excluded.end_ms,gap=greatest(hs_days.gap,excluded.gap)`,day,delta,now,+gap);
      // Preserve transitions plus 30-second snapshots and the latest reading.
      if(last && Math.floor(last.time/30000)===Math.floor(now/30000) &&
         pumpOn===last.pumpOn && automatic===last.automatic && fault===last.fault && !gap)
        await query('DELETE FROM hs_samples WHERE t=$1',last.time);
      await query('INSERT INTO hs_samples VALUES($1,$2)',now,JSON.stringify(item));
      if(!last||Math.floor(now/60000)!==Math.floor(last.time/60000))
        await query('DELETE FROM hs_samples WHERE t<$1',now-86400000);
      s.wifi=body.wifiSetup===true ? {ssid:typeof body.ssid==='string'?body.ssid.slice(0,32):'',
        ip:typeof body.ip==='string'?body.ip.slice(0,15):'',rssi:Number.isInteger(body.rssi)?body.rssi:null}:null;
      s.last=item;
      const cmd=s.cmd;
      delete s.cmd;
      const deliver=cmd && cmd.until>now && (cmd.action==='0'||(cmd.action==='w'&&s.wifi)||(!gap&&allowed(item,cmd.action)));
      await save();
      return [200,{action:deliver?cmd.action:null,remaining:deliver?cmd.until-now:0}];
    }
    case 'command':{
      const a=body.action;
      if(a==='w'){
        if(!online||!s.wifi||s.cmd?.until>now)return [409,'Periksa firmware dan koneksi ESP32, lalu coba lagi.'];
        s.cmd={action:'w',until:now+5000};
        await save();
        return [200,'Permintaan dikirim. Tunggu PIN pada LCD ESP32.'];
      }
      if(!['1','a','0'].includes(a))return [400,'Perintah tidak valid'];
      if(!online||!allowed(last,a)||(a!=='0'&&s.cmd?.until>now))
        return [409,'Periksa koneksi, mode, sensor, dan status pompa.'];
      s.cmd={action:a,until:now+5000};
      await save();
      return [200,'Perintah dikirim. Tunggu status ESP32.'];
    }
    case 'status':return [200,{...last,online,wifi:s.wifi??null,observed:last?.time??null,epoch:s.epoch||0,
      calibration:cal,provisional:!s.calibration,flowConfirmed:!!last?.pumpOn&&last.flowHz>=3}];
    case 'history':return [200,(await query('SELECT data FROM hs_samples WHERE t>$1 ORDER BY t',now-86400000))
      .map(({data})=>({observed:data.time,level:data.levelPercent,distance:data.distanceCm,auto:data.automatic,pump:data.pumpOn,fault:data.fault,flow:data.flowHz}))];
    case 'tank':{
      const since=Math.max(Number(body.since)||0,now-86400000);
      const items=(await query('SELECT data FROM hs_samples WHERE t>$1 ORDER BY t',since)).map(r=>r.data);
      return [200,{now,items,wifi:s.wifi??null,epoch:s.epoch||0,provisional:!s.calibration,days:await days(),resets:await resets(),ppl:(cal.end-cal.start)/cal.liters}];
    }
    case 'calibration':{
      const {start,end,liters}=body;
      const k=(end-start)/liters;
      if(!Number.isSafeInteger(start)||start<0||!Number.isSafeInteger(end)||!Number.isFinite(liters)||
        liters<.001||liters>1000000||k<1||k>1e9)return [400,'Kalibrasi tidak valid'];
      s.calibration={start,end,liters};
      await save();
      return [200,s.calibration];
    }
    case 'reset':{
      const {period}=body;
      if(!['week','month'].includes(period))return [400,'Periode tidak valid'];
      const start=first(period,day);
      const snapshot=(await days()).filter(r=>r[0]>=start);
      const previous=(await resets()).find(r=>r.period===period&&r.first===start);
      if(body.first!==start||body.previous!==(previous?.at??0)||!snapshot.length)
        return [409,'Rekap berubah atau belum tersedia. Muat ulang.'];
      // The snapshot is keyed by calendar period. No readings or counters are erased.
      const base=Object.fromEntries(snapshot.map(([d,n])=>[d,n]));
      await query(`INSERT INTO hs_resets VALUES($1,$2,$3,$4)
        ON CONFLICT(period,start_day) DO UPDATE SET at_ms=excluded.at_ms,baseline=excluded.baseline`,
        period,start,now,JSON.stringify(base));
      break;
    }
    case 'report':break;
    default:return [404,'Tidak ditemukan'];
  }
  return [200,{now,days:await days(),resets:await resets(),calibration:cal}];
}

function allowed(r,a){
  if(a==='w')return false;
  if(a==='0')return true;
  if(r.fault!=='TIDAK ADA'||r.levelPercent===null||r.pumpOn)return false;
  return a==='a'||(r.timedManual&&!r.automatic&&r.levelPercent<97);
}
