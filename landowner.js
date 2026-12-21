'use strict';
window.LandownerView=(()=>{
 const $=id=>document.getElementById(id), picker=$('land-device');
 const names={bird:'새',cat:'고양이',dog:'개',horse:'말',sheep:'양',cow:'소',elephant:'코끼리',bear:'곰',zebra:'얼룩말',giraffe:'기린'};
 const stamp=v=>new Date(v).toLocaleString('ko-KR');
 let generation=0,devices=[],map=null;
 function card(parent,name,value,detail){
  const box=document.createElement('article');
  for(const [tag,text] of [['span',name],['strong',value],['small',detail]]){
   const el=document.createElement(tag);el.textContent=text;box.append(el);
  }
  $(parent).append(box);
 }
 function clear(){
  map?.remove();map=null;$('land-map').hidden=true;
  $('land-site').textContent='—';
  for(const id of ['land-sensors','land-wild','land-map-status','land-sensor-status','land-wild-status'])$(id).replaceChildren();
 }
 function position(loc,mine){
  const status=$('land-map-status');
  if(!loc||!Number.isFinite(loc.latitude)||!Number.isFinite(loc.longitude)){
   status.textContent='등록된 장치 좌표가 없습니다.';return;
  }
  const point=[loc.latitude,loc.longitude],label=point.map(n=>n.toFixed(6)).join(', ');
  status.textContent=label;
  if(!window.L){status.textContent+=' · 지도 라이브러리를 불러오지 못했습니다.';return;}
  $('land-map').hidden=false;
  map=L.map('land-map',{maxZoom:19,scrollWheelZoom:false}).setView(point,16);
  L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{
   maxZoom:19,attribution:'Imagery © Esri, Vantor, Earthstar Geographics, GIS User Community'
  }).on('tileerror',()=>{if(mine===generation)status.textContent=label+' · 위성 영상을 불러오지 못했습니다.';}).addTo(map);
  L.marker(point).addTo(map).bindTooltip(picker.value,{permanent:true,direction:'top'});
 }
 function wildlife(reports,device){
  const latest=new Map();
  for(const row of reports){
   if(row.device_id!==device)continue;
   for(const [key,n] of Object.entries(row.counts||{})){
    if(Object.hasOwn(names,key)&&!latest.has(key))latest.set(key,{n,at:row.received_at});
   }
  }
  for(const [key,{n,at}] of latest)card('land-wild',names[key],n+'회','최근 수신 '+stamp(at));
  $('land-wild-status').textContent=latest.size?'종류별 누적 촬영 횟수입니다. 같은 동물이 여러 번 촬영될 수 있습니다.':'동물 감지 기록이 없습니다.';
 }
 function soil(records,device){
  const row=records.filter(r=>r.device_id===device&&r.source==='hardware').map(CarbonEngine.sensor).sort((a,b)=>Date.parse(b.timestamp)-Date.parse(a.timestamp))[0];
  $('land-sensor-status').textContent=row?'최근 측정 '+stamp(row.timestamp):'아직 실제 측정 기록이 없습니다.';
  for(const [key,name,unit] of [['soil_temperature','토양 온도','°C'],['soil_moisture','토양 수분','%'],['soil_ec','EC','µS/cm'],['soil_ph','pH','']]){
   card('land-sensors',name,row?.[key]==null?'—':row[key]+' '+unit,row?.[key]==null?'미수집':'장치 측정값');
  }
 }
 async function showDevice(){
  const device=picker.value,mine=++generation;
  clear();
  if(!device){$('land-sensor-status').textContent='연결된 장치가 없습니다.';return;}
  $('land-site').textContent=devices.find(d=>d.id===device)?.site||'위치 미지정';
  async function fetchPart(part,path,render){
   const status=$('land-'+part+'-status');status.textContent='조회 중…';
   try{
    const data=await WithUAuth.request('/api/'+path+'device='+encodeURIComponent(device));
    if(mine===generation)render(data);
   }catch(e){if(mine===generation)status.textContent='조회 실패 · '+e.message;}
  }
  await Promise.all([
   fetchPart('map','admin-location?',d=>position(d.location,mine)),
   fetchPart('sensor','admin-readings?',d=>soil(d.records,device)),
   fetchPart('wild','admin-readings?wildlife=1&',d=>wildlife(d.reports,device))
  ]);
 }
 async function load(){
  const mine=++generation,previous=picker.value;
  clear();picker.disabled=true;picker.replaceChildren();$('land-status').textContent='불러오는 중';
  try{
   const links=await WithUAuth.request('/api/company-devices');
   if(mine!==generation)return;
   devices=links.devices.map(d=>({id:BusinessEngine.device(d.id),site:d.site}));
   picker.replaceChildren(...(devices.length?devices.map(d=>new Option(d.id,d.id)):[new Option('연결된 장치 없음','')]));
   picker.disabled=!devices.length;
   if(devices.some(d=>d.id===previous))picker.value=previous;
   $('land-status').textContent='등록 장치 '+devices.length+'대';
   await showDevice();
  }catch(e){if(mine===generation)$('land-status').textContent='불러오기 실패 · '+e.message;}
 }
 window.addEventListener('withu-auth',()=>{generation++;clear();devices=[];picker.replaceChildren();});
 picker.onchange=showDevice;$('land-refresh').onclick=load;
 return {load};
})();
