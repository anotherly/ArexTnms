const DASHBOARD_ASSET_VERSION = '20261222.12';
let DASHBOARD_DATA = null;
let DASHBOARD_REFRESH_TIMER = null;
let DASHBOARD_ANALYTICS_TIMER = null;
let DASHBOARD_ANALYTICS_ROWS = [];
let DASHBOARD_ANALYTICS_STATUS = 'loading';
let DASHBOARD_ANALYTICS_BUSY = false;
function sendDashboardAnalytics(frame) {
  if(DASHBOARD_MODE!=='expanded'||!frame||!frame.contentWindow)return;
  frame.contentWindow.postMessage({source:'tnms-shell',type:'dashboard-fault-analytics',rows:DASHBOARD_ANALYTICS_ROWS,status:DASHBOARD_ANALYTICS_STATUS},location.origin);
}
async function refreshDashboardAnalytics() {
  if(DASHBOARD_MODE!=='expanded'||DASHBOARD_ANALYTICS_BUSY)return;
  DASHBOARD_ANALYTICS_BUSY=true;
  try { const data=await api('/main/dashboard-fault-analytics.ajax');if(!Array.isArray(data))throw new Error('통계 응답 오류');DASHBOARD_ANALYTICS_ROWS=data;DASHBOARD_ANALYTICS_STATUS='ready'; }
  catch(error){DASHBOARD_ANALYTICS_ROWS=[];DASHBOARD_ANALYTICS_STATUS='error';}
  finally{DASHBOARD_ANALYTICS_BUSY=false;sendDashboardAnalytics(document.getElementById('plannerDashboardFrame'));}
}
let DASHBOARD_MODE = localStorage.getItem('tnmsDashboardMode') === 'expanded' ? 'expanded' : 'basic';
let DASHBOARD_THEME = localStorage.getItem('tnmsDashboardTheme') === 'dark' ? 'dark' : 'light';

