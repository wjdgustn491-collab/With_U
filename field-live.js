'use strict';
// 현장 관리: 배터리, 토양 측정 로그, 동물 감지 사진 로그.
// 토양은 선택한 장치의 실측값만 표시한다. 예시 장치만 가상 값을 사용한다.
(()=>{
  const $=id=>document.getElementById(id);
  if(!$('device-live'))return;
  const SOIL_MS=60000,MAX_SOIL=30;
  let rand=Math.random,battery=null;
  const pad=n=>String(n).padStart(2,'0');
  const clock=t=>`${pad(t.getHours())}:${pad(t.getMinutes())}:${pad(t.getSeconds())}`;
  const fmt=(v,d=1)=>v.toLocaleString('ko-KR',{minimumFractionDigits:d,maximumFractionDigits:d});
  function seeded(text){let h=2166136261;for(const c of text)h=Math.imul(h^c.charCodeAt(0),16777619);return()=>{h+=0x6D2B79F5;let t=h;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};}
  const walk=(v,step,min,max)=>Math.min(max,Math.max(min,v+(rand()-.5)*step));

  // ── 배터리 (태양광 충전형 가정) ──
  function solarAt(t){const h=t.getHours()+t.getMinutes()/60;return h<7||h>17?0:Math.max(0,Math.sin((h-7)/10*Math.PI))*(0.7+rand()*.3);}
  function renderBattery(){
    const b=battery,level=$('battery-level'),pct=Math.round(b.pct);
    level.style.width=pct+'%';level.dataset.state=pct<=20?'low':pct<=45?'mid':'ok';
    $('battery-gauge').setAttribute('aria-label',`배터리 잔량 ${pct}%`);
    $('battery-pct').innerHTML=`${pct}<small>%</small>`;
    $('battery-mode').textContent=b.solar>.05?'태양광 충전 중':'배터리 사용 중';$('battery-mode').dataset.state=b.solar>.05?'charge':'use';
    $('battery-volt').textContent=fmt(3.3+b.pct/100*0.9,2)+' V';
    $('battery-solar').textContent=b.solar>.05?fmt(b.solar*6,1)+' W':'없음 (야간)';
    $('battery-days').textContent=`약 ${Math.max(1,Math.round(b.pct/100*9))}일`;
    $('battery-time').textContent=clock(b.time);
    $('battery-note').textContent=pct<=20?'배터리가 부족합니다. 패널 오염이나 그늘을 확인하세요.':'측정 3초 간격 · 카메라는 감지할 때만 켜져 전력을 아낍니다.';
  }
  function tickBattery(){const t=new Date();battery.solar=solarAt(t);battery.pct=Math.min(100,Math.max(3,battery.pct+(battery.solar>.05?battery.solar*.08:-.03)));battery.time=t;renderBattery();}

  // ── 토양 로그 ──
  let epoch=0;
  function showSoil(rows,status){
    $('soil-rate').textContent=status;
    const fields=[['soil_temperature','토양 온도',' °C',1],['soil_moisture','토양 수분',' %',1],['soil_ec','전기전도도',' µS/cm',0],['soil_ph','산도',' pH',1]];
    const value=(r,[key,,unit,digits])=>r?.[key]==null?'—':fmt(r[key],digits)+unit;
    $('soil-now').replaceChildren(...fields.map(f=>{
      const d=document.createElement('div'),a=document.createElement('span'),b=document.createElement('b');
      a.textContent=f[1];b.textContent=value(rows[0],f);d.append(a,b);return d;
    }));
    $('soil-log').replaceChildren(...rows.slice(0,MAX_SOIL).map(r=>{
      const li=document.createElement('li'),date=new Date(r.timestamp);
      li.title=date.toLocaleString('ko-KR');
      for(const v of [clock(date),...fields.map(f=>value(r,f))]){
        const span=document.createElement('span');span.textContent=v;li.append(span);
      }
      return li;
    }));
  }
  async function loadSoil(reset=false){
    const id=$('device').value,seq=++epoch;
    if(!id||id==='@demo'||$('admin-main').hidden)return showSoil([],'장치 선택 대기');
    if(reset)showSoil([],'조회 중');
    const active=()=>seq===epoch&&id===$('device').value&&!$('admin-main').hidden;
    try{
      const data=await WithUAuth.request('/api/admin-readings?device='+encodeURIComponent(id));
      if(!active())return;
      const rows=data.records.filter(r=>r.device_id===id&&r.source==='hardware').map(CarbonEngine.sensor)
        .filter(r=>[r.soil_temperature,r.soil_moisture,r.soil_ec,r.soil_ph].some(Number.isFinite))
        .sort((a,b)=>Date.parse(b.timestamp)-Date.parse(a.timestamp));
      showSoil(rows,rows.length?'최근 '+new Date(rows[0].timestamp).toLocaleString('ko-KR'):'실측 기록 없음');
    }catch(e){if(active())showSoil([],'조회 실패 · 로그인 및 연결 확인');}
  }


  const labels={bird:'새',cat:'고양이',dog:'개',horse:'말',sheep:'양',cow:'소',elephant:'코끼리',bear:'곰',zebra:'얼룩말',giraffe:'기린'};
  function camera(rows,status){
    const latest=new Map();
    for(const row of rows)for(const [k,v] of Object.entries(row.counts)){
      if(Object.hasOwn(labels,k)&&!latest.has(k))latest.set(k,{n:v,at:new Date(row.received_at)});
    }
    $('camera-status').textContent=status;
    $('camera-total').textContent=latest.size?Array.from(latest.values()).reduce((a,x)=>a+x.n,0)+'회':'—';
    $('camera-today').textContent=latest.size?latest.size+'종':'—';
    $('camera-last').textContent=rows.length?clock(new Date(rows[0].received_at)):'—';
    $('camera-list').replaceChildren(...Array.from(latest,([k,x])=>{
      const item=document.createElement('li'),a=document.createElement('span'),b=document.createElement('span');
      a.textContent=clock(x.at);item.title=x.at.toLocaleString('ko-KR');b.textContent=labels[k]+' · 누적 '+x.n+'회';
      item.append(a,b);return item;
    }));
  }
  function resetBattery(){
    for(const k of ['mode','pct','volt','solar','days','time'])$('battery-'+k).textContent='—';
    $('battery-level').style.width='0%';
    $('battery-gauge').setAttribute('aria-label','배터리 미수집');
    $('battery-note').textContent='배터리 센서 데이터 미수집';
  }
  let generation=0;
  async function update(reset=true){
    const id=$('device').value,seq=++generation;
    ++epoch;
    if($('admin-main').hidden)return;
    if(id==='@demo'){
      $('live-badge').textContent='예시 장치 · 가상 데이터';
      if(!reset)return;
      rand=seeded('sample');battery={pct:78,solar:2,time:new Date()};renderBattery();
      $('battery-note').textContent='예시 장치의 배터리 정보입니다.';
      showSoil(Array.from({length:12},(_,i)=>({timestamp:Date.now()-i*3600000,soil_temperature:18+rand()*3,soil_moisture:26+rand()*4,soil_ec:380+rand()*80,soil_ph:6+rand()*.6})),'예시 측정값');
      camera([{received_at:Date.now(),counts:{bird:12,cat:3,dog:1}}],'예시 기록');return;
    }
    resetBattery();
    $('live-badge').textContent=id?'실측 · '+id:'장치 선택 대기';
    if(reset){camera([],id?'조회 중':'장치 선택 대기');showSoil([],id?'조회 중':'장치 선택 대기');}
    if(!id)return;
    loadSoil(reset);
    const valid=()=>seq===generation&&id===$('device').value&&!$('admin-main').hidden;
    try{
      const data=await WithUAuth.request('/api/admin-readings?wildlife=1&device='+encodeURIComponent(id));
      if(!valid())return;
      const rows=data.reports.filter(r=>r.device_id===id);
      camera(rows,rows.length?'최근 '+new Date(rows[0].received_at).toLocaleString('ko-KR'):'수신 기록 없음');
    }catch{if(valid())camera([],'조회 실패 · 연결 확인');}
  }
  $('device').addEventListener('change',()=>update());
  const observe=new MutationObserver(()=>update());
  observe.observe($('device'),{childList:true});
  observe.observe($('admin-main'),{attributes:true,attributeFilter:['hidden']});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)update(false);});
  setInterval(()=>{if(!document.hidden)update(false);},SOIL_MS);
  update();
  if(location.hash==='#camera-log')$('camera-log').scrollIntoView({block:'start'});
})();
