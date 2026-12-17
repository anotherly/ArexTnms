(() => {
  const defaultStationName = "김포공항";
  const stations = [
    {name:"서울", col:0, row:0, status:"unknown"},
    {name:"공덕역", col:1, row:1, status:"unknown"},
    {name:"홍대입구", col:2, row:0, status:"unknown"},
    {name:"DMC", col:3, row:1, status:"unknown"},
    {name:"마곡나루", col:4, row:0, status:"unknown"},
    {name:"김포공항", col:5, row:1, status:"unknown"},
    {name:"계양", col:6, row:0, status:"unknown"},
    {name:"검암", col:7, row:1, status:"unknown"},
    {name:"청라", col:8, row:0, status:"unknown"},
    {name:"영종", col:9, row:1, status:"unknown"},
    {name:"운서", col:10, row:2, status:"unknown"},
    {name:"공항화물청사", col:0, row:4, status:"unknown"},
    {name:"T1", col:1, row:3, status:"unknown"},
    {name:"T2", col:2, row:4, status:"unknown"},
    {name:"차량기지", col:3, row:3, status:"unknown", isMnls:true},
    {name:"기지SS", col:4, row:4, status:"unknown", isMnls:true},
    {name:"운서SSP", col:5, row:3, status:"unknown", isMnls:true},
    {name:"SIG2", col:6, row:4, status:"unknown", isMnls:true},
    {name:"청라SSP", col:7, row:3, status:"unknown", isMnls:true},
    {name:"통신통제실", col:8, row:4, status:"unknown", isMnls:true},
    {name:"계양SS", col:9, row:3, status:"unknown", isMnls:true}
  ];


  const columnPositions = [5.88235294,14.70588235,23.52941176,32.35294118,41.17647059,50,58.82352941,67.64705882,76.47058824,85.29411765,94.11764706];
  const rowPositions = [16.66666667,33.33333333,50,66.66666667,83.33333333];
  const nodes = document.querySelector("#stationNodes");
  const network = document.querySelector("#stationNetwork");
  const tabs = [...document.querySelectorAll(".system-tabs button")];
  let currentSystem = "전송설비";
  let currentSystemCode = "EMS_TX";
  let selectedStation = defaultStationName;

  const svgNamespace = "http://www.w3.org/2000/svg";
  const hexHalfWidth = 100;
  const hexHalfHeight = 86.60254038;
  const networkViewWidth = 1700;
  const networkViewHeight = hexHalfHeight * 6;
  const shapeLayer = document.createElementNS(svgNamespace, "svg");
  shapeLayer.setAttribute("class", "station-network-shapes");
  shapeLayer.setAttribute("viewBox", `0 0 ${networkViewWidth} ${networkViewHeight}`);
  shapeLayer.setAttribute("preserveAspectRatio", "none");
  shapeLayer.setAttribute("aria-hidden", "true");
  nodes.appendChild(shapeLayer);

  const shapeStyles = {
    normal:{fill:"#f2fbf6",stroke:"#0dad63",priority:1},
    unknown:{fill:"#fafbfd",stroke:"#b8c3d1",priority:1},
    mnls:{fill:"#f2f9ff",stroke:"#69bff8",priority:2},
    warning:{fill:"#fff8ec",stroke:"#f59a00",priority:3},
    offline:{fill:"#f4f6f9",stroke:"#8290a6",priority:4},
    danger:{fill:"#fff3f3",stroke:"#f13838",priority:5}
  };
  const statusPalette = {
    NORMAL:{label:"정상",color:"#0dad63",status:"normal"},
    CAUTION:{label:"주의",color:"#f59a00",status:"warning"},
    CRITICAL:{label:"장애",color:"#f13838",status:"danger"},
    UNKNOWN:{label:"통신단절",color:"#8290a6",status:"unknown"}
  };
  const selectedStyle = {fill:"#176df4",stroke:"#0b4fba",priority:10};

  function normalizeStatusCode(code){
    if(code === 'WARNING') return 'CAUTION';
    return code === 'OFFLINE' ? 'UNKNOWN' : code;
  }

  function translucent(hex){
    const value=String(hex||'').replace('#','');
    if(!/^[0-9a-f]{6}$/i.test(value))return '#fafbfd';
    const n=parseInt(value,16);
    return `rgba(${(n>>16)&255},${(n>>8)&255},${n&255},.16)`;
  }

  function applyStatusPalette(items){
    const hasCaution=(items||[]).some(item=>item.comCd==='CAUTION');
    (items||[]).forEach(function(item){
      if(item.comCd==='WARNING' && hasCaution)return;
      const code=normalizeStatusCode(item.comCd);
      if(!statusPalette[code])return;
      if(/^#[0-9a-f]{6}$/i.test(item.ext1Cn||''))statusPalette[code].color=item.ext1Cn.toUpperCase();
      if(item.comCdNm)statusPalette[code].label=item.comCdNm;
    });
    const root=document.documentElement.style;
    root.setProperty('--green',statusPalette.NORMAL.color);
    root.setProperty('--orange',statusPalette.CAUTION.color);
    root.setProperty('--red',statusPalette.CRITICAL.color);
    root.setProperty('--gray',statusPalette.UNKNOWN.color);
    root.setProperty('--unknown',statusPalette.UNKNOWN.color);
    [['normal','NORMAL'],['warning','CAUTION'],['danger','CRITICAL'],['offline','UNKNOWN']].forEach(function(pair){
      const style=shapeStyles[pair[0]],value=statusPalette[pair[1]];
      style.stroke=value.color;style.fill=translucent(value.color);
    });
    const legend=document.querySelector('.station-legend');
    if(legend){
      const ordered=(items||[])
        .filter(x=>!(x.comCd==='WARNING' && hasCaution))
        .map(x=>normalizeStatusCode(x.comCd))
        .filter((code,index,list)=>statusPalette[code]&&list.indexOf(code)===index);
      const codes=ordered.length?ordered:['CRITICAL','CAUTION','NORMAL','UNKNOWN'];
      legend.innerHTML=codes.map(code=>`<span><i class="dot" style="background:${statusPalette[code].color}"></i>${statusPalette[code].label}</span>`).join('');
    }
  }

  function countsMarkup(station){
    const result = [];
    if(station.red) result.push(`<span><i class="status-ring" style="--ring-color:${statusPalette.CRITICAL.color}"></i>${station.red}건</span>`);
    if(station.orange) result.push(`<span><i class="status-ring" style="--ring-color:${statusPalette.CAUTION.color}"></i>${station.orange}건</span>`);
    if(station.gray) result.push(`<span><i class="status-ring" style="--ring-color:${statusPalette.UNKNOWN.color}"></i>${station.gray}건</span>`);
    if(station.unknown) result.push(`<span><i class="status-ring" style="--ring-color:${statusPalette.UNKNOWN.color}"></i>${station.unknown}건</span>`);
    return result.join("");
  }

  function isFaultStation(station){return station.status==='danger'||station.status==='warning'||(station.status==='offline');}
  function stationShapeStatus(station){return station.isMnls&&!isFaultStation(station)?'mnls':station.status;}
  function createNode(station){
    const button = document.createElement("button");
    button.type = "button";
    button.className = `station-node status-${stationShapeStatus(station)}`;
    button.dataset.station = station.name;
    button.style.setProperty("--x", `${columnPositions[station.col]}%`);
    button.style.setProperty("--y", `${rowPositions[station.row]}%`);
    button.setAttribute("aria-label", `${station.name} 선택`);
    button.setAttribute("aria-pressed", "false");
    button.innerHTML = `<span class="station-node-content"><span class="station-name">${station.name==='통신통제실'?'본사':station.name}</span><span class="station-counts">${countsMarkup(station)}</span></span>`;
    button.addEventListener("click", () => selectStation(station, button));
    return button;
  }

  stations.forEach(station => nodes.appendChild(createNode(station)));

  function hexPoints(station){
    const centerX = hexHalfWidth + (station.col * hexHalfWidth * 1.5);
    const centerY = hexHalfHeight + (station.row * hexHalfHeight);
    return [
      [centerX - (hexHalfWidth / 2),centerY - hexHalfHeight],
      [centerX + (hexHalfWidth / 2),centerY - hexHalfHeight],
      [centerX + hexHalfWidth,centerY],
      [centerX + (hexHalfWidth / 2),centerY + hexHalfHeight],
      [centerX - (hexHalfWidth / 2),centerY + hexHalfHeight],
      [centerX - hexHalfWidth,centerY]
    ];
  }

  function edgeKey(start,end){
    const first = `${start[0].toFixed(4)},${start[1].toFixed(4)}`;
    const second = `${end[0].toFixed(4)},${end[1].toFixed(4)}`;
    return first < second ? `${first}|${second}` : `${second}|${first}`;
  }

  // HEX 도형은 JS가 fill/stroke를 생성하므로 테마 변경 시 다시 렌더링한다.
  // 장애등급별 색상은 서버 공통코드에서 받은 값을 그대로 사용한다.
  function applyNetworkTheme(){
    const dark = document.body.classList.contains('dashboard-dark');
    const codes = {normal:'NORMAL',warning:'CAUTION',danger:'CRITICAL',unknown:'UNKNOWN',offline:'UNKNOWN'};
    Object.keys(codes).forEach(function(status){
      const color=statusPalette[codes[status]].color;
      shapeStyles[status].stroke=color;
      shapeStyles[status].fill=translucent(color);
    });
    shapeStyles.unknown.stroke=dark?'#627184':'#a1a1a1';
    shapeStyles.unknown.fill=dark?'rgba(148,163,184,.09)':'#f0f0f0';
    shapeStyles.mnls.fill=dark ? 'rgba(105,191,248,.13)' : '#f2f9ff';
    selectedStyle.fill=dark ? '#21456b' : '#176df4';
    selectedStyle.stroke=dark ? '#61b5ff' : '#0b4fba';
    renderNetworkShapes();
  }

  function renderNetworkShapes(){
    shapeLayer.textContent = "";
    const edges = new Map();

    stations.forEach(station => {
      const points = hexPoints(station);
      const baseStyle = shapeStyles[stationShapeStatus(station)] || shapeStyles.unknown;
      const style = station.name === selectedStation && !isFaultStation(station) ? selectedStyle : baseStyle;
      const polygon = document.createElementNS(svgNamespace, "polygon");
      polygon.setAttribute("class", "network-hex-fill");
      polygon.setAttribute("points", points.map(point => point.join(",")).join(" "));
      polygon.setAttribute("fill", style.fill);
      shapeLayer.appendChild(polygon);

      points.forEach((start,index) => {
        const end = points[(index + 1) % points.length];
        const key = edgeKey(start,end);
        const existing = edges.get(key);
        if(!existing || style.priority > existing.style.priority){
          edges.set(key,{start,end,style});
        }
      });
    });

    edges.forEach(edge => {
      const line = document.createElementNS(svgNamespace, "line");
      line.setAttribute("class", "network-edge");
      line.setAttribute("x1", edge.start[0]);
      line.setAttribute("y1", edge.start[1]);
      line.setAttribute("x2", edge.end[0]);
      line.setAttribute("y2", edge.end[1]);
      line.setAttribute("stroke", edge.style.stroke);
      line.setAttribute("stroke-width", 1.5);
      shapeLayer.appendChild(line);
    });
    stations.filter(isFaultStation).sort((a,b)=>shapeStyles[a.status].priority-shapeStyles[b.status].priority).forEach(station=>{
      const points=hexPoints(station);
      const outline=document.createElementNS(svgNamespace,'polygon');
      outline.setAttribute('points',points.map(p=>p.join(',')).join(' '));
      outline.setAttribute('class','network-fault-outline'+(station.status==='danger'?' network-critical-outline':''));
      outline.setAttribute('stroke',shapeStyles[station.status].stroke);
      shapeLayer.appendChild(outline);
      if(station.name===selectedStation){
        const cx=points.reduce((v,p)=>v+p[0],0)/6,cy=points.reduce((v,p)=>v+p[1],0)/6;
        const selected=document.createElementNS(svgNamespace,'polygon');
        selected.setAttribute('points',points.map(p=>[cx+(p[0]-cx)*.87,cy+(p[1]-cy)*.87].join(',')).join(' '));
        selected.setAttribute('class','network-fault-selection');shapeLayer.appendChild(selected);
      }
    });
  }

  const networkAspectRatio = 3.27165;

  function fitStationNetwork(){
    const availableWidth = Math.max(0, network.clientWidth - 24);
    const availableHeight = Math.max(0, network.clientHeight - 20);
    if(!availableWidth || !availableHeight) return;

    const fittedWidth = Math.min(availableWidth * .92, availableHeight * .88 * networkAspectRatio);
    nodes.style.width = `${Math.floor(fittedWidth)}px`;
  }

  if(typeof ResizeObserver === "function"){
    new ResizeObserver(fitStationNetwork).observe(network);
  }else{
    window.addEventListener("resize", fitStationNetwork);
  }
  window.requestAnimationFrame(fitStationNetwork);

  function statusClass(station){
    if(station.status === "warning") return "orange";
    if(station.status === "danger") return "red";
    if(station.status === "offline") return "gray";
    if(station.status === "unknown") return "unknown";
    return "green";
  }

  function statusLabel(station){
    if(station.status === "danger") return statusPalette.CRITICAL.label;
    if(station.status === "warning") return statusPalette.CAUTION.label;
    if(station.status === "offline") return statusPalette.UNKNOWN.label;
    if(station.status === "unknown") return statusPalette.UNKNOWN.label;
    return statusPalette.NORMAL.label;
  }

  let detailRequestId=0, detailKey='', detailBusy=false;
  let currentDetail=null;
  const panelConfig={
    EMS_TX:{deviceTitle:'장비 상태',monitorTitle:'회선·Ping 상태',page:'systems'},
    EMS_PIDS:{deviceTitle:'장비·정보 상태',monitorTitle:'연동 구성',page:'equipment'},
    VMS:{deviceTitle:'장비·정보 상태',monitorTitle:'EMS 연동 상태',page:'cctv'},
    SCADA_SEC:{deviceTitle:'장비·정보 상태',monitorTitle:'EMS 연동 상태',page:'scada'},
    PBX:{deviceTitle:'장비·정보 상태',monitorTitle:'감시·수집 상태',page:'switch'}
  };
  const $=id=>document.getElementById(id);
  function el(tag,text,cls){const n=document.createElement(tag);if(text!=null)n.textContent=String(text);if(cls)n.className=cls;return n;}
  function replace(id,children){const target=$(id);target.textContent='';children.forEach(x=>target.appendChild(x));}
  function empty(text){return el('div',text,'figma-empty');}
  function statusTone(code){return code==='CRITICAL'?'danger':code==='CAUTION'||code==='WARNING'?'warning':code==='NORMAL'?'normal':'unknown';}
  function gradeTone(code){return code==='EMERGENCY'?'danger':code==='HIGH'||code==='LOW'||code==='WARNING'?'warning':code==='INFO'?'info':'unknown';}
  function gradeLabel(f){return f.dsbltyGrdNm||({EMERGENCY:'긴급',HIGH:'높음',LOW:'낮음',WARNING:'경고',INFO:'정보'}[f.dsbltyGrdCd])||'미분류';}
  function summaryCard(title,value,unit,tone){const c=el('div',null,'figma-summary-item '+(tone||''));c.append(el('small',title));const v=el('div',null,'figma-summary-value');v.append(el('strong',value),el('small',unit));c.append(v);return c;}
  function deviceCard(title,sub,label,tone){const c=el('div',null,'figma-device '+tone),line=el('div',null,'figma-device-line'),dot=el('i',null,'figma-dot');line.append(dot,el('strong',title),el('em',label));c.append(line,el('small',sub));c.title=title+' · '+sub;return c;}
  function monitorCard(title,value){const c=el('div');c.append(el('small',title),el('strong',value));return c;}
  function stationLabel(station){if(station.name==='통신통제실')return '본사';if(station.isMnls)return station.name;return normalizedStationName(station.name).endsWith('역')?normalizedStationName(station.name):normalizedStationName(station.name)+'역';}
  function renderDetail(station,data,error){
    const conf=panelConfig[currentSystemCode], label=stationLabel(station);
    $('detailStation').textContent=label;$('detailMeta').textContent='선택 시스템 · '+currentSystem;
    $('configTitle').textContent=currentSystem+' 구성 요약';$('deviceTitle').textContent='장비 상태';$('monitorTitle').textContent=conf.monitorTitle;
    $('detailCollectedAt').textContent='마지막 수집 · '+(station.lastClctDt||'수집 정보 없음');
    const chip=$('detailStatusChip');chip.textContent=station.loaded?statusLabel(station):'조회 중';chip.className='status-chip '+statusTone(station.status==='danger'?'CRITICAL':station.status==='warning'?'CAUTION':station.status==='normal'?'NORMAL':'UNKNOWN');
    $('detailButton').textContent=label+' '+currentSystem+' 상세 보기';$('detailButton').disabled=!station.stnCd;
    if(!data){const msg=error?'조회 실패':station.loaded&&!station.stnCd?'역사 정보 없음':'조회 중';['detailSummaryCards','detailDevices','detailMonitor','detailFaults'].forEach(id=>replace(id,[empty(msg)]));$('detailFaultCount').textContent='';return;}
    const devices=Array.isArray(data.devices)?data.devices:[], faults=Array.isArray(data.faults)?data.faults:[];
    const normal=devices.filter(d=>d.sttsCd==='NORMAL').length, bad=devices.filter(d=>['CRITICAL','CAUTION','WARNING'].includes(d.sttsCd)).length, unknown=devices.length-normal-bad;
    replace('detailSummaryCards',[summaryCard('전체 장비',devices.length,'대'),summaryCard('정상',normal,'대','normal'),summaryCard('장애',bad,'대',bad?'danger':''),summaryCard('수집 없음',unknown,'대','unknown')]);
    const cards=devices.map(d=>deviceCard(d.eqpmntNm||d.gatewayDeviceId||'미등록 장비',d.eqpmntIpAddr||'IP 정보 없음',statusPalette[normalizeStatusCode(d.sttsCd)]?.label||statusPalette.UNKNOWN.label,statusTone(d.sttsCd)));
    replace('detailDevices',cards.length?cards:[empty('등록된 장비 없음')]);
    const ping=devices.filter(d=>Number(d.pingAlive)===1).length, checked=devices.filter(d=>d.pingAlive!=null&&[1,-1].includes(Number(d.pingAlive))).length, fresh=devices.filter(d=>d.usageFreshYn==='Y').length;
    const monitoring=currentSystemCode==='EMS_TX'?[monitorCard('회선 상태','미연동'),monitorCard('장비 Ping',checked?ping+'/'+checked+' 응답':'수집 없음'),monitorCard('성능 수집',fresh+'/'+devices.length+'대')]:[monitorCard('구성 정보',devices.length?devices.length+'대 등록':'등록 없음'),monitorCard('성능 수집',fresh+'/'+devices.length+'대'),monitorCard(currentSystemCode==='PBX'?'PING 감시':'장애 연동',currentSystemCode==='PBX'?(checked?ping+'/'+checked+' 응답':'수집 없음'):(faults.length?faults.length+'건 수신':'현재 장애 없음'))];
    replace('detailMonitor',monitoring);
    $('detailFaultCount').textContent='발생 '+faults.length+'건'+(faults.length>=500?' 이상':'');
    replace('detailFaults',faults.length?faults.map(f=>{const c=el('div',null,'figma-fault '+gradeTone(f.dsbltyGrdCd));c.append(el('em',gradeLabel(f)),el('div',f.dsbltyOcrnCn||f.dsbltyTypeNm||'장애 정보'));c.title=[f.dsbltyOcrnDt,f.eqpmntNm,f.dsbltyOcrnCn].filter(Boolean).join(' · ');return c;}):[empty(devices.length&&unknown<devices.length?'현재 수신된 장애가 없습니다.':'수신된 장애 없음 · 장비 상태 확인 필요')]);
  }
  function updateDetails(station){
    const key=currentSystemCode+'|'+(station.stnCd||'');
    if(detailKey!==key){detailKey=key;currentDetail=null;detailBusy=false;detailRequestId++;}
    renderDetail(station,currentDetail,false);
    if(!station.stnCd||detailBusy)return;
    detailBusy=true;const requestId=++detailRequestId;
    parent.postMessage({source:'tnms-planner',type:'system-detail',stnCd:station.stnCd,linkSysCd:currentSystemCode,requestId},location.origin);
  }

  function selectStation(station, button){
    document.querySelectorAll(".station-node").forEach(node => {
      node.classList.remove("is-selected");
      node.setAttribute("aria-pressed","false");
    });
    button.classList.add("is-selected");
    button.setAttribute("aria-pressed","true");
    selectedStation = station.name;
    renderNetworkShapes();
    updateDetails(station);
  }

  tabs.forEach(tab => tab.addEventListener("click", () => {
    tabs.forEach(item => {
      item.classList.toggle("active", item === tab);
      item.setAttribute("aria-selected", item === tab ? "true" : "false");
    });
    currentSystem = tab.dataset.system;
    currentSystemCode = tab.dataset.systemCode;
    stations.forEach(station=>{station.status="unknown";station.red=station.orange=station.gray=station.unknown=0;station.loaded=false;station.hasDevices=false;station.stnCd=null;station.lastClctDt="";const button=nodes.querySelector('[data-station="'+station.name+'"]');if(button){button.className="station-node status-"+stationShapeStatus(station)+(station.name===selectedStation?" is-selected":"");button.querySelector(".station-counts").textContent="";}});
    renderNetworkShapes();
    parent.postMessage({source:'tnms-planner',type:'system-stations',linkSysCd:currentSystemCode},location.origin);
    const station = stations.find(item => item.name === selectedStation) || stations[5];
    updateDetails(station);
  }));

  function selectDefaultStation(){
    const station = stations.find(item => item.name === defaultStationName) || stations[0];
    const button = [...document.querySelectorAll(".station-node")].find(item => item.dataset.station === station.name);
    if(station && button) selectStation(station, button);
  }

  document.querySelector("#clearStation").addEventListener("click", selectDefaultStation);

  document.querySelector('#detailButton').addEventListener('click',()=>{const station=stations.find(x=>x.name===selectedStation);if(station&&station.stnCd)parent.postMessage({source:'tnms-planner',type:'navigate',key:panelConfig[currentSystemCode].page,stnCd:station.stnCd},location.origin);});

  function normalizedStationName(name){
    return {서울:'서울역','공덕역':'공덕','청라':'청라국제도시',DMC:'디지털미디어시티',T1:'인천공항1터미널',T2:'인천공항2터미널'}[name]||name;
  }
  function dashboardStatus(code){
    if(code==='CRITICAL')return 'danger';
    if(code==='CAUTION'||code==='WARNING')return 'warning';
    if(code==='OFFLINE')return 'unknown';
    if(code==='UNKNOWN'||code==='NO_DATA'||code==='OFFLINE')return 'unknown';
    return code==='NORMAL'?'normal':'unknown';
  }
  function applySystemStations(items){
    stations.forEach(function(station){
      const item=(items||[]).find(x=>x.stnNm===normalizedStationName(station.name));
      station.loaded=true;station.stnCd=item?item.stnCd:null;station.hasDevices=Number(item&&item.totalNocs||0)>0;
      station.status=item?dashboardStatus(item.sttsCd):"unknown";
      if(station.status==='unknown'&&station.hasDevices)station.status='offline';
      const value=item||{};
      station.red=Number(value.criticalNocs||0);
      station.orange=Number(value.cautionNocs||0);
      station.gray=Number(value.offlineNocs||0);
      station.unknown=Number(value.unknownNocs||0);
      station.lastClctDt=value.lastClctDt||'';
      station.isMnls = station.isMnls || value.mnlsStnYn === 'Y';
      const button=document.querySelector('.station-node[data-station="'+station.name+'"]');
      if(button){button.className='station-node '+('status-'+stationShapeStatus(station))+(station.status==='offline'?' is-offline':'')+(station.name===selectedStation?' is-selected':'');button.querySelector('.station-counts').innerHTML=countsMarkup(station)}
    });
    renderNetworkShapes();
    const selected=stations.find(x=>x.name===selectedStation);if(selected)updateDetails(selected);
  }
  function applyDashboardData(data){
    applyStatusPalette(data.statusCodes);
    (data.systems||[]).forEach(function(item){const card=document.querySelector('.kpi-card[data-system-code="'+item.linkSysCd+'"]');if(!card)return;const total=card.querySelector('strong'),urgent=card.querySelector('em');if(total)total.textContent=String(item.totalNocs||0).padStart(3,'0');if(urgent)urgent.textContent='긴급 '+String(item.criticalNocs||0).padStart(2,'0')});
    renderNetworkShapes();
  }
  window.addEventListener('message',function(event){
    if(event.source!==parent||event.origin!==location.origin||!event.data||event.data.source!=='tnms-shell')return;
    if(event.data.type==='dashboard-state'){document.body.classList.toggle('dashboard-expanded',event.data.mode==='expanded');document.body.classList.toggle('dashboard-basic',event.data.mode!=='expanded');document.body.classList.toggle('dashboard-dark',event.data.theme==='dark');applyNetworkTheme();if(event.data.data)applyDashboardData(event.data.data);parent.postMessage({source:'tnms-planner',type:'system-stations',linkSysCd:currentSystemCode},location.origin)}
    if(event.data.type==='system-detail'&&event.data.requestId===detailRequestId&&event.data.linkSysCd===currentSystemCode){detailBusy=false;currentDetail=event.data.data||null;const station=stations.find(x=>x.name===selectedStation);if(station&&event.data.stnCd===station.stnCd)renderDetail(station,currentDetail,event.data.error);}
    if(event.data.type==='system-stations'&&event.data.linkSysCd===currentSystemCode){if(event.data.error){applySystemStations([]);const station=stations.find(x=>x.name===selectedStation);if(station)renderDetail(station,null,true);}else applySystemStations(event.data.data);}
  });

  selectDefaultStation();

})();