function dashboardAsset(path) { return CONTEXT_PATH + path + '?v=' + DASHBOARD_ASSET_VERSION; }
function sendDashboardState(frame) {
  if (!frame || !frame.contentWindow) return;
  frame.contentWindow.postMessage({source:'tnms-shell',type:'dashboard-state',mode:DASHBOARD_MODE,theme:DASHBOARD_THEME,data:DASHBOARD_DATA}, location.origin);
}
function prepareDashboardFrame(frame) {
  try {
    const doc = frame.contentDocument || (frame.contentWindow && frame.contentWindow.document);
    if (!doc || !doc.body) return;
    doc.body.classList.add('embedded-dashboard');
    if (!doc.getElementById('tnms-embed-guard')) {
      const guard = doc.createElement('style');
      guard.id = 'tnms-embed-guard';
      guard.textContent = 'html,body{width:100%;height:100%;min-height:0}body>.app-shell{height:100%;min-height:0;padding:0!important}body .sidebar,body .topbar{display:none!important}';
      doc.head.appendChild(guard);
    }
    sendDashboardState(frame);
    sendDashboardAnalytics(frame);
  } catch (error) { console.warn('대시보드 본문 모드 적용 실패', error); }
}
function updateModeButtons() {
  document.querySelectorAll('[data-dashboard-mode]').forEach(function(button){
    const active=button.dataset.dashboardMode===DASHBOARD_MODE;
    button.classList.toggle('active',active);
    button.setAttribute('aria-pressed',String(active));
  });
}
function updateThemeButtons() {
  document.body.classList.toggle('dashboard-theme-dark', DASHBOARD_THEME === 'dark');
  document.querySelectorAll('[data-dashboard-theme]').forEach(function(button){
    const active = button.dataset.dashboardTheme === DASHBOARD_THEME;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
}
function setDashboardTheme(theme) {
  DASHBOARD_THEME = theme === 'dark' ? 'dark' : 'light';
  localStorage.setItem('tnmsDashboardTheme', DASHBOARD_THEME);
  updateThemeButtons();
  sendDashboardState(document.getElementById('plannerDashboardFrame'));
}
function setDashboardMode(mode) {
  DASHBOARD_MODE = mode === 'expanded' ? 'expanded' : 'basic';
  localStorage.setItem('tnmsDashboardMode', DASHBOARD_MODE);
  updateModeButtons();
  sendDashboardState(document.getElementById('plannerDashboardFrame'));
  if(DASHBOARD_MODE==='expanded'){sendDashboardAnalytics(document.getElementById('plannerDashboardFrame'));refreshDashboardAnalytics();}
}
function setDashboardSlide(index) {
  const frame = document.getElementById('plannerDashboardFrame');
  if (frame) frame.src = dashboardAsset(index === 0 ? '/css/tnms/planner-dashboard-map/index.html' : '/css/tnms/planner-dashboard-system/index.html');
}
window.addEventListener('message', function (event) {
  const currentFrame=document.getElementById('plannerDashboardFrame');
  if (!currentFrame || event.source!==currentFrame.contentWindow || event.origin !== location.origin || !event.data || event.data.source !== 'tnms-planner') return;
  if (event.data.type === 'dashboard-slide') setDashboardSlide(Number(event.data.index) || 0);
  if (event.data.type === 'navigate' && event.data.key && window.TNMS_PAGE_URLS[event.data.key]) location.href = CONTEXT_PATH + window.TNMS_PAGE_URLS[event.data.key] + (event.data.stnCd ? (window.TNMS_PAGE_URLS[event.data.key].includes('?')?'&':'?')+'stnCd='+encodeURIComponent(event.data.stnCd) : '');
  if (event.data.type === 'system-detail' && event.data.stnCd && event.data.linkSysCd) {
    const message=event.data, target=event.source;
    const reply=(data,error)=>{const frame=document.getElementById('plannerDashboardFrame');if(frame&&frame.contentWindow===target)target.postMessage({source:'tnms-shell',type:'system-detail',linkSysCd:message.linkSysCd,stnCd:message.stnCd,requestId:message.requestId,data:data,error:error},location.origin);};
    api('/main/dashboard-system-detail.ajax?linkSysCd='+encodeURIComponent(message.linkSysCd)+'&stnCd='+encodeURIComponent(message.stnCd)).then(data=>reply(data,false)).catch(()=>reply(null,true));
  }
  if (event.data.type === 'station-detail' && event.data.stnCd) {
    api('/main/dashboard-station.ajax?stnCd='+encodeURIComponent(event.data.stnCd)).then(function(data){
      const frame=document.getElementById('plannerDashboardFrame');
      if(frame&&frame.contentWindow)frame.contentWindow.postMessage({source:'tnms-shell',type:'station-detail',stnCd:event.data.stnCd,data:data},location.origin);
    }).catch(function(error){showToast(error.message,true)});
  }
  if (event.data.type === 'system-stations' && event.data.linkSysCd) {
    api('/main/dashboard-system-stations.ajax?linkSysCd='+encodeURIComponent(event.data.linkSysCd)).then(function(data){
      const frame=document.getElementById('plannerDashboardFrame');
      if(frame&&frame.contentWindow)frame.contentWindow.postMessage({source:'tnms-shell',type:'system-stations',linkSysCd:event.data.linkSysCd,data:data||[]},location.origin);
    }).catch(function(error){const frame=document.getElementById('plannerDashboardFrame');if(frame&&frame.contentWindow===event.source)event.source.postMessage({source:'tnms-shell',type:'system-stations',linkSysCd:event.data.linkSysCd,data:[],error:true},location.origin);});
  }
});
let DASHBOARD_DATA_BUSY=false;
async function refreshDashboardData(showError) {
  if(DASHBOARD_DATA_BUSY)return;DASHBOARD_DATA_BUSY=true;
  try { DASHBOARD_DATA = await api('/main/dashboard-data.ajax'); sendDashboardState(document.getElementById('plannerDashboardFrame')); }
  catch (error) { if (showError) showToast(error.message, true); }
  finally {DASHBOARD_DATA_BUSY=false;}
}
function startDashboardRefresh() {
  if (DASHBOARD_REFRESH_TIMER) clearInterval(DASHBOARD_REFRESH_TIMER);
  const seconds = getUiSettingInt('DASHBOARD_REFRESH_SEC', 10, 5, 3600);
  DASHBOARD_REFRESH_TIMER = setInterval(function(){ refreshDashboardData(false); }, seconds * 1000);
}
window.addEventListener('beforeunload', function(){ if (DASHBOARD_REFRESH_TIMER) clearInterval(DASHBOARD_REFRESH_TIMER);if(DASHBOARD_ANALYTICS_TIMER)clearInterval(DASHBOARD_ANALYTICS_TIMER); });
window.TNMS_PAGE_INIT = async function () {
  const html = '<div class="dashboard-embed-shell"><iframe id="plannerDashboardFrame" class="planner-dashboard-frame" '
    + 'src="' + dashboardAsset('/css/tnms/planner-dashboard-map/index.html') + '" title="TNMS 통합 대시보드"></iframe></div>';
  renderPage('dashboard', html);
  updateModeButtons();
  updateThemeButtons();
  const frame = document.getElementById('plannerDashboardFrame');
  if (frame) frame.addEventListener('load', function () { prepareDashboardFrame(frame); });
  await refreshDashboardData(true);
  startDashboardRefresh();
  if(DASHBOARD_ANALYTICS_TIMER)clearInterval(DASHBOARD_ANALYTICS_TIMER);
  DASHBOARD_ANALYTICS_TIMER=setInterval(refreshDashboardAnalytics,60000);
  refreshDashboardAnalytics();
};
