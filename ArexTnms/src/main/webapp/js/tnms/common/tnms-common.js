
(function (global) {
  const config = global.TNMS_CONFIG || {};
  global.CONTEXT_PATH = config.contextPath || '';
  global.CSRF_TOKEN = '';
  global.PERMISSIONS = {};
  global.RUNTIME_SETTINGS = {};
  global.ALLOWED_SYSTEM_CODES = [];
  global.CURRENT_USER = {userNm: '사용자'};

  global.escapeHtml = function (value) {
    return String(value == null ? '' : value).replace(/[&<>'"]/g, function (ch) {
      return {'&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;'}[ch];
    });
  };

  global.hasPermission = function (screen, property) {
    if (screen === 'dashboard') return true;
    if (screen === 'applications') screen = 'users';
    const permission = global.PERMISSIONS[screen];
    return !!permission && permission.displayYn === 'Y' && permission[property || 'listAuthrtYn'] === 'Y';
  };

  global.getUiSetting = function (code, fallback) {
    const value = global.RUNTIME_SETTINGS ? global.RUNTIME_SETTINGS[code] : null;
    return value == null || value === '' ? fallback : value;
  };

  global.getUiSettingInt = function (code, fallback, min, max) {
    const value = parseInt(global.getUiSetting(code, fallback), 10);
    let result = Number.isFinite(value) ? value : fallback;
    if (typeof min === 'number') result = Math.max(min, result);
    if (typeof max === 'number') result = Math.min(max, result);
    return result;
  };

  global.getListPageSize = function () { return global.getUiSettingInt('LIST_ROW_CNT', 20, 1, 500); };

  global.permissionButton = function (screen, property, label, classes, handler) {
    return global.hasPermission(screen, property)
      ? '<button class="btn ' + (classes || '') + '" onclick="' + handler + '">' + label + '</button>'
      : '';
  };

  global.chip = function (text, type) {
    return '<span class="chip ' + (type || '') + '">' + text + '</span>';
  };

  global.btn = function (text, classes) {
    return '<button class="btn ' + (classes || '') + '">' + text + '</button>';
  };

  global.layout = function (key, body, actions) {
    const actionArea = document.getElementById('pageActions');
    if (actionArea) actionArea.innerHTML = actions || '';
    return body;
  };

  global.renderPage = function (key, html, actions) {
    const actionArea = document.getElementById('pageActions');
    if (actionArea) actionArea.innerHTML = actions || '';
    const body = document.getElementById('pageBody');
    if (!body) return;
    body.innerHTML = html || '';
    global.enhanceTables(body);
  };

  global.api = async function (path, options) {
    options = options || {};
    const headers = Object.assign({'X-Requested-With': 'XMLHttpRequest'}, options.headers || {});
    if (options.method && options.method.toUpperCase() !== 'GET') headers['X-CSRF-TOKEN'] = global.CSRF_TOKEN;
    const response = await fetch(global.CONTEXT_PATH + path, Object.assign({}, options, {headers: headers}));
    let json;
    try {
      json = await response.json();
    } catch (e) {
      json = {success: false, message: '서버 응답을 해석하지 못했습니다.'};
    }
    if (response.status === 401) {
      location.replace(global.CONTEXT_PATH + '/login/login.do');
      throw new Error('로그인이 필요합니다.');
    }
    if (!response.ok || json.success === false) throw new Error(json.message || '요청 처리에 실패했습니다.');
    return json.data;
  };

  global.bootstrapPermissions = async function () {
    const data = await global.api('/auth/myPermissions.ajax');
    global.CURRENT_USER = data.user || global.CURRENT_USER;
    global.PERMISSIONS = data.permissions || {};
    global.ALLOWED_SYSTEM_CODES = data.allowedSystemCodes || [];
    global.RUNTIME_SETTINGS = data.uiSettings || {};
    global.CSRF_TOKEN = data.csrfToken || '';
    const userName = document.getElementById('headerUserName');
    if (userName) userName.textContent = global.CURRENT_USER.userNm || global.CURRENT_USER.userId || '사용자';
    return data;
  };

  global.showToast = function (message, bad) {
    const old = document.querySelector('.toast');
    if (old) old.remove();
    const toast = document.createElement('div');
    toast.className = 'toast' + (bad ? ' bad' : '');
    toast.textContent = message;
    document.body.appendChild(toast);
    setTimeout(function () { toast.remove(); }, 2800);
  };

  global.showModal = function (html) {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.id = 'modalBackdrop';
    backdrop.innerHTML = '<div class="modal-panel">' + html + '</div>';
    // Keep unsaved form data when the backdrop is clicked. Close explicitly.
    backdrop.addEventListener('click', function (event) {
      if (event.target === backdrop) event.stopPropagation();
    });
    document.body.appendChild(backdrop);
  };

  global.closeModal = function () {
    const backdrop = document.getElementById('modalBackdrop');
    if (backdrop) backdrop.remove();
  };

  global.formatDate = function (value) {
    return value ? String(value).replace('T', ' ').substring(0, 19) : '-';
  };

  global.toggleFullscreen = function () {
    if (!document.fullscreenElement) {
      if (document.documentElement.requestFullscreen) document.documentElement.requestFullscreen();
    } else if (document.exitFullscreen) {
      document.exitFullscreen();
    }
  };

  global.enhanceTables = function (scope) {
    (scope || document).querySelectorAll('table').forEach(function (table) {
      const columns = table.querySelectorAll('tr:first-child > th').length;
      if (columns >= 8) table.classList.add('table-wide-xl');
      else if (columns >= 6) table.classList.add('table-wide');
      if (!table.parentElement.classList.contains('table-scroll')) {
        const scroll = document.createElement('div');
        scroll.className = 'table-scroll';
        table.parentNode.insertBefore(scroll, table);
        scroll.appendChild(table);
      }
    });
  };


  const facilitySortPage = ['systems','equipment','scada','switch','cctv'].includes(config.pageKey);
  const tableSortStates = new Map(), tableSortAdapters = new Map();
  const sortCollator = new Intl.Collator('ko', {numeric:true, sensitivity:'base'});
  const severityOrder = {'심각':0,'장애':0,'주의':1,'정상':2,'긴급':0,'높음':1,'낮음':2,'경고':3,'정보':4,'해제':5};
  global.compareTableValues = function(a,b){
    a=String(a==null?'':a).trim();b=String(b==null?'':b).trim();
    if(a===b)return 0;
    const missing=v=>v===''||v==='-'||v==='–';
    if(missing(a)||missing(b))return missing(a)?1:-1;
    if(Object.prototype.hasOwnProperty.call(severityOrder,a)&&Object.prototype.hasOwnProperty.call(severityOrder,b))
      return severityOrder[a]-severityOrder[b];
    const num=v=>/^[-+]?\d[\d,]*(?:\.\d+)?\s*%?$/.test(v);
    if(num(a)&&num(b))return Number(a.replace(/[,％%]/g,''))-Number(b.replace(/[,％%]/g,''));
    return sortCollator.compare(a,b);
  };
  global.tnmsRegisterSort = function(key,columns,onChange){if(facilitySortPage && key==='facilityHistory')tableSortAdapters.set(key,{columns,onChange});};
  global.tnmsSortParams = function(key){
    const state=tableSortStates.get(key), adapter=tableSortAdapters.get(key);
    return state&&adapter&&adapter.columns[state.index]?{sortKey:adapter.columns[state.index],sortDir:state.dir===1?'ASC':'DESC'}:{};
  };
  global.tnmsSortData = function(key,rows,getValue){
    const state=tableSortStates.get(key),adapter=tableSortAdapters.get(key);
    if(!state||!adapter)return rows.slice();
    const col=adapter.columns[state.index];
    return rows.slice().sort((a,b)=>state.dir*global.compareTableValues(getValue(a,col),getValue(b,col)));
  };
  function applyTableSorts(scope){
    if(!facilitySortPage)return;
    (scope||document).querySelectorAll('table').forEach(table=>{
      if(table.dataset.sortManaged==='true'||table.closest('.severity-settings')||table.hasAttribute('data-no-sort')||!table.tHead||table.tHead.rows.length!==1||!table.tBodies.length)return;
      const heads=Array.from(table.tHead.rows[0].cells);
      if(heads.some(h=>h.colSpan!==1||h.rowSpan!==1))return;
      const labels=heads.map(h=>h.dataset.sortLabel||h.textContent.trim());
      const adapterKey=table.dataset.sortKey,adapter=tableSortAdapters.get(adapterKey);
      const key=adapterKey||[config.pageKey,table.tBodies[0].id,labels.join('|'),Array.from(document.querySelectorAll('table')).indexOf(table)].join(':');
      const controls=/^(NO\.?|#|선택|순번|관리|상세|수정|삭제|처리|순위|조작|)$/i;
      function paint(){
        const state=tableSortStates.get(key);
        heads.forEach((h,i)=>{
          const b=h.querySelector('.tnms-sort-arrow');if(!b)return;
          const arrow=state&&state.index===i?(state.dir===1?'▲':'▼'):'↕';if(b.textContent!==arrow)b.textContent=arrow;
          h.setAttribute('aria-sort',state&&state.index===i?(state.dir===1?'ascending':'descending'):'none');
        });
      }
      function sortBody(){
        const state=tableSortStates.get(key);if(!state||adapter)return;
        const body=table.tBodies[0],rows=Array.from(body.rows);
        if(!rows.length||rows.some(r=>r.cells.length!==heads.length||Array.from(r.cells).some(c=>c.colSpan!==1||c.rowSpan!==1)))return;
        const value=r=>{const cell=r.cells[state.index];const select=cell.querySelector('select'),input=cell.querySelector('input:not([type=checkbox]):not([type=radio])');return select?select.selectedOptions[0]?.textContent:input?input.value:cell.dataset.sortValue||cell.textContent;};
        const sorted=rows.slice().sort((a,b)=>state.dir*global.compareTableValues(value(a),value(b)));
        if(sorted.some((row,i)=>row!==rows[i])){
          sorted.forEach(row=>body.appendChild(row));
          const no=labels.findIndex(l=>/^NO\.?$/i.test(l)||l==='순번');
          if(no>=0){const start=Math.min(...rows.map(r=>Number(r.cells[no].textContent)).filter(Number.isFinite));if(Number.isFinite(start))sorted.forEach((r,i)=>{r.cells[no].textContent=start+i;});}
        }
      }
      heads.forEach((h,index)=>{
        const label=labels[index];
        if(h.querySelector('.tnms-sort-button')||h.querySelector('button,input,select,a')||controls.test(label)||(adapter&&!adapter.columns[index]))return;
        h.dataset.sortLabel=label;
        const btn=document.createElement('button');btn.type='button';btn.className='tnms-sort-button';
        btn.title=adapter?'전체 조회 결과 정렬':'표시 목록 정렬';
        btn.setAttribute('aria-label',label+' 정렬');
        const arrow=document.createElement('span');arrow.className='tnms-sort-arrow';arrow.setAttribute('aria-hidden','true');
        while(h.firstChild)btn.appendChild(h.firstChild);
        btn.appendChild(arrow);h.appendChild(btn);
        btn.addEventListener('click',e=>{
          e.stopPropagation();const previous=tableSortStates.get(key),next={index,dir:previous&&previous.index===index?-previous.dir:1};
          tableSortStates.set(key,next);
          if(adapter){if(adapter.onChange()===false){if(previous)tableSortStates.set(key,previous);else tableSortStates.delete(key);}}
          else sortBody();
          paint();
        });
      });
      paint();sortBody();
    });
  }
  // 일부 목록은 renderPage 대신 tbody.innerHTML을 교체한다. Ajax/자동 갱신에도 정렬 적용.
  let tableSortQueued=false;
  const tableSortObserver=new MutationObserver(records=>{
    if(!records.some(r=>r.type==='childList'&&(r.target.closest?.('table')||Array.from(r.addedNodes).some(n=>n.nodeType===1&&(n.matches('table')||n.querySelector('table'))))))return;
    if(tableSortQueued)return;tableSortQueued=true;
    queueMicrotask(()=>{tableSortQueued=false;applyTableSorts(document);});
  });
  if(facilitySortPage)document.addEventListener('DOMContentLoaded',()=>{tableSortObserver.observe(document.body,{childList:true,subtree:true});applyTableSorts(document);});

  function updateClock() {
    const clock = document.getElementById('headerClock');
    if (!clock) return;
    const now = new Date();
    const date = new Intl.DateTimeFormat('ko-KR', {
      year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short'
    }).format(now);
    clock.textContent = date + ' ' + String(now.getHours()).padStart(2, '0') + ':'
      + String(now.getMinutes()).padStart(2, '0') + ':' + String(now.getSeconds()).padStart(2, '0');
  }

  function bindShell() {
    document.querySelectorAll('.nav-parent').forEach(function (button) {
      button.addEventListener('click', function () {
        const section = button.closest('.nav-section');
        const open = !section.classList.contains('open');
        section.classList.toggle('open', open);
        button.setAttribute('aria-expanded', String(open));
      });
    });
    document.querySelectorAll('.nav-item.denied').forEach(function (link) {
      link.addEventListener('click', function (event) {
        event.preventDefault();
        global.showToast('해당 화면에 대한 접근 권한이 없습니다.', true);
      });
    });
    const collapse = document.querySelector('.side-collapse');
    if (collapse) collapse.addEventListener('click', function () {
      document.querySelector('.app').classList.toggle('menu-collapsed');
    });
    updateClock();
    setInterval(updateClock, 1000);
  }

  document.addEventListener('DOMContentLoaded', async function () {
    bindShell();
    try {
      await global.bootstrapPermissions();
      if (!global.hasPermission(config.pageKey, 'listAuthrtYn')) {
        global.showToast('해당 화면에 대한 접근 권한이 없습니다.', true);
        return;
      }
      if (typeof global.TNMS_PAGE_INIT === 'function') await global.TNMS_PAGE_INIT();
    } catch (error) {
      global.showToast(error.message || '화면을 초기화하지 못했습니다.', true);
    }
  });
})(window);
