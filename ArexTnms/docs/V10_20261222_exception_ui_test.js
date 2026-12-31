/* Node VM regression for exception UI and its real form encoder. */
const fs=require('fs'), vm=require('vm'), assert=require('assert'), path=require('path');
const root=path.resolve(__dirname,'..');
const calls=[], alerts=[], notices=[];
let checks=[], confirmAnswer=true, modal='', btn={};
const ctx={URLSearchParams, console, window:null, hasPermission:()=>true, escapeHtml:String,
  document:{querySelectorAll:()=>checks,getElementById:()=>btn},
  showModal:s=>modal=s, closeModal:()=>{}, showToast:s=>notices.push(s),
  confirm:s=>{alerts.push(s);return confirmAnswer;},
  api:async (url,options)=>{calls.push({url,body:options?.body});return {};}, renderPage:()=>{}};
ctx.window=ctx;
vm.createContext(ctx);
const run=s=>vm.runInContext(s,ctx);
run(fs.readFileSync(path.join(root,'src/main/webapp/js/tnms/pages/management-common.js'),'utf8'));
run(fs.readFileSync(path.join(root,'src/main/webapp/js/tnms/pages/fault/exceptions.js'),'utf8'));
run(`EXCP_DATA={groups:[{groupSn:1,groupNm:'시험',excpTypeCd:'FAULT',systemCount:1,emsId:10,memberCount:208}],types:[],typeCandidates:[{emsId:10,sourceCd:'GW',eventType:'X',linkSysNm:'EMS'}]};EXCP_GROUP='1';loadExceptions=async()=>{};`);
(async()=>{
  let html=run('exceptionScreen()');
  assert(html.includes('제외 미적용')&&html.includes('장애유형 미등록 시 장애를 제외하지 않습니다.'));
  assert(!html.includes('모든 장애유형을 제외'));
  run('openTypeModal()');assert(modal.includes('선택하여 추가한 장애유형만 제외'));
  checks=[];await btn.onclick();assert.equal(calls.length,0);
  checks=[{value:'0'}];await btn.onclick();await new Promise(r=>setImmediate(r));
  assert.equal(new URLSearchParams(calls[0].body).get('typeKeys'),'10|GW|X');
  assert.equal(new URLSearchParams(calls[0].body).get('clearTypes'),'N');
  run(`EXCP_DATA.types=[{emsId:10,sourceCd:'GW',eventType:'X'},{emsId:10,sourceCd:'WEB',eventType:'CPU_USGRT'}]`);
  checks=[];await run('removeTypes()');assert.equal(calls.length,1);
  checks=[{value:'0'}];await run('removeTypes()');
  assert.equal(new URLSearchParams(calls[1].body).get('typeKeys'),'10|WEB|CPU_USGRT');
  run(`EXCP_DATA.types=[{emsId:10,sourceCd:'WEB',eventType:'CPU_USGRT'}]`);
  confirmAnswer=false;await run('removeTypes()');assert.equal(calls.length,2);
  assert(alerts[1].includes('장애유형 제외가 해제'));
  confirmAnswer=true;await run('removeTypes()');
  const body=new URLSearchParams(calls[2].body);
  assert.equal(body.get('typeKeys'),null); // actual encoder omits empty
  assert.equal(body.get('clearTypes'),'Y');assert.equal(body.has('confirmAll'),false);
  run(`EXCP_DATA.groups[0].excpTypeCd='OFFLINE';EXCP_DATA.types=[]`);
  html=run('exceptionScreen()');assert(html.includes('통신단절만 정상 처리'));
  assert(!html.includes('제외 장애유형 목록'));
  console.log('PASS: empty display, no selection no save, add, partial delete, cancel, clear request, OFFLINE UI');
})().catch(e=>{console.error(e);process.exitCode=1;});
