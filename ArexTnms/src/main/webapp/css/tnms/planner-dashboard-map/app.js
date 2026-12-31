const mapWrap = document.getElementById('routeMap');
const mapScene = document.getElementById('mapScene');
const panel = document.getElementById('detailPanel');
const closeButton = document.getElementById('closePanel');
const detailTitle = document.getElementById('detailTitle');
const detailSummary = document.getElementById('detailSummary');

const stationButtons = [...document.querySelectorAll('.station-select')];
const nodeHotspots = [...document.querySelectorAll('.node-hotspot')];
const watchButtons = [...document.querySelectorAll('.watch-chip')];
const routeNodes = [...document.querySelectorAll('.route-node')];

let selectedLocation = '김포공항';
let selectedControl = null;
let openTimer = null;
let pulseTimer = null;

const watchPoints = new Set(['기지SS','차량기지','운서SSP','SIG2','청라SSP','통신통제실','계양SS']);

/** 선택된 역사/감시지점의 화면 표시명. DB 조회 키는 변경하지 않음.
 * @param {string} name 역사명 또는 감시지점 DB명
 * @returns {string} 대시보드 표시용 이름
 */
function titleFor(name) {
  if (name === '통신통제실') return '본사';
  if (watchPoints.has(name)) return name;
  return name.endsWith('역') ? name : `${name}역`;
}

function normalizeStationName(value) {
  return String(value || '').trim().replace(/역$/, '');
}
function findDashboardStation(name) {
  const target = normalizeStationName(name);
  return (window.TNMS_DASHBOARD_DATA && window.TNMS_DASHBOARD_DATA.stations || []).find(item => normalizeStationName(item.stnNm) === target) || null;
}
function summaryFor(name) {
  const station = findDashboardStation(name);
  if (!station) return '전체 시스템 상태를 조회 중입니다.';
  if (Number(station.totalNocs||0)<=0) return '등록장비 0 · 등록 장비 없음';
  return `등록장비 ${station.totalNocs || 0} · ${dashboardPalette.NORMAL.label} ${station.normalNocs || 0} · ${dashboardPalette.CAUTION.label} ${station.cautionNocs || 0} · ${dashboardPalette.CRITICAL.label} ${station.criticalNocs || 0}`;
}

function setPanelContent(name) {
  detailTitle.textContent = titleFor(name);
  detailSummary.textContent = summaryFor(name);
  const station=findDashboardStation(name), status=station?aggregateStatusCode(station):'NO_DATA';
  panel.querySelector('.big-status').style.background=(dashboardPalette[status]||dashboardPalette.NO_DATA).color;
}

function clearSelectionVisuals() {
  stationButtons.forEach(btn => btn.classList.remove('station-selected','active'));
  nodeHotspots.forEach(btn => btn.classList.remove('is-pulsing'));
  watchButtons.forEach(btn => btn.classList.remove('point-active'));
  routeNodes.forEach(node => node.classList.remove('selected-node'));
}

function markRouteNode(name) {
  routeNodes.forEach(node => {
    if (node.dataset.node === name) node.classList.add('selected-node');
  });
}

function pulseStation(name) {
  const station = stationButtons.find(btn => btn.dataset.location === name);
  const hotspot = nodeHotspots.find(btn => btn.dataset.location === name);
  if (station) station.classList.add('station-selected','active');
  if (hotspot) hotspot.classList.add('is-pulsing');
  markRouteNode(name);
}

function pulseWatchPoint(name) {
  const chip = watchButtons.find(btn => btn.dataset.location === name);
  if (chip) chip.classList.add('point-active');
}

function updateAria(open) {
  panel.setAttribute('aria-hidden', String(!open));
  [...stationButtons, ...nodeHotspots, ...watchButtons].forEach(control => {
    control.setAttribute('aria-expanded', String(open && control.dataset.location === selectedLocation));
    control.setAttribute('aria-controls', 'detailPanel');
  });
}

