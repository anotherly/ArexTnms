/* Node VM regression; run in project root after overlaying V9/V10/V11. */
const assert=require('assert'),vm=require('vm'),fs=require('fs'),path=require('path');
const base=path.resolve(__dirname,'../src/main/webapp');
const read=p=>fs.readFileSync(path.join(base,p),'utf8');
function classList(...initial){const s=new Set(initial);return{add:(...v)=>v.forEach(x=>s.add(x)),remove:(...v)=>v.forEach(x=>s.delete(x)),contains:x=>s.has(x),toggle:(x,b)=>b?s.add(x):s.delete(x)};}
function element(){return{classList:classList(),style:{setProperty(){}},children:[],append(...v){this.children.push(...v)},appendChild(v){this.children.push(v)},setAttribute(){},textContent:'',innerHTML:'',title:''};}
function context(doc,extra={}){const c={document:doc,window:null,console,URLSearchParams,Intl,location:{search:'',origin:'http://test'},...extra};c.window=c;vm.createContext(c);return c;}
const rows=Array.from({length:5},()=>{const small=element(),em=element(),r=element();r.querySelector=q=>q==='small'?small:em;return r;});
const ctx=context({querySelectorAll:q=>q==='.system-list .system-row'?rows:[],querySelector:()=>null,documentElement:element()});
const map=read('css/tnms/planner-dashboard-map/app.js');
vm.runInContext(map.slice(map.indexOf('function dashboardStatusClass'),map.indexOf("window.addEventListener('message'"))+'\nwindow.test={normalizeStatusCode,aggregateStatusCode,applyStatusClass,applyStationDetail,dashboardStatusClass};',ctx);
const m=ctx.test;
const cases=[['NORMAL',0,'NO_DATA'],['OFFLINE',0,'NO_DATA'],['UNKNOWN',0,'NO_DATA'],['CAUTION',0,'NO_DATA'],['CRITICAL',0,'NO_DATA'],['NO_DATA',0,'NO_DATA'],['OFFLINE',1,'CAUTION'],['UNKNOWN',1,'CAUTION'],['NORMAL',1,'NORMAL'],['CRITICAL',1,'CRITICAL']];
for(const [code,total,expected] of cases){
  assert.equal(m.aggregateStatusCode({sttsCd:code,totalNocs:String(total)}),expected);
  const ctrl=element();m.applyStatusClass(ctrl,code,false,total>0);
  assert(ctrl.classList.contains({NO_DATA:'db-unknown',CAUTION:'db-warning',NORMAL:'db-normal',CRITICAL:'db-critical'}[expected]));
  m.applyStationDetail([{linkSysCd:'PBX',totalNocs:String(total),sttsCd:code}],false);
  assert(rows[3].classList.contains({NO_DATA:'off',CAUTION:'warn',NORMAL:'success',CRITICAL:'danger'}[expected]));
  assert.equal(rows[3].querySelector('em').textContent,{NO_DATA:'등록 장비 없음',CAUTION:'주의',NORMAL:'정상',CRITICAL:'심각'}[expected]);
}
assert.equal(m.normalizeStatusCode(m.normalizeStatusCode('NO_DATA')),'NO_DATA');
m.applyStationDetail([],false);assert.equal(rows[3].querySelector('em').textContent,'-');
const ctrl=element();m.applyStatusClass(ctrl,'OFFLINE',true,false);assert(ctrl.classList.contains('db-mnls'));
m.applyStatusClass(ctrl,'OFFLINE',true,true);assert(ctrl.classList.contains('db-warning'));assert(!ctrl.classList.contains('db-mnls'));
console.log('PASS map detail card colour/label, zero/string zero, raw UNKNOWN/OFFLINE and unmanned transition');

