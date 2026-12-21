 'use strict';
const A=require('../server/access'),B=require('../business-engine');
// 한 장치는 지주 1곳(link_role=landowner)과 기업 1곳(link_role=company)에 각각 연결될 수 있다.
const sites=doc=>(doc?.boundary||'').split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
function locationOf(doc,id){
 const list=sites(doc),value=doc?.deviceSites?.[id];
 return list.includes(value)?value:list.length===1?list[0]:'';
}
module.exports=async(req,res)=>{res.setHeader('Cache-Control','no-store');try{
 if(!['GET','PUT','DELETE'].includes(req.method))throw A.fail(405,'지원하지 않는 요청입니다.');A.originCheck(req);const user=await A.session(req);
 if(req.method==='GET'){
  if(user.role!=='admin'){
   const own=await A.devices(user);if(!own.length)return res.status(200).json({devices:[]});
   if(user.role==='landowner'){
    const [row]=await A.db('company_workspaces','GET',undefined,{id:'eq.'+user.company_id,select:'document',limit:'1'});
    return res.status(200).json({devices:own.map(id=>({id,site:locationOf(row?.document,id)}))});
   }
   const partnerRole='landowner';
   const links=await A.db('company_devices','GET',undefined,{device_id:'in.('+own.join(',')+')',select:'device_id,company_id,link_role'});
   const partners=links.filter(l=>(l.link_role||'company')===partnerRole);
   const names=partners.length?await A.db('company_workspaces','GET',undefined,{id:'in.('+[...new Set(partners.map(l=>l.company_id))].join(',')+')',select:'id,name'}):[];
   return res.status(200).json({devices:own.map(id=>{const p=partners.find(l=>l.device_id===id);return {id,partner:p?{role:partnerRole,name:names.find(n=>n.id===p.company_id)?.name||''}:null};})});
  }
  const [accounts,companies,links]=await Promise.all([A.db('withu_accounts','GET',undefined,{role:'in.(company,landowner)',select:'company_id,username,role'}),A.db('company_workspaces','GET',undefined,{select:'id,name,document,updated_at'}),A.db('company_devices','GET',undefined,{select:'device_id,company_id,link_role'})]);
  const linkOf=(id,role)=>links.find(l=>l.device_id===id&&(l.link_role||'company')===role)?.company_id||null;
  return res.status(200).json({companies:accounts.map(a=>{const c=companies.find(v=>v.id===a.company_id);return {id:a.company_id,username:a.username,role:a.role||'company',name:c?.name||'',sites:sites(c?.document)};}),devices:A.allowed().map(id=>{
    const out={id};
    for(const role of ['company','landowner']){
     const owner=linkOf(id,role);
     out[role+'_id']=owner;
     out[role+'_site']=owner?locationOf(companies.find(c=>c.id===owner)?.document,id):'';
    }
    return out;
   })});
 }
 if(user.role!=='admin')throw A.fail(403,'장치 연결은 운영자만 변경할 수 있습니다.');let company,device;try{company=B.id(req.body?.company);device=B.device(req.body?.device);}catch(e){throw A.fail(400,e.message);}
 if(!A.allowed().includes(device))throw A.fail(400,'등록되지 않은 장치입니다.');
 const accounts=await A.db('withu_accounts','GET',undefined,{company_id:'eq.'+company,role:'in.(company,landowner)',select:'id,role',limit:'1'});if(!accounts.length)throw A.fail(400,'회원가입된 지주 또는 기업을 선택하세요.');
 const role=accounts[0].role==='landowner'?'landowner':'company';
 if(req.method==='DELETE')await A.db('company_devices','DELETE',undefined,{device_id:'eq.'+device,company_id:'eq.'+company});
 else {
  const [row]=await A.db('company_workspaces','GET',undefined,{id:'eq.'+company,select:'document,updated_at',limit:'1'});
  const list=sites(row?.document),site=req.body.site??(list.length===1?list[0]:null);
  if(!list.includes(site))throw A.fail(400,'회원이 등록한 위치를 선택하세요.');
  const targets=[{company_id:company,link_role:role,device_id:device}];
  if(req.body.partner){
   if(role!=='landowner'||typeof req.body.partner!=='string')throw A.fail(400,'연결 기업을 확인하세요.');
   let partner;try{partner=B.id(req.body.partner);}catch{throw A.fail(400,'연결 기업을 확인하세요.');}
   const [account]=await A.db('withu_accounts','GET',undefined,{company_id:'eq.'+partner,role:'eq.company',select:'role',limit:'1'});
   if(account?.role!=='company')throw A.fail(400,'등록된 기업을 선택하세요.');
   targets.push({company_id:partner,link_role:'company',device_id:device});
  }
  const existing=await A.db('company_devices','GET',undefined,{device_id:'eq.'+device,select:'company_id,link_role'});
  const pending=targets.filter(t=>{
   const same=existing.find(l=>(l.link_role||'company')===t.link_role);
   if(same&&same.company_id!==t.company_id)throw A.fail(409,'기존 '+(t.link_role==='company'?'기업':'지주')+' 연결을 먼저 해제하세요.');
   return !same;
  });
  // Store metadata before granting access. Only active links expose a site.
  if(list.length>1&&locationOf(row.document,device)!==site){
   const document={...row.document,deviceSites:{...row.document.deviceSites,[device]:site}};
   const saved=await A.db('company_workspaces','PATCH',{document,updated_at:new Date().toISOString()},
    {id:'eq.'+company,updated_at:'eq.'+row.updated_at,select:'id'});
   if(!saved.length)throw A.fail(409,'회원 자료가 변경되었습니다. 새로고침하세요.');
  }
  if(pending.length)try{
   await A.db('company_devices','POST',pending.length===1?pending[0]:pending);
  }catch(e){if(e.status===409)throw A.fail(409,'장치 연결 상태가 변경되었습니다. 다시 조회하세요.');throw e;}
 }
 return res.status(200).json({ok:true});
 }catch(e){return A.finishError(res,e);}};
