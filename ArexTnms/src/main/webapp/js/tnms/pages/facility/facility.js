(function (global) {
  'use strict';

  const PAGE_KEY = (global.TNMS_CONFIG || {}).pageKey || 'systems';
  const CONFIGS = {
    systems:   {linkSysCd:'EMS_TX',   name:'전송설비',             shortName:'전송',   eqpmntSeCd:'TRANSMISSION'},
    equipment: {linkSysCd:'EMS_PIDS', name:'행선안내설비',         shortName:'행선안내', eqpmntSeCd:'PIDS'},
    scada:     {linkSysCd:'SCADA_SEC',name:'SCADA 출입보안설비',   shortName:'SCADA',  eqpmntSeCd:'SCADA'},
    switch:    {linkSysCd:'PBX',      name:'전화교환설비',          shortName:'교환기',  eqpmntSeCd:'PBX'},
    cctv:      {linkSysCd:'VMS',      name:'영상감시설비(CCTV)',   shortName:'CCTV',   eqpmntSeCd:'CCTV'}
  };
  const config = CONFIGS[PAGE_KEY] || CONFIGS.systems;
  let PAGE_SIZE = 20;
  let currentStation = new URLSearchParams(location.search).get('stnCd') || '';
  let currentData = {stations:[], equipments:[], summary:{}, statusCodes:[], lseCandidates:[], equipmentLinks:[], scadaEvents:[], equipmentClassifications:[]};
  let currentPage = 1;
  let loadRevision = 0;
  let openingEquipment = false;
  let alarmHistoryRevision = 0;
  let pidsArea = 'PLATFORM'; // 행선안내 기본 탭 (분류값은 DB에서 조회)
  let facilityStatus = '';
  let facilityKeyword = '';
  let facilityType = '';
  let facilityProcess = '';
  let alarmHistoryTotal=0, alarmHistorySize=20;
  let activeFaultByDevice=new Map();
  let alarmExpanded = true;
  let recentAlarmRows = [], recentAlarmError = false;
  let alarmHistoryRows = [], alarmHistoryFilters = {}, alarmHistoryPage = 1;
  let transmissionTab = 'list'; // 전송설비 Figma 상세목록 / 통신통제실 / IP MPLS망

  /**
   * 기존 /facility/data.ajax 의 statusCodes(ext1Cn)를 통해 관리자가 지정한 상태 색상을 반환한다.
   * @param {'normal'|'warn'|'bad'|'off'} type 공통 화면 상태 유형
   * @returns {string} DB 색상(#RRGGBB), 데이터 미수신 시 현재 DB 정의의 기본 색상
   */
  function statusColor(type) {
    const codes={normal:'NORMAL',warn:'CAUTION',bad:'CRITICAL',off:'UNKNOWN'};
    const defaults={normal:'#3F9E00',warn:'#DB8B00',bad:'#FF0000',off:'#A1A1A1'};
    const code=codes[type]||'UNKNOWN';
    const item=(currentData.statusCodes||[]).find(x=>normalizeStatusCode(x.comCd)===code);
    const hex=String(item && item.ext1Cn || '').trim();
    return /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : defaults[type]||defaults.off;
  }

  /**
   * 색상 값을 CSS 변수로 전달한다. DB 값을 검증하여 HTML 스타일 인젝션을 방지한다.
   * @param {'normal'|'warn'|'bad'|'off'} type 상태 유형
   * @returns {string} 안전한 인라인 스타일 속성
   */
  function statusColorAttr(type) {
    return `style="--tnms-status-color:${statusColor(type)}"`;
  }

  /**
   * 장비 상태 텍스트를 기존 상태 코드에 맞게 보여준다.
   * @param {Object} item com_device_info 상태가 포함된 조회 결과
   * @returns {string} 사용자 표시용 상태명
   */
  function deviceStatusText(item) {
    const code=normalizeStatusCode(item && item.sttsCd);
    if(code==='OFFLINE')return '통신단절';
    if(code==='UNKNOWN')return '미확인';
    return statusLabel(item);
  }

  function n(value) { return Number(value || 0); }
  function safe(value, fallback) { return global.escapeHtml(value == null || value === '' ? (fallback == null ? '-' : fallback) : value); }
  function normalizeStatusCode(code) {
    code = String(code || 'UNKNOWN').toUpperCase();
    if (code === 'WARNING') return 'CAUTION';
    if (code === 'NO_DATA') return 'UNKNOWN';
    return code;
  }
  function statusType(code) {
    code = normalizeStatusCode(code);
    if (code === 'CRITICAL') return 'bad';
    if (code === 'CAUTION') return 'warn';
    if (code === 'OFFLINE' || code === 'UNKNOWN') return 'off';
    return 'normal';
  }
  function codeLabel(code) {
    const normalized = normalizeStatusCode(code);
    const item = (currentData.statusCodes || []).find(x => normalizeStatusCode(x.comCd) === normalized);
    if (item && item.comCdNm) return item.comCdNm;
    return {NORMAL:'정상', CAUTION:'주의', CRITICAL:'장애', OFFLINE:'PING 실패', UNKNOWN:'상태 미확인'}[normalized] || normalized;
  }
  function statusLabel(item) { return (item && item.sttsNm) || codeLabel(item && item.sttsCd); }
  function stationName() {
    if (!currentStation) return '전체 역사';
    const station = (currentData.stations || []).find(x => x.stnCd === currentStation);
    return station ? station.stnNm : currentStation;
  }
  function currentStationData() {
    return (currentData.stations || []).find(x => x.stnCd === currentStation) || null;
  }
  function summaryStatus() {
    const s = currentData.summary || {};
    if (n(s.criticalNocs) > 0) return 'CRITICAL';
    if (n(s.cautionNocs) > 0) return 'CAUTION';
    if (n(s.offlineNocs)>0) return 'OFFLINE';
    if (n(s.unknownNocs)>0) return 'UNKNOWN';
    if (n(s.normalNocs) > 0) return 'NORMAL';
    return 'UNKNOWN';
  }
  function percent(part, total) { return total ? Math.round((part / total) * 1000) / 10 : 0; }
  function avgPing(list) {
    const values = (list || []).filter(x=>x.pingRspnsMs!=null && x.pingRspnsMs!=='').map(x=>Number(x.pingRspnsMs)).filter(x => Number.isFinite(x) && x >= 0);
    if (!values.length) return null;
    return Math.round(values.reduce((a,b) => a+b, 0) / values.length);
  }
  function jsonArg(value) { return JSON.stringify(String(value == null ? '' : value)); }

  /**
   * Figma 역사 노선 배치를 위한 화면 전용 좌표 목록.
   * @type {Array<{stnCd:string, lane:string, x:number}>}
   * 실제 역사명/상태/장애건수는 이 목록이 아닌 /facility/data.ajax 응답으로 표시한다.
   * 위치 식별자는 com_stn_info.STN_CD를 사용하며 DB 구조 및 데이터를 변경하지 않는다.
   */
  const STATION_ROUTE_POSITIONS = [
    {stnCd:'AREX01',lane:'upper',x:231}, // 서울역
    {stnCd:'AREX02',lane:'upper',x:356}, // 공덕
    {stnCd:'AREX03',lane:'upper',x:486}, // 홍대입구
    {stnCd:'AREX04',lane:'upper',x:620}, // 디지털미디어시티
    {stnCd:'AREX05',lane:'upper',x:755}, // 마곡나루
    {stnCd:'AREX06',lane:'upper',x:922}, // 김포공항
    {stnCd:'MNLS07',lane:'upper',x:1084}, // 계양SS
    {stnCd:'AREX07',lane:'upper',x:1207}, // 계양
    {stnCd:'AREX08',lane:'upper',x:1324}, // 검암
    {stnCd:'MNLS06',lane:'upper',x:1444}, // DB: 통신통제실, Figma: 본사 (매핑 미확정)
    {stnCd:'AREX09',lane:'upper',x:1590}, // 청라국제도시
    {stnCd:'MNLS02',lane:'lower',x:198}, // 차량기지
    {stnCd:'MNLS01',lane:'lower',x:361}, // 기지SS
    {stnCd:'AREX14',lane:'lower',x:511}, // 인천공항2터미널
    {stnCd:'AREX13',lane:'lower',x:646}, // 인천공항1터미널
    {stnCd:'AREX12',lane:'lower',x:810}, // 공항화물청사
    {stnCd:'AREX11',lane:'lower',x:978}, // 운서
    {stnCd:'MNLS03',lane:'lower',x:1132}, // 운서SSP
    {stnCd:'AREX10',lane:'lower',x:1286}, // 영종
    {stnCd:'MNLS04',lane:'lower',x:1433}, // SIG2
    {stnCd:'MNLS05',lane:'lower',x:1590} // 청라SSP
  ];

  /**
   * 역사 DB 상태에서 화면의 색상과 장애 알림 문구를 구성한다.
   * @param {Object} station 역사 현황 API 응답 객체
   * @returns {{type:string, alert:string, description:string}} 상태 표시 정보
   */
  function stationRouteStatus(station) {
    const critical=n(station.criticalNocs), caution=n(station.cautionNocs);
    const status=normalizeStatusCode(station.sttsCd);
    const type=critical>0?'bad':caution>0?'warn':statusType(status);
    const parts=[];
    if(critical>0) parts.push(`장애 ${critical}`);
    if(caution>0) parts.push(`주의 ${caution}`);
    return {type, alert:parts.join(' · '), description:codeLabel(status)};
  }

  /**
   * Figma 노선도 위치에 클릭 가능한 역사·무인국사 1개를 표시한다.
   * @param {Object} station 역사 상태 데이터 (DB 기반)
   * @param {{stnCd:string,lane:string,x:number}} position 화면 전용 배치 정보
   * @returns {string} 역사 버튼 HTML
   */
  function stationRouteNode(station, position) {
    const unmanned=station.mnlsStnYn==='Y';
    const state=stationRouteStatus(station);
    const type=unmanned?'unmanned':state.type;
    const selected=String(currentStation)===String(station.stnCd);
    const coords=(position.x / 1674 * 100).toFixed(4);
    const alert=state.alert ? `<em class="tnms-route-alert ${state.type}">${safe(state.alert,'')}</em>` : '';
    const tooltip=`${station.stnNm} · ${state.description}${state.alert?' · '+state.alert:''}`;
    // Figma에서 축약된 3개 정거장명만 UI 별칭 사용. 식별 및 API 조회는 DB 원본 코드 유지.
    const labels={'AREX04':'DMC','AREX13':'T1','AREX14':'T2'};
    const label=labels[station.stnCd] || station.stnNm;
    return `<button type="button" class="tnms-route-stop ${position.lane} ${type}${selected?' selected':''}" 
      style="left:${coords}%;--tnms-status-color:${statusColor(state.type)}" title="${safe(tooltip,'')}" aria-label="${safe(tooltip,'')}" aria-pressed="${selected?'true':'false'}"
      onclick='selectFacilityStation(${jsonArg(station.stnCd)})'>
      ${alert}<span class="tnms-route-name">${safe(label)}</span><i class="tnms-route-dot" aria-hidden="true"></i>
    </button>`;
  }

  /**
   * 5개 설비관리 공통 역사 현황을 Figma의 연결된 2단 노선도로 표시한다.
   * @returns {string} 현재 API 데이터로 구성한 노선도 HTML
   * 상단 클릭 시 기존 selectFacilityStation(stnCd)를 그대로 호출한다.
   */
  function stationRail() {
    const stations=currentData.stations||[];
    const byCode=new Map(stations.map(station=>[String(station.stnCd),station]));
    const visible=STATION_ROUTE_POSITIONS.filter(p=>byCode.has(p.stnCd));
    const other=stations.filter(station=>!STATION_ROUTE_POSITIONS.some(p=>p.stnCd===String(station.stnCd)));
    return `<section class="planner-card station-status-card tnms-route-card" aria-label="역사 현황">
      <div class="planner-card-head station-card-title"><h3>역사 현황</h3></div>
      <div class="tnms-route-scroll" role="region" aria-label="공항철도 역사 현황 노선" tabindex="0">
        <div class="tnms-route-figure">
          <div class="tnms-route-line upper" aria-hidden="true"></div>
          <div class="tnms-route-line lower" aria-hidden="true"></div>
          <div class="tnms-route-turn" aria-hidden="true"></div>
          <button type="button" class="tnms-route-all${!currentStation?' selected':''}" aria-pressed="${!currentStation?'true':'false'}" onclick="selectFacilityStation('')">전체</button>
          ${visible.map(p=>stationRouteNode(byCode.get(p.stnCd),p)).join('')}
        </div>
      </div>
      ${other.length?`<div class="tnms-route-other"><span>기타 감시지점</span>${other.map(s=>`<button type="button" class="tnms-route-other-stop" onclick='selectFacilityStation(${jsonArg(s.stnCd)})'>${safe(s.stnNm)}</button>`).join('')}</div>`:''}
      <div class="tnms-route-legend" aria-label="장비 상태 범례">
        <span class="normal" ${statusColorAttr('normal')}>정상</span>
        <span class="warn" ${statusColorAttr('warn')}>주의</span>
        <span class="bad" ${statusColorAttr('bad')}>장애</span>
        <span class="off" ${statusColorAttr('off')}>통신단절</span>
      </div>
    </section>`;
  }
  function selectedBar() {
    const station = currentStationData();
    const status = station ? station.sttsCd : summaryStatus();
    const s = currentData.summary || {};
    const critical = n(s.criticalNocs), caution = n(s.cautionNocs), unknown = n(s.unknownNocs)+n(s.offlineNocs);
    const alertParts = [];
    if (critical) alertParts.push(`장애 ${critical}건`);
    if (caution) alertParts.push(`주의 ${caution}건`);
    if (n(s.offlineNocs)) alertParts.push(`PING 실패 ${n(s.offlineNocs)}대`);
    if (n(s.unknownNocs)) alertParts.push(`미확인·수집 지연 ${n(s.unknownNocs)}대`);
    const alertMarkup = alertParts.length
      ? `<span class="facility-alert-pill ${critical?'bad':caution?'warn':'off'}">${safe(alertParts.join(' · '))}</span>`
      : (n(s.totalNocs)>0?`<span class="facility-alert-pill normal">정상</span>`:`<span class="facility-alert-pill off">등록 장비 없음</span>`);
    return `<section class="facility-selected-bar facility-selected-summary"><div class="facility-selected-title"><strong>${safe(stationName())}</strong>${alertMarkup}</div><small>등록장비 ${n(s.totalNocs)}대</small></section>`;
  }
  function metricIcon(type){
    return {fault:'!',link:'↔',perf:'↗'}[type] || '•';
  }
  function metricPanel(title, iconType, body, foot){
    return `<section class="planner-card metric-panel metric-${iconType}"><div class="metric-panel-head"><span class="metric-icon">${metricIcon(iconType)}</span><h3>${safe(title)}</h3></div><div class="metric-panel-body">${body}</div>${foot?`<div class="metric-panel-foot">${foot}</div>`:''}</section>`;
  }
  function overviewLegendItem(cls,label,value){
    return `<span class="metric-list-item ${cls}"><i></i><label>${label}</label><b>${value}</b></span>`;
  }
  function topologyNodeInfo(e){
    const code = normalizeStatusCode(e.sttsCd);
    if (code === 'CRITICAL') return {cls:'bad', label:'장애'};
    if (code === 'CAUTION') return {cls:'warn', label:'주의'};
    if (code === 'OFFLINE') return {cls:'off', label:'PING 실패'};
    if (code === 'UNKNOWN') return {cls:'off', label:'미확인'};
    return {cls:'normal', label:'정상'};
  }
  function compactDate(value){
    if(!value) return '-';
    if(/^\d{13}$/.test(String(value)))return new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit'}).format(new Date(Number(value)));
    return String(value).replace('T',' ').slice(0,16);
  }
  function firstEquipment(filter){
    return (currentData.equipments||[]).find(filter) || null;
  }
  function calcStateCount(list, code){ return (list||[]).filter(x=>normalizeStatusCode(x.sttsCd)===code).length; }
  function zoneHealthText(list){
    const total=(list||[]).length, bad=(list||[]).filter(x=>normalizeStatusCode(x.sttsCd)!=='NORMAL').length;
    if(!total) return '장비 수량 및 장애 여부는 연동 정보 기준으로 표시';
    return bad ? `이상 ${bad}대 · 정상 ${Math.max(0,total-bad)}대` : `연결상태 수신 가능`;
  }
  function metricInlineStat(label, value, cls){
    return `<span class="metric-inline-stat ${cls||''}"><label>${label}</label><b>${safe(value)}</b></span>`;
  }
  function metricCard(title, value, sub, type) {
    return `<article class="facility-metric-card ${type||''}"><span>${safe(title)}</span><strong>${safe(value)}</strong><small>${safe(sub || '')}</small></article>`;
  }
  function commonSummaryCards() {
    const s = currentData.summary || {};
    const list = currentData.equipments || [];
    const total = n(s.totalNocs);
    const normal = n(s.normalNocs);
    const ping = avgPing(list);
    return `<div class="facility-summary-grid">
      ${metricCard('장비 운영 상태', `${normal} / ${total}`, `정상 ${normal} · 주의 ${n(s.cautionNocs)} · 장애 ${n(s.criticalNocs)}`, statusType(summaryStatus()))}
      ${metricCard('PING 상태', `${normal} / ${total}`, `PING 실패 ${n(s.offlineNocs)} · 미확인 ${n(s.unknownNocs)}`, n(s.offlineNocs)+n(s.unknownNocs)?'off':'normal')}
      ${metricCard('정상 장비 비율', `${percent(normal,total)}%`, '장비 상태 기준 · 전송 성공률이 아님', percent(normal,total) >= 90?'normal':'warn')}
    </div>`;
  }
  function statusCountsMarkup() {
    const s = currentData.summary || {};
    return `<div class="status-summary-lines">
      <div><span class="dot normal"></span><label>정상</label><b>${n(s.normalNocs)}</b></div>
      <div><span class="dot warn"></span><label>주의</label><b>${n(s.cautionNocs)}</b></div>
      <div><span class="dot bad"></span><label>장애</label><b>${n(s.criticalNocs)}</b></div>
      <div><span class="dot off"></span><label>통신단절</label><b>${n(s.unknownNocs)+n(s.offlineNocs)}</b></div>
    </div>`;
  }
  function topologyNodes(limit) {
    // 게이트웨이 com_device_info에는 실제 포트·장비 연결관계가 없음.
    // 임의로 선택한 장비를 선으로 연결하면 물리 구성도처럼 오인될 수 있어 목록만 보여준다.
    const list=(currentData.equipments||[]).slice(0,limit||5);
    if (!list.length) return '<div class="planner-empty compact">표시할 장비가 없습니다.</div>';
    return `<div class="facility-topology facility-topology-tx">
      <div class="tx-child-row tx-count-${list.length}">${list.map(function(e){
        const st=topologyNodeInfo(e);
        return `<button type="button" class="tx-child-node ${st.cls}" onclick="openEquipmentDetail('${safe(e.eqpmntSn)}')">
          <span class="tx-rack-icon"></span><b>${safe(e.eqpmntNm||'전송장비')}</b>
          <small>${safe(e.eqpmntMdlNm||'-')}</small><em>${safe(st.label)}</em></button>`;
      }).join('')}</div>
    </div>`;
  }
  function transmissionOverview() {
    const s=currentData.summary||{}, list=currentData.equipments||[];
    const total=n(s.totalNocs), normal=n(s.normalNocs), off=n(s.offlineNocs), unknown=n(s.unknownNocs);
    const freshPerf=list.filter(x=>x.usageFreshYn==='Y').length;
    const cpu=s.cpuUsgrt==null?null:Number(s.cpuUsgrt), mmry=s.mmryUsgrt==null?null:Number(s.mmryUsgrt);
    const faultBody=`<div class="metric-big"><strong>${n(s.criticalNocs)+n(s.cautionNocs)}</strong><small>대</small></div>
      <div class="metric-split-tags"><span class="mini-tag ok">정상 ${normal}대</span><span class="mini-tag bad">장애 ${n(s.criticalNocs)}대</span><span class="mini-tag warn">주의 ${n(s.cautionNocs)}대</span></div>`;
    const pingBody=`<div class="metric-big blue"><strong>${normal+n(s.criticalNocs)+n(s.cautionNocs)}</strong><small>/ ${total}</small></div>
      <div class="metric-legend-col">${overviewLegendItem('normal','최근 PING 성공', (normal+n(s.criticalNocs)+n(s.cautionNocs))+'대')}
      ${overviewLegendItem('bad','최근 PING 실패',off+'대')}${overviewLegendItem('warn','미확인·수집지연',unknown+'대')}</div>`;
    const perfBody=`<div class="metric-percent"><strong>${freshPerf}<small> / ${total}대</small></strong><small>최근 5분 성능 수집 장비</small></div>
      <div class="metric-list">${metricInlineStat('CPU 평균 (최근)',cpu==null?'-':cpu.toFixed(1)+' %')}
      ${metricInlineStat('메모리 평균 (최근)',mmry==null?'-':mmry.toFixed(1)+' %')}
      ${metricInlineStat('수집값 0%', '실제 0% 또는 수집 실패 여부 확인 필요')}</div>`;
    return `<div class="facility-overview-grid tx-overview">${metricPanel('장비 장애 상태','fault',faultBody)}
      ${metricPanel('PING 상태','link',pingBody)}${metricPanel('성능 수집 현황','perf',perfBody)}
      <section class="planner-card topology-card-wide tx-topology-card"><div class="planner-card-head">
      <h3>전송 장비 목록 (상위 5대)</h3><small>장비 간 실제 연결관계 미수신 · 논리 구성도 아님</small></div>
      ${topologyNodes(5)}</section></div>`;
  }
  /**
   * 전송설비 Figma 탭을 표시한다. 토폴로지는 기획 SVG 원본 정적 이미지를 사용하고,
   * 상세목록·통계는 기존 /facility/data.ajax 결과를 사용한다.
   * @returns {string} 탭별 메인 HTML
   */
  function transmissionWorkspace() {
    const tabs=[['list','상세목록'],['control','통신통제실'],['mpls','IP MPLS망']];
    const nav='<div class="tnms-tx-tabs" role="tablist" aria-label="전송설비 화면">'
      +tabs.map(function(t){return `<button type="button" role="tab" aria-selected="${transmissionTab===t[0]}" class="${transmissionTab===t[0]?'active':''}" onclick="setTransmissionTab('${t[0]}')">${t[1]}</button>`;}).join('')+'</div>';
    const mainContent=currentStation
      ? `<div class="tnms-tx-topology-row ${alarmExpanded?'':'alarm-collapsed'}">${transmissionDevices()}${manualAlarmPanel()}</div>`
      : transmissionNetworkOverview();
    return `<section class="planner-card tnms-tx-workspace">${nav}${transmissionKpi()}
      ${mainContent}${equipmentTable()}</section>`;
  }

  /**
   * 현재 조회 조건의 전송 장비와 게이트웨이 요약값으로 Figma 형식 KPI를 만든다.
   * @returns {string} 실제 조회값 기반 3개 KPI 카드 HTML
   */
  function transmissionKpi() {
    const summary=currentData.summary||{}, devices=currentData.equipments||[];
    const total=n(summary.totalNocs), bad=n(summary.criticalNocs), caution=n(summary.cautionNocs), normal=n(summary.normalNocs), offline=n(summary.offlineNocs), unknown=n(summary.unknownNocs);
    const cpu=summary.cpuUsgrt==null?null:Number(summary.cpuUsgrt), memory=summary.mmryUsgrt==null?null:Number(summary.mmryUsgrt);
    const countBadge=(cls,label,value)=>`<span class="tnms-tx-count-pill ${cls}">${label} ${value}대</span>`;
    return `<div class="tnms-tx-kpi-grid">
      <div class="tnms-tx-kpi"><span class="tnms-tx-kpi-symbol">▤</span><div><h3>전체 장비</h3><div class="tnms-tx-kpi-number">${total}<small>대</small></div><p>현재 선택된 역사 기준</p></div></div>
      <div class="tnms-tx-kpi"><span class="tnms-tx-kpi-symbol alert">!</span><div><h3>장비 상태</h3><div class="tnms-tx-kpi-number alert">${bad+caution}<small>장애·주의 장비</small></div><p class="tnms-tx-pills">
        ${countBadge('bad','장애',bad)}${countBadge('warn','주의',caution)}${countBadge('normal','정상',normal)}
        ${countBadge('off','통신단절',offline)}${unknown?countBadge('off','미확인',unknown):''}</p></div></div>
      <div class="tnms-tx-kpi"><span class="tnms-tx-kpi-symbol perf">⌁</span><div><h3>성능 현황</h3><div class="tnms-tx-performance"><span>CPU 평균 <strong>${Number.isFinite(cpu)?cpu.toFixed(1)+'%':'-'}</strong></span><span>Memory 평균 <strong>${Number.isFinite(memory)?memory.toFixed(1)+'%':'-'}</strong></span></div><p>최근 수집된 성능 데이터 기준</p></div></div>
    </div>`;
  }

  /**
   * Figma 전체 전송망의 두 방면별 역사·무인국사 순서.
   * @type {{left:string[],right:string[]}}
   * com_stn_info 의 기존 STN_CD만 사용하며 임의 역사/장비를 생성하지 않는다.
   */
  const TRANSMISSION_RING_GROUPS = {
    left:['MNLS02','MNLS01','AREX14','AREX13','AREX12','AREX11','MNLS03','AREX10','MNLS04','MNLS05'],
    right:['AREX09','AREX08','MNLS06','MNLS07','AREX07','AREX06','AREX05','AREX04','AREX03','AREX02','AREX01']
  };

  /**
   * 논리적 구성도 카드용 Figma 표기명을 얻는다. 실제 조회는 항상 기존 역사코드로 처리한다.
   * @param {Object} station 기존 API 역사 객체
   * @returns {string} UI에 표시할 역사명
   */
  function transmissionRingName(station) {
    const aliases={
      MNLS01:'차량기지 SS', AREX14:'인천공항 T2', AREX13:'인천공항 T1',
      MNLS03:'운서 SSP', MNLS05:'청라 SSP', MNLS07:'계양 SS',
      AREX04:'DMC역'
    };
    const code=String(station.stnCd||'');
    if(code==='MNLS06')return station.stnNm; // Figma '본사'와 DB '통신통제실' 간 매핑 미확정
    return aliases[code] || (station.stnNm||code);
  }

  /**
   * 전체 전송망 구성도에서 역사별 실제 상태·장비 수를 Figma 카드로 렌더링한다.
   * @param {Object} station com_stn_info 코드에 대응하는 역사별 상태 API 응답
   * @returns {string} 클릭 가능한 카드 HTML
   */
  function transmissionRingStation(station) {
    const type=stationRouteStatus(station).type;
    const total=n(station.totalNocs),normal=n(station.normalNocs);
    const caution=n(station.cautionNocs),critical=n(station.criticalNocs);
    const offline=n(station.offlineNocs),unknown=n(station.unknownNocs);
    let primary='상태 미확인';
    if(critical>0)primary=`장애 ${critical} · 주의 ${caution}`;
    else if(caution>0)primary=`주의 ${caution}`;
    else if(offline>0)primary=`통신단절 ${offline}`;
    else if(unknown>0 || total===0)primary='상태 미확인';
    else if(normal>0)primary=`정상 ${normal}`;
    const detail=total>0
      ? `등록 ${total}대 · 정상 ${normal} · 단절 ${offline} · 미확인 ${unknown}`
      : '등록된 장비 없음';
    const title=transmissionRingName(station);
    return `<button type="button" class="tnms-tx-ring-station ${type}" ${statusColorAttr(type)}
        onclick='selectFacilityStation(${jsonArg(station.stnCd)})'
        title="${safe(station.stnNm)} · ${safe(primary)} · ${safe(detail)}">
        <strong>${safe(title)}</strong>
        <span class="tnms-tx-ring-status">${safe(primary)}</span>
        <small>${safe(detail)}</small>
        <span class="tnms-tx-ring-chevron" aria-hidden="true">›</span>
      </button>`;
  }

  /**
   * '전체' 선택 시 Figma '전체 전송망 논리적 구성도'를 실제 21개 역사 상태로 구성한다.
   * @returns {string} CCC 분기와 차량기지·서울역 양쪽 링의 역사별 카드 HTML
   * 물리 연결 포트는 수집되지 않으므로 고정 링 흐름 외의 장비/포트 연결선을 만들지 않는다.
   */
  function transmissionNetworkOverview() {
    const byCode=new Map((currentData.stations||[]).map(x=>[String(x.stnCd),x]));
    /**
     * Figma 방면별 논리 구성도 박스를 만든다.
     * @param {'left'|'right'} side 차량기지/서울역 방면
     * @param {string} heading 섹션 제목
     * @param {string} color 연결선 섹션 강조색
     * @returns {string} 역사 카드가 포함된 분기 HTML
     */
    function ringBranch(side,heading,color) {
      const ids=TRANSMISSION_RING_GROUPS[side];
      const items=ids.filter(code=>byCode.has(code)).map(code=>transmissionRingStation(byCode.get(code)));
      return `<section class="tnms-tx-ring-branch ${side}" style="--tnms-branch-color:${color}">
        <header><strong>${heading}</strong><small>역사·국사 ${items.length}개 위치</small></header>
        <div class="tnms-tx-ring-grid">${items.join('')||'<p class="tnms-tx-empty">조회 가능한 역사 정보가 없습니다.</p>'}</div>
      </section>`;
    }
    return `<section class="tnms-tx-ring-map" aria-label="전체 전송망 논리적 구성도">
      <div class="tnms-tx-ring-map-title"><h3>전체 전송망 논리적 구성도</h3><small>상태·장비 건수는 실시간 조회 결과 기준</small></div>
      <div class="tnms-tx-ring-hub"><strong>통신통제실 (CCC)</strong><span>IP-MPLS 주장치</span></div>
      <div class="tnms-tx-ring-branches">
        ${ringBranch('left','차량기지 방면 · 상행·하행 링 / 10Gbps','#1769E8')}
        ${ringBranch('right','서울역 방면 · 상행·하행 링 / 10Gbps','#8A4CF6')}
      </div>
      <p class="tnms-tx-ring-footnote">※ 역사 간 노선 구성은 기획서의 고정 구조이며, 각 역사 상태·장비 수만 실제 연동 데이터로 표시함. 장비별 포트 연결 정보는 미연동.</p>
    </section>`;
  }

  /**
   * 실제 장비 정보만으로 Figma 카드형 구성 화면을 만든다. 장비-포트 연결선은 생성하지 않는다.
   * @returns {string} 조회된 장비 상태 카드 HTML
   */
  function transmissionDevices() {
    const devices=currentData.equipments||[];
    const rows=devices.slice(0,8).map(function(e){
      const kind=statusType(e.sttsCd), label=deviceStatusText(e);
      return `<button class="tnms-tx-device ${kind}" ${statusColorAttr(kind)} onclick="openEquipmentDetail('${safe(e.eqpmntSn,'')}')" type="button">
        <span class="tnms-tx-device-icon">▤</span><span class="tnms-tx-device-content"><strong>${safe(e.eqpmntNm)}</strong><small>${safe(e.eqpmntIpAddr)}</small></span><em class="tnms-tx-count-pill ${kind}">${safe(label)}</em></button>`;
    }).join('');
    const title=currentStation?stationName():'전체 역사';
    return `<section class="tnms-tx-device-card"><div class="tnms-tx-subhead"><h3>${safe(title)} 장비 현황</h3><small>게이트웨이 실제 수집정보 · 장비를 선택하면 상세정보 표시</small></div>
      <div class="tnms-tx-device-grid">${rows||'<p class="tnms-tx-empty">조회된 장비가 없습니다.</p>'}</div><p class="tnms-tx-hint">※ 장비 간 포트·물리 연결관계는 현재 API에서 제공하지 않아 임의로 그리지 않습니다.</p></section>`;
  }

  /**
   * Figma가 제공한 고정 구성도 원본 이미지를 별도 창으로 연다.
   * @param {'control'|'mpls'} key 구성도 종류
   * @returns {void}
   */
  global.openTransmissionDiagram=function(key) {
    if(key!=='control'&&key!=='mpls') return;
    const filename=key==='control'?'control-room.svg':'ip-mpls.svg';
    const url=global.CONTEXT_PATH+'/images/tnms/transmission/'+filename;
    global.open(url,'_blank','noopener,noreferrer');
  };

  /**
   * 전송설비 메인 탭을 변경한다. 별도 API 호출이나 DB 수정 없이 화면만 전환한다.
   * @param {'list'|'control'|'mpls'} tab 이동할 탭
   * @returns {void}
   */
  global.setTransmissionTab=function(tab) {
    if(!['list','control','mpls'].includes(tab))return;
    const input=document.getElementById('facilityKeyword');if(input)facilityKeyword=input.value.trim();
    if(tab!=='list'){global.openTransmissionDiagram(tab);return;}
    transmissionTab='list';render();
  };

  function pidsAreaOf(e) {
    const type=String(e.eqpmntSeCd||'').toUpperCase();
    if(/^(HSE|LSE)(?:$|[-_]|서버)/i.test(type)) return 'CONTROL';
    return ['PLATFORM','LOBBY'].includes(e.pidsArea)?e.pidsArea:'ETC';
  }
  function pidsOverview() {
    const list=currentData.equipments||[], hse=currentData.hseControllers||[];
    const lse=(currentData.lseCandidates||[]).filter(x=>!currentStation||x.stnCd===currentStation);
    const platform=list.filter(x=>pidsAreaOf(x)==='PLATFORM'), lobby=list.filter(x=>pidsAreaOf(x)==='LOBBY');
    const unknown=list.filter(x=>pidsAreaOf(x)==='ETC').length;
    const zone=(name,items,area)=>`<button type="button" class="fig-pids-zone js-pids-zone ${pidsArea===area?'selected':''}" onclick="setPidsArea('${area}')"><div class="fig-pids-zone-head"><strong>${name} [${safe(currentStation?stationName():'전체')}]</strong><b>장비 ${items.length}대</b></div><small>WEB 등록 분류 기준 · LSE 연결 등록 ${items.filter(e=>e.pidsLseIds&&e.pidsLseIds.length).length}대</small><div class="fig-pids-counts">${[['CRITICAL','장애','bad'],['CAUTION','주의','warn'],['NORMAL','정상','normal'],['UNKNOWN','통신단절·미확인','off']].map(([code,label,cls])=>`<span class="${cls}"><i></i>${label} ${items.filter(e=>code==='UNKNOWN'?['UNKNOWN','OFFLINE'].includes(normalizeStatusCode(e.sttsCd)):normalizeStatusCode(e.sttsCd)===code).length}</span>`).join('')}</div></button>`;
    const hseNodes=hse.length?hse.map(e=>`<div class="fig-pids-server js-pids-hse"><strong>${safe(e.eqpmntNm)}</strong><small>${safe(e.stnNm)} · ${safe(deviceStatusText(e))}</small></div>`).join(''):'<div class="fig-pids-server js-pids-hse"><strong>HSE</strong><small>등록된 서버 없음</small></div>';
    const alarms=recentAlarmError?'<div class="planner-empty compact">장애 조회 실패</div>':recentAlarmRows.length?recentAlarmRows.map(r=>`<div class="fig-pids-alarm-row"><i class="fig-alarm-dot ${alarmGradeClass(r)}"></i><div><strong>${safe(compactDate(r.dsbltyOcrnDt))} · ${safe(r.eqpmntNm||r.souEqpmntId)}</strong><small>${safe(r.dsbltyOcrnCn)}</small></div></div>`).join(''):'<div class="planner-empty compact">현재 발생 중인 장애가 없습니다.</div>';
    return `<section class="planner-card fig-pids-card"><div class="planner-card-head"><h3>${safe(currentStation?stationName():'전체')} 논리적 구성도</h3><small>논리 구성 기준 · 실제 연결 LSE는 등록정보로 표시</small></div><div class="fig-pids-layout"><div class="fig-pids-graph js-topology" data-topology="pids"><svg class="facility-connector-layer" aria-hidden="true"></svg><div class="fig-pids-tnms js-pids-tnms">TNMS</div><div class="fig-pids-hse-row">${hseNodes}</div><div class="fig-pids-lse js-pids-lse"><strong>${currentStation?'역사':'전체'} LSE</strong><small>등록 서버 ${lse.length}대${lse.length===1?' · '+safe(deviceStatusText(lse[0])):''}</small></div><div class="fig-pids-zone-row">${zone('승강장 표시장치',platform,'PLATFORM')}${zone('대합실 표시장치',lobby,'LOBBY')}</div></div><aside class="fig-pids-alarm"><div class="planner-card-head"><h3>실시간 장애 메시지</h3></div><div class="fig-pids-alarm-body">${alarms}</div><div class="manual-alarm-footer"><button class="btn sm" onclick="openFacilityAlarmHistory()">전체 이력 보기</button></div></aside></div>${unknown?`<div class="fig-pids-unclassified">미분류 장비 ${unknown}대 · 상세목록에서 분류를 등록할 수 있습니다. <button class="btn sm" onclick="setPidsArea('ETC')">미분류 조회</button></div>`:''}</section>`;
  }
  function equipmentKey(e){return String(e.emsId)+':'+String(e.gatewayDeviceId||e.souEqpmntId||e.deviceId||'');}
  function activeFault(e){return activeFaultByDevice.get(equipmentKey(e));}
  function faultText(e){const r=activeFault(e);return r?r.dsbltyOcrnCn:e.sttsExpln;}
  function faultDate(e){const r=activeFault(e);return r?compactDate(r.dsbltyOcrnDt):'-';}
  function faultProcess(e){const r=activeFault(e);return r?alarmProcess(r):'-';}
  function pbxKindLabel(e){return ({EXCHANGE:'교환설비',CONTROL:'관제전화설비'})[e.pbxKind]||'미분류';}
  function actualFresh(e,field){return e.usageFreshYn==='Y'&&e[field]!=null&&e[field]!==''&&Number.isFinite(Number(e[field]));}
  function latestDate(list,field){const values=list.map(e=>e[field]).filter(Boolean).map(v=>compactDate(v)).filter(v=>v!=='-').sort();return values.length?values[values.length-1]:'-';}
  function stateTile(label,count,cls){return `<div class="manual-state-tile ${cls||''}"><span>${safe(label)}</span><b>${count}<small>대</small></b></div>`;}
  function alarmGradeClass(r){const g=String(r.dsbltyGrdCd||'');return ['EMERGENCY','HIGH'].includes(g)?'bad':['LOW','WARNING'].includes(g)?'warn':'off';}
  function actualType(e){return String(e.eqpmntSeCd||e.eqpmntClsfNm||'');}
  function actualStateCards(list){
    const labels=[['CRITICAL','장애','bad'],['CAUTION','주의','warn'],['NORMAL','정상','normal'],['UNKNOWN','통신단절·미확인','off']];
    return '<div class="manual-state-tiles">'+labels.map(([code,label,cls])=>`<div class="manual-state-tile ${cls}"><span>${label}</span><b>${list.filter(e=>code==='UNKNOWN'?['UNKNOWN','OFFLINE'].includes(normalizeStatusCode(e.sttsCd)):normalizeStatusCode(e.sttsCd)===code).length}</b></div>`).join('')+'</div>';
  }
  function perfMeter(label,v){const value=v==null||v===''?null:Number(v);const valid=value!==null&&Number.isFinite(value);return `<div class="manual-perf-meter"><span>${label}</span><b>${valid?safe(value.toFixed(1))+'%':'미수신'}</b><div class="manual-meter-track">${valid?`<i style="width:${Math.max(0,Math.min(100,value))}%"></i>`:''}</div></div>`;}
  function manualAlarmPanel(){
    if(!alarmExpanded)return `<section class="planner-card manual-alarm-card collapsed"><h3>최근 장애·알림</h3><button type="button" class="btn sm" onclick="toggleFacilityAlarms()">펼치기 ›</button></section>`;
    const body=recentAlarmError?'<div class="planner-empty compact">장애·알림 조회 실패</div>':recentAlarmRows.length?recentAlarmRows.map(r=>`<div class="manual-alarm-row"><span class="planner-status ${alarmGradeClass(r)}">${safe(r.dsbltyGrdNm)}</span><div><b>${safe(r.eqpmntNm||r.souEqpmntId)}</b><small>${safe(r.dsbltyOcrnCn)}</small></div><time>${safe(compactDate(r.dsbltyOcrnDt))}</time></div>`).join(''):'<div class="planner-empty compact">조회된 장애·알림이 없습니다.</div>';
    return `<section class="planner-card manual-alarm-card"><div class="planner-card-head"><h3>최근 장애·알림</h3><button type="button" class="btn sm" onclick="toggleFacilityAlarms()">접기 ‹</button></div>${body}<div class="manual-alarm-footer"><button class="btn sm" onclick="openFacilityAlarmHistory()">전체 이력 보기</button></div></section>`;
  }
  global.toggleFacilityAlarms=function(){alarmExpanded=!alarmExpanded;render();};
  function scadaOverview(){
    const list=currentData.equipments||[],s=currentData.summary||{},fresh=list.filter(e=>actualFresh(e,'cpuUsgrt')||actualFresh(e,'mmryUsgrt'));
    return `<div class="manual-facility-overview ${alarmExpanded?'':'alarm-collapsed'}"><section class="planner-card manual-operations fig-scada-operations"><div class="planner-card-head"><h3>운영·성능 현황</h3><small>전체 ${list.length}대</small></div>${actualStateCards(list)}<div class="fig-perf-caption"><span>성능 대상 <b>최근 수집 장비 ${fresh.length}대</b></span><small>최근 성능 수집 ${safe(latestDate(fresh,'usageDt'))}</small></div><div class="manual-perf-grid">${perfMeter('CPU 평균 사용률',s.cpuUsgrt)}${perfMeter('Memory 평균 사용률',s.mmryUsgrt)}</div><div class="manual-ems-line"><b>SCADA EMS</b><span>${safe([...new Set(list.map(e=>e.emsId).filter(x=>x!=null))].join(', '),'등록 장비 없음')}</span><small>최근 성능 수집 기준 · EMS 자체 연결 상태 미수집</small></div></section>${manualAlarmPanel()}</div>`;
  }
  function pbxOverview(){
    const list=currentData.equipments||[],s=currentData.summary||{};
    const group=(kind,label)=>{const rows=list.filter(e=>e.pbxKind===kind);return `<div class="fig-pbx-ems"><b>${safe(label)}</b><span>EMS ID <strong>${safe([...new Set(rows.map(e=>e.emsId).filter(x=>x!=null))].join(', '))}</strong></span><span>장비 <strong>${rows.length}대</strong></span><span>장애 <strong>${calcStateCount(rows,'CRITICAL')}대</strong></span></div>`;};
    const cell=(label,value)=>`<div class="fig-pbx-perf-cell"><span>${label}</span><b>${safe(value)}</b></div>`;
    return `<div class="manual-facility-overview fig-pbx-overview"><section class="planner-card manual-operations"><div class="planner-card-head"><h3>전화교환설비 운영 현황</h3></div><div class="manual-state-tiles">${stateTile('전체 장비',list.length,'total')}${stateTile('정상',calcStateCount(list,'NORMAL'),'normal')}${stateTile('주의',calcStateCount(list,'CAUTION'),'warn')}${stateTile('장애',calcStateCount(list,'CRITICAL'),'bad')}</div><div class="fig-pbx-ems-strip">${group('EXCHANGE','교환설비 EMS')}${group('CONTROL','관제전화설비 EMS')}</div><small class="fig-overview-note">통신단절·미확인 ${calcStateCount(list,'OFFLINE')+calcStateCount(list,'UNKNOWN')}대 · 설비구분 미등록 ${list.filter(e=>!e.pbxKind).length}대 · EMS 자체 연결 상태 미수집</small></section><section class="planner-card manual-operations"><div class="planner-card-head"><h3>성능 현황</h3></div><div class="fig-pbx-perf-grid">${cell('CPU 평균',detailReading(s.cpuUsgrt))}${cell('Memory 평균',detailReading(s.mmryUsgrt))}${cell('CPU 수집 장비',list.filter(e=>actualFresh(e,'cpuUsgrt')).length+'대')}${cell('Memory 수집 장비',list.filter(e=>actualFresh(e,'mmryUsgrt')).length+'대')}</div><small class="fig-overview-note">최근 실제 수집값 기준</small></section></div>`;
  }
  function cctvOverview(){
    const list=currentData.equipments||[];
    const types=[...new Set(list.map(actualType))].sort((a,b)=>a.localeCompare(b,'ko'));
    const tile=(type,label,items)=>`<button type="button" class="manual-device-tile ${facilityType===type?'selected':''}" data-device-type="${safe(type,'')}" onclick="setFacilityType(this.dataset.deviceType)"><span>${safe(label)}</span><b>${items.length}<small>대</small></b><small><i>정상 ${calcStateCount(items,'NORMAL')}</i><em>장애 ${calcStateCount(items,'CRITICAL')} · 주의 ${calcStateCount(items,'CAUTION')}</em></small><small>통신단절·미확인 ${calcStateCount(items,'OFFLINE')+calcStateCount(items,'UNKNOWN')}</small></button>`;
    return `<div class="manual-facility-overview ${alarmExpanded?'':'alarm-collapsed'}"><section class="planner-card manual-operations fig-cctv-operations"><div class="planner-card-head"><div><h3>영상감시설비 운영 현황</h3><p>장비 종류를 선택하면 아래 목록에서 해당 장비를 확인할 수 있습니다.</p></div></div><div class="manual-device-tiles">${tile('','전체 장비',list)}${types.map(t=>tile(t||'__UNCLASSIFIED__',t||'미분류',list.filter(e=>actualType(e)===t))).join('')}</div></section>${manualAlarmPanel()}</div>`;
  }
  global.setFacilityType=function(type){facilityType=type||'';currentPage=1;render();};
  function historyDate(offset){const d=new Date();d.setDate(d.getDate()+offset);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');}
  function alarmState(r){return String(r.eventYn)==='0'?'해제':String(r.eventYn)==='1'?'미해제':'미확인';}
  function alarmDuration(r){const v=r.facilityDurationSec;if(v==null||v===''||!Number.isFinite(Number(v))||Number(v)<0)return '-';const t=Math.floor(Number(v));return Math.floor(t/3600)+'시간 '+Math.floor(t%3600/60)+'분 '+t%60+'초';}
  function alarmProcess(r){return ({UNCONFIRMED:'미확인',TEMP_ACTN:'임시조치',CONFIRMED:'이관',COMPLETED:'완료'})[r.prcsSttsCd]||r.prcsSttsNm||'-';}
  function alarmHistoryTable(){const pages=Math.max(1,Math.ceil(alarmHistoryTotal/alarmHistorySize)),start=(alarmHistoryPage-1)*alarmHistorySize;return `<div class="manual-history-meta">총 ${alarmHistoryTotal.toLocaleString()}건</div><div class="table-scroll"><table class="planner-table"><thead><tr>${['NO.','등급','역사','장비명','장애내용','발생시각','해제시각','지속시간','장애상태','처리상태'].map(t=>'<th>'+t+'</th>').join('')}</tr></thead><tbody>${alarmHistoryRows.length?alarmHistoryRows.map((r,i)=>`<tr>${[start+i+1,r.dsbltyGrdNm,r.stnNm,r.eqpmntNm||r.souEqpmntId,r.dsbltyOcrnCn,compactDate(r.dsbltyOcrnDt),compactDate(r.dsbltyEndDt),alarmDuration(r),alarmState(r),alarmProcess(r)].map(v=>'<td>'+safe(v)+'</td>').join('')}</tr>`).join(''):'<tr><td colspan="10" class="empty-row">조회 결과가 없습니다.</td></tr>'}</tbody></table></div><div class="planner-pager"><button ${alarmHistoryPage===1?'disabled':''} onclick="moveAlarmHistory(-1)">‹</button>${Array.from({length:Math.min(5,pages)},(_,i)=>Math.max(1,Math.min(alarmHistoryPage-2,pages-4))+i).map(i=>`<button class="${i===alarmHistoryPage?'on':''}" onclick="moveAlarmHistory(${i-alarmHistoryPage})">${i}</button>`).join('')}<button ${alarmHistoryPage===pages?'disabled':''} onclick="moveAlarmHistory(1)">›</button><span>${alarmHistoryPage} / ${pages}</span></div>`;}
  global.moveAlarmHistory=function(delta){loadFacilityAlarmHistory(false,Math.max(1,alarmHistoryPage+delta));};
  global.openFacilityAlarmHistory=async function(){
    alarmHistoryFilters={startDt:historyDate(-29),endDt:historyDate(0),stnCd:currentStation,eventYn:'',prcsSttsCd:'',keyword:'',grade:''};alarmHistoryRows=[];alarmHistoryPage=1;alarmHistoryTotal=0;
    global.showModal(`<div class="modal-head planner-modal-head"><h2>${safe(config.name)} 장애·알림 전체 이력</h2><button class="modal-close" onclick="closeModal()" aria-label="닫기">×</button></div><form id="facilityAlarmFilter" class="manual-history-filter"><label>조회기간</label><input class="input" name="startDt" type="date" value="${alarmHistoryFilters.startDt}" required><span>~</span><input class="input" name="endDt" type="date" value="${alarmHistoryFilters.endDt}" required><button type="button" class="btn sm" onclick="setFacilityHistoryPeriod(0)">오늘</button><button type="button" class="btn sm" onclick="setFacilityHistoryPeriod(6)">7일</button><button type="button" class="btn sm" onclick="setFacilityHistoryPeriod(29)">30일</button><select class="input" name="stnCd"><option value="">전체 역사</option>${(currentData.stations||[]).map(x=>`<option value="${safe(x.stnCd,'')}" ${currentStation===x.stnCd?'selected':''}>${safe(x.stnNm)}</option>`).join('')}</select><select class="input" name="grade"><option value="">전체 등급</option>${[['EMERGENCY','긴급'],['HIGH','높음'],['LOW','낮음'],['WARNING','경고'],['INFO','정보']].map(([v,t])=>`<option value="${v}">${t}</option>`).join('')}</select><select class="input" name="eventYn"><option value="">전체 장애상태</option><option value="1">미해제</option><option value="0">해제</option></select><select class="input" name="prcsSttsCd"><option value="">전체 처리상태</option><option value="UNCONFIRMED">미확인</option><option value="TEMP_ACTN">임시조치</option><option value="CONFIRMED">이관</option><option value="COMPLETED">완료</option></select><input class="input" name="keyword" placeholder="장비명 / 장애내용"><button type="submit" class="btn primary">검색</button><button id="facilityHistoryExcel" type="button" class="btn excel" onclick="exportFacilityAlarmHistory()" disabled>Excel</button></form><div id="manualHistoryRows">조회 중</div><div class="modal-actions"><button class="btn primary" onclick="closeModal()">닫기</button></div>`);
    const form=document.getElementById('facilityAlarmFilter');form.closest('.modal-panel').classList.add('manual-facility-history');form.addEventListener('submit',e=>{e.preventDefault();loadFacilityAlarmHistory(true,1);});await loadFacilityAlarmHistory(true,1);
  };
  global.setFacilityHistoryPeriod=function(days){const f=document.getElementById('facilityAlarmFilter');f.elements.startDt.value=historyDate(-days);f.elements.endDt.value=historyDate(0);loadFacilityAlarmHistory(true,1);};
  async function loadFacilityAlarmHistory(reset,page){const form=document.getElementById('facilityAlarmFilter'),target=document.getElementById('manualHistoryRows'),excel=document.getElementById('facilityHistoryExcel');if(!form||!target)return;if(reset){const f=Object.fromEntries(new FormData(form));if(!f.startDt||!f.endDt||f.startDt>f.endDt){global.showToast('조회 시작일과 종료일을 확인해 주세요.',true);return;}alarmHistoryFilters=f;}const revision=++alarmHistoryRevision,p=new URLSearchParams(alarmHistoryFilters);p.set('linkSysCd',config.linkSysCd);p.set('page',String(page));p.set('pageSize',String(Math.min(100,global.getListPageSize())));target.textContent='조회 중';excel.disabled=true;try{const d=await global.api('/facility/fault-history.ajax?'+p);if(!target.isConnected||revision!==alarmHistoryRevision)return;alarmHistoryRows=d.faults||[];alarmHistoryPage=Number(d.page)||1;alarmHistorySize=Number(d.pageSize)||20;alarmHistoryTotal=Number(d.total)||0;target.innerHTML=alarmHistoryTable();excel.disabled=!alarmHistoryTotal;}catch(e){if(target.isConnected&&revision===alarmHistoryRevision){target.textContent='조회 실패';global.showToast(e.message,true);}}}
  global.exportFacilityAlarmHistory=async function(){if(!alarmHistoryTotal)return;const p=new URLSearchParams(alarmHistoryFilters);p.set('linkSysCd',config.linkSysCd);try{const r=await fetch(global.CONTEXT_PATH+'/facility/fault-history-export.ajax?'+p,{headers:{'X-Requested-With':'XMLHttpRequest'}});if(!r.ok||!(r.headers.get('Content-Type')||'').includes('spreadsheetml'))throw Error('다운로드에 실패했습니다.');const url=URL.createObjectURL(await r.blob()),a=document.createElement('a');a.href=url;a.download='TNMS_'+config.name+'_장애이력.xlsx';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}catch(e){global.showToast(e.message,true);}};
  function overviewMarkup() {
    if (PAGE_KEY === 'systems') return transmissionOverview();
    if (PAGE_KEY === 'equipment') return pidsOverview();
    if (PAGE_KEY === 'scada') return scadaOverview();
    if (PAGE_KEY === 'switch') return pbxOverview();
    return cctvOverview();
  }

  function filteredEquipment() {
    let list=(currentData.equipments||[]).slice();
    if (facilityStatus) list=list.filter(x=>normalizeStatusCode(x.sttsCd)===facilityStatus);
    if(facilityType)list=list.filter(e=>(PAGE_KEY==='switch'?(e.pbxKind||'__UNCLASSIFIED__'):(actualType(e)||'__UNCLASSIFIED__'))===facilityType);
    if(facilityProcess)list=list.filter(e=>facilityProcess==='NONE'?!activeFault(e):activeFault(e)?.prcsSttsCd===facilityProcess);
    if(facilityKeyword){const q=facilityKeyword.toLocaleLowerCase();list=list.filter(e=>[e.eqpmntNm,e.gatewayDeviceId,e.eqpmntIpAddr,e.stnNm,e.instlPlcNm,e.trackSection,e.accessZone,e.eqpmntSeCd,pbxKindLabel(e)].some(v=>String(v||'').toLocaleLowerCase().includes(q)));}
    list.sort((a,b)=>String(compactDate(b.lastRspnsDt||b.clctDt||b.pingDt)).localeCompare(String(compactDate(a.lastRspnsDt||a.clctDt||a.pingDt)))||String(a.gatewayDeviceId).localeCompare(String(b.gatewayDeviceId)));
    if (PAGE_KEY==='equipment' && pidsArea!=='ALL') list=list.filter(x=>pidsAreaOf(x)===pidsArea);
    return list;
  }
  function tableColumns() {
    if (PAGE_KEY==='systems') return ['선택','NO.','상태','역사/위치','장비명','장비구분','등록방법','관리 IP','CPU','Memory','현재 알람','최근 수신일시','관리'];
    if (PAGE_KEY==='equipment') return ['선택','NO.','상태','역사','장비명','설치위치','연결 LSE','관리 IP','현재 알람','처리상태','최근 수신일시','관리'];
    if (PAGE_KEY==='scada') return ['선택','NO.','상태','위치유형','역사','위치','장비명','장비구분','장비 IP','현재 장애·알림','발생시간','처리상태','관리'];
    if (PAGE_KEY==='switch') return ['선택','NO.','상태','역사','설비구분','장비종류','장비 ID','장비명','IP','감시방식','장애 발생위치','현재 장애','발생시간','CPU','Memory','처리상태','관리'];
    if (PAGE_KEY==='cctv') return ['선택','NO.','상태','역사','장비종류','장비 ID','장비명','IP','현재 장애','장애등급','발생시간','CPU','Memory','최근 수신일시','메모','처리상태','관리'];
    return ['선택','NO.','상태','역사/위치','장비종류','장비ID','장비명','IP','현재 장애','CPU','Memory','마지막 확인','메모','관리'];
  }
  
  /** 장비별 상세목록 행을 기존 데이터와 권한으로 생성한다. @param {Object} e 조회 장비 @param {number} idx 행번호 @returns {string} 테이블 행 HTML */
  function equipmentRow(e, idx) {
    const canEdit=global.hasPermission(PAGE_KEY,'mdfcnAuthrtYn');
    const status=`<span class="planner-status ${statusType(e.sttsCd)}"><i></i>${safe(statusLabel(e))}</span>`;
    const place=PAGE_KEY==='cctv' ? [e.stnNm,e.flrNm||e.instlPlcNm].filter(Boolean).join(' / ') : PAGE_KEY==='systems' ? [e.stnNm,e.instlPlcNm].filter(Boolean).join(' / ') : safe(e.instlPlcNm||e.stnNm);
    const commonManage=`<button class="btn sm" type="button" onclick="openEquipmentDetail('${safe(e.eqpmntSn)}')">상세</button>${canEdit?` <button class="btn sm" type="button" onclick="openEquipmentModal(${e.eqpmntSn})">수정</button>`:''}`;
    if (PAGE_KEY==='systems') {
      return `<tr><td class="center"><input type="checkbox" class="facility-row-check" value="${e.eqpmntSn}" ></td><td>${idx}</td><td>${status}</td><td>${safe(place)}</td><td class="equipment-name"><button type="button" onclick="openEquipmentDetail('${safe(e.eqpmntSn)}')">${safe(e.eqpmntNm)}</button></td><td>${safe(e.eqpmntClsfNm||e.eqpmntSeCd)}</td><td>${safe({2:'SNMPv2c',3:'SNMPv3',10:'PING'}[e.deviceCheck]||e.deviceCheck)}</td><td>${safe(e.eqpmntIpAddr)}</td><td>${actualFresh(e,'cpuUsgrt')?detailReading(e.cpuUsgrt):'-'}</td><td>${actualFresh(e,'mmryUsgrt')?detailReading(e.mmryUsgrt):'-'}</td><td class="alarm-text ${activeFault(e)?'active':''}">${safe(faultText(e))}</td><td>${safe(compactDate(e.lastRspnsDt||e.clctDt||e.pingDt))}</td><td>${commonManage}</td></tr>`;
    }
    if (PAGE_KEY==='equipment') {
      const fault=activeFault(e);
      return `<tr><td class="center"><input type="checkbox" class="facility-row-check" value="${e.eqpmntSn}"></td><td>${idx}</td><td>${status}</td><td>${safe(e.stnNm)}</td><td class="equipment-name"><button type="button" onclick="openEquipmentDetail('${safe(e.eqpmntSn)}')">${safe(e.eqpmntNm)}</button></td><td>${safe([pidsAreaOf(e)==='PLATFORM'?'승강장':pidsAreaOf(e)==='LOBBY'?'대합실':'',e.instlPlcNm].filter(Boolean).join(' / '))}</td><td title="${safe(e.lseEqpmntNms,'')}">${safe(e.lseEqpmntNms,'미등록')}</td><td>${safe(e.eqpmntIpAddr)}</td><td class="alarm-text ${normalizeStatusCode(e.sttsCd)!=='NORMAL'?'active':''}">${safe(fault?fault.dsbltyOcrnCn:e.sttsExpln)}</td><td>${safe(e.prcsSttsNm||(fault?alarmProcess(fault):null))}</td><td>${safe(compactDate(e.lastRspnsDt||e.clctDt))}</td><td>${commonManage}</td></tr>`;
    }
    if(['scada','switch','cctv'].includes(PAGE_KEY)){
      const r=activeFault(e),name=`<button type="button" class="fig-device-link" title="${safe(e.eqpmntNm,'')}" onclick="openEquipmentDetail(${Number(e.eqpmntSn)})">${safe(e.eqpmntNm)}</button>`,proc=`<span class="fig-process ${r&&r.prcsSttsCd==='COMPLETED'?'done':r&&r.prcsSttsCd==='TEMP_ACTN'?'warn':''}">${safe(faultProcess(e))}</span>`, alarm=`<span class="alarm-text ${r?'active':''}">${safe(faultText(e))}</span>`,c=(v)=>`<td title="${safe(v,'')}">${safe(v)}</td>`,raw=v=>`<td>${v}</td>`;
      let cells=[];
      if(PAGE_KEY==='scada')cells=[c(({STATION:'역사',TRACK:'선로구간'})[e.locationKind]||'미분류'),c(e.locationKind==='TRACK'?'-':e.stnNm),c([e.trackSection,e.accessZone,e.instlPlcNm].filter(Boolean).join(' / ')),raw(name),c(actualType(e)),c(e.eqpmntIpAddr),raw(alarm),c(faultDate(e)),raw(proc)];
      else if(PAGE_KEY==='switch')cells=[c(e.stnNm),c(pbxKindLabel(e)),c(actualType(e)),c(e.gatewayDeviceId||e.eqpmntMngNo),raw(name),c(e.eqpmntIpAddr),c(monitorMethodLabels[e.deviceCheck]),c(r?r.dsbltyOcrnPlcNm:'-'),raw(alarm),c(faultDate(e)),c(actualFresh(e,'cpuUsgrt')?detailReading(e.cpuUsgrt):'-'),c(actualFresh(e,'mmryUsgrt')?detailReading(e.mmryUsgrt):'-'),raw(proc)];
      else cells=[c(e.stnNm),c(actualType(e)),c(e.gatewayDeviceId||e.eqpmntMngNo),raw(name),c(e.eqpmntIpAddr),raw(alarm),c(r?r.dsbltyGrdNm:'-'),c(faultDate(e)),c(actualFresh(e,'cpuUsgrt')?detailReading(e.cpuUsgrt):'-'),c(actualFresh(e,'mmryUsgrt')?detailReading(e.mmryUsgrt):'-'),c(compactDate(e.lastRspnsDt||e.clctDt)),c(e.eqpmntExpln),raw(proc)];
      return `<tr><td class="center"><input type="checkbox" class="facility-row-check" value="${Number(e.eqpmntSn)}"></td><td>${idx}</td><td>${status}</td>${cells.join('')}<td>${commonManage}</td></tr>`;
    }
    return `<tr><td class="center"><input type="checkbox" class="facility-row-check" value="${e.eqpmntSn}" ></td><td>${idx}</td><td>${status}</td><td title="${safe(place)}">${safe(place)}</td><td>${safe(e.eqpmntClsfNm||e.eqpmntSeCd)}</td><td>${safe(e.eqpmntMngNo)}</td><td class="equipment-name"><button type="button" onclick="openEquipmentDetail('${safe(e.eqpmntSn)}')">${safe(e.eqpmntNm)}</button></td><td>${safe(e.eqpmntIpAddr)}</td><td class="alarm-text ${normalizeStatusCode(e.sttsCd)!=='NORMAL'?'active':''}">${safe(e.sttsExpln||'-')}</td><td>${e.cpuUsgrt==null?'-':safe(Number(e.cpuUsgrt).toFixed(1))}</td><td>${e.mmryUsgrt==null?'-':safe(Number(e.mmryUsgrt).toFixed(1))}</td><td>${safe(compactDate(e.lastRspnsDt||e.clctDt))}</td><td title="${safe(e.eqpmntExpln||'등록 메모 확인 영역','')}">${safe(e.eqpmntExpln||'등록 메모 확인 영역')}</td><td>${commonManage}</td></tr>`;
  }
  
  function pagination(total) {
    const pages=Math.max(1,Math.ceil(total/PAGE_SIZE));
    if (currentPage>pages) currentPage=pages;
    const start=Math.max(1,currentPage-2), end=Math.min(pages,start+4);
    let buttons=`<button ${currentPage===1?'disabled':''} onclick="changeFacilityPage(${currentPage-1})">‹</button>`;
    for(let i=start;i<=end;i++) buttons+=`<button class="${i===currentPage?'on':''}" onclick="changeFacilityPage(${i})">${i}</button>`;
    buttons+=`<button ${currentPage===pages?'disabled':''} onclick="changeFacilityPage(${currentPage+1})">›</button>`;
    return `<div class="planner-pager">${buttons}</div>`;
  }
  /** 조회 조건의 장비 목록, 검색·추가·삭제·다운로드 컨트롤을 만든다. @returns {string} 목록 HTML */
  function equipmentTable() {
    const list=filteredEquipment();currentPage=Math.min(currentPage,Math.max(1,Math.ceil(list.length/PAGE_SIZE)));const start=(currentPage-1)*PAGE_SIZE,rows=list.slice(start,start+PAGE_SIZE);
    const pidsTabs=PAGE_KEY==='equipment'?`<div class="facility-subtabs fig-pids-tabs"><button type="button" class="${pidsArea==='PLATFORM'?'active':''}" onclick="setPidsArea('PLATFORM')">승강장 표시장치</button><button type="button" class="${pidsArea==='LOBBY'?'active':''}" onclick="setPidsArea('LOBBY')">대합실 표시장치</button><select class="input compact" aria-label="기타 장비 조회" onchange="setPidsArea(this.value)"><option value="" disabled ${['PLATFORM','LOBBY'].includes(pidsArea)?'selected':''}>기타 장비</option>${[['ALL','전체 장비'],['CONTROL','HSE / LSE'],['ETC','미분류 장비']].map(([v,t])=>`<option value="${v}" ${pidsArea===v?'selected':''}>${t}</option>`).join('')}</select></div>`:'<div></div>';
    const addBtn=global.hasPermission(PAGE_KEY,'regAuthrtYn')?`<button class="btn primary" onclick="openEquipmentModal()">+ 장비 등록</button>${PAGE_KEY==='equipment'&&!['PLATFORM','LOBBY'].includes(pidsArea)?'<button type="button" class="btn" onclick="openEquipmentModal(null,true)">기타 장비 등록</button>':''}`:'';
    const delBtn=global.hasPermission(PAGE_KEY,'delAuthrtYn')?`<button class="btn" onclick="deleteSelectedEquipment()">선택 삭제</button>`:'';
    const stationFilter = PAGE_KEY==='systems' ? `<select class="input compact" aria-label="역사 선택" onchange="selectFacilityStation(this.value)"><option value="" ${!currentStation?'selected':''}>전체 역사/위치</option>${(currentData.stations||[]).map(x=>`<option value="${safe(x.stnCd,'')}" ${currentStation===x.stnCd?'selected':''}>${safe(x.stnNm,'')}</option>`).join('')}</select>` : '';
    const typeChoices=PAGE_KEY==='switch'?[['EXCHANGE','교환설비'],['CONTROL','관제전화설비'],['__UNCLASSIFIED__','미분류']]:[...new Set((currentData.equipments||[]).map(e=>actualType(e)||'__UNCLASSIFIED__'))].sort().map(t=>[t,t==='__UNCLASSIFIED__'?'미분류':t]);
    const typeFilter=['switch','cctv'].includes(PAGE_KEY)?`<select class="input compact" aria-label="장비종류" onchange="setFacilityType(this.value)"><option value="">${PAGE_KEY==='switch'?'전체 설비':'전체 장비'}</option>${typeChoices.map(([v,t])=>`<option value="${safe(v,'')}" ${facilityType===v?'selected':''}>${safe(t)}</option>`).join('')}</select>`:'';
    const processFilter=PAGE_KEY==='scada'?`<select id="facilityProcessFilter" class="input compact" onchange="applyFacilityFilters()" aria-label="처리상태"><option value="">전체 처리상태</option>${[['UNCONFIRMED','미확인'],['TEMP_ACTN','임시조치'],['CONFIRMED','이관'],['COMPLETED','완료'],['NONE','현재 장애 없음']].map(([v,t])=>`<option value="${v}" ${facilityProcess===v?'selected':''}>${t}</option>`).join('')}</select>`:'';
    return `<section class="planner-card facility-list-card">
      <div class="planner-card-head list-title-row"><div><h3>상세목록</h3></div></div>
      <div class="facility-list-toolbar">${pidsTabs}<div class="list-filter-inline">${stationFilter}${typeFilter}<select id="facilityStatusFilter" class="input compact" onchange="applyFacilityFilters()"><option value="">상태 전체</option><option value="NORMAL" ${facilityStatus==='NORMAL'?'selected':''}>정상</option><option value="CAUTION" ${facilityStatus==='CAUTION'?'selected':''}>주의</option><option value="CRITICAL" ${facilityStatus==='CRITICAL'?'selected':''}>장애</option><option value="OFFLINE" ${facilityStatus==='OFFLINE'?'selected':''}>PING 실패</option><option value="UNKNOWN" ${facilityStatus==='UNKNOWN'?'selected':''}>미확인·수집지연</option></select>${processFilter}<input id="facilityKeyword" class="input search-input" placeholder="역사 / 위치 / 장비명 / IP 검색" value="${safe(facilityKeyword,'')}"><button class="btn primary search-btn" onclick="searchFacilityList()">검색</button>${PAGE_KEY==='systems'?'<button class="btn excel" onclick="exportTransmissionList()">Excel</button>':'<button class="btn excel" onclick="exportFacilityList()">Excel</button>'}</div></div>
      <div class="planner-table-meta"><span>총 <b>${list.length}</b>건</span><span class="table-sort-hint">최신순⌄</span></div>
      <div class="table-scroll"><table class="planner-table facility-table ${PAGE_KEY==='cctv'?'cctv-data-table':''}"><thead><tr>${tableColumns().map((c,i)=>`<th class="${i===0?'center':''}">${i===0?'<input type="checkbox" aria-label="현재 페이지 전체 선택" onchange="toggleFacilityChecks(this.checked)">':safe(c)}</th>`).join('')}</tr></thead><tbody>${rows.length?rows.map((item,idx)=>equipmentRow(item,start+idx+1)).join(''):`<tr><td colspan="${tableColumns().length}" class="empty-row">조회된 장비가 없습니다.</td></tr>`}</tbody></table></div>
      <div class="facility-bottom-bar"><div class="facility-list-actions">${addBtn}${delBtn}</div>${pagination(list.length)}</div>
    </section>`;
  }
  /**
   * 현재 전송설비 조회·상태 필터 결과를 엑셀에서 읽을 수 있는 UTF-8 CSV로 내보낸다.
   * 저장값은 화면과 동일한 /facility/data.ajax 조회 결과를 재사용한다.
   * @returns {void}
   */
  global.exportTransmissionList=function(){if(PAGE_KEY==='systems')global.exportFacilityList();};

  function downloadCsv(filename,headers,rows){const cell=v=>{let text=String(v==null?'':v);if(/^[=+@\-\t\r]/.test(text))text="'"+text;return '"'+text.replace(/"/g,'""')+'"';};const blob=new Blob(['\ufeff'+[headers].concat(rows).map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=filename;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  global.exportFacilityList=function(){const rows=filteredEquipment();if(!rows.length){global.showToast('다운로드할 조회 결과가 없습니다.',true);return;}const headers=tableColumns().slice(1,-1);const values=rows.map((r,i)=>{const table=document.createElement('table');table.innerHTML='<tbody>'+equipmentRow(r,i+1)+'</tbody>';return Array.from(table.querySelectorAll('td')).slice(1,-1).map(x=>x.textContent.trim());});downloadCsv('TNMS_'+config.name+'_상세목록.csv',headers,values);};
  function svgLine(svg,x1,y1,x2,y2){
    const ns='http://www.w3.org/2000/svg';
    const line=document.createElementNS(ns,'line');
    line.setAttribute('x1',x1); line.setAttribute('y1',y1); line.setAttribute('x2',x2); line.setAttribute('y2',y2);
    line.setAttribute('vector-effect','non-scaling-stroke'); svg.appendChild(line);
  }
  function localPoint(container,el,edge){
    const c=container.getBoundingClientRect(), r=el.getBoundingClientRect();
    return {x:r.left-c.left+r.width/2,y:(edge==='top'?r.top:r.bottom)-c.top};
  }
  function drawTopology(container){
    const svg=container.querySelector('.facility-connector-layer'); if(!svg)return;
    while(svg.firstChild)svg.removeChild(svg.firstChild);
    svg.setAttribute('viewBox',`0 0 ${container.clientWidth} ${container.clientHeight}`);
    svg.setAttribute('width',container.clientWidth); svg.setAttribute('height',container.clientHeight);
    if(container.dataset.topology==='tx'){
      const parent=container.querySelector('.js-tx-parent'), children=[...container.querySelectorAll('.js-tx-child')]; if(!parent||!children.length)return;
      const p=localPoint(container,parent,'bottom'), cps=children.map(ch=>localPoint(container,ch,'top'));
      const trunkY=Math.round((p.y+Math.min.apply(null,cps.map(v=>v.y)))/2);
      svgLine(svg,p.x,p.y,p.x,trunkY); svgLine(svg,cps[0].x,trunkY,cps[cps.length-1].x,trunkY); cps.forEach(cp=>svgLine(svg,cp.x,trunkY,cp.x,cp.y));
    } else if(container.dataset.topology==='pids'){
      const hs=[...container.querySelectorAll('.js-pids-hse')], lse=container.querySelector('.js-pids-lse'), zones=[...container.querySelectorAll('.js-pids-zone')]; if(!lse)return;
      const lt=localPoint(container,lse,'top'), lb=localPoint(container,lse,'bottom');
      const tnms=container.querySelector('.js-pids-tnms');if(tnms){const t=localPoint(container,tnms,'bottom');hs.forEach(h=>{const hp=localPoint(container,h,'top'),y=(t.y+hp.y)/2;svgLine(svg,t.x,t.y,t.x,y);svgLine(svg,t.x,y,hp.x,y);svgLine(svg,hp.x,y,hp.x,hp.y);});}
      hs.forEach(h=>{const hp=localPoint(container,h,'bottom'); const my=Math.round((hp.y+lt.y)/2); svgLine(svg,hp.x,hp.y,hp.x,my); svgLine(svg,hp.x,my,lt.x,my); svgLine(svg,lt.x,my,lt.x,lt.y);});
      if(zones.length){const zp=zones.map(z=>localPoint(container,z,'top')), my=Math.round((lb.y+Math.min.apply(null,zp.map(v=>v.y)))/2); svgLine(svg,lb.x,lb.y,lb.x,my); svgLine(svg,zp[0].x,my,zp[zp.length-1].x,my); zp.forEach(v=>svgLine(svg,v.x,my,v.x,v.y));}
    }
  }
  function drawAllTopologies(){document.querySelectorAll('.js-topology').forEach(drawTopology);}
  let topologyResizeTimer=null;
  function bindTopologyResize(){
    if(global.__facilityTopologyResizeBound)return; global.__facilityTopologyResizeBound=true;
    global.addEventListener('resize',function(){clearTimeout(topologyResizeTimer);topologyResizeTimer=setTimeout(drawAllTopologies,80);});
  }
  /** 5개 설비 공통 역사 현황을 유지하며 전송설비만 Figma 메인 탭을 적용한다. @returns {void} */
  function render() {
    const body=document.getElementById('pageBody');
    if (!body) return;
    body.innerHTML=`<div class="facility-planner-page ${PAGE_KEY==='systems'?'tnms-transmission-page':''} facility-stage2 facility-${PAGE_KEY}">${stationRail()}${selectedBar()}${PAGE_KEY==='systems'?transmissionWorkspace():overviewMarkup()+equipmentTable()}</div>`;
    global.enhanceTables(body);
    bindTopologyResize();
    requestAnimationFrame(function(){ requestAnimationFrame(drawAllTopologies); });
    const keyword=document.getElementById('facilityKeyword');
    if(keyword) keyword.addEventListener('keydown',e=>{if(e.key==='Enter')global.searchFacilityList();});
  }

  global.searchFacilityList=function(){const k=document.getElementById('facilityKeyword');facilityKeyword=k?k.value.trim():'';currentPage=1;render();};
  global.applyFacilityFilters=function(){const status=document.getElementById('facilityStatusFilter'),process=document.getElementById('facilityProcessFilter');facilityStatus=status?status.value:'';facilityProcess=process?process.value:'';currentPage=1;render();};
  global.changeFacilityPage=function(page){const total=filteredEquipment().length,pages=Math.max(1,Math.ceil(total/PAGE_SIZE));currentPage=Math.max(1,Math.min(pages,page));render();};
  global.setPidsArea=function(area){pidsArea=area;currentPage=1;render();};
  global.toggleFacilityChecks=function(checked){document.querySelectorAll('.facility-row-check').forEach(x=>x.checked=checked);};
  global.selectFacilityStation=async function(stnCd){currentStation=stnCd||'';facilityType='';currentPage=1;await loadFacility();};

  global.loadFacility=async function(){
    const revision=++loadRevision;
    try{
      const params=new URLSearchParams({linkSysCd:config.linkSysCd});
      if(currentStation) params.set('stnCd',currentStation);
      const keyword=document.getElementById('facilityKeyword');
      if(keyword)facilityKeyword=keyword.value.trim();
      // The selected-station overview stays independent of the list keyword; list search runs on the complete scoped device response.
      const nextData=await global.api('/facility/data.ajax?'+params.toString());
      if(revision!==loadRevision)return;
      let nextAlarms=[],nextAlarmError=false;
      if(PAGE_KEY==='scada'||PAGE_KEY==='cctv'||(PAGE_KEY==='systems'&&currentStation)){
        try{const alarmParams=new URLSearchParams({linkSysCd:config.linkSysCd,recent:'Y'});if(currentStation)alarmParams.set('stnCd',currentStation);if(PAGE_KEY==='equipment')alarmParams.set('eventYn','1');const alarms=await global.api('/facility/fault-history.ajax?'+alarmParams);nextAlarms=alarms.faults||[];}catch(e){nextAlarmError=true;}
      }
      if(PAGE_KEY==='equipment')nextAlarms=(nextData.gatewayFaults||[]).slice(0,4);
      if(revision!==loadRevision)return;
      if(openingEquipment || (global.TNMS_FACILITY_REFRESHING && (document.querySelector('.modal-panel') || document.querySelector('.facility-row-check:checked'))))return;
      currentData=nextData;activeFaultByDevice=new Map((nextData.gatewayFaults||[]).map(r=>[equipmentKey(r),r]));recentAlarmRows=nextAlarms;recentAlarmError=nextAlarmError;
      currentData.stations=currentData.stations||[];currentData.equipments=currentData.equipments||[];currentData.summary=currentData.summary||{};currentData.statusCodes=currentData.statusCodes||[];currentData.lseCandidates=currentData.lseCandidates||[];currentData.equipmentLinks=currentData.equipmentLinks||[];currentData.scadaEvents=currentData.scadaEvents||[];currentData.gatewayFaults=currentData.gatewayFaults||[];
      render();
      const next=document.getElementById('facilityKeyword'); if(next)next.value=facilityKeyword;
    }catch(e){global.showToast(e.message,true);}
  };

  function detailPair(label, value, cls){ return `<div class="detail-pair ${cls||''}"><span>${safe(label)}</span><b>${value}</b></div>`; }
  function formField(label, control, required, extraCls){ return `<div class="planner-form-field ${extraCls||''}"><label>${safe(label)}${required?' <em>*</em>':''}</label>${control}</div>`; }
  function inputControl(name, value, placeholder, attrs){ return `<input class="form-control" name="${name}" value="${safe(value||'','')}" placeholder="${safe(placeholder||'','')}" ${attrs||''}>`; }
  function selectControl(name, options, attrs){ return `<select class="form-control" name="${name}" ${attrs||''}>${options}</select>`; }

  const monitorMethodLabels={0:'미대상',1:'SNMPv1',2:'SNMPv2c',3:'SNMPv3',10:'PING',11:'Socket',12:'API'};
  function detailReading(value){return value==null||value===''||!Number.isFinite(Number(value))?'-':Number(value).toFixed(1)+'%';}
  function detailActions(sn){return `<div class="system-form-actions"><div><button class="btn" onclick="closeModal()">닫기</button>${global.hasPermission(PAGE_KEY,'mdfcnAuthrtYn')?`<button class="btn primary" onclick="closeModal();openEquipmentModal(${Number(sn)})">수정</button>`:''}</div></div>`;}
  function detailHeader(title,description){return `<div class="system-form-head"><div><h2>${safe(title)}</h2><p>${safe(description)}</p></div><button class="modal-close" onclick="closeModal()" aria-label="닫기">×</button></div>`;}
  function facilityReadField(label,value,wide){return `<div class="facility-read-field${wide?' is-wide':''}"><span class="facility-read-label">${safe(label)}</span><div class="facility-read-value">${safe(value)}</div></div>`;}
  function detailGrid(title,fields){return `${title?`<h3 class="system-form-section">${safe(title)}</h3>`:''}<div class="facility-read-grid">${fields.map(([label,value,wide])=>facilityReadField(label,value,wide)).join('')}</div>`;}
  function facilityDetailHeader(title,e){return `<div class="facility-read-head"><h2>${safe(title)} <span class="planner-status ${statusType(e.sttsCd)}"><i></i>${safe(statusLabel(e))}</span></h2><button type="button" class="modal-close" onclick="closeModal()" aria-label="닫기">×</button></div>`;}
  function facilityDetailSub(e,right){return `<div class="facility-read-sub"><strong>${safe(config.name)}</strong><span>${safe(right||('EMS ID '+(e.emsId==null?'-':e.emsId)))}</span></div>`;}
  function facilityDetailActions(sn){return `<div class="system-form-actions">${global.hasPermission(PAGE_KEY,'delAuthrtYn')?`<button class="btn system-delete" type="button" onclick="deleteSingleEquipment(${Number(sn)})">삭제</button>`:''}<div><button class="btn" type="button" onclick="closeModal()">닫기</button>${global.hasPermission(PAGE_KEY,'mdfcnAuthrtYn')?`<button class="btn primary" type="button" onclick="closeModal();openEquipmentModal(${Number(sn)})">수정</button>`:''}</div></div>`;}
  function facilityPerf(e,field){return actualFresh(e,field)?detailReading(e[field]):'-';}
  function detailMemo(e){return `<div class="equipment-memo-block"><label>관리 메모</label><div>${safe(e.eqpmntExpln,'등록된 관리 메모가 없습니다.')}</div></div>`;}
  function transmissionDetail(e,sn,settings,settingsError){
    const method=Number(e.deviceCheck),a=settings||{};
    const configured=v=>v==null?'미확인':Number(v)===1?'등록됨':'미등록';
    let protocol='';
    if(settingsError)protocol='<p class="system-form-note" role="status">접속 설정을 조회할 수 없습니다.</p>';
    else if(method===10)protocol=detailGrid('PING 설정',[['등록방법','PING'],['심각도',({4:'긴급',3:'높음',2:'낮음',1:'경고',0:'정보'})[a.pingLevel]]]);
    else if(method===2)protocol=detailGrid('SNMPv2c 설정',[['Community',configured(a.hasV2Community)]]);
    else if(method===3){
      const fields=[['사용자명',a.v3SecureName],['보안 레벨',({0:'noAuthNoPriv',1:'authNoPriv',2:'authPriv'})[a.v3SecureLevel]]];
      if([1,2].includes(Number(a.v3SecureLevel))&&a.v3SecureLevel!=null)fields.push(['인증 알고리즘',({0:'MD5',1:'SHA',2:'SHA-256',3:'SHA-512'})[a.v3AuthProtocol]],['인증 비밀번호',configured(a.hasAuthPassword)]);
      if(Number(a.v3SecureLevel)===2)fields.push(['암호화 알고리즘',({0:'DES (CBC-DES)',1:'AES',2:'AES-128 (CFB-AES-128)',3:'AES-256'})[a.v3PrivProtocol]],['암호화 비밀번호',configured(a.hasPrivPassword)]);
      protocol=detailGrid('SNMPv3 설정',fields);
    }
    global.showModal(`${facilityDetailHeader('전송설비 장비 상세',e)}
      ${detailGrid('기본정보',[['설비',config.name],['역사 / 위치',[e.stnNm,e.instlPlcNm].filter(Boolean).join(' / ')],['장비구분',e.eqpmntSeCd],['모델명',e.eqpmntMdlNm],['등록방법',monitorMethodLabels[e.deviceCheck]],['관리 IP',e.eqpmntIpAddr],['장비명',e.eqpmntNm,true],['장비 ID',e.gatewayDeviceId||e.eqpmntMngNo,true]])}
      ${protocol}${detailGrid('운영 현황',[['현재 알람',e.sttsExpln],['최근 수신일시',compactDate(e.lastRspnsDt||e.clctDt)],['CPU 사용률',detailReading(e.cpuUsgrt)],['Memory 사용률',detailReading(e.mmryUsgrt)],['DISK 사용률',detailReading(e.diskUsgrt)]])}${detailMemo(e)}${detailActions(sn)}`);
    document.querySelector('.modal-panel').classList.add('system-equipment-modal','facility-tx-detail','facility-read-modal');
  }
  function pidsDisplayDetail(e,sn){
    const faults=(currentData.gatewayFaults||[]).filter(r=>String(r.emsId)===String(e.emsId)&&String(r.souEqpmntId||r.deviceId||'')===String(e.gatewayDeviceId)&&String(r.eventYn)==='1');
    const time=r=>{const v=r.dsbltyOcrnDt;return /^\d{13}$/.test(String(v))?Number(v):Date.parse(String(v||'').replace(' ','T'))||0;};
    const latest=faults.sort((a,b)=>time(b)-time(a))[0];
    const cells=[['역사',e.stnNm],['위치구분',({PLATFORM:'승강장',LOBBY:'대합실'})[e.pidsArea]||'미분류'],['장비구분',e.eqpmntSeCd],['IP',e.eqpmntIpAddr],['연결 LSE',e.lseEqpmntNms||'미등록'],['최근응답',compactDate(e.lastRspnsDt||e.clctDt)],['알림 발생일시',latest?compactDate(latest.dsbltyOcrnDt):'-'],['처리상태',latest?alarmProcess(latest):'-'],['장비 ID',e.gatewayDeviceId||e.eqpmntMngNo],['장비번호',e.pidsDeviceNo]];
    const links=[['CCTV',e.pidsCctvLink],['시계',e.pidsClockLink],['화재경보기',e.pidsFireLink],['열차 진출입 정보',e.pidsTrainLink]];
    global.showModal(`${detailHeader('장비 상세','장비의 상세 정보와 현재 상태를 확인합니다.')}<div class="pids-detail-banner"><div><small>장비명</small><strong>${safe(e.eqpmntNm)}</strong></div><div><small>현재 알림</small><strong>${safe(latest?latest.dsbltyOcrnCn:e.sttsExpln)}</strong></div><span class="planner-status ${statusType(e.sttsCd)}"><i></i>${safe(statusLabel(e))}</span></div><dl class="pids-detail-table">${cells.map(([k,v])=>`<div><dt>${safe(k)}</dt><dd>${safe(v)}</dd></div>`).join('')}</dl><h3 class="system-form-section">하부 연동정보</h3><div class="pids-detail-links">${links.map(([k,v])=>`<div><b>${safe(k)}</b><span>${safe(v,'미등록')}</span></div>`).join('')}</div><p class="system-form-note">등록된 연결 대상만 표시합니다. 하부 장비의 실시간 상태는 수집하지 않습니다.</p>${detailMemo(e)}${detailActions(sn)}`);
    document.querySelector('.modal-panel').classList.add('system-equipment-modal','facility-pids-detail');
  }

  function systemFacilityDetail(e,sn){
    const r=activeFault(e),scada=PAGE_KEY==='scada',pbx=PAGE_KEY==='switch';
    const place=[e.stnNm,e.instlPlcNm].filter(Boolean).join(' / '),id=e.gatewayDeviceId||e.eqpmntMngNo;
    const cpu=facilityPerf(e,'cpuUsgrt'),memory=facilityPerf(e,'mmryUsgrt');
    const alarmText=r?r.dsbltyOcrnCn:(e.sttsExpln||'현재 수집된 장애 없음');
    const fields=scada?[
      ['위치유형',({STATION:'역사',TRACK:'선로구간'})[e.locationKind]||'미분류'],['역사 / 구간',e.locationKind==='TRACK'?e.trackSection:e.stnNm],
      ['출입구역',e.accessZone],['장비 ID',id],['장비명',e.eqpmntNm],['장비구분',actualType(e)],['장비 IP',e.eqpmntIpAddr]
    ]:[
      [pbx?'설비구분':'장비종류',pbx?pbxKindLabel(e):actualType(e)],['역사 / 무인국사',place],['장비 ID',id],['장비명',e.eqpmntNm],
      [pbx?'장비종류':'모델명',pbx?actualType(e):e.eqpmntMdlNm],['IP 주소',e.eqpmntIpAddr],['감시방식',monitorMethodLabels[e.deviceCheck]],['통신상태',deviceStatusText(e)]
    ];
    const basic=scada?`<div class="facility-read-grid">${fields.map(([k,v])=>facilityReadField(k,v)).join('')}<div class="facility-read-grid facility-read-split">${facilityReadField('CPU',cpu)}${facilityReadField('Memory',memory)}</div></div>`:detailGrid('기본정보',fields);
    const alarmFields=[['현재 알람',alarmText],['장애등급',r&&r.dsbltyGrdNm],['발생시간',faultDate(e)],['발생 / 복구',r?(String(r.eventYn)==='1'?'발생':'복구'):'-'],['처리상태',faultProcess(e)],['최근 수신일시',compactDate(e.lastRspnsDt||e.clctDt)],['장애 발생위치',r&&r.dsbltyOcrnPlcNm],['세부위치',e.instlPlcNm]];
    const duration=r&&r.elapsedSec!=null?alarmDuration({facilityDurationSec:r.elapsedSec}):'-';
    const meta=(label,value)=>`<div class="facility-read-meta"><span>${safe(label)}</span><strong>${safe(value)}</strong></div>`;
    const info=scada?`<h3 class="system-form-section">현재 장애</h3><div class="facility-read-info"><strong class="facility-read-alarm-title">${safe(alarmText)}</strong><div class="facility-read-info-grid">${meta('장애등급',r&&r.dsbltyGrdNm)}${meta('처리상태',faultProcess(e))}${meta('발생시각',faultDate(e))}${meta('해제시각',r?compactDate(r.dsbltyEndDt):'-')}${meta('장애 지속시간',duration)}${meta('최근 수신일시',compactDate(e.lastRspnsDt||e.clctDt))}${meta('장애 발생위치',r&&r.dsbltyOcrnPlcNm)}${meta('상세 위치',e.instlPlcNm)}</div></div>`:`<h3 class="system-form-section">장애·성능정보</h3><div class="facility-read-info"><div class="facility-read-info-grid">${[['CPU 사용률',cpu],['Memory 사용률',memory],...alarmFields].map(([k,v])=>meta(k,v)).join('')}</div></div>`;
    global.showModal(`${facilityDetailHeader('장비 상세',e)}${facilityDetailSub(e,scada&&r?'처리상태: '+faultProcess(e):'')}${basic}${info}${detailMemo(e)}${facilityDetailActions(sn)}`);
    document.querySelector('.modal-panel').classList.add('system-equipment-modal','facility-stage2-detail','facility-detail-'+PAGE_KEY,'facility-read-modal');
  }
  global.openEquipmentDetail=async function(eqpmntSn){
    if(openingEquipment)return;openingEquipment=true;
    try{
      const live=(currentData.equipments||[]).find(x=>String(x.eqpmntSn)===String(eqpmntSn) && x.gatewayManaged==='Y');
      const detailUrl=live
        ? '/facility/gateway-detail.ajax?emsId='+encodeURIComponent(live.emsId)+'&deviceId='+encodeURIComponent(live.gatewayDeviceId)
        : '/facility/detail.ajax?eqpmntSn='+encodeURIComponent(eqpmntSn);
      const e=await global.api(detailUrl);
      if(PAGE_KEY==='systems'){
        let settings={},settingsError=false;
        if([2,3,10].includes(Number(e.deviceCheck))){try{settings=await global.api('/facility/transmission-settings.ajax?linkSysCd=EMS_TX&emsId='+encodeURIComponent(e.emsId)+'&deviceId='+encodeURIComponent(e.gatewayDeviceId));}catch(err){settingsError=true;}}
        transmissionDetail(e,eqpmntSn,settings,settingsError);return;
      }
      if(PAGE_KEY==='equipment'&&(String(e.eqpmntSeCd||'').toUpperCase()==='TDI'||['PLATFORM','LOBBY'].includes(e.pidsArea))){pidsDisplayDetail(e,eqpmntSn);return;}
      if(['scada','switch','cctv'].includes(PAGE_KEY)){systemFacilityDetail(e,eqpmntSn);return;}
      const items=[];
      const perfText=(e.cpuUsgrt==null?'-':Number(e.cpuUsgrt).toFixed(1)+'%')+' / '+(e.mmryUsgrt==null?'-':Number(e.mmryUsgrt).toFixed(1)+'%');
      items.push(detailPair('설비', safe(config.name)));
      items.push(detailPair('역사 / 위치', safe([e.stnNm,e.instlPlcNm].filter(Boolean).join(' / '))));
      items.push(detailPair('장비 ID', safe(e.gatewayDeviceId||e.eqpmntMngNo)));
      items.push(detailPair('장비명', safe(e.eqpmntNm)));
      items.push(detailPair('감시방식',safe(({0:'미대상',1:'SNMPv1',2:'SNMPv2c',3:'SNMPv3',10:'PING',11:'Socket',12:'API'})[e.deviceCheck])));
      items.push(detailPair('최근 수신일시',safe(compactDate(e.lastRspnsDt||e.clctDt))));
      items.push(detailPair('장비구분', safe(e.eqpmntClsfNm||e.eqpmntSeCd)));
      items.push(detailPair('IP', safe(e.eqpmntIpAddr)));
      if(e.serverIp)items.push(detailPair('서버 IP',safe(e.serverIp)));
      items.push(detailPair('CPU / Memory', safe(perfText)));
      if(PAGE_KEY==='systems') items.push(detailPair('DISK',e.diskUsgrt==null?'-':safe(Number(e.diskUsgrt).toFixed(1)+'%')));
      if(PAGE_KEY==='equipment'){items.push(detailPair('표시장치 구분',safe(({PLATFORM:'승강장',LOBBY:'대합실'})[e.pidsArea],'미분류')));items.push(detailPair('장비번호',safe(e.pidsDeviceNo)));items.push(detailPair('연결 LSE',safe(e.lseEqpmntNms,'미등록')));}
      if(PAGE_KEY==='switch') items.push(detailPair('설비 구분 (WEB)',safe(({EXCHANGE:'교환설비',CONTROL:'관제전화설비'})[e.pbxKind],'미분류')));
      if(PAGE_KEY==='scada'){items.push(detailPair('위치 유형',safe(({STATION:'역사',TRACK:'선로구간'})[e.locationKind],'미분류')));items.push(detailPair('선로구간',safe(e.trackSection)));items.push(detailPair('출입구역',safe(e.accessZone)));}
      if(PAGE_KEY==='equipment') [['CCTV','pidsCctvLink'],['시계','pidsClockLink'],['화재경보기','pidsFireLink'],['열차 진출입','pidsTrainLink']].forEach(([label,key])=>items.push(detailPair(label+' (등록 구성)',safe(e[key],'미등록'))));
      items.push(detailPair('현재 장애', `<span class="detail-alarm ${normalizeStatusCode(e.sttsCd)!=='NORMAL'?'active':''}">${safe(e.sttsExpln||'-')}</span>`));
      const statusFields=items.filter(x=>/최근 수신일시|CPU \/ Memory|DISK|현재 장애/.test(x));
      const basicFields=items.filter(x=>!statusFields.includes(x));
      global.showModal(`<div class="system-form-head"><div><h2>장비 상세 <span class="planner-status ${statusType(e.sttsCd)}"><i></i>${safe(statusLabel(e))}</span></h2><p>${safe(config.name)}</p></div><button class="modal-close" onclick="closeModal()" aria-label="닫기">×</button></div><h3 class="system-form-section">기본정보</h3><div class="system-detail-grid">${basicFields.join('')}</div><h3 class="system-form-section">운영 및 수집 현황</h3><div class="system-detail-grid">${statusFields.join('')}</div><div class="equipment-memo-block"><label>관리 메모</label><div>${safe(e.eqpmntExpln||'등록된 관리 메모가 없습니다.')}</div></div><div class="system-form-actions">${global.hasPermission(PAGE_KEY,'delAuthrtYn')?`<button class="btn system-delete" onclick="deleteSingleEquipment(${Number(eqpmntSn)})">삭제</button>`:''}<div><button class="btn" onclick="closeModal()">닫기</button>${global.hasPermission(PAGE_KEY,'mdfcnAuthrtYn')?`<button class="btn primary" onclick="closeModal();openEquipmentModal(${Number(eqpmntSn)})">수정</button>`:''}</div></div>`);
      const panel=document.querySelector('.modal-panel');if(panel)panel.classList.add('system-equipment-modal');
    }catch(e){global.showToast(e.message,true);}finally{openingEquipment=false;}
  };

  /**
   * 전송설비 등록방법/secure_level에 따라 연관 입력을 표시하고 비활성화한다.
   * 숨긴 필드는 폼 전송 대상에서도 제외하여 사용하지 않는 프로토콜을 저장하지 않는다.
   * @param {HTMLFormElement} form 장비 등록/수정 폼
   * @param {Object} existing 기존 비밀값 등록 여부(비밀번호 내용은 수신하지 않음)
   * @returns {void}
   */
  function updateTransmissionProtocolFields(form, existing) {
    const method=String(form.elements.namedItem('deviceCheck').value);
    const levelInput=form.elements.namedItem('v3SecureLevel');
    const level=String(levelInput.value);
    const caption=form.querySelector('.tnms-tx-protocol-caption');
    if(caption){caption.hidden=!['10','2','3'].includes(method);caption.querySelector('h3').textContent=({10:'PING 설정',2:'SNMPv2c 설정',3:'SNMPv3 설정'})[method]||'';}
    const oldMethod=String(existing.deviceCheck == null ? '' : existing.deviceCheck);
    const oldLevel=String(existing.v3SecureLevel == null ? '' : existing.v3SecureLevel);
    const sameV3User=String(form.elements.namedItem('v3SecureName').value)===String(existing.v3SecureName||'');
    const active={
      pingLevel:method==='10',
      v2Community:method==='2',
      v3SecureName:method==='3',
      v3SecureLevel:method==='3',
      v3AuthProtocol:method==='3' && (level==='1'||level==='2'),
      v3AuthPw:method==='3' && (level==='1'||level==='2'),
      v3PrivProtocol:method==='3' && level==='2',
      v3PrivPw:method==='3' && level==='2'
    };
    Object.keys(active).forEach(function(name){
      const input=form.elements.namedItem(name);
      if(!input)return;
      input.closest('.planner-form-field').style.display=active[name]?'':'none';
      input.disabled=!active[name];
      const mayKeep= name==='v2Community' ? oldMethod==='2' && Number(existing.hasV2Community)===1
        : name==='v3AuthPw' ? oldMethod==='3' && sameV3User && (oldLevel==='1'||oldLevel==='2') && Number(existing.hasAuthPassword)===1
        : name==='v3PrivPw' ? oldMethod==='3' && sameV3User && oldLevel==='2' && Number(existing.hasPrivPassword)===1
        : false;
      input.required=active[name] && !mayKeep;
    });
  }

  /**
   * SNMPv3 알고리즘 코드를 DB 컬럼의 실제 주석 정의에 맞춰 선택지로 만든다.
   * @param {Array<Array>} choices [코드,표시명] 목록
   * @param {?number} current 기 저장 코드
   * @returns {string} select 하위 option HTML
   */
  function transmissionAlgorithmOptions(choices, current) {
    return '<option value="">선택해 주세요</option>'+choices.map(function(item){
      return `<option value="${item[0]}" ${current!=null && String(current)===String(item[0])?'selected':''}>${safe(item[1],'')}</option>`;
    }).join('');
  }

  /** 행선안내 표시장치 전용 Figma 등록/수정 모달. 장비 ID와 이름은 자동 생성하지 않는다. */
  function showPidsDisplayForm(obj, eqpmntSn){
    const edit=!!obj; obj=obj||{};
    const selected= ['PLATFORM','LOBBY'].includes(obj.pidsArea)?obj.pidsArea:(!edit&&pidsArea==='LOBBY'?'LOBBY':'PLATFORM');
    const stations=currentData.stations||[];
    const stnValue=edit?String(obj.stnCd||'Unknown'):String(currentStation||'');
    const locked=edit&&stnValue!=='Unknown'&&stnValue!=='';
    const station=stations.find(x=>String(x.stnCd)===stnValue);
    const stnLabel=(station&&station.stnNm)||obj.stnNm||stnValue;
    const stationOptions='<option value="">역사를 선택해 주세요</option>'+stations.map(x=>`<option value="${safe(x.stnCd,'')}" ${String(x.stnCd)===stnValue?'selected':''}>${safe(x.stnNm)}</option>`).join('');
    const stationInput=locked?`<input class="form-control" value="${safe(stnLabel,'')}" readonly><input type="hidden" name="stnCd" value="${safe(stnValue,'')}">`:selectControl('stnCd',stationOptions,'required');
    const selectedIds=new Set((obj.pidsLseIds||[]).map(String));
    const candidates=(currentData.lseCandidates||[]).filter(x=>x.gatewayDeviceId&&x.gatewayDeviceId!==obj.gatewayDeviceId);
    // 기존 연결이 현재 후보 목록에 없더라도 사용자에게 명확히 알리고 임의로 삭제하지 않는다.
    const candidateMap=new Map(candidates.map(x=>[String(x.gatewayDeviceId),x]));
    const missing=[...selectedIds].filter(id=>!candidateMap.has(id));
    const lseItems=candidates.map(x=>`<label class="pids-lse-option"><input type="checkbox" name="pidsLseIds" value="${safe(x.gatewayDeviceId,'')}" ${selectedIds.has(String(x.gatewayDeviceId))?'checked':''}><span>${safe(x.eqpmntNm)} <small>${safe(x.stnNm,'')} · ${safe(x.gatewayDeviceId)}</small></span></label>`).join('');
    const hidden=(name,v)=>`<input type="hidden" name="${name}" value="${safe(v,'')}">`;
    const extras=[formField('제조사',inputControl('deviceMaker',obj.deviceMaker,'제조사','maxlength="100"'),false),formField('서버 IP',inputControl('serverIp',obj.serverIp,'서버 IP','maxlength="20"'),false),formField('모델명',inputControl('eqpmntMdlNm',obj.eqpmntMdlNm,'모델명','maxlength="100"'),false),formField('상태 점검방법',selectControl('deviceCheck',[[0,'미대상'],[1,'SNMPv1'],[2,'SNMPv2c'],[3,'SNMPv3'],[10,'PING'],[11,'Socket'],[12,'API']].map(([v,t])=>`<option value="${v}" ${Number(obj.deviceCheck||0)===v?'selected':''}>${t}</option>`).join('')),false),formField('테스트 장비',selectControl('testYn',`<option value="N" ${obj.testYn!=='Y'?'selected':''}>아니오</option><option value="Y" ${obj.testYn==='Y'?'selected':''}>예</option>`),false),formField('사용여부',selectControl('useYn',`<option value="Y" ${obj.useYn!=='N'?'selected':''}>사용</option><option value="N" ${obj.useYn==='N'?'selected':''}>미사용</option>`),false)];
    const linkFields=[['CCTV','pidsCctvLink'],['시계','pidsClockLink'],['화재경보기','pidsFireLink'],['열차 진출입','pidsTrainLink']].map(([label,key])=>formField(label,inputControl(key,obj[key],'연결 장비명 또는 식별자','maxlength="200"'),false)).join('');
    const locationValue=(obj.instlPlcNm===stnLabel||obj.instlPlcNm===obj.stnNm)?'':obj.instlPlcNm;
    global.showModal(`<div class="pids-display-head"><div><h2>장비 ${edit?'수정':'추가'}</h2><p>${edit?'기존 장비 정보를 확인하고 변경할 항목을 수정해 주세요.':'역사와 장비정보를 확인한 후 필수 항목을 입력해 주세요.'}</p></div><button type="button" class="modal-close" aria-label="닫기" onclick="closeModal()">×</button></div>
      <form id="equipmentForm" class="pids-display-form">${hidden('linkSysCd',config.linkSysCd)}${hidden('emsId',edit?obj.emsId:'')}${edit?hidden('gatewayDeviceId',obj.gatewayDeviceId):''}${hidden('eqpmntSeCd',edit?obj.eqpmntSeCd:'TDI')}${hidden('pidsArea',selected)}${hidden('instlPlcNm',obj.instlPlcNm||'')}
      <div class="pids-display-tabs" role="group" aria-label="표시장치 구분">${[['PLATFORM','승강장 표시장치'],['LOBBY','대합실 표시장치']].map(([v,t])=>`<button type="button" data-pids-area="${v}" class="${v===selected?'active':''}" aria-pressed="${v===selected}">${t}</button>`).join('')}${edit?'<small>표시장치 분류 변경 가능</small>':''}</div>
      <div class="pids-display-grid">
        ${formField('역사'+(locked?' (변경 불가)':''),stationInput,!locked)}
        ${formField('장비번호 (선택)',inputControl('pidsDeviceNo',obj.pidsDeviceNo,'현장 EMS 장비번호','maxlength="50"'),false)}
        ${formField('장비명',inputControl('eqpmntNm',obj.eqpmntNm,'장비명을 직접 입력해 주세요.','required maxlength="200"'),true,'span-2')}
        ${formField('관리 IP',inputControl('eqpmntIpAddr',obj.eqpmntIpAddr,'관리 IP를 입력해 주세요.','required maxlength="20"'),true)}
        <div class="planner-form-field pids-lse-field"><label>연결 LSE <small>복수 선택 가능</small></label><div class="pids-lse-picker"><button type="button" class="pids-lse-trigger" aria-expanded="false"><span class="pids-lse-chips"></span><span aria-hidden="true">⌄</span></button><div class="pids-lse-dropdown" hidden>${lseItems||'<p>등록된 LSE 서버가 없습니다.</p>'}</div></div>${missing.length?`<small class="pids-lse-warning">현재 조회할 수 없는 기존 연결: ${safe(missing.join(', '))}. 저장 전 연결을 확인해 주세요.</small>`:''}</div>
        ${formField('상세 설치위치 (선택)',inputControl('pidsLocationInput',locationValue,'현장에서 찾기 위한 상세 위치','maxlength="300"'),false)}
        ${formField('장비 ID (게이트웨이 식별자)',inputControl('eqpmntMngNo',obj.gatewayDeviceId||obj.eqpmntMngNo,'장비 ID 직접 입력','required maxlength="50" '+(edit?'readonly':'')),true)}
        ${formField('관리 메모',`<textarea class="form-control" name="eqpmntExpln" rows="3" placeholder="장비에 대한 추가 정보를 입력해 주세요.">${safe(obj.eqpmntExpln||'','')}</textarea>`,false,'span-2')}
      </div>
      <details class="pids-display-extra"><summary>추가 설정 및 하부연동 구성</summary><div class="pids-display-grid">${extras.join('')}${linkFields}</div><small>하부연동은 등록한 연결 정보이며 실시간 상태가 아닙니다.</small></details>
      <div class="pids-display-notice"><strong>안내 사항</strong><p>장비 ID와 장비명은 직접 입력합니다. 장비번호와 연결 LSE는 등록된 정보에 맞게 설정해 주세요.<br>장비 상태·현재 알림·최근 수신일시는 실제 연동 데이터로 표시됩니다.${edit?'<br>장비 ID와 기존 이력은 유지됩니다.':''}</p></div>
      <div class="pids-display-actions">${edit&&global.hasPermission(PAGE_KEY,'delAuthrtYn')?`<button type="button" class="btn danger pids-delete" onclick="deleteSingleEquipment(${Number(eqpmntSn)})">삭제</button>`:''}<div><button type="button" class="btn" onclick="closeModal()">취소</button><button type="submit" class="btn primary">${edit?'수정':'등록'}</button></div></div></form>`);
    const form=document.getElementById('equipmentForm');
    form.closest('.modal-panel').classList.add('pids-display-modal');
    const area=form.elements.namedItem('pidsArea');
    form.querySelectorAll('[data-pids-area]').forEach(btn=>btn.addEventListener('click',()=>{area.value=btn.dataset.pidsArea;form.querySelectorAll('[data-pids-area]').forEach(b=>{const active=b===btn;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});}));
    const picker=form.querySelector('.pids-lse-picker'), trigger=picker.querySelector('.pids-lse-trigger'), list=picker.querySelector('.pids-lse-dropdown'), chips=picker.querySelector('.pids-lse-chips');
    const checks=[...picker.querySelectorAll('input[type=checkbox]')];
    function updateChips(){const checked=checks.filter(c=>c.checked);chips.innerHTML=checked.length?checked.map(c=>`<span class="pids-lse-chip">${safe(candidateMap.get(c.value).eqpmntNm)}</span>`).join(''):'<span class="pids-lse-placeholder">연결 LSE 선택</span>';trigger.title=checked.map(c=>candidateMap.get(c.value).eqpmntNm).join(', ');}
    function setExpanded(on){list.hidden=!on;trigger.setAttribute('aria-expanded',String(on));}
    trigger.addEventListener('click',()=>setExpanded(list.hidden));checks.forEach(c=>c.addEventListener('change',updateChips));updateChips();
    form.addEventListener('click',ev=>{if(!picker.contains(ev.target))setExpanded(false);});
    picker.addEventListener('keydown',ev=>{if(ev.key==='Escape'){ev.preventDefault();setExpanded(false);trigger.focus();}});
    form.addEventListener('submit',async ev=>{
      ev.preventDefault();
      if(missing.length){global.showToast('조회할 수 없는 기존 LSE 연결이 있습니다. DB 연결정보를 먼저 확인해 주세요.',true);return;}
      const code=form.elements.namedItem('stnCd').value, chosen=stations.find(x=>String(x.stnCd)===code);
      if(!code||(!locked&&!chosen)){global.showToast('역사를 선택해 주세요.',true);return;}
      const loc=form.elements.namedItem('pidsLocationInput').value.trim();
      form.elements.namedItem('instlPlcNm').value=loc||(locked?stnLabel:chosen.stnNm);
      // 화면 전용 입력은 기존 API에 전달하지 않는다.
      const body=new URLSearchParams(new FormData(form));body.delete('pidsLocationInput');
      const submit=form.querySelector('button[type=submit]');submit.disabled=true;
      try{await global.api('/facility/save.ajax',{method:'POST',body});pidsArea=area.value;currentPage=1;if(currentStation&&currentStation!==code)currentStation=code;global.closeModal();global.showToast(edit?'장비를 수정했습니다.':'장비를 등록했습니다.');await global.loadFacility();}
      catch(err){global.showToast(err.message,true);}finally{submit.disabled=false;}
    });
  }

  /** SCADA·교환·CCTV 전용 화면. 공통 저장 API 및 식별자 유지. */
  function showSystemEquipmentForm(obj, eqpmntSn){
    const edit=!!obj;obj=obj||{};
    const scada=PAGE_KEY==='scada',pbx=PAGE_KEY==='switch';
    const options=(choices,current)=>choices.map(([v,t])=>`<option value="${safe(v,'')}" ${String(v)===String(current)?'selected':''}>${safe(t,'')}</option>`).join('');
    const stationOpts=options([['Unknown','역사 미확인'],...(currentData.stations||[]).map(x=>[x.stnCd,x.stnNm])],obj.stnCd||currentStation||'Unknown');
    const typeList=[...new Set((currentData.equipments||[]).map(x=>x.eqpmntSeCd).filter(Boolean))];
    if(obj.eqpmntSeCd&&!typeList.includes(obj.eqpmntSeCd))typeList.push(obj.eqpmntSeCd);
    const typeInput=inputControl('eqpmntSeCd',obj.eqpmntSeCd,'장비 종류 입력 또는 선택','required maxlength="50" list="systemDeviceTypes"')+`<datalist id="systemDeviceTypes">${typeList.map(x=>`<option value="${safe(x,'')}"></option>`).join('')}</datalist>`;
    const method=selectControl('deviceCheck',options([[0,'미대상'],[1,'SNMPv1'],[2,'SNMPv2c'],[3,'SNMPv3'],[10,'PING'],[11,'Socket'],[12,'API']],obj.deviceCheck==null?0:obj.deviceCheck),'required');
    const loc=edit?(obj.locationKind||''):'STATION';
    const hid=(name,value)=>`<input type="hidden" name="${name}" value="${safe(value,'')}">`;
    const locationFields=scada?`<div class="system-location span-2"><label>위치유형 <em>*</em></label>${hid('locationKind',loc)}<div class="system-location-tabs">${[['STATION','역사'],['TRACK','선로구간']].map(([v,t])=>`<button type="button" data-kind="${v}" class="${loc===v?'active':''}">${t}</button>`).join('')}</div>${!loc?'<small>기존 미분류 장비입니다. 위치유형을 확인해 주세요.</small>':''}</div><div class="system-station-field">${formField('역사',selectControl('stnCd',stationOpts),false)}</div><div class="system-track-field">${formField('선로구간',inputControl('trackSection',obj.trackSection,'선로구간명','maxlength="200"'),true)}</div>${formField('출입구역',inputControl('accessZone',obj.accessZone,'출입구역명','maxlength="200"'),false)}${formField('상세위치',inputControl('instlPlcNm',obj.instlPlcNm||obj.stnNm,'상세 설치위치','required maxlength="300"'),true,'span-2')}`:
      `${pbx?formField('설비구분',selectControl('pbxKind',options([['','선택해 주세요'],['EXCHANGE','교환설비'],['CONTROL','관제전화설비']],obj.pbxKind||''),'required'),true,'span-2'):''}${formField('역사 / 무인국사',selectControl('stnCd',stationOpts),false)}${formField('세부위치',inputControl('instlPlcNm',obj.instlPlcNm||obj.stnNm,'상세 설치위치','required maxlength="300"'),true)}`;
    global.showModal(`<div class="system-form-head"><div><h2>장비 ${edit?'수정':'추가'}</h2><p>${safe(config.name)}</p></div><button type="button" class="modal-close" onclick="closeModal()" aria-label="닫기">×</button></div><form id="equipmentForm">${hid('linkSysCd',config.linkSysCd)}${hid('emsId',obj.emsId||'')}${edit?hid('gatewayDeviceId',obj.gatewayDeviceId):''}<h3 class="system-form-section">${scada?'위치 정보':'기본정보'}</h3><div class="system-form-grid">${locationFields}${formField('장비 ID',inputControl('eqpmntMngNo',obj.gatewayDeviceId||obj.eqpmntMngNo,'장비 식별자','required maxlength="50" '+(edit?'readonly':'')),true)}${formField('장비명',inputControl('eqpmntNm',obj.eqpmntNm,'장비명','required maxlength="200"'),true)}${formField('장비구분',typeInput,true)}${formField('IP 주소',inputControl('eqpmntIpAddr',obj.eqpmntIpAddr,'IPv4 주소','required maxlength="20"'),true)}${formField('감시방식',method,true,'span-2')}${formField('관리 메모',`<textarea class="form-control planner-memo" name="eqpmntExpln" rows="3">${safe(obj.eqpmntExpln,'')}</textarea>`,false,'span-2')}</div><details class="system-extra"><summary>추가 장비 설정</summary><div class="system-form-grid">${formField('제조사',inputControl('deviceMaker',obj.deviceMaker,'제조사','maxlength="100"'))}${formField('모델명',inputControl('eqpmntMdlNm',obj.eqpmntMdlNm,'모델명','maxlength="100"'))}${formField('서버 IP',inputControl('serverIp',obj.serverIp,'서버 IP','maxlength="20"'))}${formField('테스트 장비',selectControl('testYn',options([['N','아니오'],['Y','예']],obj.testYn||'N')))}${formField('사용여부',selectControl('useYn',options([['Y','사용'],['N','미사용']],obj.useYn||'Y')))}</div></details><p class="system-form-note">장비 ID는 게이트웨이 식별자입니다. 장비 상태 및 수집값은 실제 연동 데이터에 따라 표시됩니다.</p><div class="system-form-actions">${edit&&global.hasPermission(PAGE_KEY,'delAuthrtYn')?`<button class="btn system-delete" type="button" onclick="deleteSingleEquipment(${Number(eqpmntSn)})">삭제</button>`:''}<div><button class="btn" type="button" onclick="closeModal()">취소</button><button class="btn primary" type="submit">${edit?'수정':'등록'}</button></div></div></form>`);
    const form=document.getElementById('equipmentForm');form.closest('.modal-panel').classList.add('system-equipment-modal');
    if(scada){
      const kind=form.elements.locationKind,track=form.elements.trackSection,stn=form.elements.stnCd;
      const refresh=()=>{const t=kind.value==='TRACK';form.querySelector('.system-track-field').hidden=!t;form.querySelector('.system-station-field').hidden=t;track.required=t;form.querySelectorAll('[data-kind]').forEach(b=>{b.classList.toggle('active',b.dataset.kind===kind.value);b.setAttribute('aria-pressed',String(b.dataset.kind===kind.value));});};
      form.querySelectorAll('[data-kind]').forEach(b=>b.addEventListener('click',()=>{kind.value=b.dataset.kind;refresh();}));refresh();
      form.addEventListener('submit',e=>{if(!kind.value){e.preventDefault();e.stopImmediatePropagation();global.showToast('위치유형을 선택해 주세요.',true);}});
    }
    form.addEventListener('submit',saveEquipment);
  }

  /**
   * 장비 등록/수정 폼을 표시한다. 전송설비에서만 PING/SNMP 설정을 별도 조회한다.
   * @param {?string|number} eqpmntSn 상세목록의 장비 식별값(미지정 시 신규 등록)
   * @returns {Promise<void>} 모달 로딩 완료
   */
  global.openEquipmentModal=async function(eqpmntSn,otherPids){
    if(openingEquipment)return;openingEquipment=true;
    try {
      const e=eqpmntSn == null ? null :(currentData.equipments||[]).find(x=>String(x.eqpmntSn)===String(eqpmntSn));
      if(eqpmntSn!=null&&!e)throw new Error('장비를 찾을 수 없습니다.');
      if(PAGE_KEY==='equipment' && ((!e&&!otherPids)||(e&&(String(e.eqpmntSeCd||'').toUpperCase()==='TDI'||['PLATFORM','LOBBY'].includes(e.pidsArea))))){
        // 목록에도 동일한 장비 기본정보와 WEB 부가정보가 포함된다.
        // 수정 권한만 있는 사용자에게 별도 상세조회 권한을 강제하지 않는다.
        showPidsDisplayForm(e,eqpmntSn);
        return;
      }
      if(['scada','switch','cctv'].includes(PAGE_KEY)){showSystemEquipmentForm(e,eqpmntSn);return;}
      const obj=e||{},edit=!!e;
      const transmission=PAGE_KEY==='systems';
      // 조회 API는 비밀번호와 community 원문을 응답에 포함하지 않는다.
      const savedSettings=(transmission && edit)
        ? await global.api('/facility/transmission-settings.ajax?linkSysCd=EMS_TX&emsId='+encodeURIComponent(obj.emsId)+'&deviceId='+encodeURIComponent(obj.gatewayDeviceId))
        : {};

      const sysStations=currentData.stations||[];
      const stnOpts='<option value="Unknown">역사 미확인</option>'+sysStations.map(x=>`<option value="${safe(x.stnCd,'')}" ${String(x.stnCd)===String(obj.stnCd||(!edit?currentStation:''))?'selected':''}>${safe(x.stnNm,'')}</option>`).join('');
      const selectedCheck=String(obj.deviceCheck==null?(transmission?'':'0'):obj.deviceCheck);
      const methodChoices=transmission ? [[10,'PING'],[2,'SNMPv2c'],[3,'SNMPv3']]
        : [[0,'미대상'],[1,'SNMP v1'],[2,'SNMP v2'],[3,'SNMP v3'],[10,'PING'],[11,'Socket'],[12,'API']];
      const checkOpts=(transmission?'<option value="">등록방법 선택</option>':'')
        +methodChoices.map(x=>`<option value="${x[0]}" ${selectedCheck===String(x[0])?'selected':''}>${x[1]}</option>`).join('')
        +(transmission && selectedCheck && !methodChoices.some(x=>String(x[0])===selectedCheck)
          ? `<option value="${safe(selectedCheck,'')}" selected>기존 점검방법(${safe(selectedCheck,'')}) - 변경 필요</option>`:'');

      const fields=[
        formField('장비 ID (게이트웨이 식별자)',inputControl('eqpmntMngNo',obj.gatewayDeviceId||obj.eqpmntMngNo,'장비 ID','required maxlength="50" '+(edit?'readonly':'')),true,'span-2'),
        formField('장비명',inputControl('eqpmntNm',obj.eqpmntNm,'장비명','required maxlength="200"'),true),
        formField('장비종류',inputControl('eqpmntSeCd',obj.eqpmntSeCd||'','장비종류','required maxlength="50" '+(edit&&PAGE_KEY==='equipment'?'readonly':'')),true),
        formField('장비 IP',inputControl('eqpmntIpAddr',obj.eqpmntIpAddr,'IPv4 주소','required maxlength="20"'),true),
        formField('설치 역사',selectControl('stnCd',stnOpts),false),
        formField('설치장소',inputControl('instlPlcNm',obj.instlPlcNm||obj.stnNm,'설치장소','required maxlength="300"'),true,'span-2'),
        formField('제조사',inputControl('deviceMaker',obj.deviceMaker,'제조사','maxlength="100"'),false),
        formField('서버 IP',inputControl('serverIp',obj.serverIp,'서버 IP','maxlength="20"'),false),
        formField('모델명',inputControl('eqpmntMdlNm',obj.eqpmntMdlNm,'모델명','maxlength="100"'),false),
        formField('상태 점검방법',selectControl('deviceCheck',checkOpts,transmission?'required':''),transmission),
        formField('테스트 장비',selectControl('testYn',`<option value="N" ${obj.testYn!=='Y'?'selected':''}>아니오</option><option value="Y" ${obj.testYn==='Y'?'selected':''}>예</option>`),false),
        formField('사용여부',selectControl('useYn',`<option value="Y" ${obj.useYn!=='N'?'selected':''}>사용</option><option value="N" ${obj.useYn==='N'?'selected':''}>미사용</option>`),false),
        formField('장비 설명',`<textarea class="form-control planner-memo" rows="3" name="eqpmntExpln">${safe(obj.eqpmntExpln||'','')}</textarea>`,false,'span-2')
      ];
      if(PAGE_KEY==='scada'){
        const loc=[['','미분류'],['STATION','역사'],['TRACK','선로구간']].map(([v,t])=>`<option value="${v}" ${(obj.locationKind||'')===v?'selected':''}>${t}</option>`).join('');
        fields.unshift(formField('위치 유형',selectControl('locationKind',loc),false),formField('선로구간 (선로 선택 시)',inputControl('trackSection',obj.trackSection,'등록된 선로구간명','maxlength="200"'),false),formField('출입구역',inputControl('accessZone',obj.accessZone,'출입구역명','maxlength="200"'),false));
      }
      if(PAGE_KEY==='switch'){
        const kinds=[['','미분류'],['EXCHANGE','교환설비'],['CONTROL','관제전화설비']].map(([v,t])=>`<option value="${v}" ${(obj.pbxKind||'')===v?'selected':''}>${t}</option>`).join('');
        fields.unshift(formField('설비 구분 (WEB)',selectControl('pbxKind',kinds),false));
      }
      if(PAGE_KEY==='equipment'){
        fields.push('<div class="tnms-tx-form-section"><h3>하부연동 구성 (수동 등록)</h3><small>등록한 연결 대상만 표시하며 실시간 상태는 수집하지 않습니다.</small></div>');
        [['CCTV','pidsCctvLink'],['시계','pidsClockLink'],['화재경보기','pidsFireLink'],['열차 진출입','pidsTrainLink']].forEach(([label,key])=>fields.push(formField(label,inputControl(key,obj[key],'연결 장비명 또는 식별자','maxlength="200"'),false)));
      }
      if(transmission){
        // 전송설비 Figma 등록폼: 핵심 필드를 우선 배치하고 부가정보는 뒤쪽에 표시한다.
        const byName=function(name){return fields.find(x=>x.includes('name=\"'+name+'\"'));};
        const requiredFieldOrder=['stnCd','eqpmntSeCd','eqpmntMdlNm','deviceCheck','eqpmntIpAddr','eqpmntNm','eqpmntMngNo','instlPlcNm'];
        const ordered=requiredFieldOrder.map(byName).filter(Boolean);
        const extraFields=fields.filter(x=>!ordered.includes(x));
        fields.length=0;
        fields.push('<div class="tnms-tx-form-section"><h3>기본정보</h3></div>');
        fields.push(formField('설비',`<input class="form-control" value="전송설비" readonly aria-label="설비">`,false));
        const optionsFor=(key,id)=>`<datalist id="${id}">${[...new Set((currentData.equipments||[]).map(x=>x[key]).filter(Boolean))].sort().map(v=>`<option value="${safe(v,'')}"></option>`).join('')}</datalist>`;
        fields.push(...ordered.map(field=>{
          if(field.includes('name="eqpmntMngNo"')||field.includes('name="instlPlcNm"'))return field.replace(' span-2','');
          if(field.includes('name="eqpmntNm"'))return formField('장비명',inputControl('eqpmntNm',obj.eqpmntNm,'장비명','required maxlength="200"'),true,'span-2');
          if(field.includes('name="eqpmntSeCd"'))return formField('장비구분',inputControl('eqpmntSeCd',obj.eqpmntSeCd,'장비구분 선택 또는 입력','required maxlength="50" list="txDeviceTypes"')+optionsFor('eqpmntSeCd','txDeviceTypes'),true);
          if(field.includes('name="eqpmntMdlNm"'))return formField('모델명',inputControl('eqpmntMdlNm',obj.eqpmntMdlNm,'모델 선택 또는 입력','maxlength="100" list="txDeviceModels"')+optionsFor('eqpmntMdlNm','txDeviceModels'),false);
          if(field.includes('name="stnCd"'))return field.replace('설치 역사','역사 / 위치');
          if(field.includes('name="deviceCheck"'))return field.replace('상태 점검방법','등록방법');
          if(field.includes('name="eqpmntIpAddr"'))return field.replace('장비 IP','관리 IP');
          return field;
        }));
        // SNMP 접속 설정은 아래에서 기본정보 바로 다음에 삽입한다.
        fields.push('<div class="tnms-tx-protocol-caption"><h3>장비 등록방법별 접속정보</h3></div>');
        const place=extraFields.find(x=>x.includes('name="instlPlcNm"'));
        const memo=extraFields.find(x=>x.includes('name="eqpmntExpln"'));
        // 설치장소는 기존 API 필수값: 숨기지 않는다. 나머지 보조 항목은 접어 둔다.
        if(place)fields.push(place);
        if(memo)fields.push(memo.replace('장비 설명','관리 메모'));
        const extras=extraFields.filter(x=>x!==place&&x!==memo);
        fields.push(`<details class="system-extra span-2"><summary>추가 장비 설정</summary><div class="system-form-grid">${extras.join('')}</div></details>`);
      }
      if(transmission){
        const level= savedSettings.v3SecureLevel==null ? '' : String(savedSettings.v3SecureLevel);
        const severityOpts='<option value="">심각도 선택</option>'+[[4,'긴급'],[3,'높음'],[2,'낮음'],[1,'경고'],[0,'정보']]
          .map(x=>`<option value="${x[0]}" ${savedSettings.pingLevel!=null && String(savedSettings.pingLevel)===String(x[0])?'selected':''}>${x[1]}</option>`).join('');
        const levelOpts='<option value="">보안 레벨 선택</option>'+[[0,'noAuthNoPriv'],[1,'authNoPriv'],[2,'authPriv']]
          .map(x=>`<option value="${x[0]}" ${level===String(x[0])?'selected':''}>${x[1]}</option>`).join('');
        const authOpts=transmissionAlgorithmOptions([[0,'MD5'],[1,'SHA'],[2,'SHA-256'],[3,'SHA-512']],savedSettings.v3AuthProtocol);
        const privOpts=transmissionAlgorithmOptions([[0,'DES (CBC-DES)'],[1,'AES'],[2,'AES-128 (CFB-AES-128)'],[3,'AES-256']],savedSettings.v3PrivProtocol);
        const protocolFields=[
          formField('PING 심각도',selectControl('pingLevel',severityOpts),true),
          formField('SNMPv2c Community',inputControl('v2Community','','기존 값 유지 또는 새 값 입력','type="password" autocomplete="new-password" maxlength="50"'),true),
          formField('SNMPv3 사용자명',inputControl('v3SecureName',savedSettings.v3SecureName||'','사용자명','maxlength="50"'),true),
          formField('SNMPv3 secure_level',selectControl('v3SecureLevel',levelOpts),true),
          formField('인증 알고리즘',selectControl('v3AuthProtocol',authOpts),true),
          formField('인증 비밀번호',inputControl('v3AuthPw','','미입력 시 기존 값 유지','type="password" autocomplete="new-password" maxlength="50"'),true),
          formField('암호화 알고리즘',selectControl('v3PrivProtocol',privOpts),true),
          formField('암호화 비밀번호',inputControl('v3PrivPw','','미입력 시 기존 값 유지','type="password" autocomplete="new-password" maxlength="50"'),true)
        ];
        // Figma 등록방법 입력란 바로 뒤에 노출하여 맨 아래에서 찾을 필요가 없게 한다.
        const marker=fields.findIndex(x=>x.includes('tnms-tx-protocol-caption'));
        fields.splice(marker+1,0,...protocolFields);
      }
      global.showModal(`<div class="modal-head planner-modal-head"><div><h2>${safe(config.name)} 장비 ${edit?'수정':'등록'}</h2><p>${transmission?'기본정보 및 PING/SNMP 설정 저장 · 게이트웨이 수집상태는 변경하지 않습니다.':'com_device_info 기본정보 저장 · PING/성능 수집값은 변경하지 않습니다.'}</p></div><button class="modal-close" onclick="closeModal()">×</button></div>
       <form id="equipmentForm" class="${transmission?'tnms-tx-equipment-form':''}"><input type="hidden" name="linkSysCd" value="${safe(config.linkSysCd,'')}">
       <input type="hidden" name="emsId" value="${safe(edit?obj.emsId:'','')}">
       ${edit?`<input type="hidden" name="gatewayDeviceId" value="${safe(obj.gatewayDeviceId,'')}">`:''}
       <div class="planner-form-grid">${fields.join('')}</div><div class="modal-actions planner-modal-actions"><button type="button" class="btn" onclick="closeModal()">취소</button><button type="submit" class="btn primary">${edit?'수정':'등록'}</button>${edit&&global.hasPermission(PAGE_KEY,'delAuthrtYn')?`<button type="button" class="btn danger" onclick="deleteSingleEquipment(${Number(eqpmntSn)})">삭제</button>`:''}</div></form>`);
      const form=document.getElementById('equipmentForm');
      if(transmission){const panel=form.closest('.modal-panel');if(panel)panel.classList.add('tnms-tx-modal-panel','system-equipment-modal','facility-tx-form');}
      form.addEventListener('submit',saveEquipment);
      if(transmission){
        const original=Object.assign({},savedSettings,{deviceCheck:obj.deviceCheck});
        form.elements.namedItem('deviceCheck').addEventListener('change',function(){updateTransmissionProtocolFields(form,original);});
        form.elements.namedItem('v3SecureLevel').addEventListener('change',function(){updateTransmissionProtocolFields(form,original);});
        form.elements.namedItem('v3SecureName').addEventListener('input',function(){updateTransmissionProtocolFields(form,original);});
        updateTransmissionProtocolFields(form,original);
      }
    }catch(e){global.showToast(e.message,true);}finally{openingEquipment=false;}
  };
  /** 장비 폼을 기존 저장 API로 전송한다. @param {SubmitEvent} event 폼 이벤트 @returns {Promise<void>} 저장/재조회 완료 */
  async function saveEquipment(event){
    event.preventDefault();
    const form=event.target,button=form.querySelector('[type="submit"]');
    if(form.dataset.saving)return;form.dataset.saving="1";if(button)button.disabled=true;
    try{
      const body=new URLSearchParams(new FormData(form));
      await global.api('/facility/save.ajax',{method:'POST',body});
      global.closeModal();global.showToast(body.has('gatewayDeviceId')?'장비를 수정했습니다.':'장비를 등록했습니다.');await global.loadFacility();
    }catch(e){global.showToast(e.message,true);}finally{delete form.dataset.saving;if(button)button.disabled=false;}
  }
  /** 선택 장비 및 연관 SNMP 설정을 기존 API로 삭제한다. @returns {Promise<void>} 삭제/재조회 완료 */
  function confirmEquipmentDeletion(rows){
    if(document.getElementById('facilityDeleteBackdrop'))return;
    const backdrop=document.createElement('div');backdrop.id='facilityDeleteBackdrop';backdrop.className='modal-backdrop facility-delete-backdrop';
    const originalFocus=document.activeElement;
    backdrop.innerHTML=`<div class="modal-panel facility-delete-panel" role="dialog" aria-modal="true" aria-labelledby="facilityDeleteTitle"><header><h2 id="facilityDeleteTitle">장비 삭제</h2><button class="facility-delete-close" type="button" aria-label="닫기">×</button></header><section><h3>선택한 장비 ${rows.length}대를 삭제하시겠습니까?</h3><p>선택 장비의 등록정보 및 관련 설정을 삭제합니다. 원본 수집이력은 유지됩니다.</p><div class="facility-delete-list">${rows.map(e=>`<div><strong>${safe(e.stnNm,'역사 미확인')}</strong><span>${safe(e.eqpmntNm)} <small>(${safe(e.gatewayDeviceId)})</small></span><small>관리 IP ${safe(e.eqpmntIpAddr,'미등록')}</small></div>`).join('')}</div><p class="facility-delete-error" role="alert" hidden></p></section><footer><button type="button" class="btn facility-delete-cancel">취소</button><button type="button" class="btn facility-delete-confirm">삭제</button></footer></div>`;
    let busy=false;const panel=backdrop.querySelector('.facility-delete-panel'),cancel=panel.querySelector('.facility-delete-cancel'),submit=panel.querySelector('.facility-delete-confirm'),close=panel.querySelector('.facility-delete-close');
    const dismiss=()=>{if(busy)return;backdrop.remove();if(originalFocus&&originalFocus.isConnected)originalFocus.focus();};
    cancel.onclick=close.onclick=dismiss;backdrop.addEventListener('click',e=>{if(e.target===backdrop)e.stopPropagation();});backdrop.addEventListener('keydown',e=>{if(e.key==='Tab'){const buttons=[close,cancel,submit].filter(x=>!x.disabled);if(e.shiftKey&&document.activeElement===buttons[0]){e.preventDefault();buttons[buttons.length-1].focus();}else if(!e.shiftKey&&document.activeElement===buttons[buttons.length-1]){e.preventDefault();buttons[0].focus();}}});
    submit.onclick=async()=>{
      if(busy)return;busy=true;[close,cancel,submit].forEach(x=>x.disabled=true);submit.textContent='삭제 중…';let done=0;
      try{for(const e of rows){await global.api('/facility/gateway-delete.ajax',{method:'POST',body:new URLSearchParams({emsId:e.emsId,deviceId:e.gatewayDeviceId,linkSysCd:config.linkSysCd})});done++;}}
      catch(err){global.showToast(`${done}대 삭제 완료 / ${rows.length-done}대 미완료: ${err.message}`,true);}
      finally{busy=false;backdrop.remove();if(done){global.closeModal();await global.loadFacility();}else if(originalFocus&&originalFocus.isConnected)originalFocus.focus();}
      if(done===rows.length)global.showToast(`${done}대 삭제했습니다.`);
    };
    document.body.appendChild(backdrop);cancel.focus();
  }
  global.deleteSingleEquipment=function(sn){if(!global.hasPermission(PAGE_KEY,'delAuthrtYn'))return;const e=(currentData.equipments||[]).find(x=>String(x.eqpmntSn)===String(sn));if(!e||!e.gatewayDeviceId){global.showToast('장비를 찾을 수 없습니다.',true);return;}confirmEquipmentDeletion([e]);};
  global.deleteSelectedEquipment=function(){
    if(!global.hasPermission(PAGE_KEY,'delAuthrtYn'))return;
    const ids=[...document.querySelectorAll('.facility-row-check:checked')].map(x=>x.value);
    if(!ids.length){global.showToast('삭제할 장비를 선택해 주세요.',true);return;}
    const rows=ids.map(id=>(currentData.equipments||[]).find(x=>String(x.eqpmntSn)===String(id)));
    if(rows.some(x=>!x||!x.gatewayDeviceId)){global.showToast('삭제할 장비 ID를 확인해 주세요.',true);return;}
    confirmEquipmentDeletion(rows);
  };

  global.TNMS_PAGE_INIT=async function(){PAGE_SIZE=global.getListPageSize?global.getListPageSize():20;await global.loadFacility();
    // DB 수집 결과는 재조회 시 반영.
    const target=new URLSearchParams(location.search).get('editDeviceId');
    if(target&&global.hasPermission(PAGE_KEY,'mdfcnAuthrtYn')){const item=(currentData.equipments||[]).find(e=>String(e.gatewayDeviceId)===target);if(item)await global.openEquipmentModal(item.eqpmntSn);else global.showToast('선택한 장비를 조회하지 못했습니다.',true);}
    // 기존 설비 수정 폼으로 진입 (장애관리에서 이동). 사용자가 모달을 보거나 검색 중이면 자동 갱신 보류.
    if(!global.TNMS_FACILITY_TIMER)global.TNMS_FACILITY_TIMER=global.setInterval(function(){
      const el=document.activeElement;
      if(openingEquipment || document.hidden || document.querySelector('.modal-overlay, .modal-backdrop, [role=dialog], .facility-row-check:checked') || (el && el.matches('input,select,textarea')))return;
      if(global.TNMS_FACILITY_REFRESHING)return;
      global.TNMS_FACILITY_REFRESHING=true;
      Promise.resolve(global.loadFacility()).finally(function(){global.TNMS_FACILITY_REFRESHING=false;});
    },60000);
  };
})(window);
