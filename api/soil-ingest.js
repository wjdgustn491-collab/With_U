'use strict';
const crypto=require('node:crypto');
const A=require('../server/access');
const device='pi5-monitor-01';
const key=crypto.createPublicKey({
  format:'jwk',key:{kty:'OKP',crv:'Ed25519',x:Buffer.from('5f8c5c833e4050c71efc74be02f696752f99e3e71d6546c1b33b75a5b11f6e68','hex').toString('base64url')}
});
const ranges={soil_moisture:[0,100],soil_temperature:[-40,80],soil_ec:[0,20000],soil_ph:[0,14]};
module.exports=async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  const fail=(code,error)=>res.status(code).json({error});
  if(req.method!=='POST')return fail(405,'POST only');
  const {payload,signature}=req.body||{};
  if(typeof payload!=='string'||payload.length>1024||typeof signature!=='string'||signature.length!==88||
     !crypto.verify(null,Buffer.from(payload),key,Buffer.from(signature,'base64')))return fail(401,'signature');
  let r;
  try{r=JSON.parse(payload);}catch{return fail(400,'json');}
  if(r?.device_id!==device||!A.allowed().includes(device))return fail(403,'device');
  if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(r.id)||
     typeof r.timestamp!=='string'||!Number.isFinite(Date.parse(r.timestamp))||Date.parse(r.timestamp)>Date.now()+900000)
    return fail(400,'metadata');
  const animals=r.kind==='animals';
  const table=animals?'wildlife_reports':'environment_readings';
  const when=animals?'received_at':'timestamp';
  const row={id:r.id,device_id:device,[when]:new Date(r.timestamp).toISOString()};
  if(animals){
    const labels='bird cat dog horse sheep cow elephant bear zebra giraffe'.split(' ');
    if(!r.counts||typeof r.counts!=='object'||Array.isArray(r.counts)||!Object.keys(r.counts).length||
      Object.entries(r.counts).some(([k,v])=>!labels.includes(k)||!Number.isSafeInteger(v)||v<0))
      return fail(400,'counts');
    row.counts=r.counts;
  }else{
  row.source='hardware';
  for(const [k,[lo,hi]] of Object.entries(ranges)){
    if(!Number.isFinite(r[k])||r[k]<lo||r[k]>hi)return fail(400,k);
    row[k]=r[k];
  }
  }
  if(!/^https:\/\/bznnysiowulkxzhkcird\.supabase\.co\/?$/.test(process.env.SUPABASE_URL||''))return fail(503,'project');
  try{
    try{await A.db(table,'POST',row);}
    catch(e){if(e.status!==409)throw e;}
    const [saved]=await A.db(table,'GET',undefined,{
      id:'eq.'+row.id,device_id:'eq.'+device,select:Object.keys(row).join(','),limit:'1'
    });
    if(!saved||Object.keys(row).some(k=>k===when?Date.parse(saved[k])!==Date.parse(row[k]):
      k==='counts'?!require('node:util').isDeepStrictEqual(saved.counts,row.counts):saved[k]!==row[k]))
      return fail(409,'readback');
    return res.status(200).json({id:row.id,verified:true});
  }catch(e){return fail(502,'database');}
};
