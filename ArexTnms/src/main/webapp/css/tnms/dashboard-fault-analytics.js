/* TNMS: shared expanded-mode analytics. Server-scoped, grouped occurrence counts. */
(function(){
  'use strict';
  const weekdays=['월','화','수','목','금','토','일'];
  const hours=['00~03','04~07','08~11','12~15','16~19','20~23'];
  const palette=['#3b82df','#e46352','#e8a82c','#22a36e','#8265c9','#2aa9b9','#b36e9c','#63758c'];
  function accumulate(map,key,label,n){
    const row=map.get(key)||{key:key,label:label,count:0}; row.count+=n;map.set(key,row);
  }
  function ranked(map){return Array.from(map.values()).sort((a,b)=>b.count-a.count||a.label.localeCompare(b.label,'ko')||a.key.localeCompare(b.key));}
  function aggregate(rows){
    const heat=Array(weekdays.length*hours.length).fill(0),types=new Map(),devices=new Map(),stations=new Map();let total=0,unmapped=0;
    (rows||[]).forEach(r=>{
      const n=Number(r.faultCount),d=Number(r.weekday),h=Number(r.hourBucket);
      if(!Number.isFinite(n)||n<=0||!Number.isInteger(d)||d<0||d>6||!Number.isInteger(h)||h<0||h>5)return;
      total+=n;heat[d*hours.length+h]+=n;
      const type=String(r.eventType||'미분류');accumulate(types,type,type,n);
      const device=String(r.deviceId||''),name=String(r.deviceName||device||'미등록 장비');
      accumulate(devices,JSON.stringify([r.emsId,device]),name+(name===device?'':' ('+device+')'),n);
      if(r.stnCd&&r.stnNm)accumulate(stations,String(r.stnCd),String(r.stnNm),n);else unmapped+=n;
    });
    return {total,heat,types:ranked(types),devices:ranked(devices).slice(0,3),stations:ranked(stations).slice(0,3),unmapped};
  }
  function node(tag,text,cls){const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e;}
  function clear(e){while(e.firstChild)e.removeChild(e.firstChild);}
  function setMessage(target,message){clear(target);target.appendChild(node('div',message,'analytics-empty'));}
  function render(rows,status){
    const grid=document.querySelector('.analytics-grid');if(!grid)return;
    const heat=grid.querySelector('.heatmap'),legend=grid.querySelector('.fault-legend'),donut=grid.querySelector('.donut'),total=donut.querySelector('b,strong');
    const devices=grid.querySelector('[data-analytics-devices]'),stations=grid.querySelector('[data-analytics-stations]');
    const data=aggregate(rows),ok=status==='ready',message=status==='error'?'조회 실패':ok?'데이터 없음':'조회 중';
    const max=Math.max(1,...data.heat);clear(heat);
    data.heat.forEach((n,i)=>{const cell=node('i');if(n>0)cell.className='l'+Math.ceil(n/max*4);cell.title=ok?weekdays[Math.floor(i/6)]+'요일 '+hours[i%6]+'시: '+n.toLocaleString()+'건':message;heat.appendChild(cell);});
    heat.setAttribute('aria-label',ok?'월~일 시간대별 장애 발생 건수':'통계 '+message);
    const period=grid.querySelector('.heatmap-card .analytics-period,.heat-card .analytics-period');if(period)period.textContent=ok?'최근 30일':message;
    total.textContent=ok?'총 '+data.total.toLocaleString()+'건':message;
    clear(legend);donut.style.background='#c7d0dc';
    if(!ok||!data.total){legend.appendChild(node('li',message,'analytics-empty'));}
    else {
      let end=0;const stops=[];
      data.types.forEach((r,i)=>{const color=palette[i%palette.length],start=end;end+=100*r.count/data.total;stops.push(color+' '+start+'% '+(i===data.types.length-1?100:end)+'%');const li=node('li'),dot=node('i',null,'dot'),label=node('span',r.label+' '+r.count.toLocaleString()+'건 ('+(100*r.count/data.total).toFixed(1)+'%)');dot.style.background=color;label.title=label.textContent;li.appendChild(dot);li.appendChild(label);legend.appendChild(li);});
      donut.style.background='conic-gradient('+stops.join(',')+')';
    }
    if(!ok||!data.devices.length)setMessage(devices,message);else{clear(devices);data.devices.forEach((r,i)=>{const p=node('p'),name=node('span',(i+1)+'. '+r.label),bar=node('b'),cnt=node('em',r.count.toLocaleString()+'건');name.title=r.label;bar.style.setProperty('--w',(r.count/data.devices[0].count*100)+'%');p.append(name,bar,cnt);devices.appendChild(p);});}
    if(!ok||!data.stations.length)setMessage(stations,ok&&data.unmapped?'역사 미매핑 '+data.unmapped.toLocaleString()+'건':message);else{clear(stations);data.stations.forEach((r,i)=>{const p=node('p'),rank=node('span','TOP '+(i+1)),name=node('strong',r.label),cnt=node('b',r.count.toLocaleString()+'건');name.title=r.label;p.append(rank,name,cnt);stations.appendChild(p);});}
    stations.title=ok&&data.unmapped?'역사 미매핑 '+data.unmapped.toLocaleString()+'건은 순위 제외':'';
  }
  window.addEventListener('message',function(event){
    if(event.origin!==location.origin||event.source!==parent||!event.data||event.data.source!=='tnms-shell'||event.data.type!=='dashboard-fault-analytics')return;
    render(event.data.rows,event.data.status);
  });
  render([], 'loading');
})();
