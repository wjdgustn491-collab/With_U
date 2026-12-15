'use strict';
// 지주 계정 화면: 연결 장치의 수목 조사 추정치, 토양 상태, 연결 기업을 보여준다.
window.LandownerView=(()=>{
  const B=BusinessEngine,E=CarbonEngine,$=id=>document.getElementById(id);
  const fmt=(v,d=2)=>v==null?'—':Number(v).toLocaleString('ko-KR',{maximumFractionDigits:d});
  let workspace=null,devices=[],epoch=0;
  const today=()=>new Date().toISOString().slice(0,10);
  function option(value,label){const o=document.createElement('option');o.value=value;o.textContent=label;return o;}
  function sensors(reading,status){
    $('land-sensor-status').textContent=status;$('land-sensors').replaceChildren();
    for(const [key,name,unit,digits] of [['soil_temperature','토양 온도','°C',1],['soil_moisture','토양 수분','%',1],['soil_ec','EC','µS/cm',0],['soil_ph','pH','',1]]){
      const box=document.createElement('article'),title=document.createElement('span'),value=document.createElement('strong'),detail=document.createElement('small');
      title.textContent=name;value.textContent=reading?.[key]==null?'—':fmt(reading[key],digits)+(unit?' '+unit:'');detail.textContent=reading?.[key]==null?'미수집':'장치 측정값';
      box.append(title,value,detail);$('land-sensors').append(box);
    }
  }
  function renderTree(device){
    let tree=null;
    try{if(workspace&&device)tree=B.summarize(workspace,'2000-01-01',today(),device).tree;}catch{}
    $('land-annual').textContent=fmt(tree?.annual,3);$('land-stock').textContent=fmt(tree?.stock,3);
    $('land-annual-note').textContent=tree?`${tree.dates.join(' ~ ')} 조사 비교 · 추정치`:'현장 관리에서 수목 조사를 등록하세요.';
    $('land-basis').textContent=tree?.basis?`국가고유계수 ${tree.basis.national}개 · 공통 근사값 ${tree.basis.generic}개 수종 그룹`:'조사 자료 없음';
  }
  async function showDevice(){
    const device=$('land-device').value,mine=++epoch,info=devices.find(d=>d.id===device);
    $('land-partner').textContent=info?.partner?.name||(device?'연결된 기업 없음':'—');
    renderTree(device);
    if(!device){sensors(null,'연결된 장치가 없습니다. 운영자가 장치를 연결하면 표시됩니다.');return;}
    sensors(null,'토양 기록 조회 중');
    try{
      const payload=await WithUAuth.request('/api/admin-readings?device='+encodeURIComponent(device));if(mine!==epoch)return;
      const rows=(payload.records||[]).map(E.sensor).filter(r=>r.device_id===device&&r.source==='hardware').sort((a,b)=>Date.parse(b.timestamp)-Date.parse(a.timestamp));
      sensors(rows[0]||null,rows[0]?`최근 측정 ${new Date(rows[0].timestamp).toLocaleString('ko-KR')} · ${device}`:'아직 실제 측정 기록이 없습니다.');
    }catch(e){if(mine===epoch)sensors(null,'조회 실패 · '+e.message);}
  }
  async function load(){
    $('land-status').textContent='불러오는 중';
    try{
      const [w,links]=await Promise.all([WithUAuth.request('/api/company-workspace'),WithUAuth.request('/api/company-devices')]);
      workspace=B.workspace(w.document);devices=(links.devices||[]).map(d=>({id:B.device(d.id),partner:d.partner||null}));
      const previous=$('land-device').value;
      $('land-device').replaceChildren(...(devices.length?devices.map(d=>option(d.id,d.id)):[option('','연결된 장치 없음')]));
      if(devices.some(d=>d.id===previous))$('land-device').value=previous;
      $('land-status').textContent=`${workspace.name} · ${workspace.boundary}`;
      await showDevice();
    }catch(e){$('land-status').textContent='불러오기 실패 · '+e.message;}
  }
  $('land-device').onchange=showDevice;$('land-refresh').onclick=load;
  return {load};
})();
