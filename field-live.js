'use strict';
// 현장 관리: 배터리, 토양 측정 로그, 동물 감지 사진 로그.
// 실제 장치 연결 전 시연용 더미 데이터다. 장치마다 같은 흐름이 나오도록 장치 이름으로 난수를 고정한다.
(()=>{
  const $=id=>document.getElementById(id);
  if(!$('device-live'))return;
  const SPECIES=[
    {name:'고라니',kind:'deer',note:'야간 활동'},{name:'너구리',kind:'raccoon',note:'야간 활동'},{name:'멧비둘기',kind:'bird',note:'주간 활동'},
    {name:'다람쥐',kind:'squirrel',note:'주간 활동'},{name:'까치',kind:'bird',note:'주간 활동'},{name:'멧돼지',kind:'boar',note:'야간 활동'},{name:'족제비',kind:'squirrel',note:'야간 활동'}
  ];
  const SOIL_MS=3000,MAX_SOIL=30,MAX_SHOTS=12;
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

  // ── 동물 감지 사진 (시연용 그림) ──
  function silhouette(kind){
    const f='#d8eadf';
    return {
      deer:`<ellipse cx="60" cy="52" rx="24" ry="11" fill="${f}"/><rect x="78" y="28" width="7" height="22" rx="3" fill="${f}" transform="rotate(18 81 39)"/><ellipse cx="90" cy="27" rx="9" ry="6" fill="${f}"/><path d="M88 21l-3-8M93 21l2-8" stroke="${f}" stroke-width="2.5"/><path d="M44 60v16M52 61v15M68 61v15M76 60v16" stroke="${f}" stroke-width="3.5" stroke-linecap="round"/>`,
      raccoon:`<ellipse cx="58" cy="58" rx="24" ry="13" fill="${f}"/><circle cx="86" cy="52" r="10" fill="${f}"/><path d="M80 44l2-6 4 5M90 44l2-6 3 6" fill="${f}"/><rect x="84" y="49" width="10" height="4" rx="2" fill="#4c6b5d"/><path d="M34 56q-12 4-14 12" stroke="${f}" stroke-width="6" stroke-linecap="round" fill="none"/><path d="M46 68v9M56 70v8M66 70v8M74 68v9" stroke="${f}" stroke-width="4" stroke-linecap="round"/>`,
      bird:`<ellipse cx="58" cy="58" rx="16" ry="11" fill="${f}"/><circle cx="74" cy="48" r="7" fill="${f}"/><path d="M80 48l7 2-7 2z" fill="${f}"/><path d="M42 56l-14 6 15 1z" fill="${f}"/><path d="M56 68v9M62 68v9" stroke="${f}" stroke-width="2"/>`,
      squirrel:`<ellipse cx="62" cy="60" rx="12" ry="10" fill="${f}"/><circle cx="72" cy="48" r="7" fill="${f}"/><path d="M70 42l1-5 3 4" fill="${f}"/><path d="M52 62q-18-4-12-26q10 6 6 20" fill="${f}"/><path d="M58 70v6M66 70v6" stroke="${f}" stroke-width="3" stroke-linecap="round"/>`,
      boar:`<ellipse cx="58" cy="56" rx="28" ry="15" fill="${f}"/><path d="M84 50l14 4-2 8-14 2z" fill="${f}"/><path d="M80 46l4-6 3 7" fill="${f}"/><path d="M40 68v10M50 70v9M66 70v9M76 68v10" stroke="${f}" stroke-width="4.5" stroke-linecap="round"/>`
    }[kind];
  }
  let gid=0;
  function photo(sp,t,conf){
    const id='shotbg'+(++gid);
    const night=t.getHours()<7||t.getHours()>=18,bg=night?['#1f3a33','#0e1f1b']:['#5d7f63','#2f4a37'];
    return `<svg viewBox="0 0 120 90" role="img" aria-label="${sp.name} 감지 사진 (시연용 그림)"><defs><radialGradient id="${id}" cx="50%" cy="45%" r="70%"><stop offset="0" stop-color="${bg[0]}"/><stop offset="1" stop-color="${bg[1]}"/></radialGradient></defs><rect width="120" height="90" fill="url(#${id})"/><path d="M0 78q30-6 60 0t60-2v14H0z" fill="#0c1a16" opacity=".55"/>${silhouette(sp.kind)}<rect x="36" y="24" width="64" height="58" fill="none" stroke="#9fe6c1" stroke-width="1.2" stroke-dasharray="4 3" rx="3"/><text x="6" y="12" font-size="7" fill="#cfe9dc" font-family="monospace">${night?'IR ':''}${clock(t)}</text><text x="114" y="12" font-size="7" fill="#cfe9dc" font-family="monospace" text-anchor="end">${Math.round(conf*100)}%</text></svg>`;
  }
  function shot(t){const sp=SPECIES[Math.floor(rand()*SPECIES.length)];return {t,sp,conf:.72+rand()*.26};}
  function renderShots(fresh){
    const species=new Set(shots.map(s=>s.sp.name));
    $('camera-summary').textContent=`최근 ${shots.length}장 · ${species.size}종 감지`;
    $('camera-list').replaceChildren(...shots.map((s,i)=>{const li=document.createElement('li');li.className='shot'+(i===0&&fresh?' fresh':'');
      const fig=document.createElement('div');fig.className='shot-img';fig.innerHTML=photo(s.sp,s.t,s.conf);
      const meta=document.createElement('div');meta.className='shot-meta';const name=document.createElement('b');name.textContent=s.sp.name;const sub=document.createElement('span');sub.textContent=`${clock(s.t)} · 확신도 ${Math.round(s.conf*100)}% · ${s.sp.note}`;meta.append(name,sub);
      li.append(fig,meta);return li;}));
  }
  function tickShot(){shots.unshift(shot(new Date()));shots.length=Math.min(shots.length,MAX_SHOTS);renderShots(true);schedule();}
  function schedule(){timers.push(setTimeout(()=>{if(!document.hidden)tickShot();else schedule();},8000+rand()*12000));}

  function start(){
    timers.forEach(clearTimeout);timers.forEach(clearInterval);timers=[];
    device=$('device')?.value||'device';rand=seeded(device+new Date().toDateString());
    const now=Date.now();soil=[];let prev=null;
    for(let i=11;i>=0;i--){prev=soilRow(new Date(now-i*SOIL_MS),prev);soil.unshift(prev);}
    shots=[];for(let i=5;i>=0;i--)shots.unshift(shot(new Date(now-(i*37+5+rand()*20)*60000)));
    battery={pct:55+rand()*35,solar:0,time:new Date()};
    tickBattery();renderSoil(false);renderShots(false);
    timers.push(setInterval(()=>{if(!document.hidden)tickSoil();},SOIL_MS));
    timers.push(setInterval(()=>{if(!document.hidden)tickBattery();},10000));
    schedule();
  }
  const ready=()=>{if(!$('admin-main')||$('admin-main').hidden){setTimeout(ready,500);return;}start();$('device')?.addEventListener('change',start);if(location.hash==='#camera-log')$('camera-log').scrollIntoView({block:'start'});};
  ready();
})();
