const test=require('node:test'),assert=require('node:assert/strict');
const A=require('../server/access'),devices=require('./company-devices'),workspace=require('./company-workspace');
const owner='11111111-1111-4111-8111-111111111111',biz='22222222-2222-4222-8222-222222222222';
test('multiple sites, member permissions, paired links, private owner response and survey saves',async t=>{
 let user={role:'admin'},links=[],row={updated_at:'r1',document:{id:owner,version:1,name:'owner',boundary:'A\nB',surveys:[],reports:[],credits:[],emissions:[]}};
 t.mock.method(A,'session',async()=>user);
 t.mock.method(A,'originCheck',()=>{});
 t.mock.method(A,'devices',async u=>links.filter(l=>l.company_id===u.company_id).map(l=>l.device_id));
 t.mock.method(A,'allowed',()=>['one','two']);
 t.mock.method(A,'db',async(table,method,data,q)=>{
  if(table==='withu_accounts')return [{role:q.company_id==='eq.'+owner?'landowner':'company'}];
  if(table==='company_devices'){
   if(method==='POST')links.push(...[data].flat());
   return links.filter(l=>!q?.company_id||q.company_id==='eq.'+l.company_id);
  }
  assert.equal(table,'company_workspaces');assert.equal(q.id,'eq.'+owner);
  if(method==='PATCH'){assert.equal(q.updated_at,'eq.'+row.updated_at);row=data;}
  return [row];
 });
 async function call(handler,method,body,query={}){
  const res={setHeader(){},status(n){this.code=n;return this;},json(payload){this.body=payload;}};
  await handler({method,body,query},res);return res;
 }
 const body={device:'one',company:owner,partner:biz};
 assert.equal((await call(devices,'PUT',body)).code,400);
 assert.equal((await call(devices,'PUT',{...body,site:'C'})).code,400);
 assert.equal((await call(devices,'PUT',{...body,site:'B'})).code,200);
 assert.equal(links.length,2);
 user={role:'landowner',company_id:owner};
 assert.equal((await call(devices,'PUT',{...body,site:'A'})).code,403);
 const save=await call(workspace,'PUT',{baseRevision:row.updated_at,document:{...row.document,deviceSites:{one:'A'}}});
 assert.equal(save.code,200);
 assert.deepEqual((await call(devices,'GET')).body,{devices:[{id:'one',site:'B'}]});
});
