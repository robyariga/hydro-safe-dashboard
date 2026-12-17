import {createServer} from 'node:http';
import {timingSafeEqual,createHmac} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {init,operation} from './store.js';
import pg from 'pg';

function equal(a,b){
  const x=Buffer.from(a||''),y=Buffer.from(b||'');
  return x.length===y.length&&timingSafeEqual(x,y);
}
const types={'manifest.webmanifest':'application/manifest+json','icon180.png':'image/png','icon192.png':'image/png','icon512.png':'image/png','index.html':'text/html; charset=utf-8','style.css':'text/css','app.js':'text/javascript','reports.js':'text/javascript','toren.webp':'image/webp','manrope.woff2':'font/woff2','LICENSE':'text/plain'};
export function server(run,keys,local=false){
  const {WEB_TOKEN,DEVICE_TOKEN,APP_TOKEN}=keys;
  if(new Set([WEB_TOKEN,DEVICE_TOKEN,APP_TOKEN]).size!==3||
     ![WEB_TOKEN,DEVICE_TOKEN,APP_TOKEN].every(x=>typeof x==='string'&&/^[A-Za-z0-9_-]{32,128}$/.test(x)))
    throw Error('Isi WEB_TOKEN, DEVICE_TOKEN, dan APP_TOKEN berbeda (32–128 karakter).');
  const sign=exp=>createHmac('sha256',WEB_TOKEN).update('session:'+exp).digest('hex');
  const cookie=(v,seconds)=>'hs='+v+'; HttpOnly; SameSite=Strict; Path=/; Max-Age='+seconds+(local?'':'; Secure');
  return createServer(async(req,res)=>{
    const h=req.headers;
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
    res.setHeader('X-Content-Type-Options','nosniff');
    function reply(code,data){
      res.writeHead(code,{'Content-Type':'application/json'});
      res.end(JSON.stringify(data));
    }
    try{
      const url=new URL(req.url,'http://localhost');
      const path=url.pathname, post=req.method==='POST';
      if(!post&&req.method!=='GET')return reply(405,'Metode ditolak');
      if(!post&&path==='/healthz')return reply(200,{ok:true});
      const file=path==='/'?'index.html':path.slice(1);
      if(!post&&Object.hasOwn(types,file)){
        const data=await readFile(new URL('./public/'+file,import.meta.url));
        res.writeHead(200,{'Content-Type':types[file]});
        return res.end(data);
      }
      if(!path.startsWith('/api/'))return reply(404,'Tidak ditemukan');
      const raw=h.authorization||'';
      const app=equal(raw,'Bearer '+APP_TOKEN);
      const device=equal(raw,'Bearer '+DEVICE_TOKEN);
      const [exp,sig]=(h.cookie?.match(/(?:^|;\s*)hs=([^;]+)/)?.[1]||'').split('.');
      const web=Number(exp)>Date.now()&&equal(sig,sign(exp));
      const browser=!h.origin||h.origin===(local?'http://':'https://')+h.host;
      if(!browser||h['sec-fetch-site']==='cross-site')return reply(403,'Akses ditolak');
      if(!post&&path==='/api/session')return reply(200,{web});
      if(post&&path==='/api/session'&&h['x-hydrosafe']==='login'){
        if(!equal(raw,'Bearer '+WEB_TOKEN))return reply(401,'Token salah');
        const expiry=String(Date.now()+43200000);
        res.setHeader('Set-Cookie',cookie(expiry+'.'+sign(expiry),43200));
        return reply(200,{ok:true});
      }
      if(post&&path==='/api/logout'&&h['x-hydrosafe']==='logout'){
        res.setHeader('Set-Cookie',cookie('',0));
        return reply(200,{ok:true});
      }
      const native=path==='/api/tank';
      if(native?!(app||device):!web)return reply(401,'Masuk dahulu');
      let body={since:url.searchParams.get('since')};
      if(post){
        let buf='';
        for await(const chunk of req){
          buf+=chunk;
          if(buf.length>4096)return reply(413,'Paket terlalu besar');
        }
        try{body=JSON.parse(buf)}catch{return reply(400,'JSON tidak valid')}
        if(!body||typeof body!=='object'||Array.isArray(body))return reply(400,'Data tidak valid');
      }
      let op=path.slice(5);
      if(native){
        if(h['x-hydrosafe']!=='mini')return reply(403,'Akses ditolak');
        if(app&&post&&['reset','calibration'].includes(body.op)&&body.action===undefined)op=body.op;
        else if(device&&post&&body.action===undefined&&body.op===undefined)op='sample';
        else if(app&&(!post||typeof body.action==='string'))op=post?'command':'tank';
        else return reply(403,'Peran tidak sesuai');
      }else if(post){
        if(!['reset','calibration','pump'].includes(op)||h['x-hydrosafe']!==op)return reply(403,'Akses ditolak');
        if(op==='pump')op='command';
      }else if(!['status','history','report'].includes(op))return reply(404,'Tidak ditemukan');
      const [code,data]=await run(op,body);
      reply(code,!native&&code>=400?{error:data}:data);
    }catch(e){
      console.error('Request failed',e.code||e.name);
      reply(500,'Layanan data tidak tersedia');
    }
  });
}

if(resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  if(!process.env.DATABASE_URL)throw Error('DATABASE_URL belum diisi');
  const pool=new pg.Pool({connectionString:process.env.DATABASE_URL,max:5,connectionTimeoutMillis:8000});
  pool.on('error',e=>console.error('PostgreSQL',e.code));
  await init(pool);
  const api=server(async(op,body)=>{
    const db=await pool.connect();
    try{
      await db.query('BEGIN');
      const result=await operation(db,op,body);
      await db.query('COMMIT');
      return result;
    }catch(e){await db.query('ROLLBACK');throw e}
    finally{db.release()}
  },process.env,process.env.LOCAL_HTTP==='1'&&!process.env.RENDER);
  api.listen(Number(process.env.PORT||10000),process.env.LOCAL_HTTP==='1'&&!process.env.RENDER?'127.0.0.1':'0.0.0.0');
}