function openLocation(name, control) {
  clearTimeout(openTimer);
  clearTimeout(pulseTimer);

  selectedLocation = name;
  selectedControl = control || null;
  clearSelectionVisuals();
  setPanelContent(name);
  applyStationDetail([],true);

  if (watchPoints.has(name)) pulseWatchPoint(name);
  else pulseStation(name);

  // 상세 패널은 클릭 즉시 grid의 우측 열로 열고, 지도 높이는 유지한 채 가로 영역만 재배치한다.
  // 노선 SVG 자체는 별도 좌표계를 유지해 역명/역 간격 가독성이 무너지지 않는다.
  panel.classList.add('open');
  mapWrap.classList.add('panel-open');
  updateAria(true);
  updateMapSceneShift(true);

  const station = findDashboardStation(name);
  if (station && window.parent !== window) {
    window.parent.postMessage({source:'tnms-planner',type:'station-detail',stnCd:station.stnCd}, location.origin);
  }

  pulseTimer = window.setTimeout(() => {
    nodeHotspots.forEach(btn => btn.classList.remove('is-pulsing'));
    routeNodes.forEach(node => node.classList.remove('selected-node'));
  }, 930);
}

function closePanel({ returnFocus = false } = {}) {
  clearTimeout(openTimer);
  clearTimeout(pulseTimer);
  panel.classList.remove('open');
  mapWrap.classList.remove('panel-open');
  updateMapSceneShift(false);
  clearSelectionVisuals();
  updateAria(false);

  if (returnFocus && selectedControl) selectedControl.focus();
}

stationButtons.forEach(button => {
  button.addEventListener('click', () => openLocation(button.dataset.location, button));
  button.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      openLocation(button.dataset.location, button);
    }
  });
});
nodeHotspots.forEach(button => {
  button.addEventListener('click', () => openLocation(button.dataset.location, button));
});
watchButtons.forEach(button => {
  button.addEventListener('click', () => openLocation(button.dataset.location, button));
});

closeButton.addEventListener('click', () => closePanel({ returnFocus: true }));

document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && panel.classList.contains('open')) {
    closePanel({ returnFocus: true });
  }
});

updateAria(false);

/* 지도 상세 패널은 grid의 두 번째 열로 열고 닫는다.
   노선 자체를 scale/translate하지 않아 역사 간격과 라벨 가독성을 유지한다. */
function updateMapSceneShift(open) {
  if (!mapWrap) return;
  mapWrap.classList.toggle('panel-open', !!open);
}

/**
 * 기본/확장 모드 및 우측 상세 패널 유무에 따른 지도 SVG의 X·Y 배율을
 * 각각 역보정한다. 외곽 노선/배경은 기존 축척을 유지하고, 역사 원형·역명
 * 및 지도 외 감시지점 라벨만 CSS 픽셀 크기를 일정하게 보이도록 함.
 * @param {void} 없음 — 지도 SVG의 실제 표시 크기를 읽음
 * @returns {void} CSS 배율변수 변경 후 가까운 역사 라벨의 간격 재계산
 */
function syncDashboardMapNodeAspect() {
  const svg = document.querySelector('.route-svg');
  if (!svg || !mapWrap || !svg.viewBox) return;
  const rect = svg.getBoundingClientRect();
  const vb = svg.viewBox.baseVal;
  if (!(rect.width > 0 && rect.height > 0 && vb.width > 0 && vb.height > 0)) return;
  const svgScaleX = rect.width / vb.width;
  const svgScaleY = rect.height / vb.height;
  const invX = 1 / svgScaleX;
  const invY = 1 / svgScaleY;
  mapWrap.style.setProperty('--tnms-marker-inverse-x', String(invX));
  mapWrap.style.setProperty('--tnms-marker-inverse-y', String(invY));
  // 기존 다른 지도 스타일과의 호환: 새로운 라벨은 각 축을 따로 역보정함.
  mapWrap.style.setProperty('--tnms-node-xfix', String(svgScaleY / svgScaleX));
  maintainMapStationLabelGaps(svgScaleY);
}

