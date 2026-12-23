const assert=require('assert'), vm=require('vm'), fs=require('fs');
const base=require('path').resolve(__dirname,'../src/main/webapp')+'/';
const document={
 addEventListener(){},getElementById(){return null},querySelectorAll(){return []},
 createElement(tag){const item={rows:[]};Object.defineProperty(item,'innerHTML',{set(s){const cells=Array.from(s.matchAll(/<td(?:\s[^>]*)?>([\s\S]*?)<\/td>/gi),m=>({textContent:m[1].replace(/<[^>]+>/g,'').trim()}));this.rows=[{cells}];}});return item}
};
const ctx={document,window:null,console,location:{search:'',origin:'http://test'},URLSearchParams,Intl,Map,Set,MutationObserver:class{observe(){}},queueMicrotask(){},setInterval(){},clearInterval(){},requestAnimationFrame(){},TNMS_CONFIG:{pageKey:'systems'}};
ctx.window=ctx;vm.createContext(ctx);
function load(path,inject=''){let js=fs.readFileSync(base+path,'utf8');if(inject)js=js.replace(/\}\)\(window\);\s*$/m,inject+'\n})(window);');vm.runInContext(js,ctx,{filename:path});}
load('js/tnms/common/tnms-common.js', 'global.__sortTest={tableSortStates,tableSortAdapters,applyTableSorts};');
assert.equal(ctx.compareTableValues('20','3'),17);
assert.equal(ctx.compareTableValues('3.5%','12%'),-8.5);
assert.equal(ctx.compareTableValues('심각','주의'),-1);
load('js/tnms/pages/facility/facility.js','global.__facilityTest={setData:d=>currentData=d,sort:(index,dir)=>facilitySort={index,dir},filter:v=>facilityStatus=v,filteredEquipment,table:equipmentTable,normalizeStatusCode,statusType,stationRouteStatus};');
const f=ctx.__facilityTest;
const devices=[
 {eqpmntSn:1,emsId:1,gatewayDeviceId:'D1',eqpmntNm:'A 정상',sttsCd:'NORMAL',lastRspnsDt:'2026-12-22 17:00:00',cntnYn:'Y'},
 {eqpmntSn:2,emsId:1,gatewayDeviceId:'D2',eqpmntNm:'B 주의 이전',sttsCd:'CAUTION',lastRspnsDt:'2026-12-22 15:00:00',cntnYn:'N'},
 {eqpmntSn:3,emsId:1,gatewayDeviceId:'D3',eqpmntNm:'C 심각',sttsCd:'CRITICAL',lastRspnsDt:'2026-12-22 13:00:00',cntnYn:'Y'},
 {eqpmntSn:4,emsId:1,gatewayDeviceId:'D4',eqpmntNm:'D 주의 최신',sttsCd:'OFFLINE',lastRspnsDt:'2026-12-22 16:00:10',cntnYn:'N'}
];
f.setData({equipments:devices,summary:{totalNocs:4,cautionNocs:2,normalNocs:1,criticalNocs:1},stations:[],statusCodes:[]});
function ids(){return Array.from(f.filteredEquipment(),x=>x.eqpmntSn);}
assert.deepEqual(ids(),[3,4,2,1]);assert.equal(f.normalizeStatusCode('UNKNOWN'),'CAUTION');
assert.equal(f.statusType('OFFLINE'),'warn');assert.equal(f.stationRouteStatus({totalNocs:0,sttsCd:'NO_DATA'}).type,'off');
f.sort(4,1);assert.deepEqual(ids(),[1,2,3,4]);f.sort(4,-1);assert.deepEqual(ids(),[4,3,2,1]);f.filter('CAUTION');assert.deepEqual(ids(),[4,2]);f.filter('');
const html=f.table();assert(!html.includes('>통신단절</option>'));assert(html.includes('tnms-sort-button'));assert(html.includes('data-sort-managed'));
console.log('PASS facility severity/time, full-array order, ascending/descending, caution filter, markup');
const a=ctx.__sortTest;a.tableSortStates.set('facilityHistory',{index:5,dir:-1});
assert.equal(ctx.tnmsSortParams('facilityHistory').sortKey,'started');assert.equal(ctx.tnmsSortParams('facilityHistory').sortDir,'DESC');
console.log('PASS server sort key/dir');
const map=fs.readFileSync(base+'css/tnms/planner-dashboard-map/app.js','utf8');
const subset=map.slice(map.indexOf('function normalizeStatusCode(code)'),map.indexOf('function applyRouteStatus'));
vm.runInContext(subset+'\nwindow.__map={normalizeStatusCode,applyStatusClass};',ctx);
const classes=new Set();
const control={classList:{remove(...x){x.forEach(y=>classes.delete(y))},add(x){classes.add(x)}}};
ctx.__map.applyStatusClass(control,'OFFLINE',true,true);assert(classes.has('db-warning'));
ctx.__map.applyStatusClass(control,'NORMAL',true,true);assert(classes.has('db-normal'));
ctx.__map.applyStatusClass(control,'NO_DATA',true,false);assert(classes.has('db-mnls'));
console.log('PASS unmanned map warning/normal/no-device transitions');
const sys=fs.readFileSync(base+'css/tnms/planner-dashboard-system/app.js','utf8'),fn=sys.slice(sys.indexOf('  function dashboardStatus(code)'),sys.indexOf('  function applySystemStations'));
vm.runInContext(fn+'\nwindow.__hex=dashboardStatus;',ctx);
assert.equal(ctx.__hex('OFFLINE'),'warning');assert.equal(ctx.__hex('NO_DATA'),'unknown');
console.log('PASS hexagon status conversion');
