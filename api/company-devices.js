 'use strict';
const A=require('../server/access'),B=require('../business-engine');
// 한 장치는 지주 1곳(link_role=landowner)과 기업 1곳(link_role=company)에 각각 연결될 수 있다.
module.exports=async(req,res)=>{res.setHeader('Cache-Control','no-store');try{
 if(!['GET','PUT','DELETE'].includes(req.method))throw A.fail(405,'지원하지 않는 요청입니다.');A.originCheck(req);const user=await A.session(req);
 if(req.method==='GET'){
  if(user.role!=='admin'){
   const own=await A.devices(user);if(!own.length)return res.status(200).json({devices:[]});
   const partnerRole=user.role==='landowner'?'company':'landowner';
   const links=await A.db('company_devices','GET',undefined,{device_id:'in.('+own.join(',')+')',select:'device_id,company_id,link_role'});
   const partners=links.filter(l=>(l.link_role||'company')===partnerRole);
   const names=partners.length?await A.db('company_workspaces','GET',undefined,{id:'in.('+[...new Set(partners.map(l=>l.company_id))].join(',')+')',select:'id,name'}):[];
   return res.status(200).json({devices:own.map(id=>{const p=partners.find(l=>l.device_id===id);return {id,partner:p?{role:partnerRole,name:names.find(n=>n.id===p.company_id)?.name||''}:null};})});
  }
  const [accounts,companies,links]=await Promise.all([A.db('withu_accounts','GET',undefined,{role:'in.(company,landowner)',select:'company_id,username,role'}),A.db('company_workspaces','GET',undefined,{select:'id,name,document,updated_at'}),A.db('company_devices','GET',undefined,{select:'device_id,company_id,link_role'})]);
  const linkOf=(id,role)=>links.find(l=>l.device_id===id&&(l.link_role||'company')===role)?.company_id||null;
  return res.status(200).json({companies:accounts.map(a=>{const c=companies.find(v=>v.id===a.company_id);return {id:a.company_id,username:a.username,role:a.role||'company',name:c?.name||'',boundary:c?.document.boundary||''};}),devices:A.allowed().map(id=>({id,company_id:linkOf(id,'company'),landowner_id:linkOf(id,'landowner')}))});
 }
 if(user.role!=='admin')throw A.fail(403,'장치 연결은 운영자만 변경할 수 있습니다.');let company,device;try{company=B.id(req.body?.company);device=B.device(req.body?.device);}catch(e){throw A.fail(400,e.message);}
 if(!A.allowed().includes(device))throw A.fail(400,'등록되지 않은 장치입니다.');
 const accounts=await A.db('withu_accounts','GET',undefined,{company_id:'eq.'+company,role:'in.(company,landowner)',select:'id,role',limit:'1'});if(!accounts.length)throw A.fail(400,'회원가입된 지주 또는 기업을 선택하세요.');
 const role=accounts[0].role==='landowner'?'landowner':'company';
 if(req.method==='DELETE')await A.db('company_devices','DELETE',undefined,{device_id:'eq.'+device,company_id:'eq.'+company});
 else {const existing=await A.db('company_devices','GET',undefined,{device_id:'eq.'+device,select:'company_id,link_role'});const same=existing.find(l=>(l.link_role||'company')===role);if(same&&same.company_id!==company)throw A.fail(409,role==='landowner'?'이 장치는 다른 지주에 연결되어 있습니다. 기존 연결을 해제한 뒤 등록하세요.':'이 장치는 다른 기업에 연결되어 있습니다. 기존 연결을 해제한 뒤 등록하세요.');if(!same)try{await A.db('company_devices','POST',{device_id:device,company_id:company,link_role:role});}catch(e){if(e.status===409)throw A.fail(409,'장치 연결 상태가 변경되었습니다. 다시 조회하세요.');throw e;}}
 return res.status(200).json({ok:true});
 }catch(e){return A.finishError(res,e);}};