/**
 * 역사 라벨과 마커 사이의 실제 화면(px) 간격을 모든 역사에서 최소 14px 유지한다.
 * SVG는 모드별로 가로·세로 배율이 달라지므로 좌표를 추정하지 않고 DOM 실제 경계를 측정한다.
 * 기존 SVG 원본 좌표는 data-original-y에 보관하여 선택·창크기 변경 시 이동이 누적되지 않도록 한다.
 * @param {number} svgScaleY SVG 사용자 좌표 1단위에 대한 화면 Y축 픽셀 배율
 * @returns {void} 겹치거나 지나치게 가까운 역사 라벨의 y 좌표만 보정함
 */
function maintainMapStationLabelGaps(svgScaleY) {
  if (!(svgScaleY > 0)) return;
  const minGapPx = 14;
  const candidates = [];

  // 이전 계산 결과를 초기화한 다음 실제 CSS 렌더링 사각형을 측정한다.
  stationButtons.forEach(function(group) {
    const marker = group.querySelector('.route-node');
    const label = group.querySelector('foreignObject');
    if (!marker || !label) return;
    if (!label.hasAttribute('data-original-y')) {
      label.setAttribute('data-original-y', label.getAttribute('y'));
    }
    label.setAttribute('y', label.getAttribute('data-original-y'));
    candidates.push({marker:marker, label:label});
  });

  candidates.forEach(function(item) {
    const baseY = Number(item.label.getAttribute('data-original-y'));
    if (!Number.isFinite(baseY)) return;
    const markerBox = item.marker.getBoundingClientRect();
    const labelBox = item.label.getBoundingClientRect();
    if (!(markerBox.width > 0 && markerBox.height > 0 && labelBox.width > 0 && labelBox.height > 0)) return;

    const above = baseY < 0;
    const gapPx = above
      ? markerBox.top - labelBox.bottom
      : labelBox.top - markerBox.bottom;
    const gapTarget=item.marker.dataset.node==='디지털미디어시티'
      ? Math.max(minGapPx,56*svgScaleY-markerBox.height/2+8) : minGapPx;
    if (gapPx >= gapTarget) return;

    const moveSvgY = (gapTarget - gapPx) / svgScaleY * (above ? -1 : 1);
    item.label.setAttribute('y', (baseY + moveSvgY).toFixed(3));
  });
}
if (typeof ResizeObserver !== 'undefined' && mapScene) {
  new ResizeObserver(syncDashboardMapNodeAspect).observe(mapScene);
}
window.addEventListener('resize', syncDashboardMapNodeAspect);
syncDashboardMapNodeAspect();

document.querySelectorAll('.nav-item').forEach(function(item){
  item.addEventListener('click',function(){
    const keyMap={'대시보드':'dashboard','설비관리':'systems','장애관리':'faults','성능관리':'performance','연동관리':'cycle','보고서':'reports','운영관리':'users','설정':'settings'};
    const label=(item.querySelector('span:last-child')||item).textContent.trim();
    parent.postMessage({source:'tnms-planner',type:'navigate',key:keyMap[label]||'dashboard'},location.origin);
  });
});

