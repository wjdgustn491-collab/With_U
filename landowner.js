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
  async function showDevice(){
    const device=$('land-device').value,mine=++epoch;syncCompany(device);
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
      if(devices.some(d=>d.id===previous))$('land-device').value=previous;fillCompanies();
      $('land-status').textContent=`${workspace.name} · ${workspace.boundary}`;
      await showDevice();
    }catch(e){$('land-status').textContent='불러오기 실패 · '+e.message;}
  }
  // 연결 기업 드롭다운: 기업을 고르면 그 기업과 연결된 내 장치로 이동한다.
  function companies(){const map=new Map();for(const d of devices)if(d.partner?.name){if(!map.has(d.partner.name))map.set(d.partner.name,[]);map.get(d.partner.name).push(d.id);}return map;}
  function fillCompanies(){const map=companies();$('land-company').replaceChildren(...(map.size?[...map.keys()].map(n=>option(n,n)):[option('','연결된 기업 없음')]));$('land-company').disabled=!map.size;}
  function syncCompany(device){const name=devices.find(d=>d.id===device)?.partner?.name;if(name)$('land-company').value=name;else if(companies().size){$('land-company').value='';}}
  $('land-company').onchange=()=>{const ids=companies().get($('land-company').value)||[];if(ids.length&&!ids.includes($('land-device').value)){$('land-device').value=ids[0];showDevice();}};
  $('land-device').onchange=showDevice;$('land-refresh').onclick=load;
  return {load};
})();
