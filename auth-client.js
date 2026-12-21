 'use strict';
window.WithUAuth=(()=>{
 let user=null;
 async function request(path,method='GET',body){const response=await fetch(path,{method,credentials:'same-origin',headers:body?{'Content-Type':'application/json'}:{},body:body?JSON.stringify(body):undefined,cache:'no-store'});const data=await response.json().catch(()=>({}));if(!response.ok){const error=Object.assign(Error(data.error||'서버 요청 실패'),{status:response.status});if(response.status===401&&path!=='/api/auth'&&user){user=null;window.dispatchEvent(new Event('withu-auth'));}throw error;}return data;}
 const dialog=document.createElement('dialog');dialog.className='account-dialog';dialog.setAttribute('aria-labelledby','account-title');dialog.innerHTML=`<form id="account-form"><div class="account-heading"><h2 id="account-title">로그인</h2><button type="button" id="close-account" aria-label="닫기">×</button></div><label>아이디<input name="username" autocomplete="username" minlength="3" maxlength="50" required></label><label>비밀번호<input name="password" type="password" autocomplete="current-password" maxlength="72" required></label><fieldset id="signup-fields" hidden disabled><label>계정 종류<select name="role" id="signup-role"><option value="company">기업 · 탄소 자료 관리와 보고서</option><option value="landowner">지주 · 내 녹지 관리와 기업 연결</option></select></label><label><span id="signup-name-label">기업명</span><input name="name" maxlength="120" required></label><label><span id="signup-boundary-label">사업장·보고 경계</span><input name="boundary" maxlength="500" placeholder="예: 익산 본사 및 제1공장" required></label><div id="extra-sites"></div><button type="button" id="add-site"></button><label class="agree-row"><input type="checkbox" name="agree" required><span><a href="privacy.html" target="_blank" rel="noopener">개인정보 처리방침</a>을 읽었고 동의합니다 (필수)</span></label></fieldset><p id="account-error" role="alert"></p><button type="submit" class="primary" id="account-submit">로그인</button><button type="button" id="signup-toggle">회원가입 (기업 · 지주)</button><button type="button" id="admin-login" class="account-admin-link">운영자 로그인</button><button type="button" id="company-login-toggle" hidden>일반 로그인으로 돌아가기</button></form>`;document.body.append(dialog);
 const form=dialog.querySelector('form'),title=dialog.querySelector('#account-title'),fields=dialog.querySelector('fieldset'),toggle=dialog.querySelector('#signup-toggle'),submit=dialog.querySelector('#account-submit'),adminToggle=dialog.querySelector('#admin-login'),companyToggle=dialog.querySelector('#company-login-toggle');let mode='login';
 function apply(){const signup=mode==='signup',admin=mode==='admin-login';title.textContent=signup?'회원가입':admin?'운영자 로그인':'로그인';fields.hidden=fields.disabled=!signup;toggle.hidden=admin;adminToggle.hidden=admin;companyToggle.hidden=!admin;toggle.textContent=signup?'로그인으로 돌아가기':'회원가입 (기업 · 지주)';roleLabels();submit.textContent=signup?'회원가입':'로그인';form.elements.password.autocomplete=signup?'new-password':'current-password';form.elements.password.minLength=signup?8:1;}
 const extras=dialog.querySelector('#extra-sites'),add=dialog.querySelector('#add-site');
 function labelSites(){
   const land=form.elements.role.value==='landowner';
   add.textContent=land?'+ 보유 녹지 추가':'+ 사업장 추가';
   [...extras.children].forEach((row,i)=>{
     row.querySelector('span').textContent=(land?'녹지 위치 ':'사업장·보고 경계 ')+(i+2);
     row.querySelector('input').placeholder=form.elements.boundary.placeholder;
     row.querySelector('button').setAttribute('aria-label',row.querySelector('span').textContent+' 삭제');
   });
 }
 form.addEventListener('reset',()=>extras.replaceChildren());
 add.onclick=()=>{
   const row=document.createElement('div');
   row.innerHTML='<label><span></span><input required maxlength="500"></label><button type="button">삭제</button>';
   row.querySelector('button').onclick=()=>{row.remove();labelSites();add.focus();};
   extras.append(row);labelSites();row.querySelector('input').focus();
 };
 function roleLabels(){const land=form.elements.role.value==='landowner';dialog.querySelector('#signup-name-label').textContent=land?'지주 이름 또는 녹지 이름':'기업명';dialog.querySelector('#signup-boundary-label').textContent=land?'녹지 위치':'사업장·보고 경계';form.elements.boundary.placeholder=land?'예: 익산시 ○○면 산 12 일대':'예: 익산 본사 및 제1공장';labelSites();}
 function openSignup(role='company'){mode='signup';form.reset();dialog.querySelector('#account-error').textContent='';apply();form.elements.role.value=role==='landowner'?'landowner':'company';roleLabels();dialog.showModal();form.elements.username.focus();}
 function open(admin=false){mode=admin?'admin-login':'login';form.reset();dialog.querySelector('#account-error').textContent='';apply();dialog.showModal();form.elements.username.focus();}
 form.elements.role.onchange=roleLabels;
 toggle.onclick=()=>{mode=mode==='signup'?'login':'signup';apply();};dialog.querySelector('#close-account').onclick=()=>dialog.close();
 adminToggle.onclick=()=>{mode='admin-login';form.reset();dialog.querySelector('#account-error').textContent='';apply();form.elements.username.focus();};
 companyToggle.onclick=()=>{mode='login';form.reset();dialog.querySelector('#account-error').textContent='';apply();form.elements.username.focus();};
 form.onsubmit=async ev=>{ev.preventDefault();submit.disabled=true;dialog.querySelector('#account-error').textContent='';try{const payload={...Object.fromEntries(new FormData(form)),action:mode};
 if(mode==='signup'){
   const sites=[form.elements.boundary,...extras.querySelectorAll('input')].map(i=>i.value.trim());
   if(sites.some(x=>!x)||new Set(sites).size!==sites.length)throw Error('각 위치를 빈칸이나 중복 없이 입력하세요.');
   payload.boundary=sites.join('\n');
   if(payload.boundary.length>500)throw Error('위치는 줄바꿈을 포함해 합계 500자까지 등록할 수 있습니다.');
 }
 const data=await request('/api/auth','POST',payload);user=data.user;form.reset();dialog.close();if(user.role==='admin'){location.href='admin.html';return;}window.dispatchEvent(new Event('withu-auth'));}catch(e){dialog.querySelector('#account-error').textContent=e.message;}finally{submit.disabled=false;}};
 const pw=document.createElement('dialog');pw.className='account-dialog';pw.setAttribute('aria-labelledby','pw-title');pw.innerHTML=`<form><div class="account-heading"><h2 id="pw-title">비밀번호 변경</h2><button type="button" data-close aria-label="닫기">×</button></div><label>현재 비밀번호<input name="current" type="password" autocomplete="current-password" maxlength="72" required></label><label>새 비밀번호 (8자 이상)<input name="next" type="password" autocomplete="new-password" minlength="8" maxlength="72" required></label><label>새 비밀번호 확인<input name="confirm" type="password" autocomplete="new-password" minlength="8" maxlength="72" required></label><p class="pw-msg" role="alert"></p><button type="submit" class="primary">변경하기</button><p class="pw-help">변경하면 다른 기기의 로그인은 모두 끊어집니다.</p></form>`;document.body.append(pw);
 const pwForm=pw.querySelector('form'),pwMsg=pw.querySelector('.pw-msg');pw.querySelector('[data-close]').onclick=()=>pw.close();
 pwForm.onsubmit=async ev=>{ev.preventDefault();const f=pwForm.elements;pwMsg.className='pw-msg';if(f.next.value!==f.confirm.value){pwMsg.textContent='새 비밀번호가 서로 다릅니다.';return;}const btn=pwForm.querySelector('[type=submit]');btn.disabled=true;try{await request('/api/auth','POST',{action:'change-password',current:f.current.value,next:f.next.value});pwForm.reset();pwMsg.className='pw-msg ok';pwMsg.textContent='비밀번호를 바꿨습니다.';setTimeout(()=>pw.open&&pw.close(),1200);}catch(e){pwMsg.textContent=e.message;}finally{btn.disabled=false;}};
 function openPassword(){pwForm.reset();pwMsg.textContent='';pw.showModal();pwForm.elements.current.focus();}
 async function check(){try{const result=await request('/api/auth');user=result.user;return result;}catch(e){user=null;if(e.status!==401)throw e;return {user:null};}}
 async function logout(){await request('/api/auth','POST',{action:'logout'});user=null;window.dispatchEvent(new Event('withu-auth'));}
 return {request,open,openSignup,openPassword,check,logout,get user(){return user;}};
})();
