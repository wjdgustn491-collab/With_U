'use strict';
const B=BusinessEngine,E=CarbonEngine,$=id=>document.getElementById(id);
let STORE='withu-company-guest';
let activeCompanyName='';
const format=v=>v==null?'미입력':Number(v).toLocaleString('ko-KR',{maximumFractionDigits:3});
const actionNames={purchase:'입고',retire:'소각',transfer:'이전'};
const uuid=()=>crypto.randomUUID();
const today=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
const now=today();
let store={version:1,companies:[],selectedCompany:'',selectedDevice:'',devices:[],start:now.slice(0,4)+'-01-01',end:now,revisions:{}};
let reading=null,sensorStatus='장치를 선택하고 조회하세요.',serverCompanies=[],viewedReport=null,editingCompany=null,editingEmission=null,editingCredit=null,toastTimer,sensorEpoch=0,storedRaw=null,storageBlocked=false;
function notify(message){const el=$('toast');el.textContent=message;el.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.classList.remove('show'),2600);}
function message(text,error=false){$('workspace-message').textContent=text;$('workspace-message').classList.toggle('error',error);notify(text);}
function handle(fn){return (...args)=>{try{Promise.resolve(fn(...args)).catch(e=>message(e.message,true));}catch(e){message(e.message,true);}};}
function write(next){if(storageBlocked)throw Error('기존 저장 자료를 먼저 백업·복구하세요.');if(sessionStorage.getItem(STORE)!==storedRaw)throw Error('다른 창에서 저장 자료가 변경되었습니다. 백업 후 새로고침하세요.');const raw=JSON.stringify(next);sessionStorage.setItem(STORE,raw);storedRaw=raw;store=next;}
function company(){return store.companies.find(w=>w.id===store.selectedCompany)||null;}
function actual(){return WithUAuth.user?.role==='company'&&!!store.selectedDevice&&store.devices.some(d=>d.id===store.selectedDevice);}
function requireCompany(){if(WithUAuth.user?.role!=='company')throw Error('기업 계정으로 로그인하세요.');const w=company();if(!w)throw Error('기업·사업장 정보를 먼저 등록하세요.');return w;}
function commit(w,extra={}){const validated=B.workspace(w);if(validated.id!==WithUAuth.user?.company_id)throw Error('로그인한 기업의 자료만 저장할 수 있습니다.');const changed=store.selectedCompany!==validated.id;const companies=store.companies.filter(c=>c.id!==validated.id);companies.push(validated);if(companies.length>20)throw Error('이 브라우저의 기업은 최대 20개까지 등록할 수 있습니다.');write({...store,companies,selectedCompany:validated.id,selectedDevice:changed?'':store.selectedDevice,...extra});if(changed){reading=null;sensorEpoch++;resetEmission();resetCredit();}viewedReport=null;render();$('storage-status').textContent='브라우저 저장 완료 · 서버 반영은 별도 저장';}
function option(value,label){const el=document.createElement('option');el.value=value;el.textContent=label;return el;}
function fillSelectors(){
  if($('company-select'))$('company-select').replaceChildren(...(store.companies.length?store.companies.map(w=>option(w.id,w.name)):[option('','기업 로그인 필요')]));if($('company-select'))$('company-select').value=store.selectedCompany;
  $('workspace-device').replaceChildren(option('','선택 안 함 · 예시 데이터'),...store.devices.map(d=>option(d.id,d.id)));$('workspace-device').value=store.selectedDevice;
  $('soil-device').replaceChildren(option('','선택 안 함 · 예시 환경'),...store.devices.map(d=>option(d.id,d.id)));$('soil-device').value=store.selectedDevice;
}
function headerAccount(){
 const user=WithUAuth.user,label=user?.role==='admin'?'운영자':['company','landowner'].includes(user?.role)?activeCompanyName:'';
 $('header-account').textContent=label;$('header-account').title=label;$('header-account').hidden=!label;document.querySelector('.site-header').classList.toggle('account-present',!!label);
}
function profile(){$('account-info').textContent=company()?company().name+' · '+company().boundary:'';if(company()&&WithUAuth.user?.role==='company')activeCompanyName=company().name;headerAccount();}
function navigate(page,{scroll=true}={}){
  const role=WithUAuth.user?.role,isCompany=role==='company';
  page=isCompany?(['dashboard','credits','reports','data'].includes(page)?page:'dashboard'):role==='landowner'?'landowner':'home';
  document.querySelectorAll('.page').forEach(el=>{el.hidden=el.id!==page;el.classList.toggle('active',el.id===page);});
  document.querySelectorAll('[data-page]').forEach(el=>el.classList.toggle('active',el.dataset.page===page));
  $('site-header').classList.remove('menu-open');document.querySelector('.menu-toggle').setAttribute('aria-expanded','false');$('workspace-message').textContent='';$('workspace-message').classList.remove('error');$('toast').classList.remove('show');if(scroll)$(page).scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
  if(page==='reports')renderReport();
}
function toggleMenu(){const open=$('site-header').classList.toggle('menu-open');document.querySelector('.menu-toggle').setAttribute('aria-expanded',String(open));}
function openReportExport(){if(WithUAuth.user?.role!=='company'){WithUAuth.open();return;}navigate('reports');$('report-period').focus();}
function emptySummary(){return {emission:null,scopes:{1:null,2:null,3:null},count:0,rows:[],holding:null,retired:null,transferred:null,tree:null};}
function summary(){
  B.date(store.start);B.date(store.end);if(store.start>store.end)throw Error('보고 시작일은 종료일보다 늦을 수 없습니다.');
  if(!actual())return {...emptySummary(),emission:.70,scopes:{1:.2,2:.5,3:null},count:2,holding:13,retired:7,transferred:5,tree:{annual:.42,stock:5.12,dates:['2025-01-01','2026-01-01']}};
  const w=company();return w?B.summarize(w,store.start,store.end,store.selectedDevice):emptySummary();
}
function table(container,headers,rows){
  container.replaceChildren();if(!rows.length){const el=document.createElement('p');el.className='empty';el.textContent='등록한 자료가 없습니다.';container.append(el);return;}
  const t=document.createElement('table'),head=document.createElement('thead'),tr=document.createElement('tr'),body=document.createElement('tbody');
  for(const label of headers){const th=document.createElement('th');th.scope='col';th.textContent=label;tr.append(th);}head.append(tr);
  for(const values of rows){const row=document.createElement('tr');for(const value of values){const cell=document.createElement('td');if(value instanceof Node)cell.append(value);else cell.textContent=value==null?'—':String(value);row.append(cell);}body.append(row);}t.append(head,body);container.append(t);
}
function actions(edit,remove){const box=document.createElement('div');for(const [label,fn] of [['수정',edit],['삭제',remove]]){if(!fn)continue;const button=document.createElement('button');button.type='button';button.className='row-action';button.textContent=label;button.onclick=handle(fn);box.append(button);}return box;}
function mutateCollection(key,fn){const w=requireCompany();commit({...w,[key]:fn(w[key])});}
function renderRecords(){
  const w=company();
  table($('emission-records'),['귀속일','범위','배출원','tCO₂e','근거','관리'],(w?.emissions||[]).map(r=>[r.date,'Scope '+r.scope,r.source,format(r.amount),r.evidence,actions(()=>editEmission(r),()=>mutateCollection('emissions',rows=>rows.filter(v=>v.id!==r.id)))]));
  const creditRows=(w?.credits||[]).map(r=>[r.date,actionNames[r.action],r.registry+' / '+r.serial,format(r.quantity),r.evidence,actions(()=>editCredit(r),()=>mutateCollection('credits',rows=>rows.filter(v=>v.id!==r.id)))]);
  table($('credit-records'),['기록일','구분','등록부·일련번호','tCO₂e','근거','관리'],creditRows);
  table($('survey-records'),['장치','기준 조사','현재 조사','수종 그룹','관리'],(w?.surveys||[]).map(r=>[r.device,...r.dates,r.groups.length,'관리자 등록']));
  if(actual())table($('credit-ledger'),['기록일','구분','등록부·일련번호','tCO₂e','근거'],(w?.credits||[]).filter(r=>r.date<=store.end).map(r=>[r.date,actionNames[r.action],r.registry+' / '+r.serial,format(r.quantity),r.evidence]));
  else{$('credit-ledger').replaceChildren();const p=document.createElement('p');p.className='empty';p.textContent='예시 현황입니다. 실제 크레딧 기록은 기업 데이터 입력에서 등록하세요.';$('credit-ledger').append(p);}
}
function renderSensors(){
  if(!$('device-sensors'))return; // 기업 화면에서는 토양 측정값을 표시하지 않는다.
  const demo=!actual(),r=demo?{soil_temperature:22.4,soil_moisture:38,soil_ec:null,soil_ph:null}:reading;
  $('sensor-status').textContent=demo?'예시 환경 데이터 · 실제 측정값이 아닙니다.':sensorStatus;
  $('device-sensors').replaceChildren();
  for(const [key,name,unit] of [['soil_temperature','토양 온도','°C'],['soil_moisture','토양 수분','%'],['soil_ec','EC','µS/cm'],['soil_ph','pH','pH']]){
    const box=document.createElement('article'),title=document.createElement('span'),value=document.createElement('strong'),detail=document.createElement('small');title.textContent=name;value.textContent=r?.[key]==null?'—':format(r[key])+' '+unit;detail.textContent=r?.[key]==null?'미수집':demo?'예시':'장치 측정값';box.append(title,value,detail);$('device-sensors').append(box);
  }
}
function render(){
  fillSelectors();$('period-start').value=store.start;$('period-end').value=store.end;
  const valid=actual();$('data-mode').classList.toggle('actual',valid);
  $('data-mode').textContent=valid?`실제 데이터 · ${store.selectedDevice} · 미입력 자료는 예시로 대체하지 않습니다.`:'예시 데이터 · 측정 장치 미선택. 등록한 기업 자료는 저장되며, 장치 선택 시 실제 자료가 표시됩니다.';
  let s=emptySummary();try{s=summary();}catch(e){$('workspace-message').textContent=e.message;$('workspace-message').classList.add('error');}
  for(const el of document.querySelectorAll('[data-value]'))el.textContent=format(el.dataset.value==='annual'?s.tree?.annual:s[el.dataset.value]);
  $('dashboard-status').textContent=`${store.start} ~ ${store.end} · ${valid?'기업 입력 자료':'예시 데이터'}`;
  $('credit-period').textContent=`${store.end} 기준 · ${valid?'등록 기록':'예시'}`;
  $('emission-count').textContent=valid?s.count+'건 · 누락 범위 확인 필요':'예시 2건';$('company-boundary').textContent=valid?company()?.boundary||'기업 등록 필요':'예시 사업장';
  $('tree-meta').textContent=s.tree?`${s.tree.dates.join(' ~ ')} 조사 비교 · 기간 배출량과 직접 상계하지 않음`:'선택 장치의 현장 조사 자료가 없습니다.';
  renderProject(s,valid);
  fillProfile();reportSource();renderRecords();renderSensors();renderReport();renderHistory();
}
function escapeHTML(v){return String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
const SAMPLE_PROFILE={industry:'금속 가공 부품 제조 (예시)',products:'자동차 브레이크 부품',employees:48,revenue:12000,revenueUnit:'백만원',contact:'환경안전팀 담당자',policy:'yes',org:'생산관리팀 겸직 · 월 1회 점검',certs:'ISO 14001',target:{baseYear:2025,targetYear:2030,reduction:30},actions:[{id:'00000000-0000-4000-8000-000000000001',title:'공장 조명 LED 교체',type:'efficiency',status:'done',start:'2026-03-01',amount:4.1,evidence:'공사 완료 확인서'},{id:'00000000-0000-4000-8000-000000000002',title:'공기압축기 인버터 교체',type:'process',status:'ongoing',start:'2026-09-01',amount:null,evidence:'설비 발주서'},{id:'00000000-0000-4000-8000-000000000003',title:'지붕 태양광 설치',type:'renewable',status:'planned',start:'',amount:null,evidence:'사업계획 검토 문서'}],sinks:[{id:'00000000-0000-4000-8000-000000000004',title:'공장 남측 유휴부지 식재',type:'planting',status:'ongoing',area:'600 m²',evidence:'식재 도면'}],plan:'2027년 태양광 설치 여부 결정, 협력 녹지 1곳 추가 연계'};
function reportContext(){
  if(viewedReport){const d=viewedReport.data;return {name:d.name,boundary:d.boundary,start:viewedReport.start,end:viewedReport.end,device:viewedReport.device,partner:store.devices.find(v=>v.id===viewedReport.device)?.partner||'',mode:'저장한 실제 데이터',summary:B.summarize(d,viewedReport.start,viewedReport.end,viewedReport.device),profile:d.profile||B.profile(),baseline:viewedReport.baseline??null,createdAt:viewedReport.createdAt,data:d};}
  const w=company(),real=actual(),profile=real?(w?.profile||B.profile()):B.profile(SAMPLE_PROFILE);
  return {name:real?w?.name||'기업 미등록':'예시 기업',boundary:real?w?.boundary||'미입력':'예시 사업장',start:store.start,end:store.end,device:real?store.selectedDevice:'미선택',partner:real?store.devices.find(v=>v.id===store.selectedDevice)?.partner||'':'예시 녹지',mode:real?'실제 입력 데이터 · 미검증':'예시 데이터 · 실제 성과 아님',summary:summary(),profile,baseline:real?B.baseline(w,profile.target.baseYear):.95,createdAt:null,data:real?w:null};
}
function reportHTML(d){
  const h=escapeHTML,s=d.summary,p=d.profile,t=p.target,na='<span class="na">미입력</span>',v=x=>x==null||x===''?na:h(x);
  const pct=x=>s.emission&&x!=null?` <small>(${(x/s.emission*100).toLocaleString('ko-KR',{maximumFractionDigits:1})}%)</small>`:'';
  const intensity=s.emission!=null&&p.revenue?s.emission/p.revenue:null;
  const change=d.baseline&&s.emission!=null?(s.emission-d.baseline)/d.baseline*100:null;
  const goalText=t.baseYear&&t.targetYear&&t.reduction!=null?`${t.targetYear}년까지 ${t.baseYear}년 대비 ${format(t.reduction)}% 감축`:'목표 미설정';
  const status=x=>`<span class="st st-${x}">${B.STATUSES[x]}</span>`;
  const actions=p.actions.length?p.actions.map(a=>`<tr><td>${h(a.title)}</td><td>${h(B.ACTION_TYPES[a.type])}</td><td>${status(a.status)}</td><td class="num">${a.amount==null?'—':format(a.amount)+' <small>추정</small>'}</td><td>${h(a.evidence)}</td></tr>`).join(''):'<tr><td colspan="5" class="na">등록한 감축 활동이 없습니다.</td></tr>';
  const done=p.actions.filter(a=>a.status==='done'&&a.amount!=null).reduce((x,a)=>x+a.amount,0);
  const sinkRows=[...(d.device&&d.device!=='미선택'||d.partner?[`<tr><td>Forest-in 지역 녹지 연계${d.partner?' · '+h(d.partner):''}</td><td>지역 녹지 연계</td><td>${status(s.tree?'ongoing':'planned')}</td><td>장치 ${h(d.device)}</td><td>현장 장치·수목 조사</td></tr>`]:[]),...p.sinks.map(a=>`<tr><td>${h(a.title)}</td><td>${h(B.SINK_TYPES[a.type])}</td><td>${status(a.status)}</td><td>${a.area?h(a.area):'—'}</td><td>${h(a.evidence)}</td></tr>`)].join('')||'<tr><td colspan="5" class="na">등록한 흡수 활동이 없습니다.</td></tr>';
  return `<div class="report-page">
    <div class="paper-top"><div><span class="eyebrow">CARBON MANAGEMENT REPORT</span><h1>${h(d.name)} 탄소경영 보고서</h1><p class="report-meta">보고 기간 ${h(d.start)} ~ ${h(d.end)} · 작성 ${h(new Date(d.createdAt||Date.now()).toLocaleDateString('ko-KR'))} · 담당 ${v(p.contact)}</p></div><span class="report-stamp">${h(d.mode)}</span></div>
    <h2>1. 기업 개요와 보고 범위</h2>
    <table class="report-table kv"><tbody><tr><th>업종</th><td>${v(p.industry)}</td><th>주요 제품</th><td>${v(p.products)}</td></tr><tr><th>보고 경계</th><td>${h(d.boundary)}</td><th>직원 수</th><td>${p.employees==null?na:format(p.employees)+'명'}</td></tr><tr><th>산정 기준</th><td colspan="3">GHG Protocol 기준 Scope 1·2 중심 · Scope 3는 입력한 항목만 포함 · 단위 tCO₂e</td></tr></tbody></table>
    <h2>2. 핵심 지표</h2>
    <div class="report-kpis four">
      <div class="kpi main"><span>총 온실가스 배출량</span><b>${format(s.emission)}<small> tCO₂e</small></b><em>보고 기간 · ${s.count}건</em></div>
      <div class="kpi"><span>배출 집약도</span><b>${intensity==null?'—':format(intensity)}<small>${intensity==null?'':' tCO₂e/'+h(p.revenueUnit)}</small></b><em>${intensity==null?'매출액·생산량 입력 시 계산':'배출량 ÷ '+h(format(p.revenue))+' '+h(p.revenueUnit)}</em></div>
      <div class="kpi"><span>기준 연도 대비</span><b>${change==null?'—':(change>0?'+':'')+change.toLocaleString('ko-KR',{maximumFractionDigits:1})}<small>${change==null?'':' %'}</small></b><em>${change==null?'기준 연도 배출 기록 필요':t.baseYear+'년 '+format(d.baseline)+' tCO₂e 대비'}</em></div>
      <div class="kpi"><span>녹지 흡수 (추정)</span><b>${format(s.tree?.annual)}<small> tCO₂/년</small></b><em>Forest-in 현장 조사 · 인증 전</em></div>
    </div>
    <h2>3. 온실가스 배출 현황</h2>
    <table class="report-table"><thead><tr><th>구분</th><th class="num">배출량 (tCO₂e)</th></tr></thead><tbody>
      <tr><td>Scope 1 · 직접 배출 (연료 연소 등)</td><td class="num">${format(s.scopes[1])}${pct(s.scopes[1])}</td></tr>
      <tr><td>Scope 2 · 간접 배출 (구매 전력·열)</td><td class="num">${format(s.scopes[2])}${pct(s.scopes[2])}</td></tr>
      <tr><td>Scope 3 · 기타 간접 배출</td><td class="num">${format(s.scopes[3])}${pct(s.scopes[3])}</td></tr>
      <tr class="total"><td>합계</td><td class="num">${format(s.emission)}</td></tr></tbody></table>
    <h2>4. 환경경영 체계와 감축 목표</h2>
    <table class="report-table kv"><tbody><tr><th>환경 방침</th><td>${p.policy==='yes'?'있음':p.policy==='no'?'없음 (수립 예정)':na}</td><th>담당 조직</th><td>${v(p.org)}</td></tr><tr><th>환경 인증</th><td>${v(p.certs)}</td><th>감축 목표</th><td>${h(goalText)}</td></tr></tbody></table>
  </div><div class="report-page">
    <h2>5. 탄소 감축 활동</h2>
    <table class="report-table"><thead><tr><th>활동</th><th>분류</th><th>상태</th><th class="num">감축량 (tCO₂e/년)</th><th>근거</th></tr></thead><tbody>${actions}</tbody></table>
    <p class="report-small">완료된 활동의 추정 감축량 합계: ${format(done)} tCO₂e/년 · 감축량은 기업이 입력한 추정치입니다.</p>
    <h2>6. 탄소 흡수 활동</h2>
    <table class="report-table"><thead><tr><th>활동</th><th>분류</th><th>상태</th><th>규모</th><th>근거</th></tr></thead><tbody>${sinkRows}</tbody></table>
    <p class="report-small">${s.tree?`수목 저장량 ${format(s.tree.stock)} tCO₂ · 연평균 변화 ${format(s.tree.annual)} tCO₂/년 (조사 ${h(s.tree.dates.join(' ~ '))}, 국가고유계수 ${s.tree.basis?.national??0}개 · 공통 근사값 ${s.tree.basis?.generic??0}개 수종 그룹)`:'연결 장치의 수목 조사 자료가 아직 없습니다.'}</p>
    <h2>7. 탄소 크레딧</h2>
    <table class="report-table"><thead><tr><th class="num">소각 등록 (기간 내)</th><th class="num">보유 (${h(d.end)})</th><th class="num">이전 (기간 내)</th></tr></thead><tbody><tr><td class="num">${format(s.retired)} tCO₂e</td><td class="num">${format(s.holding)} tCO₂e</td><td class="num">${format(s.transferred)} tCO₂e</td></tr></tbody></table>
    <h2>8. 향후 계획</h2><p>${p.plan?h(p.plan).replace(/\n/g,'<br>'):na}</p>
    <div class="report-disclosure"><b>작성 기준과 한계</b> · ${h(d.mode)} · 배출량은 기업이 입력한 자료와 배출계수로 계산했으며 제3자 검증을 받지 않았습니다. 감축·흡수 활동과 크레딧은 배출량에서 빼지 않고 따로 표시합니다. 녹지 흡수량은 산림청 인증 전 추정치입니다.</div>
  </div>`;
}
function renderReport(){try{const d=reportContext();$('report-paper').innerHTML=reportHTML(d);$('save-report').disabled=!actual()||!company()||!!viewedReport;}catch(e){$('report-paper').textContent=e.message;$('save-report').disabled=true;}}
function renderHistory(){
  $('report-list').replaceChildren();const reports=company()?.reports||[];
  if(!reports.length){const p=document.createElement('p');p.className='empty';p.textContent='저장한 보고서가 없습니다.';$('report-list').append(p);return;}
  for(const r of [...reports].reverse()){
    const box=document.createElement('article'),p=document.createElement('p');p.textContent=`${r.start} ~ ${r.end} · ${r.device} · ${new Date(r.createdAt).toLocaleString('ko-KR')}`;
    const controls=document.createElement('div');for(const [label,fn] of [['저장본 보기',()=>{viewedReport=r;navigate('reports');renderReport();}],['저장본 JSON',()=>downloadBlob(JSON.stringify(r,null,2),'Forest-in_report_'+r.id+'.json','application/json')],['삭제',()=>{if(viewedReport?.id===r.id)viewedReport=null;mutateCollection('reports',rows=>rows.filter(v=>v.id!==r.id));}]]){const b=document.createElement('button');b.className='row-action';b.type='button';b.textContent=label;b.onclick=handle(fn);controls.append(b);}box.append(p,controls);$('report-list').append(box);
  }
}
function downloadBlob(content,name,type){const url=URL.createObjectURL(new Blob([content],{type}));const a=document.createElement('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),500);}
function reportCSV(d){
  const s=d.summary,p=d.profile,t=p.target,rows=[['구분','날짜·기간','항목','값','단위','근거·상태'],['보고정보',d.start+' ~ '+d.end,d.name,'','',d.mode],['보고정보','',d.boundary,'','',d.device],['기업 개요','','업종',p.industry,'',''],['기업 개요','','주요 제품',p.products,'',''],['기업 개요','','직원 수',p.employees,'명',''],['기업 개요','','매출액·생산량',p.revenue,p.revenueUnit,''],['환경경영','','환경 방침',p.policy==='yes'?'있음':p.policy==='no'?'없음':null,'',''],['환경경영','','담당 조직',p.org,'',''],['환경경영','','환경 인증',p.certs,'',''],['감축 목표',t.baseYear&&t.targetYear?t.baseYear+' → '+t.targetYear:'','목표 감축률',t.reduction,'%','기준 연도 배출량 '+(d.baseline??'미입력')],['배출 합계','','기간 입력 배출량',s.emission,'tCO2e','미입력 범위는 제외'],...['1','2','3'].map(scope=>['배출 범위','','Scope '+scope,s.scopes[scope],'tCO2e','사용자 입력']),['녹지 흡수 추정',s.tree?.dates.join(' ~ ')||'','연평균 저장량 변화',s.tree?.annual??null,'tCO2/년','추정치 · 인증 전 · 배출량에서 차감하지 않음'],['크레딧',d.start+' ~ '+d.end,'소각 등록',s.retired,'tCO2e','배출량에서 차감하지 않음'],['크레딧',d.end,'보유',s.holding,'tCO2e','']];
  for(const a of p.actions)rows.push(['감축 활동',a.start,a.title+' ('+B.ACTION_TYPES[a.type]+')',a.amount,'tCO2e/년 추정',B.STATUSES[a.status]+' · '+a.evidence]);
  for(const a of p.sinks)rows.push(['흡수 활동','',a.title+' ('+B.SINK_TYPES[a.type]+')',a.area,'',B.STATUSES[a.status]+' · '+a.evidence]);
  rows.push(['향후 계획','','',p.plan,'','']);
  for(const r of s.rows){rows.push(['배출 상세',r.date,'Scope '+r.scope+' '+r.source,r.amount,'tCO2e',r.evidence]);if(r.method==='activity')rows.push(['배출계수',r.date,r.source,r.factor,'kgCO2e/'+r.unit,r.factorSource],['활동량',r.date,r.source,r.quantity,r.unit,r.evidence]);}
  for(const r of d.data?.credits||[])if(r.date<=d.end)rows.push(['크레딧 상세',r.date,actionNames[r.action]+' '+r.registry+' / '+r.serial,r.quantity,'tCO2e',r.evidence]);
  return B.csv(rows);
}
function downloadReport(type){handle(()=>{const d=reportContext(),prefix=`Forest-in_${d.start}_${d.end}_${d.mode.includes('예시')?'sample':'data'}`;if(type==='csv')downloadBlob(reportCSV(d),prefix+'.csv','text/csv;charset=utf-8');else downloadBlob(`<!doctype html><html lang="ko"><head><meta charset="utf-8"><style>body{font-family:Arial,'Malgun Gothic',sans-serif;line-height:1.7;color:#223;max-width:820px;margin:auto}h1{font-size:22px;margin:4px 0}h2{font-size:15px;margin-top:22px;border-left:4px solid #2b7d78;padding-left:8px}.eyebrow{font-size:10px;color:#2b7d78;letter-spacing:.1em}.report-stamp{font-size:10px;color:#397561}.report-meta,.report-small,.report-note{font-size:11px;color:#556}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccd;padding:6px 8px;font-size:12px;text-align:left}.num{text-align:right}.report-kpis{width:100%}.kpi{display:inline-block;width:31%;vertical-align:top;margin-right:1%;padding:10px;border:1px solid #cfe0d8;background:#f0f6f3}.kpi span,.kpi em{display:block;font-size:10px;font-style:normal;color:#556}.kpi b{font-size:18px}.report-disclosure{margin-top:20px;padding:10px;background:#f8f5eb;font-size:10px}.report-kpis.four .kpi{width:22.5%}.kv th{background:#f3f8f6;width:16%}.na{color:#999}.st{font-size:10px}.report-page{page-break-after:always}.report-page:last-child{page-break-after:auto}small{font-size:10px}</style></head><body>${reportHTML(d)}</body></html>`,prefix+'.doc','application/msword');message('현재 보고서에 표시된 자료를 내려받았습니다.');})();}
function printReport(){navigate('reports');setTimeout(()=>window.print(),180);}
function formObject(form){return Object.fromEntries(new FormData(form));}
function toggleEmissionFields(){const activity=$('emission-method').value==='activity';$('activity-fields').hidden=!activity;$('activity-fields').disabled=!activity;$('direct-fields').hidden=activity;$('emission-form').elements.amount.disabled=activity;for(const key of ['quantity','unit','factor','factorSource'])$('emission-form').elements[key].required=activity;previewEmission();}
function previewEmission(){const r=formObject($('emission-form'));try{const amount=r.method==='activity'?E.number(r.quantity,0,1e12,'활동량')*E.number(r.factor,0,1e6,'계수')/1000:E.number(r.amount,0,1e9,'배출량');$('emission-preview').textContent=`입력 배출량: ${format(amount)} tCO₂e`;}catch{$('emission-preview').textContent='';}}
function resetEmission(){editingEmission=null;$('emission-form').reset();$('emission-form').elements.date.value=today();toggleEmissionFields();}
function resetCredit(){editingCredit=null;$('credit-form').reset();$('credit-form').elements.date.value=today();}
function editEmission(r){editingEmission=r.id;for(const [key,value] of Object.entries(r))if($('emission-form').elements[key])$('emission-form').elements[key].value=value;toggleEmissionFields();$('emission-form').scrollIntoView({behavior:'smooth'});}
function editCredit(r){editingCredit=r.id;for(const [key,value] of Object.entries(r))if($('credit-form').elements[key])$('credit-form').elements[key].value=value;$('credit-form').scrollIntoView({behavior:'smooth'});}
async function api(path,method='GET',body){return WithUAuth.request(path,method,body);}
async function connect(){
 requireCompany();const actor=WithUAuth.user.id,button=$('connect-server');button.disabled=true;
 try{const payload=await api('/api/company-devices');if(WithUAuth.user?.id!==actor)return;const ids=payload.devices.map(d=>B.device(d.id));write({...store,devices:payload.devices.map(d=>({id:B.device(d.id),partner:d.partner?.name||''})),selectedDevice:ids.includes(store.selectedDevice)?store.selectedDevice:''});reading=null;sensorEpoch++;$('device-connection').textContent=ids.length?`${ids.length}개 연결 장치`:'연결 장치 없음';render();message('관리자가 연결한 장치 목록을 확인했습니다.');}finally{button.disabled=false;}
}
async function refreshSensor(){
  if(!actual())throw Error('등록된 측정 장치를 선택하세요.');const epoch=++sensorEpoch,selected=store.selectedDevice,actor=WithUAuth.user.id;reading=null;sensorStatus='실제 장치 기록 조회 중';renderSensors();
  try{
    const payload=await api('/api/admin-readings?device='+encodeURIComponent(selected),'GET');
    if(epoch!==sensorEpoch||selected!==store.selectedDevice||actor!==WithUAuth.user?.id)return;
    if(!Array.isArray(payload.records))throw Error('장치 기록 형식이 올바르지 않습니다.');
    const records=payload.records.map(E.sensor).filter(r=>r.device_id===selected&&r.source==='hardware').sort((a,b)=>Date.parse(b.timestamp)-Date.parse(a.timestamp));reading=records[0]||null;
    sensorStatus=reading?`실제 장치 측정 · ${new Date(reading.timestamp).toLocaleString('ko-KR')} · ${selected}`:'실제 장치 측정 기록이 없습니다. 시뮬레이션 기록은 사용하지 않습니다.';
  }catch(e){if(epoch!==sensorEpoch||selected!==store.selectedDevice||actor!==WithUAuth.user?.id)return;reading=null;sensorStatus='조회 실패 · '+e.message;message(sensorStatus,true);}
  renderSensors();renderReport();
}
async function saveServer(){
  const w=requireCompany(),payload=await api('/api/company-workspace?company='+w.id,'PUT',{document:w,baseRevision:store.revisions[w.id]||null});
  // Keep edits made during the request; only update the revision of the confirmed server snapshot.
  if(WithUAuth.user?.company_id!==w.id)return;write({...store,revisions:{...store.revisions,[w.id]:payload.revision}});$('storage-status').textContent='서버 저장 완료 · '+new Date().toLocaleString('ko-KR')+' · 이후 수정은 다시 서버 저장하세요.';message('기업 입력 자료와 저장 보고서를 서버에 저장했습니다.');
}
async function loadServer(){
  const id=WithUAuth.user?.company_id;if(!id)throw Error('기업 계정으로 로그인하세요.');
  const payload=await api('/api/company-workspace?company='+id);if(!payload.document)throw Error('서버에 기업 자료가 없습니다.');
  if(WithUAuth.user?.company_id!==id)return;const w=B.workspace(payload.document),existing=store.companies.find(v=>v.id===w.id);
  if(existing&&JSON.stringify(existing)!==JSON.stringify(w)&&!window.confirm('이 기업의 브라우저 자료를 서버 자료로 바꿉니다. 필요한 자료를 먼저 백업했나요?'))return;
  commit(w,{revisions:{...store.revisions,[w.id]:payload.revision},selectedDevice:store.selectedDevice});reading=null;viewedReport=null;resetEmission();resetCredit();profile();render();$('storage-status').textContent='서버 자료 불러옴 · '+new Date(payload.revision).toLocaleString('ko-KR');fillProfile(true);message('서버 기업 자료를 불러왔습니다. 장치를 선택하면 실제 자료가 표시됩니다.');
}
function chooseDevice(value){if(value&&!store.devices.some(d=>d.id===value))throw Error('기업에 연결된 장치를 선택하세요.');write({...store,selectedDevice:value});reading=null;sensorEpoch++;viewedReport=null;sensorStatus='실제 장치 기록 조회 전';render();}
$('workspace-device').onchange=handle(()=>chooseDevice($('workspace-device').value));$('soil-device').onchange=handle(()=>chooseDevice($('soil-device').value));
for(const id of ['period-start','period-end'])$(id).onchange=handle(()=>{const start=$('period-start').value,end=$('period-end').value;B.date(start);B.date(end);if(start>end)throw Error('보고 시작일은 종료일보다 늦을 수 없습니다.');write({...store,start,end});viewedReport=null;$('report-period').value='custom';render();});
$('report-period').onchange=handle(()=>{const value=$('report-period').value;if(value==='custom'){viewedReport=null;renderReport();return;}const year=store.start.slice(0,4);let start,end;if(value==='annual'){start=year+'-01-01';end=year+'-12-31';}else{const q=Number(value.slice(1)),month=(q-1)*3+1;start=year+'-'+String(month).padStart(2,'0')+'-01';end=year+'-'+String(month+2).padStart(2,'0')+'-'+(q===1||q===4?'31':'30');}write({...store,start,end});viewedReport=null;render();});
$('emission-form').onsubmit=handle(event=>{event.preventDefault();const w=requireCompany(),r=B.emission({...formObject(event.target),id:editingEmission||uuid()});commit({...w,emissions:[...w.emissions.filter(v=>v.id!==r.id),r]});resetEmission();message('실제 배출 기록을 저장했습니다. 선택 기간과 장치를 확인하세요.');});
$('emission-method').onchange=toggleEmissionFields;$('emission-form').oninput=previewEmission;$('reset-emission').onclick=resetEmission;
$('credit-form').onsubmit=handle(event=>{event.preventDefault();const w=requireCompany(),r=B.credit({...formObject(event.target),id:editingCredit||uuid()});commit({...w,credits:[...w.credits.filter(v=>v.id!==r.id),r]});resetCredit();message('크레딧 기록을 저장했습니다.');});$('reset-credit').onclick=resetCredit;
$('connect-server').onclick=handle(connect);$('save-server').onclick=handle(saveServer);$('load-server').onclick=handle(loadServer);
$('save-report').onclick=handle(()=>{const w=requireCompany();if(!actual())throw Error('실제 측정 장치를 선택한 뒤 보고서를 저장하세요.');const r=B.makeReport(w,store.start,store.end,store.selectedDevice,uuid(),new Date().toISOString(),undefined);commit({...w,reports:[...w.reports,r]});viewedReport=r;renderReport();message('생성 당시 자료를 포함한 보고서를 이 브라우저에 저장했습니다.');});
$('live-report').onclick=()=>{viewedReport=null;renderReport();};
$('backup-company').onclick=handle(()=>{if(storageBlocked){downloadBlob(sessionStorage.getItem(STORE)||'','Forest-in_original_browser_data.json','application/json');return;}const w=requireCompany();downloadBlob(JSON.stringify(w,null,2),'Forest-in_company_'+w.id+'.json','application/json');});
$('restore-company').onchange=handle(async event=>{try{const file=event.target.files[0];if(!file)return;if(file.size>2000000)throw Error('2 MB 이내의 기업 자료 파일을 선택하세요.');const w=B.workspace(JSON.parse(await file.text()));if(w.id!==WithUAuth.user?.company_id||w.name!==company()?.name||w.boundary!==company()?.boundary||JSON.stringify(w.surveys)!==JSON.stringify(company()?.surveys))throw Error('이 기업의 자료와 관리자가 등록한 현장 조사를 유지해야 합니다.');if(storageBlocked){if(!window.confirm('원본 브라우저 저장 자료를 백업한 뒤 가져온 기업 파일로 복구하시겠습니까?'))return;storageBlocked=false;storedRaw=sessionStorage.getItem(STORE);}if(store.companies.some(c=>c.id===w.id)&&!window.confirm('같은 기업의 브라우저 자료를 가져온 파일로 바꾸시겠습니까?'))return;commit(w,{selectedDevice:''});viewedReport=null;reading=null;profile();resetEmission();resetCredit();render();for(const id of ['emission-form','credit-form'])$(id).querySelector('button[type="submit"]').disabled=false;message('기업 자료 파일을 복원했습니다.');}finally{event.target.value='';}});
let authEpoch=0,activeAccount=null;
function emptyStore(){return {version:1,companies:[],selectedCompany:'',selectedDevice:'',devices:[],start:now.slice(0,4)+'-01-01',end:now,revisions:{}};}
function accountView(user){
 headerAccount();
 const role=user?.role,isCompany=role==='company',member=isCompany||role==='landowner';$('company-content').hidden=!isCompany;document.querySelector('.workspace-bar').hidden=!isCompany;$('auth-required').hidden=isCompany;
 $('workspace-nav').hidden=!member;for(const el of document.querySelectorAll('#workspace-nav [data-role]'))el.hidden=!(el.dataset.role===role||(el.dataset.role==='member'&&member));$('report-export').hidden=!isCompany;document.querySelector('.menu-toggle').hidden=!member;$('account-login').hidden=!!user;$('account-logout').hidden=!member;
 document.querySelector('.account-footer').hidden=!user;$('session-label').textContent=user?user.username+' · '+(isCompany?'기업 계정':role==='landowner'?'지주 계정':'운영자'):'';
}
async function initializeAccount(){
 const epoch=++authEpoch,oldAccount=activeAccount,previousPage=document.querySelector('.page.active')?.id||'home';if(oldAccount!==WithUAuth.user?.id||WithUAuth.user?.role!=='company')activeCompanyName='';reading=null;sensorEpoch++;viewedReport=null;store=emptyStore();storedRaw=null;storageBlocked=false;accountView(WithUAuth.user);navigate(previousPage,{scroll:false});$('company-content').hidden=true;profile();render();
 try{const result=await WithUAuth.check();if(epoch!==authEpoch)return;const user=result.user;
  if(oldAccount&&oldAccount!==user?.id)sessionStorage.removeItem('withu-company-'+oldAccount);
  activeAccount=user?.id||null;STORE='withu-company-'+(activeAccount||'guest');storedRaw=sessionStorage.getItem(STORE);
  const isCompany=user?.role==='company';activeCompanyName=isCompany?result.profile?.name||activeCompanyName:'';accountView(user);if(user?.role==='admin'){location.href='admin.html';return;}
  navigate(previousPage==='home'?location.hash.slice(1):previousPage,{scroll:false});
  if(user?.role==='landowner'){activeCompanyName=result.profile?.name||'';headerAccount();render();await window.LandownerView?.load();return;}
  if(!isCompany){profile();render();return;}
  const [workspace,links]=await Promise.all([api('/api/company-workspace'),api('/api/company-devices')]);if(epoch!==authEpoch||WithUAuth.user?.id!==user.id)return;
  const w=B.workspace(workspace.document);store={...emptyStore(),companies:[w],selectedCompany:w.id,devices:links.devices.map(d=>({id:B.device(d.id),partner:d.partner?.name||''})),selectedDevice:links.devices[0]?.id||'',revisions:{[w.id]:workspace.revision}};
  if(storedRaw){try{const draft=JSON.parse(storedRaw);if(draft.companies?.length===1&&draft.companies[0].id===w.id){const dw=B.workspace(draft.companies[0]);if(dw.name===w.name&&dw.boundary===w.boundary&&JSON.stringify(dw.surveys)===JSON.stringify(w.surveys)){store.companies=[dw];store.revisions=draft.revisions||store.revisions;if(store.devices.some(d=>d.id===draft.selectedDevice)||draft.selectedDevice==='')store.selectedDevice=draft.selectedDevice;B.date(draft.start);B.date(draft.end);if(draft.start<=draft.end){store.start=draft.start;store.end=draft.end;}}}}catch{message('이전 임시 자료를 불러올 수 없습니다. 서버 자료를 사용합니다.',true);}}
  write(store);$('device-connection').textContent=store.devices.length?`${store.devices.length}개 연결 장치`:'관리자 장치 연결 대기';$('storage-status').textContent='기업 서버 자료 연결 완료 · 수정 후 서버 저장하세요.';profile();resetEmission();resetCredit();render();
 }catch(e){if(epoch!==authEpoch)return;accountView(WithUAuth.user);navigate(document.querySelector('.page.active')?.id,{scroll:false});message(e.message,true);render();}
}
$('account-login').onclick=()=>WithUAuth.open();$('account-logout').onclick=handle(()=>WithUAuth.logout());
window.addEventListener('withu-auth',initializeAccount);
profile();resetEmission();resetCredit();render();initializeAccount();if(location.hash==='#admin-login')WithUAuth.open(true);

// ── Forest-in 녹지 연계 프로젝트 현황 (탄소 크레딧 메뉴) ──
function renderProject(s,valid){
  const box=$('project-status');if(!box)return;const dev=store.devices.find(d=>d.id===store.selectedDevice);
  const items=valid?[['연결 녹지',dev?.partner||'지주 연결 대기'],['측정 장치',store.selectedDevice],['최근 수목 조사',s.tree?s.tree.dates.join(' ~ '):'조사 전'],['흡수 추정치',s.tree?format(s.tree.annual)+' tCO₂/년':'—'],['크레딧 인증','인증 전 · 추정치']]:[['연결 녹지','예시 녹지'],['측정 장치','예시 장치'],['최근 수목 조사','2025-01-01 ~ 2026-01-01'],['흡수 추정치','0.42 tCO₂/년'],['크레딧 인증','인증 전 · 예시']];
  box.replaceChildren(...items.map(([k,val])=>{const d=document.createElement('div'),a=document.createElement('span'),b=document.createElement('b');a.textContent=k;b.textContent=val;d.append(a,b);return d;}));
  box.dataset.mode=valid?'actual':'sample';
}
// ── 탄소경영 보고서 작성 정보 입력 ──
var profileFilledFor=null;
function activityRow(kind,data={}){
  const types=kind==='action'?B.ACTION_TYPES:B.SINK_TYPES,row=document.createElement('div');row.className='activity-row '+kind;row.dataset.id=data.id||uuid();
  const field=(label,el)=>{const l=document.createElement('label');l.textContent=label;l.append(el);return l;};
  const input=(name,attrs={})=>{const el=document.createElement('input');el.dataset.field=name;Object.assign(el,attrs);el.value=data[name]??'';return el;};
  const select=(name,map,value)=>{const el=document.createElement('select');el.dataset.field=name;for(const [k,v] of Object.entries(map))el.append(option(k,v));el.value=value;return el;};
  row.append(field(kind==='action'?'활동명':'활동명',input('title',{maxLength:120,placeholder:kind==='action'?'예: 공장 조명 LED 교체':'예: 공장 남측 유휴부지 식재'})),field('분류',select('type',types,data.type||Object.keys(types)[0])),field('상태',select('status',B.STATUSES,data.status||'planned')));
  if(kind==='action')row.append(field('시작일',input('start',{type:'date'})),field('감축량 tCO₂e/년 (선택)',input('amount',{type:'number',min:0,step:'any'})));
  else row.append(field('면적·규모 (선택)',input('area',{maxLength:60,placeholder:'예: 600 m², 120그루'})));
  row.append(field('근거',input('evidence',{maxLength:300,placeholder:'예: 공사 완료 확인서, 식재 도면'})));
  const del=document.createElement('button');del.type='button';del.className='row-action';del.textContent='삭제';del.onclick=()=>row.remove();row.append(del);return row;
}
function fillProfile(force=false){
  const form=$('profile-form'),w=company();if(!form)return;const key=w?w.id:'guest';if(!force&&profileFilledFor===key)return;profileFilledFor=key;
  const p=w?.profile||B.profile();for(const name of ['industry','products','employees','contact','revenue','revenueUnit','policy','org','certs','plan'])form.elements[name].value=p[name]??'';
  for(const name of ['baseYear','targetYear','reduction'])form.elements[name].value=p.target[name]??'';
  $('action-list').replaceChildren(...p.actions.map(a=>activityRow('action',a)));$('sink-list').replaceChildren(...p.sinks.map(a=>activityRow('sink',a)));
  $('profile-status').textContent=w?'':'기업 계정으로 로그인하면 입력할 수 있습니다.';
}
function readProfile(){
  const f=$('profile-form').elements,val=n=>f[n].value.trim(),rows=id=>[...$(id).querySelectorAll('.activity-row')].map(r=>Object.fromEntries([['id',r.dataset.id],...[...r.querySelectorAll('[data-field]')].map(el=>[el.dataset.field,el.value.trim()])]));
  return {industry:val('industry'),products:val('products'),employees:val('employees'),contact:val('contact'),revenue:val('revenue'),revenueUnit:val('revenueUnit'),policy:val('policy'),org:val('org'),certs:val('certs'),plan:f.plan.value.trim(),target:{baseYear:val('baseYear'),targetYear:val('targetYear'),reduction:val('reduction')},actions:rows('action-list').map(a=>({...a,amount:a.amount===''?null:a.amount})),sinks:rows('sink-list')};
}
if($('profile-form')){
  $('add-action').onclick=()=>{if($('action-list').children.length>=30){message('감축 활동은 30개까지 입력할 수 있습니다.',true);return;}$('action-list').append(activityRow('action'));};
  $('add-sink').onclick=()=>{if($('sink-list').children.length>=20){message('흡수 활동은 20개까지 입력할 수 있습니다.',true);return;}$('sink-list').append(activityRow('sink'));};
  $('profile-form').onsubmit=handle(event=>{event.preventDefault();const w=requireCompany(),profile=B.profile(readProfile());commit({...w,profile});viewedReport=null;renderReport();$('profile-status').textContent='저장됨 · '+new Date().toLocaleTimeString('ko-KR')+' · 서버에 남기려면 기업 데이터 입력의 서버 저장을 누르세요.';message('보고서 정보를 저장했습니다. 탄소경영 보고서에 바로 반영됩니다.');});
}

function reportSource(){const el=$('report-source-text');if(!el)return;const w=company(),p=w?.profile;if(!actual()||!w){el.textContent='예시 자료로 미리보기를 보여줍니다. 기업 계정에서 장치를 선택하면 입력한 자료로 바뀝니다.';return;}
 const filled=['industry','products','contact','org','certs','plan'].filter(k=>p?.[k]).length+(p?.target?.reduction!=null?1:0);
 el.textContent=`가져오는 자료: 배출 기록 ${w.emissions.length}건 · 크레딧 기록 ${w.credits.length}건 · 감축 활동 ${p?.actions.length||0}건 · 흡수 활동 ${p?.sinks.length||0}건 · 회사 정보 ${filled}/7칸 입력`;}