const fsrc=read('js/tnms/pages/facility/facility.js');
for(const pageKey of ['systems','equipment','scada','switch','cctv']){
  const c=context({getElementById:()=>null},{TNMS_CONFIG:{pageKey},escapeHtml:String,hasPermission:()=>true,tnmsRegisterSort:()=>{}});
  vm.runInContext(fsrc.replace(/\}\)\(window\);\s*$/,"global.test={setData:d=>currentData=d,stationRouteStatus,stationRouteNode,selectedBar,summaryStatus,filteredEquipment,equipmentTable,transmissionRingStation,getArea:()=>pidsArea};})(window);"),c);
  const f=c.test;
  const devices=[{eqpmntSn:1,gatewayDeviceId:'P',eqpmntSeCd:'TDI',pidsArea:'PLATFORM',sttsCd:'NORMAL'},{eqpmntSn:2,gatewayDeviceId:'L',eqpmntSeCd:'TDI',pidsArea:'LOBBY',sttsCd:'CAUTION'},{eqpmntSn:3,gatewayDeviceId:'H',eqpmntSeCd:'HSE',sttsCd:'NORMAL'},{eqpmntSn:4,gatewayDeviceId:'U',eqpmntSeCd:'TDI',sttsCd:'UNKNOWN'}];
  f.setData({summary:{totalNocs:0,criticalNocs:1,cautionNocs:2},stations:[],equipments:[],statusCodes:[]});
  assert.equal(f.summaryStatus(),'NO_DATA');
  assert(f.selectedBar().includes('facility-alert-pill off">등록 장비 없음'));
  for(const [code,total,expected] of cases){
    const station={stnCd:'AREX01',stnNm:'서울역',totalNocs:total,sttsCd:code};
    assert.equal(f.stationRouteStatus(station).type,{NO_DATA:'off',CAUTION:'warn',NORMAL:'normal',CRITICAL:'bad'}[expected]);
    if(!total)assert(f.transmissionRingStation(station).includes('등록 장비 없음'));
    const node=f.stationRouteNode({...station,mnlsStnYn:'Y'},{lane:'upper',x:231});
    assert(node.includes('unmanned '+{NO_DATA:'off',CAUTION:'warn',NORMAL:'normal',CRITICAL:'bad'}[expected]));
  }
  if(pageKey==='equipment'){
    f.setData({summary:{totalNocs:4},stations:[],equipments:devices,statusCodes:[]});
    assert.equal(f.getArea(),'PLATFORM');assert.deepEqual(Array.from(f.filteredEquipment(),x=>x.eqpmntSn),[1]);
    assert(f.equipmentTable().includes('aria-pressed="true" onclick="setPidsArea(\'PLATFORM\')">승강장 표시장치'));
    assert(!f.equipmentTable().includes('기타 장비'));
    for(const [area,ids] of [['LOBBY',[2]],['CONTROL',[3]],['ETC',[4]],['ALL',[1,2,3,4]]]){
      c.setPidsArea(area);assert.equal(f.getArea(),area);assert.deepEqual(Array.from(f.filteredEquipment(),x=>x.eqpmntSn).sort(),ids);
    }
    c.setPidsArea('');assert.equal(f.getArea(),'ALL');
  }
}
console.log('PASS all five facility route/selected bar and PIDS five filters incl actual default');

const hex=read('css/tnms/planner-dashboard-system/app.js');
const els=new Map();
const doc={getElementById:id=>{if(!els.has(id))els.set(id,element());return els.get(id);},createElement:()=>element()};
const hc=context(doc);
const palette=hex.slice(hex.indexOf('  const statusPalette'),hex.indexOf('  const selectedStyle'));
const norm=hex.slice(hex.indexOf('  function normalizeStatusCode'),hex.indexOf('  function translucent'));
const helpers=hex.slice(hex.indexOf('  function statusLabel'),hex.indexOf('  function updateDetails'));
const status=hex.slice(hex.indexOf('  function dashboardStatus'),hex.indexOf('  function applySystemStations'));
vm.runInContext("let currentSystem='SCADA',currentSystemCode='SCADA_SEC';const normalizedStationName=x=>x;"+palette+norm+helpers+status+"\nwindow.test={renderDetail,dashboardStatus,statusTone,normalizeStatusCode};",hc);
const ht=hc.test;
assert.equal(ht.statusTone('NO_DATA'),'unknown');assert.equal(ht.statusTone('OFFLINE'),'warning');assert.equal(ht.statusTone('UNKNOWN'),'warning');
assert.equal(ht.normalizeStatusCode(ht.normalizeStatusCode('NO_DATA')),'NO_DATA');
const station={name:'서울역',stnCd:'AREX01',status:'unknown',loaded:true};
ht.renderDetail(station,{devices:[],faults:[]},false);
assert.equal(els.get('detailStatusChip').textContent,'등록 장비 없음');assert.equal(els.get('detailStatusChip').className,'status-chip unknown');
assert.equal(els.get('detailFaults').children.at(-1).textContent,'등록 장비 없음');
ht.renderDetail({...station,status:'warning'},{devices:[{sttsCd:'CAUTION'}],faults:[]},false);
assert.equal(els.get('detailStatusChip').textContent,'주의');
assert.equal(els.get('detailFaults').children.at(-1).textContent,'현재 수신된 장애가 없습니다.');
console.log('PASS hex detail zero-device and caution, no-fault rendering without undefined variable');