function dashboardStatusClass(code) {
  code = normalizeStatusCode(code);
  if (code === 'CRITICAL') return 'danger';
  if (code === 'CAUTION' || code === 'WARNING') return 'warn';
  if (code === 'NORMAL') return 'success';
  return 'off';
}
function normalizeStatusCode(code){
  if (['WARNING','OFFLINE','UNKNOWN'].includes(code)) return 'CAUTION';
  return ['NORMAL','CAUTION','CRITICAL','NO_DATA'].includes(code) ? code : 'NO_DATA';
}
function aggregateStatusCode(item){
  // No monitored device is different from a monitored device with no PING.
  return Number(item&&item.totalNocs||0)>0 ? normalizeStatusCode(item.sttsCd) : 'NO_DATA';
}
function applyStatusClass(control, statusCode, fixedMnls, hasDevices){
  control.classList.remove('db-normal','db-warning','db-critical','db-offline','db-unknown','db-mnls');
  const code = hasDevices ? normalizeStatusCode(statusCode) : 'NO_DATA';
  if (fixedMnls && !hasDevices) {
    control.classList.add('db-mnls');
    return;
  }
  control.classList.add(code === 'CRITICAL' ? 'db-critical' : code === 'CAUTION' ? 'db-warning' : code === 'NO_DATA' ? 'db-unknown' : 'db-normal');
}
function applyRouteStatus(name, statusCode, hasDevices){
  const code = hasDevices ? normalizeStatusCode(statusCode) : 'NO_DATA';
  routeNodes.filter(node => node.dataset.node === name).forEach(function(node){
    node.classList.remove('db-normal','db-warning','db-critical','db-offline','db-unknown','db-no-devices');
    node.classList.add(code === 'CRITICAL' ? 'db-critical' : code === 'CAUTION' ? 'db-warning' : code === 'NO_DATA' ? 'db-unknown' : 'db-normal');
    if(code==='NO_DATA'&&!hasDevices)node.classList.add('db-no-devices');
    const group=node.closest('.station-hit');
    if(group){
      group.classList.toggle('tnms-critical-station',code==='CRITICAL');
      group.classList.toggle('tnms-warning-station',code==='CAUTION');
      group.classList.remove('tnms-offline-station');
      if(!group.querySelector('.tnms-fault-middle')){
        const middle=document.createElementNS('http://www.w3.org/2000/svg','circle');
        middle.setAttribute('class','tnms-fault-middle');middle.setAttribute('r','11');middle.setAttribute('aria-hidden','true');
        node.after(middle);
      }
      if(!group.querySelector('.tnms-fault-core')){
        const core=document.createElementNS('http://www.w3.org/2000/svg','circle');
        core.setAttribute('class','tnms-fault-core');core.setAttribute('r','6');core.setAttribute('aria-hidden','true');
        group.querySelector('.tnms-fault-middle').after(core);
      }
    }
  });
}
const dashboardPalette={
  NORMAL:{label:'정상',color:'#10A05D'},CAUTION:{label:'주의',color:'#FF9418'},
  CRITICAL:{label:'심각',color:'#FF2B22'},NO_DATA:{label:'등록 장비 없음',color:'#718096'}
};
function hexToRgba(hex,alpha){
  const value=String(hex||'').replace('#','');
  if(!/^[0-9a-f]{6}$/i.test(value))return `rgba(113,128,150,${alpha})`;
  const n=parseInt(value,16);
  return `rgba(${(n>>16)&255},${(n>>8)&255},${n&255},${alpha})`;
}
function setStatusSoftColors(root){
  [['normal','NORMAL'],['warning','CAUTION'],['critical','CRITICAL'],['unknown','NO_DATA']].forEach(function(pair){
    const color=dashboardPalette[pair[1]].color;
    root.setProperty(`--${pair[0]}-color`,color);
    root.setProperty(`--${pair[0]}-soft`,hexToRgba(color,.07));
    root.setProperty(`--${pair[0]}-chip`,hexToRgba(color,.13));
    root.setProperty(`--${pair[0]}-border`,hexToRgba(color,.32));
  });
}
function applyDashboardPalette(items){
  const hasCaution=(items||[]).some(item=>item.comCd==='CAUTION');
  (items||[]).forEach(function(item){
    if(['UNKNOWN','OFFLINE','NO_DATA'].includes(item.comCd)||(item.comCd==='WARNING' && hasCaution))return;
    const code=normalizeStatusCode(item.comCd);
    if(!dashboardPalette[code])return;
    if(/^#[0-9a-f]{6}$/i.test(item.ext1Cn||''))dashboardPalette[code].color=item.ext1Cn.toUpperCase();
    if(item.comCdNm)dashboardPalette[code].label=item.comCdNm;
  });
  const root=document.documentElement.style;
  root.setProperty('--green',dashboardPalette.NORMAL.color);
  root.setProperty('--orange',dashboardPalette.CAUTION.color);
  root.setProperty('--red',dashboardPalette.CRITICAL.color);
  root.setProperty('--unknown',dashboardPalette.NO_DATA.color);
  setStatusSoftColors(root);
  const legend=document.querySelector('.legend');
  if(legend){
    const ordered=(items||[])
      .filter(x=>!['UNKNOWN','OFFLINE','NO_DATA'].includes(x.comCd)&&!(x.comCd==='WARNING' && hasCaution))
      .map(x=>normalizeStatusCode(x.comCd))
      .filter((code,index,list)=>dashboardPalette[code]&&list.indexOf(code)===index);
    const codes=ordered.length?ordered:['CRITICAL','CAUTION','NORMAL'];
    legend.innerHTML=codes.map(code=>`<span><i class="dot" style="background:${dashboardPalette[code].color}"></i>${dashboardPalette[code].label}</span>`).join('');
  }
}
let mapAlertsDismissed=false;
function sendFacilityLink(linkSysCd,stnCd,emsId,deviceId){
  parent.postMessage({source:'tnms-planner',type:'facility-link',linkSysCd,stnCd,emsId,deviceId},location.origin);
}
function bindFacilityLink(control,activate){
  control.addEventListener('click',activate);
  control.addEventListener('keydown',e=>{
    if(e.key==='Enter'||e.key===' '){e.preventDefault();activate();}
  });
}
document.querySelectorAll('.system-row[data-facility]').forEach(card=>{
  bindFacilityLink(card,()=>{
    const station=findDashboardStation(selectedLocation);
    if(station)sendFacilityLink(card.dataset.facility,station.stnCd);
  });
});
document.getElementById('dismissAlerts').addEventListener('click',()=>{
  mapAlertsDismissed=true;
  document.getElementById('mapAlerts').hidden=true;
  parent.postMessage({source:'tnms-planner',type:'dismiss-map-alerts'},location.origin);
});
function renderMapAlerts(rows, failed) {
  const box=document.getElementById('mapAlerts');
  if(!box)return;
  if(mapAlertsDismissed){box.hidden=true;return;}
  const head=box.querySelector('.map-alert-count'), list=box.querySelector('.map-alert-list');
  if(failed){
    box.hidden=false;
    head.textContent=list.childElementCount?'조회 실패 · 이전 알림 표시 중':'현재 알림 조회 실패';
    return;
  }
  if(!Array.isArray(rows)||!rows.length){
    box.hidden=true;
    list.replaceChildren();
    head.textContent='';
    return;
  }
  const critical=rows.filter(r=>r.severity==='CRITICAL').length;
  const title='심각 '+critical+'건 · 주의 '+(rows.length-critical)+'건';
  if(head.textContent!==title)head.textContent=title;
  const fragment=document.createDocumentFragment();
  rows.forEach(r=>{
    const row=document.createElement('div');
    const severe=r.severity==='CRITICAL';
    row.className='map-alert-row '+(severe?'severe':'caution');
    const stamp=r.occurredAt || (r.lastPingAt?'최근 수신 '+r.lastPingAt:'발생시각 미확인');
    [severe?'심각':'주의',r.stationName,r.deviceName,r.alertText,stamp].forEach(value=>{
      const cell=document.createElement('span');
      cell.textContent=value||'-';
      row.appendChild(cell);
    });
    row.setAttribute('role','link');
    row.tabIndex=0;
    row.title='설비관리 장비 상세 보기';
    bindFacilityLink(row,()=>sendFacilityLink(r.linkSysCd,r.stnCd,r.emsId,r.deviceId));
    fragment.appendChild(row);
  });
  const scroll=list.scrollTop;
  box.hidden=false;
  list.replaceChildren(fragment);
  list.scrollTop=scroll;
}

function applyDashboardData(data) {
  window.TNMS_DASHBOARD_DATA = data || {systems:[],stations:[]};
  applyDashboardPalette(window.TNMS_DASHBOARD_DATA.statusCodes);
  renderMapAlerts(window.TNMS_DASHBOARD_DATA.mapAlerts, window.TNMS_DASHBOARD_DATA.mapAlertsError);
  (window.TNMS_DASHBOARD_DATA.systems || []).forEach(function(item){
    const card=document.querySelector('[data-system-code="'+item.linkSysCd+'"]');
    if (!card) return;
    const total=card.querySelector('strong'), urgent=card.querySelector('.urgent');
    if(total) total.textContent=String(item.totalNocs || 0).padStart(3,'0');
    if(urgent) urgent.textContent='긴급 '+String(item.criticalNocs || 0).padStart(2,'0');
  });
  (window.TNMS_DASHBOARD_DATA.stations || []).forEach(function(item){
    const controls=[...stationButtons,...watchButtons].filter(x=>x.dataset.location===item.stnNm);
    controls.forEach(function(control){
      const fixedMnls = item.mnlsStnYn === 'Y' && control.classList.contains('watch-chip');
      applyStatusClass(control, item.sttsCd, fixedMnls, Number(item.totalNocs||0)>0);
    });
    if (item.mnlsStnYn !== 'Y') applyRouteStatus(item.stnNm, item.sttsCd, Number(item.totalNocs||0)>0);
  });
}
function applyStationDetail(items,loading) {
  const rows=[...document.querySelectorAll('.system-list .system-row')];
  const order=['EMS_TX','EMS_PIDS','SCADA_SEC','PBX','VMS'];
  rows.forEach(function(row,index){
    const item=(items||[]).find(x=>x.linkSysCd===order[index]);
    if(!item){row.classList.remove("danger","warn","success");row.classList.add("off");row.querySelector("small").textContent=loading?"조회 중":"수집 정보 없음";row.querySelector("em").textContent=loading?"조회 중":"-";return;}
    row.classList.remove('danger','warn','success','off');
    const code=aggregateStatusCode(item);
    row.classList.add(dashboardStatusClass(code));
    const small=row.querySelector('small'), em=row.querySelector('em');
    if(small)small.textContent='등록 '+(item.totalNocs||0)+' · '+dashboardPalette.NORMAL.label+' '+(item.normalNocs||0)+' · '+dashboardPalette.CAUTION.label+' '+(item.cautionNocs||0)+' · '+dashboardPalette.CRITICAL.label+' '+(item.criticalNocs||0);
    if(em)em.textContent=(dashboardPalette[code]||dashboardPalette.NO_DATA).label;
  });
}
window.addEventListener('message',function(event){
  if(event.source!==parent||event.origin!==location.origin||!event.data||event.data.source!=='tnms-shell')return;
  if(event.data.type==='dashboard-state'){
    if(event.data.resetDismissal)mapAlertsDismissed=false;
    if(event.data.alertsDismissed)mapAlertsDismissed=true;
    document.body.classList.toggle('dashboard-expanded',event.data.mode==='expanded');
    document.body.classList.toggle('dashboard-basic',event.data.mode!=='expanded');
    document.body.classList.toggle('dashboard-dark',event.data.theme==='dark');
    if(event.data.data){applyDashboardData(event.data.data);if(panel.classList.contains("open")){setPanelContent(selectedLocation);const station=findDashboardStation(selectedLocation);if(station)parent.postMessage({source:"tnms-planner",type:"station-detail",stnCd:station.stnCd},location.origin);}}
  }
  if(event.data.type==='station-detail'){const station=findDashboardStation(selectedLocation);if(panel.classList.contains('open')&&station&&station.stnCd===event.data.stnCd)applyStationDetail(event.data.data);}
});
