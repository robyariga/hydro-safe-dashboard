import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {init,operation,dayOf,first} from '../store.js';
import {server} from '../server.js';

test('Batas kalender WIB',()=>{
  const sunday=dayOf(Date.parse('2026-02-01T16:59:59Z'));
  const monday=dayOf(Date.parse('2026-02-01T17:00:00Z'));
  assert.equal(first('week',sunday),sunday-6);
  assert.equal(first('week',monday),monday);
  assert.equal(first('month',monday),sunday);
});

test('Rekap PostgreSQL, reset independen, sensor terputus, dan kontrol',async t=>{
  const db=new PGlite();t.after(()=>db.close());await init(db);
  let now=Date.UTC(2026,11,17,5), day=dayOf(now);
  const run=(op,b)=>db.transaction(tx=>operation(tx,op,b,()=>now));
  const sample=(pulses,pumpOn=true)=>run('sample',{levelPercent:35,distanceCm:15,pumpOn,automatic:false,pulses,flowHz:120,fault:'TIDAK ADA',timedManual:true,direct:true});
  const reset=period=>run('reset',{period,first:first(period,day),previous:0});
  assert.equal((await run('command',{action:'1'}))[0],409);
  assert.equal((await sample(0))[0],200);
  now+=2000;await sample(62636);
  const [,a]=await reset('week');
  assert.equal(a.days[0][1],62636);
  assert.equal(a.resets[0].base[day],62636);
  assert.equal((await reset('week'))[0],409);
  now+=2000;await sample(62636*2);
  const [,b]=await reset('month');
  assert.equal(b.resets.find(x=>x.period==='month').base[day],62636*2);
  now+=2000;await sample(62636*3,false);
  const [,r]=await run('report');
  assert.equal(r.days[0][1],62636*3);
  for(const m of r.resets)assert.equal((r.days[0][1]-m.base[day])/62636,m.period==='week'?2:1);
  assert.equal((await run('tank'))[1].resets.length,2);
  assert.equal((await run('command',{action:'1'}))[0],200);
  now+=6000;assert.equal((await sample(62636*3,false))[1].action,null);
  now+=65000;await sample(9999999);
  now+=2000;await sample(1);
  assert.equal((await run('report'))[1].days[0][1],62636*3);
  assert.equal((await run('report'))[1].days[0][4],1);
  assert.equal((await run('calibration',{start:0,end:1,liters:0}))[0],400);
});
test('Hak akses API terpisah',async t=>{
  const keys={WEB_TOKEN:'a'.repeat(32),APP_TOKEN:'b'.repeat(32),DEVICE_TOKEN:'c'.repeat(32)};
  const api=server(async op=>[200,op],keys,true);
  await new Promise(r=>api.listen(0,'127.0.0.1',r));
  t.after(()=>api.close());
  const base='http://127.0.0.1:'+api.address().port+'/api/';
  const call=(token,b)=>fetch(base+'tank',{method:b?'POST':'GET',headers:{Authorization:'Bearer '+token,'X-HydroSafe':'mini'},body:JSON.stringify(b)});
  assert.equal((await fetch(base+'report')).status,401);
  for(const op of ['reset','calibration']){
    assert.equal(await (await call(keys.APP_TOKEN,{op})).json(),op);
    assert.equal((await call(keys.DEVICE_TOKEN,{op})).status,403);
    assert.equal((await call('wrong',{op})).status,401);
  }
  assert.equal((await call(keys.APP_TOKEN,{})).status,403);
  assert.equal((await call(keys.DEVICE_TOKEN,{action:'a'})).status,403);
  assert.equal(await (await call(keys.DEVICE_TOKEN,{})).json(),'sample');
  assert.equal(await (await call(keys.APP_TOKEN)).json(),'tank');
});

test('Hotspot hanya pada firmware baru, perintah sekali dan kedaluwarsa',async t=>{
 const db=new PGlite();t.after(()=>db.close());await init(db);
 let now=Date.UTC(2026,11,17,5);
 const run=(op,b)=>db.transaction(tx=>operation(tx,op,b,()=>now));
 const cmd=()=>run('command',{action:'w'});
 const sample=(wifiSetup)=>run('sample',{wifiSetup,ssid:'Toren',ip:'192.168.1.5',rssi:-51,
   levelPercent:25,distanceCm:17,pumpOn:false,automatic:false,pulses:0,flowHz:0,fault:'TIDAK ADA',timedManual:true,direct:true});
 await sample(false);assert.equal((await cmd())[0],409);
 now+=2000;await sample(true);
 assert.equal((await run('tank'))[1].wifi.ssid,'Toren');
 assert.equal((await cmd())[0],200);
 now+=2000;assert.equal((await sample(true))[1].action,'w');
 now+=2000;assert.equal((await sample(true))[1].action,null);
 await cmd(); now+=6000;assert.equal((await sample(true))[1].action,null);
 await cmd(); now+=1000;assert.equal((await sample(false))[1].action,null);
});
