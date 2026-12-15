const assert=require('node:assert/strict');
const handler=require('./admin-location.js');const A=require('../server/access');A.session=async(req)=>{const a=req.headers.authorization;if(a==='Bearer test-admin')return {role:'admin'};if(a==='Bearer land-linked')return {role:'landowner',company_id:'L1'};if(a==='Bearer corp-unlinked')return {role:'company',company_id:'C9'};throw A.fail(401,'Login required');};const realDevices=A.devices;A.devices=async u=>u.role==='admin'?realDevices(u):u.company_id==='L1'?['pi5-monitor-01']:[];A.originCheck=()=>{};
function response(){return {code:0,body:null,setHeader(){},status(code){this.code=code;return this;},json(body){this.body=body;return this;}};}
async function run(){
  const old={...process.env};
  try{
    delete process.env.SUPABASE_URL;
    assert.equal((await handler({method:'GET',query:{device:'pi5-monitor-01'},headers:{}},response())).code,503);
    Object.assign(process.env,{SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'test-service',WITHU_ADMIN_TOKEN:'test-admin'});
    assert.equal((await handler({method:'GET',query:{device:'pi5-monitor-01'},headers:{authorization:'Bearer wrong'}},response())).code,401);
    assert.equal((await handler({method:'PUT',query:{device:'pi5-monitor-01'},headers:{authorization:'Bearer test-admin'},body:{latitude:91,longitude:127}},response())).code,400);
    assert.equal((await handler({method:'GET',query:{device:'pi5-monitor-01'},headers:{authorization:'Bearer corp-unlinked'}},response())).code,403);
    {const r=await handler({method:'GET',query:{list:'1'},headers:{authorization:'Bearer corp-unlinked'}},response());assert.equal(r.code,200);assert.deepEqual(r.body.devices,[]);}
    assert.equal((await handler({method:'PUT',query:{device:'pi5-monitor-01'},headers:{authorization:'Bearer land-linked'},body:{latitude:91,longitude:127}},response())).code,400);
    const prior=global.fetch;
    global.fetch=async(url,options)=>{assert.match(String(url),/device_locations/);assert.equal(options.method,'POST');assert.equal(JSON.parse(options.body).source,'admin');return {ok:true,json:async()=>[{device_id:'pi5-monitor-01',latitude:37,longitude:127,source:'admin'}]};};
    try{const result=await handler({method:'PUT',query:{device:'pi5-monitor-01'},headers:{authorization:'Bearer test-admin'},body:{latitude:37,longitude:127}},response());assert.equal(result.code,200);assert.equal(result.body.location.latitude,37);}
    finally{global.fetch=prior;}
    global.fetch=async(url,options)=>{assert.equal(options.method,'GET');assert.equal(new URL(url).searchParams.get('device_id'),'in.(pi5-monitor-01)');return {ok:true,json:async()=>[{device_id:'pi5-monitor-01',latitude:37,longitude:127,source:'admin'}]};};
    try{
      const result=await handler({method:'GET',query:{list:'1'},headers:{authorization:'Bearer test-admin'}},response());
      assert.equal(result.code,200);assert.deepEqual(result.body.devices.map(d=>d.id),['pi5-monitor-01']);assert.equal(result.body.devices[0].location.longitude,127);
    }finally{global.fetch=prior;}
    global.fetch=async()=>({ok:false,status:404,json:async()=>({code:'PGRST205'})});
    try{const result=await handler({method:'GET',query:{device:'pi5-monitor-01'},headers:{authorization:'Bearer test-admin'}},response());assert.equal(result.code,503);assert.match(result.body.error,/device_locations/);}
    finally{global.fetch=prior;}
  }finally{process.env=old;}
  console.log('PASS: location API setup, auth, coordinate validation and server upsert');
}
run().catch(error=>{console.error(error);process.exitCode=1;});
