'use strict';
// 현장 관리: 배터리, 토양 측정 로그, 동물 감지 사진 로그.
// 실제 장치 연결 전 시연용 더미 데이터다. 장치마다 같은 흐름이 나오도록 장치 이름으로 난수를 고정한다.
(()=>{
  const $=id=>document.getElementById(id);
  if(!$('device-live'))return;
  const SOIL_MS=3000,MAX_SOIL=30,MAX_SHOTS=20;
  let rand=Math.random,timers=[],soil=[],shots=[],battery=null,device='';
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
  function soilRow(t,prev){return {t,temp:walk(prev?.temp??(5+rand()*3),.4,-5,30),moist:walk(prev?.moist??(28+rand()*8),.8,5,60),ec:walk(prev?.ec??(380+rand()*80),12,100,1500),ph:walk(prev?.ph??(6.2+rand()*.5),.04,4.5,8.5)};}
  function renderSoil(fresh){
    const r=soil[0];
    $('soil-now').replaceChildren(...[['토양 온도',fmt(r.temp)+' °C'],['토양 수분',fmt(r.moist)+' %'],['전기전도도',Math.round(r.ec)+' µS/cm'],['산도',fmt(r.ph,2)+' pH']].map(([k,v])=>{const d=document.createElement('div'),a=document.createElement('span'),b=document.createElement('b');a.textContent=k;b.textContent=v;d.append(a,b);return d;}));
    $('soil-log').replaceChildren(...soil.map((x,i)=>{const li=document.createElement('li');if(i===0&&fresh)li.className='fresh';for(const v of [clock(x.t),fmt(x.temp)+'°C',fmt(x.moist)+'%',Math.round(x.ec)+'',fmt(x.ph,2)]){const s=document.createElement('span');s.textContent=v;li.append(s);}return li;}));
  }
  function tickSoil(){soil.unshift(soilRow(new Date(),soil[0]));soil.length=Math.min(soil.length,MAX_SOIL);renderSoil(true);}

  // ── 동물 감지 기록: 사진 자체는 보여주지 않고 "찍혔다"는 사실과 장수만 기록한다 ──
  let total=0,today=0;
  function renderShots(fresh){
    $('camera-total').innerHTML=`${total.toLocaleString('ko-KR')}<small>장</small>`;
    $('camera-today').textContent=today+'장';
    $('camera-last').textContent=shots[0]?clock(shots[0].t):'—';
    $('camera-list').replaceChildren(...shots.map((s,i)=>{const li=document.createElement('li');if(i===0&&fresh)li.className='fresh';const a=document.createElement('span'),b=document.createElement('span');a.textContent=clock(s.t);b.textContent=`동물 감지 · 사진 ${s.n}장 촬영됨`;li.append(a,b);return li;}));
  }
  function addShot(t){const n=rand()<.8?1:2;total+=n;today+=n;shots.unshift({t,n});shots.length=Math.min(shots.length,MAX_SHOTS);}
  function tickShot(){addShot(new Date());renderShots(true);schedule();}
  function schedule(){timers.push(setTimeout(()=>{if(!document.hidden)tickShot();else schedule();},8000+rand()*12000));}

  function start(){
    timers.forEach(clearTimeout);timers.forEach(clearInterval);timers=[];
    device=$('device')?.value||'device';rand=seeded(device+new Date().toDateString());
    const now=Date.now();soil=[];let prev=null;
    for(let i=11;i>=0;i--){prev=soilRow(new Date(now-i*SOIL_MS),prev);soil.unshift(prev);}
    shots=[];total=80+Math.floor(rand()*120);today=0;for(let i=5;i>=0;i--)addShot(new Date(now-(i*37+5+rand()*20)*60000));
    battery={pct:55+rand()*35,solar:0,time:new Date()};
    tickBattery();renderSoil(false);renderShots(false);
    timers.push(setInterval(()=>{if(!document.hidden)tickSoil();},SOIL_MS));
    timers.push(setInterval(()=>{if(!document.hidden)tickBattery();},10000));
    schedule();
  }
  const ready=()=>{if(!$('admin-main')||$('admin-main').hidden){setTimeout(ready,500);return;}start();$('device')?.addEventListener('change',start);if(location.hash==='#camera-log')$('camera-log').scrollIntoView({block:'start'});};
  ready();
})();
