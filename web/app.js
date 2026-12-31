(()=>{
function ledger(icons){
'use strict';
const root=document.getElementById('finance'),{cats,normalize,merge}=common();

const kinds=['商户消费','扫码付款','转账','红包及群收款','其他支出','退款到账','其他入账','中性交易'],colors=['#8e8e93','#ac8e68','#ff3b30','#e39d46','#007aff','#51a5ff','#5856d6','#34c759','#ff9500','#32ade6','#af52de','#ff2d55','#30b0c7','#6dccc6','#bc8be5','#669d83','#977856','#9fa7ba'];
const $=id=>document.getElementById(id),esc=s=>String(s).replace(/[<>&"']/g,a=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[a]));
const ico=(n,size=17,cl='')=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" width="${size}" height="${size}" class="${cl}">${(icons[n]||icons.Info).map(([tag,attrs])=>`<${tag} ${Object.entries(attrs).map(([k,v])=>`${k}="${esc(v)}"`).join(' ')}/>`).join('')}</svg>`;
const btn=(a,txt,v='',cl='btn',ttl='',dis=false)=>`<button type="button" data-a="${a}" data-v="${esc(v)}" class="${cl}" ${ttl?`aria-label="${esc(ttl)}" title="${esc(ttl)}"`:''} ${dis?'disabled':''}>${txt}</button>`;
const opts=(a,v)=>a.map(([val,txt])=>`<option value="${esc(val)}" ${String(val)===String(v)?'selected':''}>${esc(txt)}</option>`).join('');
const sel=(id,a,v,label,cl='')=>`<select id="${id}" class="${cl}" aria-label="${label}">${opts(a,v)}</select>`;
let db={adds:[],changes:{},rules:[],limit:100000},undo=[],all=[],toast='',timer,stored=true,busy=false;
const valid=r=>Array.isArray(r)&&(r.length===7||(r[7]==="alipay"&&(r.length===8||r.length===9&&r[1]===5&&typeof r[8]==='string'&&/^[a-z0-9]{14}$/.test(r[8]))))&&Number.isSafeInteger(r[0])&&validMinute(r[0])&&Number.isInteger(r[1])&&kinds[r[1]]&&typeof r[2]==='string'&&r[2].length<=80&&Number.isSafeInteger(r[3])&&Number.isSafeInteger(r[4])&&r[3]>=r[4]&&r[4]>=0&&Number.isInteger(r[5])&&cats[r[5]]&&typeof r[6]==='string'&&/^[\da-z]{14}$/.test(r[6]);
function validMinute(n){
 const p=String(n).padStart(10,'0');
 if(!/^\d{10}$/.test(p))return false;
 const [y,m,d,h,t]=p.match(/../g).map(Number);
 return m>0&&m<=12&&d>0&&d<=new Date(Date.UTC(2000+y,m,0)).getUTCDate()&&h<24&&t<60;
}
function validate(o){if(!o||!Array.isArray(o.adds)||!o.adds.every(valid)||!Number.isInteger(o.limit)||o.limit<100||o.limit>1000000000||!o.changes||Array.isArray(o.changes)||typeof o.changes!=='object'||!Object.entries(o.changes).every(([k,v])=>/^[\da-z]{14}$/.test(k)&&Number.isInteger(v)&&cats[v])||!Array.isArray(o.rules)||!o.rules.every(p=>Array.isArray(p)&&p.length===2&&typeof p[0]==='string'&&p[0].length<=80&&Number.isInteger(p[1])&&cats[p[1]]))throw Error('备份格式不正确');
 const ids=new Set(o.adds.map(r=>r[6]));
 if(ids.size!==o.adds.length||Object.keys(o.changes).some(id=>!ids.has(id)))throw Error('交易缺失或重复');
 return {adds:o.adds,changes:o.changes,rules:o.rules,limit:o.limit}
}

const host=window.__YULIN__,bridge=window.webkit?.messageHandlers?.ledger;
const isNative=!!(host&&bridge),cache='yulin-open-v1';
let rev=host?.rev||0,sending=false,dirty=false,pendingConflict=0,saveProblem='',warning='',source='all';
const channelOf=r=>r[7]==='alipay'?'alipay':'wechat',sourceName=r=>channelOf(r)==='alipay'?'支付宝':'微信支付',selectedSource=r=>source==='all'||channelOf(r)===source;
const sourceTitle=()=>source==='all'?'全部渠道':source==='alipay'?'支付宝':'微信支付';

function blend(a,b,preferIncoming=true){
 const plus=merge(a.adds,b.adds);if(plus.conflict)throw Error('交易冲突');
 const lookup=new Set(plus.rows.map(r=>r[6]));
 if(Object.keys(b.changes).some(id=>!lookup.has(id)))throw Error('备份中的订单不属于这个账本');
 const left=preferIncoming?a:b,right=preferIncoming?b:a;
 return validate({adds:plus.rows,changes:{...left.changes,...right.changes},rules:Array.from(new Map([...left.rules,...right.rules])),limit:right.limit})
}

// Only read storage owned by this distribution.
let readError=false;
try {
 if(Boolean(host)!==Boolean(bridge))throw Error('本机接口初始化失败');
 const saved=isNative?host.db:JSON.parse(localStorage.getItem(cache)||'null');
 if(saved) {const v=validate(saved);merge([],v.adds);db=v;}
} catch {
 stored=false;readError=true;
}
let learned=new Map();
function refreshRules(){learned=new Map(db.rules)}
function update(){all=merge([],db.adds).rows;refreshRules()}
function choice(r){
 if(Object.hasOwn(db.changes,r[6]))return db.changes[r[6]];
 return r[5]||(safe(r)?learned.get(r[2]):0)||0
}
function provenance(r){
 if(!expense(r))return '不适用';
 if(Object.hasOwn(db.changes,r[6]))return '手动';
 if(!choice(r))return '待分类';
 if(!r[5]&&safe(r)&&learned.has(r[2]))return '记住的规则';
 return '自动'
}

function reportLabel(){
 if(!stored)return '保存异常，先导出备份';
 if(isNative)return dirty||sending?'正在保存到本机…':warning?'已保存 · 备份异常':'已保存到本机 · SQLite';
 return '浏览器本地保存'
}
function paintStatus(){const e=$('sync-label');if(e)e.textContent=reportLabel()}
function syncPanel(){
 return card('账本存储',`<div class="read"><b>${esc(reportLabel())}</b><p>${isNative?'Yulin 账单 · 开源版 · 导入和修改会自动写入当前 Mac。通过左上角的应用菜单可打开本地账本目录，Backups 文件夹保留最近 8 个版本。':'本页独立保存在浏览器中。切换浏览器、移动文件或清理网站数据可能导致修改不可见。请定期导出 JSON。'}</p><p>${esc(saveProblem||warning||'当前不使用云同步。整本备份含商户简称和金额，请妥善保管。')}</p>${!stored?btn('retry','重试保存','','btn primary'):''}</div>`)
}
function save(){
 refreshRules();
 if(!isNative){try{localStorage.setItem(cache,JSON.stringify(db));stored=true}catch{stored=false}paintStatus();return}
 dirty=true;flushLedger()
}
function flushLedger(){
 if(sending||!dirty)return;
 sending=true;dirty=false;
 const rows=all.map(r=>({id:r[6],source:channelOf(r),time:nice(r),kind:r[1],merchant:r[2],gross:r[3],refund:r[4],category:expense(r)?cats[cat(r)]:'不适用',origin:provenance(r)}));
 try{bridge.postMessage({action:'save',rev,db,rows});paintStatus()}catch{window.yulinSaved({ok:false,error:'本地写入失败，请先导出备份。'})}
}
window.yulinSaved=result=>{
 sending=false;
 if(!result.ok){dirty=true;stored=false;saveProblem=result.error||'暂未保存，请导出备份';render();msg(saveProblem);return}
 const recovered=!stored;stored=true;rev=result.rev;saveProblem='';warning=result.warning||'';
 if(dirty)flushLedger();else if(recovered||page==='settings'||page==='agent')render();
 paintStatus();if(warning)msg(warning)
};
window.yulinCanClose=()=>!dirty&&!sending&&stored&&!busy;

async function previewBackup(file){
 if(!file||readError||busy)return;
 if(file.size>64*1024*1024)return msg('单份备份不能超过 64 MB');
 try{
  const raw=JSON.parse(await file.text());
  if(raw.version!==cache)throw Error();
  const other=validate(raw.db);blend(db,other);
  go('settings');pendingRestore=other;
  const map=new Map(db.rules);
  pendingConflict=Object.keys(other.changes).filter(k=>Object.hasOwn(db.changes,k)&&db.changes[k]!==other.changes[k]).length+other.rules.filter(([k,c])=>map.has(k)&&map.get(k)!==c).length;
  render(true)
 }catch{pendingRestore=null;render();msg('备份格式不符或包含冲突交易，当前账本未修改')}
}
function backupControls(){
 return card('备份与恢复',`<p class="read">当前有 ${Object.keys(db.changes).length} 笔手动分类和 ${db.rules.length} 条商户规则。可导入本版导出的完整 JSON。合并会保留两边的新增记录。</p>
 <div class="buttons"><label class="btn primary">选择备份 JSON<input id="restore" hidden type="file" accept=".json"></label>${btn('backup',ico('Download')+'导出备份')}${btn('undo','撤销上次修改','','btn','',!undo.length)}</div>
 ${pendingRestore?`<div class="answer">文件有 ${Object.keys(pendingRestore.changes).length} 笔修正、${pendingRestore.rules.length} 条规则。${pendingConflict?`两边有 <b>${pendingConflict}</b> 处不同，请选择这些项目以哪边为准。`:'没有冲突，只补充缺失数据。'}<div class="buttons">${btn('restore',pendingConflict?'采用文件中的修改':'确认合并','','btn primary')}${pendingConflict?btn('preserve','保留本页的修改'):''}${btn('cancel','取消')}</div></div>`:''}<p class="tip">备份含全部记录、分类和商户规则。请保存在私人目录，切勿提交到仓库。</p>`)
}
function reviewTools(s){
 const manual=s.v.filter(r=>Object.hasOwn(db.changes,r[6])).length;
 const rules=s.v.filter(r=>provenance(r)==='记住的规则').length;
 const auto=s.v.filter(r=>provenance(r)==='自动').length;
 return card('分类助手',`<div class="read">自动识别 ${auto} 笔，商户规则匹配 ${rules} 笔，手动指定 ${manual} 笔。${btn('newrows','复查自动分类 ↗','','blue','',!(auto+rules))}</div><p class="sm">同名商户可以批量归类。匿名收款和用途不明的扫码付款需逐笔确认，手动修改始终优先。</p>`,btn('allreview','查看全部年份','','blue'))
}
update();
const pad=x=>String(x).padStart(2,'0'),dt=r=>String(r[0]).padStart(10,'0'),ym=r=>dt(r).slice(0,4),day=r=>dt(r).slice(0,6),hour=r=>+dt(r).slice(6,8),nice=r=>dt(r).replace(/(..)(..)(..)(..)(..)/,'20$1-$2-$3 $4:$5'),net=r=>r[3]-r[4],cat=choice,expense=r=>r[1]<2&&net(r)>0;
const sum=(a,f=net)=>a.reduce((s,r)=>s+f(r),0),raw=a=>sum(a,r=>r[3]),avg=a=>a.length?sum(a)/a.length:0,rate=(v,d)=>d?(100*v/d).toFixed(1)+'%':'—',fmt=(v,n=2)=>(v/100).toLocaleString('zh-CN',{maximumFractionDigits:n,minimumFractionDigits:n}),money=v=>fmt(v)+' 元',signed=v=>(v>0?'+':v<0?'−':'')+fmt(Math.abs(v)),uniq=a=>[...new Set(a)];
function group(a,f,g=net){const m=new Map;for(const r of a){let id=f(r);if(!m.has(id))m.set(id,[]);m.get(id).push(r)}return [...m].map(([k,b])=>({k,b,s:sum(b,g),n:b.length})).sort((a,b)=>b.s-a.s)}
const pages={home:['首页','House'],yearly:['年度总览','CalendarDays'],monthly:['月度分析','ChartLine'],category:['分类分析','Tags'],time:['时间分析','Clock'],insights:['消费洞察','Lightbulb'],transactions:['交易记录','Receipt'],agent:['智能分析','Bot'],review:['待分类','ListChecks'],audit:['账单核对','ShieldCheck'],settings:['设置','Settings']};
let page=all.length?'agent':'home',period=all.length?ym(all[0]):'',lastMonth=period,size='all',housing=false,collapse=window.innerWidth<1060,drawer=false,channel='money',selected=2,q='',kind='expense',filterCat=-1,orderby='latest',skip=0,restrict=null,merchant='',focusName='',timeView='money',ask='',charts=[],pending=[],report='',pendingRestore=null;
const monthKeys=()=>uniq(all.filter(selectedSource).map(ym)),years=()=>uniq(all.filter(selectedSource).map(r=>ym(r).slice(0,2))),title=p=>!p?'全部年份':p.length===2?'20'+p+'年':'20'+p.slice(0,2)+'年'+Number(p.slice(2,4))+'月'+(p.length===6?Number(p.slice(4,6))+'日':''),last=p=>!p?'_':p.length===2?pad(+p-1):p.endsWith('01')?pad(+p.slice(0,2)-1)+'12':String(Number(p)-1).padStart(4,'0');
const daysIn=m=>new Date(2000+Number(m.slice(0,2)),Number(m.slice(2)),0).getDate(),monthList=p=>p.length===4?[p]:monthKeys().filter(m=>m.startsWith(p)).reverse(),days=m=>Array.from({length:daysIn(m)},(_,i)=>m+pad(i+1));
const weekday=d=>(new Date(2000+ +d.slice(0,2),+d.slice(2,4)-1,+d.slice(-2)).getDay()+6)%7;
const scope=(r,p)=>selectedSource(r)&&dt(r).startsWith(p),sized=(n,sz=size)=>sz==='all'||(sz==='large'?n>=db.limit:n<db.limit);
const get=(p,h=housing,sz=size)=>all.filter(r=>scope(r,p)&&expense(r)&&(h||cat(r)!==1)&&sized(net(r),sz));
function statistics(p){
 const rows=all.filter(r=>scope(r,p)),v=get(p),groups=group(v,cat),d=monthList(p).flatMap(days),n=v.length,tot=sum(v);
 return {rows,v,n,groups,d,tot,p,mean:avg(v),income:rows.filter(r=>r[1]===6&&sized(r[3])),refund:rows.filter(r=>r[1]===5&&sized(r[3])),daily:d.length?tot/d.length:0,unknown:v.filter(r=>cat(r)===0),active:uniq(v.map(day)).length}
}
function compare(s,t){
 const l=uniq([...s.groups,...t.groups].map(g=>g.k));
 return l.map(k=>{let a=s.v.filter(r=>cat(r)===k),b=t.v.filter(r=>cat(r)===k),d=sum(a)-sum(b),freq=b.length?Math.round((a.length-b.length)*avg(b)):0;return {k,a,b,d,freq,price:d-freq}}).sort((x,y)=>y.d-x.d)
}
function msg(x){toast=x;clearTimeout(timer);if($('toast')){$('toast').textContent=x;$('toast').hidden=false}timer=setTimeout(()=>{toast='';if($('toast'))$('toast').hidden=true},5000)}

function backup(){undo.push(JSON.stringify(db));if(undo.length>20)undo.shift()}
const timeTitle=p=>p.length===2?'上年':'上月';
const dot=k=>`<b class="dot" style="background:${colors[k]}"></b>`,delta=v=>`<span class="${v>0?'red':v<0?'green':''}">${signed(v)}</span>`,tiny=s=>`<small>${s}</small>`,empty=(t='当前范围没有记录')=>`<div class="empty">${t}</div>`;
const card=(h,body,ct='',cl='')=>`<section class="card ${cl}"><div class="chart-header"><div class="chart-title-row"><h2 class="chart-title">${h}</h2>${ct}</div></div>${body}</section>`;
function stat(label,value,trend,comp='',accent=''){return `<div class="stat-card"><h3>${label}</h3><div class="value ${accent}">${value}</div><div class="trend">${trend}</div>${comp?`<div class="comparison">${comp}</div>`:''}</div>`}
function diff(a,b,suffix='元',has=true){if(!has)return '缺少可比时段';let v=a-b;if(!v)return '与'+timeTitle(period)+'持平';return ico(v>0?'ArrowUp':'ArrowDown',15,v>0?'round up':'round down')+`<span>较${timeTitle(period)}${v>0?'增加':'减少'} ${suffix==='元'?fmt(Math.abs(v)):Math.abs(v)} ${suffix}${b?' ('+rate(Math.abs(v),b)+')':''}</span>`}
function toggle(a,list,value){return `<div class="chart-toggle">${list.map(([v,k])=>btn(a,k,v,'toggle-btn '+(value===v?'active':''))).join('')}</div>`}
function nav(){
 const collapseNow=collapse&&innerWidth>760;
 return `<aside class="sidebar"><div class="logo"><img class="logo-icon" src="icon.svg" alt="${collapseNow?'Yulin 账单':''}" title="Yulin 账单"><span>Yulin 账单</span>${btn('side',ico(collapseNow?'ChevronRight':'ChevronLeft',16),'','sidebar-toggle','展开或收起菜单')}</div>
 <nav class="nav-menu">${Object.entries(pages).map(([k,[name,ic]])=>btn("page",ico(ic,18,'nav-icon icon-'+k)+`<span>${name}</span>`,k,'nav-item '+(k===page?'active':''),name)).join('')}</nav>
 <div class="floating-menu ${collapseNow?'collapsed':''}">${[['all','全部交易','List'],['large','仅大额交易','Coins'],['small','仅小额交易','Coffee']].map(([k,n,i])=>btn('size',ico(i,16)+`<span>${n}</span>`,k,'filter-btn '+(size===k?'active':''),n+(k==='all'?'':k==='large'?' ≥ '+money(db.limit):' < '+money(db.limit)),page==='audit'||page==='settings'||page==='home')).join('')}</div></aside>`
}
function available(){return page==='yearly'?years():page==='monthly'?monthKeys():['',...years().flatMap(y=>[y,...monthKeys().filter(k=>k.startsWith(y))])]}
function header(){
 const ps=period.length===4?monthKeys():years(),idx=ps.indexOf(period),fixed=page==='home'||page==='settings';
 return `<div class="page-header"><h1 class="page-title">${btn('side',ico('Menu',21),'','narrow','菜单')}${pages[page][0]}</h1>${fixed?'<span></span>':`<div class="control-group">${btn('period',ico('ChevronLeft',15),ps[idx+1]||'','control-button','上一期',idx<0||idx>=ps.length-1)}
 <label class="control-display">${title(period)}${sel("ym",available().map(p=>[p,title(p)]),period,'选择年份或月份')}</label>
 ${btn('period',ico('ChevronRight',15),ps[idx-1]||'','control-button','下一期',idx<=0)}</div>`}
 <div class="bar-actions">${fixed||page==='audit'?'':`<label class="switchLabel"><input id="hh" type="checkbox" ${housing?'checked':''}><i></i>含住房</label>`}${btn('import',ico('Upload',16)+'<span>导入账单</span>','','btn plain','导入账单')}</div></div>`
}
function timeline(s){
 const per=s.p,monthly=per.length===4,labels=monthly?s.d:per?monthList(per):years().reverse();
 const x=labels.map(l=>monthly?l.slice(-2):per?l.slice(-2)+'月':'20'+l);
 return {labels,x,monthly}
}
function addChart(height,fn,label){
 const id='ec'+pending.length;pending.push([id,fn]);return `<div class="chart-container ${height}" id="${id}" role="group" aria-label="${esc(label)}"></div>`
}
function bar(s,series,click,second=false,small=false){
 const {labels,x,monthly}=timeline(s);
 return addChart(small?'compact':'',c=>{
 const thin=c.getWidth()<600;
 c.setOption({animationDuration:350,grid:{left:'3%',right:second?'6%':'4%',bottom:'5%',top:second?78:62,containLabel:true},tooltip:{trigger:'axis',confine:true,axisPointer:{type:'shadow'},valueFormatter:(v,i)=>Number(v).toLocaleString('zh-CN',{maximumFractionDigits:2})},legend:{show:second,right:0,top:0},xAxis:{type:'category',data:x,axisLabel:{color:'#6e7079',interval:thin?monthly?3:1:monthly&&c.getWidth()<830?1:0,fontSize:12},axisLine:{lineStyle:{color:'#92969d'}}},yAxis:[{type:'value',name:channel==='count'&&!second?'笔数':'金额 (元)',minInterval:channel==='count'&&!second?1:.01,splitLine:{lineStyle:{color:'#e1e6ef'}}},...(second?[{type:'value',name:'占比 (%)',splitLine:{show:false},axisLabel:{formatter:'{value}%'}}]:[])],series:series.map(([name,values,color],i)=>({name,type:i?'line':'bar',yAxisIndex:i,smooth:!!i,data:values,barMaxWidth:50,barWidth:'60%',itemStyle:{color,borderRadius:[4,4,0,0]},emphasis:{itemStyle:{color:'#007aff'}},label:{show:!monthly&&!second&&c.getWidth()>900,position:'top',color:'#4b4b50',formatter:o=>o.value.toLocaleString('zh-CN',{maximumFractionDigits:2}),fontSize:11}}))});
 c.on('click',o=>click(labels[o.dataIndex]));
 },'收支趋势，点击柱形查看对应明细')
}
const rank=(title1,groups,action='merchant',n=8)=>card(title1,groups.length?groups.slice(0,n).map((o,i)=>btn(action,`<span class="rank">${pad(i+1)}</span><span class="flex1 ell">${esc(o.k)}</span><small>${o.n} 笔</small><b>${money(o.s)}</b>`,o.k,'line')).join(''):empty());
function donut(s){
 return card('支出分类',s.n?`<div class="donut">${addChart('ring',c=>{
 let narrow=c.getWidth()<480;c.setOption({animationDuration:350,tooltip:{trigger:'item',confine:true,formatter:'{b}<br/>{c} 元 · {d}%'},series:[{type:'pie',radius:narrow?['44%','74%']:['40%','65%'],padAngle:1.2,minShowLabelAngle:8,itemStyle:{borderRadius:3},label:{show:!narrow,formatter:'{b}\n{d}%',fontSize:12,lineHeight:16,color:'#585862'},labelLine:{length:14,length2:12},data:s.groups.map(o=>({name:cats[o.k],value:o.s/100,itemStyle:{color:colors[o.k]}}))}]});c.on('click',o=>openCat(s.groups[o.dataIndex].k))
 },'消费分类占比，点击查看分类')}<div><div class="line top"><strong>${sourceTitle()} (${s.groups.length})</strong><small>金额 / 占比</small></div><div class="legend">${s.groups.map(g=>btn('category',`${dot(g.k)}<span class="flex1">${cats[g.k]}</span><b>${fmt(g.s)}</b><small>${rate(g.s,s.tot)}</small>`,g.k,'legendBtn')).join('')}</div></div></div>`:empty(),btn('page','查看全部 '+ico('ChevronRight',14),'category','blue'))
}
function overview(s,t){
 const yr=period.length===2,stamp=yr?'年度':'月度',has=!!t.rows.length,change=s.tot-t.tot,{labels,monthly}=timeline(s);
 const sub=channel==='money'?s.v:channel==='income'?s.income:channel==='refund'?s.refund:s.v;
 const list=labels.map(p=>sub.filter(r=>scope(r,p))),y=list.map(v=>channel==='count'?v.length:channel==='money'?sum(v)/100:raw(v)/100);
 const chart=bar(s,[[{money:'净消费（元）',income:'非退款入账（元）',refund:'退款到账（元）',count:'笔数'}[channel],y,channel==='income'?'#34c759':channel==='refund'?'#5c60d4':channel==='count'?'#007aff':'#6e7079']],p=>{if(monthly)jump({p,type:channel==='income'?'in':channel==='refund'?'refund':'expense'});else{period=p;lastMonth=p;go('monthly')}});
 const a=s.v.filter(r=>!cat(r)),h=get(period,true).filter(r=>cat(r)===1);
 const cards=stat(stamp+'净消费',money(s.tot),`${s.n} 笔付款　日均 ${s.d.length?fmt(s.daily):'—'} 元`,diff(s.tot,t.tot,'元',has),has?(change>0?'red':'green'):'')
 +stat('非退款入账',money(raw(s.income)),`${s.income.length} 笔入账　含转账和红包`,diff(raw(s.income),raw(t.income),'元',has))
 +stat('退款到账',money(raw(s.refund)),`${s.refund.length} 笔退款　按到账日`,diff(raw(s.refund),raw(t.refund),'元',has))
 +stat('消费笔数',s.n+' 笔',`均价 ${fmt(s.mean)} 元　${s.active} 个消费日`,diff(s.n,t.n,'笔',has));
 return `<div class="stats-grid">${cards}</div>`+card('收支趋势',chart,toggle('channel',[['money',ico('ArrowUp',14)+'支出'],['income',ico('ArrowDown',14)+'入账'],['refund','退款'],['count','笔数']],channel))+donut(s)+card(ico('Sparkles',18)+' 本期变化',brief(s,t),btn('page','展开复盘 '+ico('ChevronRight',14),'agent','blue'))+`<div class="cols">${rank('商户排行',group(s.v,r=>r[2]),'merchant',6)}${card('账单概况',rowInfo('待分类',a.length+' 笔 · '+money(sum(a)))+rowInfo(housing?'其中住房相关':'已剔除住房相关',money(sum(h)))+rowInfo('已归类笔数占比',rate(s.n-a.length,s.n))+`<div class="buttons">${btn('page','核对原始流水','audit')}${btn('page','处理待分类','review','btn primary')}</div>`)}</div>`
}


function rowInfo(k,v){return `<div class="line"><span class="flex1">${k}</span><strong>${v}</strong></div>`}
function oneCat(s,k){return s.v.filter(r=>cat(r)===k)}
function explain(x){
 const {a,b,d,freq,price,k}=x;
 if(!a.length||!b.length)return `${cats[k]}${a.length?'本期':'上期'}有 ${a.length||b.length} 笔，另一期没有记录。`;
 return `${cats[k]}从 ${b.length} 笔变为 ${a.length} 笔，均价从 ${fmt(avg(b))} 元变为 ${fmt(avg(a))} 元。按上期均价估算，笔数变化贡献 ${signed(freq)} 元，均价变化贡献 ${signed(price)} 元。`
}
function brief(s,t){
 if(!t.rows.length)return `<p>${s.n?'消费最多的分类是「'+cats[s.groups[0].k]+'」，合计 '+money(s.groups[0].s)+'。':''}当前范围缺少完整的上一期数据。</p>`;
 const a=compare(s,t),change=s.tot-t.tot,key=change>=0?a[0]:a.at(-1),f=s.v.filter(r=>net(r)<5000),g=t.v.filter(r=>net(r)<5000);
 return `<div class="read"><p>净消费由 ${money(t.tot)} 变为 <b>${money(s.tot)}</b>。${key?`变化同向的分类中，${cats[key.k]}影响最大，${key.d>=0?'增加':'减少'} ${money(Math.abs(key.d))}。`:''}</p>`+(size!=='large'?`<p>单笔不足 50 元的消费从 ${g.length} 笔变为 ${f.length} 笔，合计 ${money(sum(f))}，较上期 ${delta(sum(f)-sum(g))} 元。 ${btn('low','查看明细 ↗','','blue')}</p>`:'')+'</div>'
}
function breakdown(s,t){
 if(!t.rows.length)return '';
 return card('分类变化',`<div class="tablewrap"><table><thead><tr><th>消费分类</th><th>上期</th><th>本期</th><th>增减</th><th>上期 → 本期笔数</th></tr></thead><tbody>${compare(s,t).map(x=>`<tr><td>${btn('category',dot(x.k)+cats[x.k],x.k,'textbtn')}</td><td>${fmt(sum(x.b))}</td><td>${fmt(sum(x.a))}</td><td>${delta(x.d)}</td><td>${x.b.length} → ${x.a.length}</td></tr>`).join('')}</tbody></table></div>`,tiny('单位 · 元'))
}
function category(s,t){
 const rows=oneCat(s,selected),before=oneCat(t,selected),total=sum(rows),tt=timeline(s),vals=tt.labels.map(p=>sum(rows.filter(r=>scope(r,p)))/100),allValues=tt.labels.map(p=>sum(s.v.filter(r=>scope(r,p)))/100);
 const choose=sel('choose',cats.map((c,i)=>[i,c]),selected,'分类','choose');
 let a=compare(s,t).find(z=>z.k===selected);
 return `<div class="rowhead"><div class="buttons">${choose}${tiny('统计当前分类')}</div>${btn('catrows','查看交易 '+ico('ArrowRight',16),'','btn')}</div><div class="stats-grid">${stat('分类总支出',money(total),rows.length+' 笔交易')}${stat('支出占比',rate(total,s.tot),'占当前净消费')}${stat('平均每笔',money(avg(rows)),t.rows.length?'上期 '+money(avg(before)):'缺少可比时段')}${stat('消费频率',(rows.length/(s.d.length||1)).toFixed(2)+' 次','日均付款笔数')}</div>`+
 card('支出趋势',!rows.length?empty(selected===1&&!housing?'打开右上角「含住房」后可查看这类支出':'本期没有这类付款'):bar(s,[['支出金额',vals,'#ff7369'],['支出占比',vals.map((v,i)=>allValues[i]?+(v/allValues[i]*100).toFixed(2):0),'#ff9500']],p=>jump({p,k:selected}),true)+`<p class="tip">${a&&t.rows.length?explain(a):''}</p>`)+rank('分类商户排行',group(rows,r=>r[2]),'catmerchant',10)+breakdown(s,t)
}
function timePage(s){
 const rs=timeView==='in'?s.income:s.v,measure=z=>timeView==='cnt'?z.length:timeView==='in'?raw(z):sum(z),au=v=>timeView==='cnt'?v+' 笔':money(v);
 const ds=new Map(group(rs,day).map(g=>[g.k,measure(g.b)])),top=Math.max(1,...ds.values());
 let cal;
 if(period.length===4){
  const first=weekday(period+'01');
  cal=`<div class="cal">${[...'一二三四五六日'].map(a=>`<small>周${a}</small>`).join('')}${'<i></i>'.repeat(first)}${Array.from({length:daysIn(period)},(_,i)=>{const d=period+pad(i+1),v=ds.get(d)||0,ok=s.d.includes(d);return `<button data-a="date" data-v="${d}" class="calday" ${ok?'':'disabled'} style="--depth:${v?(.1+.88*Math.sqrt(v/top)).toFixed(2):0};color:${v/top>.36?'white':'#27272b'}"><span>${i+1}</span><b>${ok?(v?timeView==='cnt'?v:fmt(v,v>=100000?0:2):'—'):'未覆盖'}</b></button>`}).join('')}</div>`
 }else cal=`<div class="heat">${monthList(period).map(m=>`<div class="heatrow"><span>${title(m)}</span>${Array.from({length:31},(_,i)=>{let d=m+pad(i+1),v=ds.get(d)||0;return days(m).includes(d)?`<button data-a="date" data-v="${d}" style="--depth:${v?.16+.84*Math.sqrt(v/top):0}" aria-label="${title(d)} ${au(v)}" title="${title(d)} · ${au(v)}"></button>`:'<i></i>'}).join('')}</div>`).join('')}</div>`;
 function hchart(type,labels){let vs=labels.map((_,i)=>measure(rs.filter(r=>(type==='hour'?hour(r):weekday(day(r)))===i))/(timeView==='cnt'?1:100));return addChart('short',c=>{c.setOption({grid:{containLabel:true,left:5,right:16,top:38,bottom:14},tooltip:{trigger:'axis',confine:true},xAxis:{type:'category',data:labels},yAxis:{type:'value',name:timeView==='cnt'?'笔':'元'},series:[{type:'bar',itemStyle:{color:type==='hour'?'#6e7079':'#007aff',borderRadius:[4,4,0,0]},data:vs,barMaxWidth:36}]});c.on('click',p=>jump({test:r=>(type==='hour'?hour(r):weekday(day(r)))===p.dataIndex,label:p.name,type:timeView==='in'?'in':'expense'}))},'时段分布')}
 return card('日历热力图',cal+`<div class="smallnote">金额或笔数越高颜色越深。点日期查看流水。　最高 ${au(top===1&&!rs.length?0:top)}</div>`,toggle('time',[['money','日支出'],['in','日入账'],['cnt','消费笔数']],timeView))+card('24 小时分布',hchart('hour',Array.from({length:24},(_,i)=>pad(i)+'时')))+card('星期分布',hchart('week',[...'一二三四五六日'].map(n=>'周'+n)))
}

function coverage(p){return new Set(all.filter(r=>scope(r,p)).map(channelOf))}
function sameCoverage(p,q){
 const a=coverage(p),b=coverage(q);return a.size===b.size&&[...a].every(k=>b.has(k))
}
function compareTo(s){
 const pri=last(s.p),test=statistics(pri);
 return sameCoverage(s.p,pri)?test:{...statistics('_'),p:pri}
}
function localStory(s,t){
 const z=s.v,breaks=s.d.filter(d=>weekday(d)>=5).length,biz=s.d.length-breaks;
 const onBreak=z.filter(r=>weekday(day(r))>=5),costBreak=sum(onBreak),costBiz=s.tot-costBreak;
 const low=group(z.filter(r=>safe(r)&&net(r)<3000),r=>r[2]).filter(o=>o.n>=6);
 const lines=low.slice(0,5).map(o=>btn('tinyrows',`<span class="flex1">${esc(o.k)}</span><small>${o.n} 次</small><b>${money(o.s)}</b>`,o.k,'line')).join('');
 const ms=s.p.length===4?[last(s.p),last(last(s.p)),last(last(last(s.p)))]:[];
 const baseline=ms.length&&ms.every(p=>sameCoverage(s.p,p)&&get(p).length)?ms.map(p=>get(p)):null;
 const unusual=baseline?s.groups.map(g=>{
  const amts=baseline.map(a=>sum(a.filter(r=>cat(r)===g.k)));
  const base=Math.round(amts.reduce((a,b)=>a+b,0)/3);
  return {...g,base,d:g.s-base};
 }).filter(g=>g.d>0).sort((a,b)=>b.d-a.d).slice(0,3):[];
 const stress=baseline?card('哪些开销超出平时',`<p class="sm">对照前三个自然月的月均金额，按多花的金额排序。点选可核对本期明细。</p>`+(unusual.map(g=>btn('focusCat',`${dot(g.k)}<span class="flex1">${cats[g.k]}<small>　月均 ${fmt(g.base)} → 本期 ${fmt(g.s)}</small></span><b class="red">+${money(g.d)}</b>`,g.k,'line')).join('')||empty('各类消费均未高于前三个月的平均值'))):'';
 const wc=breaks&&biz?`<p class="read">周末日均 <b>${money(costBreak/breaks)}</b>，周一至周五日均 <b>${money(costBiz/biz)}</b>。周末每天${costBreak/breaks>=costBiz/biz?'多':'少'}花 ${money(Math.abs(costBreak/breaks-costBiz/biz))}。</p>`+rowInfo('周六、周日 · '+breaks+' 天',money(costBreak))+rowInfo('周一至周五 · '+biz+' 天',money(costBiz))+'<p class="tip">按日历计算，包含零消费日，未按节假日调休。</p>':empty();
 return stress+`<div class="cols">${card('小额累积',`<p class="sm">同一商户单笔不足 30 元，至少 6 次。点选查看明细。</p>`+(lines||empty('当前没有达到条件的商户')))}${card('周末花得更多吗？',wc)}</div>`
}

function insights(s,t){
 const z=s.v,night=z.filter(r=>hour(r)>=22||hour(r)<5),end=z.filter(r=>weekday(day(r))>=5),lo=z.filter(r=>net(r)<5000),hi=z.filter(r=>net(r)>=db.limit),daysOff=s.d.filter(d=>weekday(d)>=5).length;
 const subs=group(z.filter(r=>r[1]===0&&net(r)>=500&&cat(r)!==1),r=>r[2]+'|'+net(r)).filter(o=>uniq(o.b.map(ym)).length>=3&&o.n<=uniq(o.b.map(ym)).length*1.4);
 return `<div class="stats-grid">${stat('小额高频',money(sum(lo)),`不足 50 元 · ${lo.length} 笔`)}${stat('深夜消费',money(sum(night)),`22:00 至次日 05:00 · ${night.length} 笔`)}${stat('周末消费',money(sum(end)),`${daysOff} 天 · 日均 ${money(sum(end)/(daysOff||1))}`)}${stat('大额消费',money(sum(hi)),`${hi.length} 笔 · 占 ${rate(sum(hi),s.tot)}`)}</div>`+
 localStory(s,t)+card('消费变化',brief(s,t),btn('page','查看智能分析 ↗','agent','blue'))+
 `<div class="cols">${rank('最常付款的商户',group(z.filter(r=>r[1]===0),r=>r[2]).sort((a,b)=>b.n-a.n))}${rank('深夜消费排行',group(night,r=>r[2]),'night')}</div>`+
 card('疑似周期扣费',`<p class="sm">同一商户、同金额，在至少 3 个不同月份出现，且接近每月一笔。仅为线索，不能据此确定订阅。</p>`+(subs.length?subs.slice(0,12).map(o=>btn('merchant',`<span class="flex1">${esc(o.b[0][2])}</span><small>${uniq(o.b.map(ym)).length} 个月</small><b>${o.n} × ${money(net(o.b[0]))}</b>`,o.b[0][2],'line')).join(''):empty(period.length===4?'切换到年度或全部年份查看周期支出':'没有满足条件的记录')))+breakdown(s,t)
}
function changing(s,t){
 const lines=compare(s,t),d=s.tot-t.tot;
 if(!s.n&&!t.n)return card('本期消费拆解',empty('当前条件没有可分析的消费'));
 if(!t.rows.length){
  return card('本期消费拆解',brief(s,t)+(s.n?`<div class="buttons">${s.groups.slice(0,3).map(g=>btn('category',cats[g.k]+' · '+money(g.s),g.k)).join('')}</div>`:''),tiny(title(s.p)+' · 根据当前分类计算'))
 }
 const main=d<0?lines.at(-1):lines[0],pos=lines.filter(l=>l.d>0),x=pos[0]||main;
 const remaining=d-main.d,prior=t.tot-sum(main.b);
 const split=group(x.a,r=>r[2])[0],piece=split&&x.k!==0&&x.a.length>1?`本期该分类中，${esc(split.k)}为 ${split.n} 笔，合计 ${money(split.s)}。`:'';
 const earlierMonths=monthKeys().filter(m=>m<s.p&&sameCoverage(m,s.p)).slice(0,3),recent=s.p.length===4&&earlierMonths.length===3?earlierMonths.map(m=>get(m).filter(r=>cat(r)===x.k)):null;
 
 const sorted=x.a.slice().sort((a,b)=>net(b)-net(a)),pair=sorted.slice(0,2),big=sum(pair),diffWithout=x.d-big;
 const impact=x.d>0&&pair.length===2&&sorted.length>2&&big>=x.d*.45?
 `<p><b>先核对两笔最大的${cats[x.k]}付款。</b> ${pair.map(r=>fmt(net(r))+' 元').join(' 和 ')}，合计 ${money(big)}。若只扣掉本期这两笔，再与${timeTitle(s.p)}该类全部消费相比，差额为 ${signed(diffWithout)} 元。${btn('bigpair','查看这两笔 ↗',x.k,'blue')}</p>`:'';

 const base=recent?recent.reduce((v,b)=>v+sum(b),0)/3:0;
 return card('本期消费拆解',`<div class="read"><p><b>净消费较${timeTitle(s.p)}${d?'变动 '+signed(d)+' 元':'持平'}${d&&main.d?`，影响最大的是${cats[main.k]}`:''}。</b> ${cats[main.k]}从 ${money(sum(main.b))} 变为 ${money(sum(main.a))}。若剔除该分类，其余支出合计变动 ${signed(remaining)} 元${prior?'（'+(remaining<0?'下降 ':remaining>0?'增加 ':'持平 ')+rate(Math.abs(remaining),prior)+'）':''}。</p><p><b>${pos.length?'增加最多的分类':'变化较大的分类'} · ${cats[x.k]}</b>　${explain(x)}${piece}</p>${impact}${base?`<p>${cats[x.k]}在前 3 个有账单的月份平均为 ${money(base)}，本月比这个平均值${sum(x.a)>=base?'高':'低'} ${money(Math.abs(sum(x.a)-base))}。</p>`:''}<div class="buttons">${btn('category','查看'+cats[x.k]+'的趋势',x.k,'btn primary')}${btn('focusCat','查看这组消费',x.k)}${main.k!==x.k?btn('category','查看'+cats[main.k],main.k):''}</div></div>`,tiny(title(s.p)+' · 按当前筛选计算'))
}


let checkId=0,checkWait=false,statusWait=false,checkMemo=null,codexState='',nonceId=0,aiMemo=null,onlineLive=false,focusSkip=new Set();
const sub50=rows=>rows.filter(r=>net(r)<5000);
const moreLess=n=>n===0?'持平':(n>0?'增加 ':'减少 ')+money(Math.abs(n));
function pattern(s,t){
 const now=sub50(s.v),old=sub50(t.v),smallDiff=sum(now)-sum(old),d=s.tot-t.tot,has=t.rows.length>0;
 const values=compare(s,t),rise=values.filter(o=>o.d>0),major=values.slice().sort((x,y)=>Math.abs(y.d)-Math.abs(x.d))[0];
 const smallChanges=values.map(x=>({k:x.k,d:sum(sub50(x.a))-sum(sub50(x.b))})).sort((x,y)=>y.d-x.d);
 const up=smallChanges.filter(v=>v.d>0).slice(0,2);

 return {now,old,smallDiff,d,has,values,rise,major,up}
}
function analysisHero(s,t){
 const {now,smallDiff,d,has,major}=pattern(s,t);
 const deltaLabel=has?(t.tot?rate(Math.abs(d),t.tot):money(Math.abs(d))):'';
 const opposite=has&&d*smallDiff<0;
 const heading=!s.n?'当前范围没有消费':!has?(s.groups.length?cats[s.groups[0].k]+'支出最高':'本期净消费'):d===0?'净消费与上期持平':`总额${d<0?'下降':'上升'} ${deltaLabel}`+(opposite?`，小额消费${smallDiff>0?'却在增加':'反而减少'}`:'');
 const insight=has&&major&&major.d?`${cats[major.k]}变化最大，比${timeTitle(s.p)}${moreLess(major.d)}。`+(d!==major.d?`两期都不计${cats[major.k]}，其他消费合计${moreLess(d-major.d)}。`:''):s.n?`最大一类合计 ${money(s.groups[0].s)}，占净消费的 ${rate(s.groups[0].s,s.tot)}。`:'试试切换月份或重置金额筛选。';
 let history=[s.p];
 if(s.p)for(let i=0;i<3;i++)history.unshift(last(history[0]));
 const trend=history.map(p=>({p,value:coverage(p).size&&sameCoverage(s.p,p)?sum(get(p)):null}));
 const max=Math.max(...trend.map(m=>m.value||0),1);
 const graph=history.length===1?'':`<section class="ylPlot"><div class="ylPlotLabel">净消费趋势 <small>单位 / 元</small></div><div class="ylGraph">${trend.map(({p,value})=>`<button type="button" class="ylColumn ${s.p===p?'active':''}" data-a="period" data-v="${esc(p)}" ${value===null?'disabled':''}><strong>${value===null?'—':fmt(value,0)}</strong><i style="height:${value===null?0:Math.max(2,Math.round(79*value/max))}px"></i><small>${p.length===4?Number(p.slice(2))+'月':'20'+p+'年'}</small></button>`).join('')}</div>${trend.some(m=>m.value===null)?'<small>— 表示缺少记录或两期渠道不同</small>':''}</section>`;
 return `<div class="card ylHero"><div><div class="ylCap">${ico('Sparkles',15)} ${title(s.p)} · 本机分析</div><h2>${heading}</h2><p>${insight}</p><div class="ylNumbers"><div><small>净消费</small><b>¥${fmt(s.tot)}</b></div><div><small>消费笔数</small><b>${s.n}</b></div><div><small>不足 50 元</small><b>¥${fmt(sum(now))}</b></div></div></div>${graph}</div>`;
}
function signals(s,t){
 const {now,old,has,smallDiff,rise,up,values}=pattern(s,t);
 if(!s.n)return '';
 const cards=[];
 function signal(label,k,num,body,action){
  cards.push(`<article><div class="ylK">${dot(k)}${label}</div><h3>${num}</h3><p>${body}</p>${action}</article>`)
 }
 if(has&&rise.length){
  const x=rise[0],pair=x.a.slice().sort((a,b)=>net(b)-net(a)).slice(0,2);
  const chk=pair.length===2&&x.a.length>2;
  signal(cats[x.k]+' · 增加最多',x.k,'+'+money(x.d),chk?`最大两笔合计 ${money(sum(pair))}。如果本期暂不计入这两笔，与上期全额相比，差额为 ${signed(x.d-sum(pair))} 元。`:`上期 ${x.b.length} 笔，本期 ${x.a.length} 笔，合计 ${money(sum(x.a))}。`,chk?btn('bigpair','核对最大的两笔 ↗',x.k,'blue'):btn('focusCat','核对该类明细 ↗',x.k,'blue'))
 }
 if(now.length){
  const extra=has&&up.length&&smallDiff>0?`其中${up.map(q=>cats[q.k]).join('和')}合计多花了 ${money(up.reduce((v,q)=>v+q.d,0))}。`:'';
  signal('单笔不足 50 元',2,has?signed(smallDiff)+' 元':money(sum(now)),(has?`从 ${old.length} 笔变成 ${now.length} 笔，本期合计 ${money(sum(now))}。`:`共 ${now.length} 笔，覆盖 ${uniq(now.map(day)).length} 天。`)+extra,btn('low','查看小额交易 ↗','','blue'))
 }
 const target=values.filter(x=>x.a.length>2).sort((a,b)=>b.a.length-a.a.length)[0]?.k;
 if(target!=null){
  const x=values.find(v=>v.k===target),a=x.a,b=x.b;
  signal(cats[target]+' · 消费频率',target,a.length+' 笔 / '+uniq(a.map(day)).length+' 天',`本期合计 ${money(sum(a))}。`
+(has&&b.length?`单笔均价由 ${fmt(avg(b))} 变为 ${fmt(avg(a))} 元。`:`平均每笔 ${money(avg(a))}。`),btn('focusCat','查看'+cats[target]+'明细 ↗',target,'blue'))
 }
 return cards.length?`<section class="ylSignals" style="--n:${cards.length}">${cards.join('')}</section>`:''
}
function scenarios(s,t){
 if(!t.rows.length||!s.n)return '';
 const d=s.tot-t.tot,keys=compare(s,t).sort((a,b)=>Math.abs(b.d)-Math.abs(a.d)).map(x=>x.k);
 if(!keys.length)return '';
 const ex=keys.filter(k=>focusSkip.has(k));
 const a=s.v.filter(r=>!ex.includes(cat(r))),b=t.v.filter(r=>!ex.includes(cat(r))),v=sum(a),w=sum(b);
 const unique=[...new Set([...keys.slice(0,5),...keys.filter(k=>[6,8,11].includes(k)),...ex])];
 const scale=Math.max(1,s.tot,t.tot);
 const bar=(p,z,n)=>`<div class="ylBar"><span>${title(p)}</span><div><em style="width:${100*z/scale}%"></em></div><b>${money(z)}</b><small>${n} 笔</small></div>`;
 return card('去掉大额或偶发消费，再比一次',`<div class="ylTools">${unique.map(k=>btn('ylSkip',(ex.includes(k)?'已去掉 ':'去掉 ')+cats[k],k,ex.includes(k)?'ylChoice picked':'ylChoice')).join('')}${btn('ylReset','还原','','blue','',!ex.length)}</div><div class="ylBars">${bar(t.p,w,b.length)}${bar(s.p,v,a.length)}</div><p class="read">${ex.length?'两期同时剔除'+ex.map(k=>cats[k]).join('、')+'后':'按当前筛选'}，净消费较${timeTitle(s.p)}<b>${moreLess(v-w)}</b>。${ex.length&&d*(v-w)<0?'对比方向发生了变化。':''}</p>`,tiny('仅模拟 · 不改账'))
}
function autoReport(s,t){
 const top=analysisHero(s,t);
 const u=s.unknown.length?`<div class="ylPending">${btn('page',`还有 ${s.unknown.length} 笔待分类，合计 ${money(sum(s.unknown))}。已计入总额，点此核对 ↗`,'review','blue')}</div>`:'';
 return top+reports(s)+signals(s,t)+scenarios(s,t)+u+changing(s,t)
}

function keyVerify(){return [rev,period].join('/')}
function verifyLedger(force=false){
 if(!isNative||!rev||page!=='agent'||checkWait||!stored||dirty||sending||period.length!==4||size!=='all'||housing||source!=='all')return;
 if(!force&&checkMemo?.key===keyVerify())return;
 const s=statistics(period);
 checkWait=true;checkMemo={key:keyVerify(),ticket:++checkId};
 bridge.postMessage({action:'verifyLedger',ticket:checkId,params:{month:'20'+period.slice(0,2)+'-'+period.slice(2),revision:rev,count:s.n,net:s.tot}})
}
function reports(s){
 if(!isNative)return '';
 const ok=checkMemo?.key===keyVerify()&&checkMemo.result;
 const full=!housing&&size==='all'&&source==='all'&&period.length===4;
 const info=!full?'选择全部渠道、全部金额的单月并关闭住房，即可核对本地账本。':dirty||sending||!stored?'保存完成后再核验':ok?.ok?`本机已核对 · 版本 ${ok.revision} · ${ok.count} 笔 · ${money(ok.net)}`:ok?.error||'正在对比本机数据库…';
 const live=aggregate(),show=aiMemo?.key===live&&aiMemo.value;

 const detail=show?`<div class="ylReply"><b>${aiMemo.ok?'Codex 解读 · 请核对数字':'未生成在线解读'}</b><p>${esc(show)}</p></div>`:'';
 return `<section class="card ylActions"><div class="ylFlex"><div><b>${ico('Bot',17)} Codex 解读</b><p>可选用已登录的 Codex CLI。确认后发送分类汇总给 OpenAI，消耗 Codex 用量。</p></div><div class="buttons">${btn('ylStatus',statusWait?'检测中…':'检测连接','','btn','',statusWait||onlineLive)}${btn('ylLaunch',onlineLive?'正在解读…':'预览并解读','','btn primary','',onlineLive||statusWait||!s.n)}</div></div>${codexState?`<p class="ylNote">${esc(codexState)}</p>`:''}${detail}<div class="ylFoot"><span>${esc(info)}</span>${full?btn('ylVerify','重新核验','','blue','',checkWait||dirty||sending||!stored):''}${btn('copy','复制汇总','','blue')}</div></section>`
}
function runCodex(status){
 if(statusWait||onlineLive||!isNative)return;
 const ticket=++nonceId;
 if(status){statusWait=true;codexState='正在检测 Codex 登录与可用性，不发送账单。'}
 else {onlineLive=true;aiMemo={key:aggregate(),ticket}}
 render();bridge.postMessage(status?{action:'codexStatus',ticket}:{action:'codexReview',ticket,summary:aiMemo.key})
}
window.yulinLocalDone=(op,ticket,res)=>{
 if(op==='verifyLedger'){
  if(checkMemo?.ticket!==ticket)return;
  checkWait=false;checkMemo.result=res;
  if(page==='agent'){
    const el=document.querySelector?.('.ylFoot span');
    if(!el||checkMemo.key!==keyVerify()||source!=='all'||size!=='all'||housing||dirty||sending)render();
    else {el.textContent=res.ok?`本机已核对 · 版本 ${res.revision} · ${res.count} 笔 · ${money(res.net)}`:res.error||'本机核验失败';const b=document.querySelector?.('[data-a="ylVerify"]');if(b)b.disabled=false}
  }
  return
 }
 if(ticket!==nonceId)return;
 if(op==='codexStatus'){statusWait=false;codexState=res.ok?res.text:res.error}
 if(op==='codexReview'){
  onlineLive=false;
  if(res.cancelled){aiMemo=null;msg('已取消，未发送汇总')}
  else if(aiMemo){aiMemo.ok=res.ok;aiMemo.value=res.ok?res.text:res.error;if(page!=='agent'||aiMemo.key!==aggregate())msg('解读已返回，请回到原时段和渠道查看')}
 }
 if(page==='agent')render()
};


function agentPage(s,t){
 const top=compare(s,t),growth=top.filter(x=>x.d>0).slice(0,3);
 const qs=['最近哪里花多了？','餐饮花了多少？','不算购物还差多少？','50 元以下都花在哪？','住房影响有多大？'];
 function answer(str){
 let k=cats.findIndex(n=>str.includes(n)||str.includes(n.slice(0,2))),kind=str.includes('外卖')?2:k;
 if(!str||str===qs[0]||str.includes('最多'))return brief(s,t)+(t.rows.length?`<p>增加最多的几项为 ${growth.map(o=>cats[o.k]+' '+signed(o.d)+' 元').join('、')||'无'}。</p>`:'');
 if(str===qs[2]||/去掉购物|不算购物|除去购物/.test(str)){let u=s.v.filter(r=>cat(r)!==8),w=t.v.filter(r=>cat(r)!==8);return `去掉购物后，本期为 ${money(sum(u))}，${t.rows.length?'上期为 '+money(sum(w))+'，差额为 '+signed(sum(u)-sum(w))+' 元。':'暂无上期数据。'}`}
 if(str.includes('住房')||str.includes('房租'))return `当前时段住房类付款 ${money(sum(get(s.p,true).filter(r=>cat(r)===1)))}，剔除后剩余 ${money(sum(get(s.p,false)))}。账单只显示付款，未分摊到各月，也不推断个人承担比例。`;
 if(str.includes('50')||str.includes('小额')){const a=s.v.filter(r=>net(r)<5000),b=t.v.filter(r=>net(r)<5000);return `本期 ${a.length} 笔共 ${money(sum(a))}。${t.rows.length?'比上期 '+delta(sum(a)-sum(b))+' 元。':''}金额最高的分类为 ${group(a,cat).slice(0,4).map(o=>cats[o.k]+' '+money(o.s)).join('、')||'无'}。`+btn('low','看这组交易 ↗','','blue')}
 if(kind>=0){const item=top.find(o=>o.k===kind);return !item?'当前筛选条件下没有此类记录。':`本期${cats[kind]} ${money(sum(item.a))}。${t.rows.length?explain(item):''}`+btn('category','查看分类 ↗',kind,'blue')}
 const found=s.v.filter(r=>r[2].toLowerCase().includes(str.trim().toLowerCase()));return found.length?`${esc(str)}相关交易 ${found.length} 笔，合计 ${money(sum(found))}。`:'未匹配到商户或分类。请试试「美团」「餐饮」或上方示例。'
 }
 return autoReport(s,t)+
 card('按当前筛选查账',`<div class="buttons">${qs.map(a=>btn('ask',a,a,'btn '+(a===ask?'primary':''))).join('')}</div><form id="question" class="search"><input type="text" id="ask" value="${esc(ask)}" placeholder="输入商户名或分类，如美团、打车" maxlength="80"><button class="btn primary">查询</button></form><div class="read answer">${answer(ask)}</div><p class="sm">本页默认在本机计算。复制的汇总仅含筛选范围、分类、笔数和金额，分享前请确认。</p>`,btn('copy',ico('ClipboardList')+'复制给 ChatGPT'))+
breakdown(s,t)
}
function transaction(s){
 let a=kind==='expense'?s.v:s.rows.filter(r=>sized(r[3])&&(kind==='all'||(kind==='in'&&r[1]===6)||(kind==='refund'&&r[1]===5)||(kind==='out'&&r[1]<=4)||(kind==='returns'&&r[1]<2&&r[4])||(kind==='other'&&r[1]>=2&&r[1]<=4)||(kind==='neutral'&&r[1]===7)));
 a=a.filter(r=>(!restrict||restrict(r))&&(!merchant||r[2]===merchant)&&(filterCat<0||(expense(r)&&cat(r)===filterCat))&&(!q||r[2].toLowerCase().includes(q.toLowerCase())||nice(r).includes(q)));
 skip=Math.min(skip,Math.max(0,Math.ceil(a.length/20)-1)*20);if(orderby==='amount')a.sort((x,y)=>kind==='expense'?net(y)-net(x):y[3]-x[3]);if(orderby==='old')a.reverse();
 const table=`<div class="tablewrap"><table><thead><tr><th>交易日期</th><th>交易对象 / 渠道</th><th>类型</th><th>原额（元）</th><th>净消费（元）</th><th>分类</th></tr></thead><tbody>${a.slice(skip,skip+20).map(r=>`<tr><td>${nice(r)}</td><td class="name">${esc(r[2])}<small class="pay-source">${sourceName(r)}</small></td><td>${kinds[r[1]]}${r[4]?tiny('<br>已退 '+fmt(r[4])):''}</td><td>${fmt(r[3])}</td><td>${r[1]<2?fmt(net(r)):'—'}</td><td>${expense(r)?`<select data-code="${r[6]}" aria-label="调整消费分类">${opts(cats.map((c,i)=>[i,c]),cat(r))}</select>`:'—'}</td></tr>`).join('')}</tbody></table></div>`;
 return card('交易记录',`<div class="buttons">${sel('kind',[['expense','有效消费'],['all','全部流水'],['out','原始支出'],['returns','退款原单'],['refund','退款到账'],['in','非退款入账'],['other','转账红包等支出'],['neutral','中性交易']],kind,'流水范围')}${sel('filterCat',[[-1,'全部分类'],...cats.map((n,i)=>[i,n])],filterCat,'分类筛选')}${sel('sort',[['latest','最新优先'],['old','最早优先'],['amount','金额最高']],orderby,'排序')}${btn('reset','清空筛选','','blue')}</div>
 <form id="search" class="search"><input id="term" value="${esc(q)}" placeholder="搜索商户或日期"><button type="submit" class="btn primary">${ico('Search')}查询</button></form>
 <div class="rowhead">${focusName?btn('clear',esc(focusName)+' ×','','btn'):'<span class="sm">'+(kind==='expense'?'按付款日计，已扣减退款。可直接修改分类。':'原始流水保留住房，按原额筛选。合计仅为各笔面额相加。')+'</span>'}<b>${a.length} 笔　${kind==='expense'?'净消费 '+money(sum(a)):'原额 '+money(raw(a))}</b></div>
 ${a.length?table+pager(a.length):empty()}`,'<div class="buttons">'+btn('undo',ico('Undo2',15)+'撤销','','btn','',!undo.length)+btn('csv','导出筛选结果','','btn')+'</div>').replace('class="tablewrap"','class="tablewrap" data-table="1"')+capture(a)
}
let exportRows=[];
function capture(a){exportRows=a;return ''}
function pager(n){return `<div class="pager">${btn('skip','上一页',Math.max(0,skip-20),'btn','',skip===0)}<span>${Math.floor(skip/20)+1} / ${Math.ceil(n/20)}</span>${btn('skip','下一页',skip+20,'btn','',skip+20>=n)}</div>`}
// Generic platform and masked labels must never create a merchant rule.
function safe(r){
 return r[1]===0 && !/^(?:美团|微信小店|大众点评|淘宝|京东|拼多多|扫码付款|商户 .{4}|其他|零售商户|商户付款)$|平台商户$/.test(r[2])
}
let batches=[];
function review(s){
 batches=group(s.unknown,r=>safe(r)?r[2]:r[6]);if(skip>=batches.length)skip=Math.max(0,skip-20);
 return reviewTools(s)+card('待分类',`<div class="read">本期有 <b>${s.unknown.length} 笔</b> 待分类，共 ${money(sum(s.unknown))}，已计入净消费。勾选「记住」后，历史和将来的同名待分类商户也会使用这条规则。可在设置中移除。</div>`+(batches.length?batches.slice(skip,skip+20).map(({b,n,s},i)=>`<div class="line batch"><span class="flex1">${esc(b[0][2])}${tiny('<br>'+nice(b[0])+(n>1?' 等 '+n+' 笔':''))}</span><strong>${money(s)}</strong>${safe(b[0])?`<label class="sm"><input type="checkbox" id="keep${i+skip}"> 记住</label>`:''}${sel('c'+(i+skip),cats.map((x,y)=>[y,y?x:'选择分类']),0,'给商户归类')}${btn('assign','应用',i+skip)}</div>`).join('')+pager(batches.length):empty('本期没有待分类的消费')),btn('undo',ico('Undo2')+'撤销上次修改','','btn','',undo.length===0))
}
function audit(s){
 let a=s.rows,exp=a.filter(r=>r[1]<5),cm=exp.filter(r=>r[1]<2),ex=exp.filter(r=>r[1]>1),full=cm.filter(r=>r[4]>0&&net(r)===0),part=cm.filter(r=>r[4]>0&&net(r)>0),inc=a.filter(r=>r[1]===6),rf=a.filter(r=>r[1]===5),ne=a.filter(r=>r[1]===7);
 return card('从支出到净消费',`<p class="sm">此处始终核对选中时段的全部流水。原单按付款日冲减，到账退款单独核对。</p>`+
 [['支出原额（不含已关闭）',exp,'out'],['减　转账、红包和其他支出',ex,'other'],['减　商户与扫码全额退款',full,'full'],['减　商户与扫码部分退款',part,'partial']].map(([n,r,type],i)=>btn('auditrows',`<span class="flex1">${n}</span><small>${r.length} 笔</small><b>${money(i===3?sum(r,o=>o[4]):raw(r))}</b>${ico('ChevronRight')}`,type,'line')).join('')+
 rowInfo('净消费（含住房）',money(sum(cm)))+rowInfo('其中住房',money(sum(cm.filter(r=>cat(r)===1))))+rowInfo('净消费（不含住房）',money(sum(cm.filter(r=>cat(r)!==1)))))+
 card('入账与中性交易',rowInfo('非退款入账 · '+inc.length+' 笔',money(raw(inc)))+rowInfo('退款到账 · '+rf.length+' 笔',money(raw(rf)))+rowInfo('入账与退款合计',money(raw(inc)+raw(rf)))+rowInfo('中性交易 · '+ne.length+' 笔',money(raw(ne)))+`<p class="tip">原单按支付日期扣减，退款按到账日期展示，避免重复冲减。已关闭的支付宝订单归入中性交易。</p>`)+
 card('数据来源',`<div class="read">本期 ${a.length} 笔流水。${['wechat','alipay'].map(k=>[k,a.filter(r=>channelOf(r)===k)]).filter(([,r])=>r.length).map(([k,r])=>`<p>${sourceName(r[0])} · ${r.length} 笔 · ${nice(r.at(-1))} 至 ${nice(r[0])}</p>`).join('')}<p>日期取自首末交易，不代表已覆盖整个时段。</p></div>`,btn('dup','测试重复导入'))
}
function home(){
 const active=get('',false,'all'),u=active.filter(r=>!cat(r));
 return `<div class="stats-grid">${stat('已导入流水',all.length.toLocaleString()+' 笔','已去重的原始流水')}${stat('账本跨度',monthKeys().length+' 个月',nice(all.at(-1)).slice(0,10)+' 至 '+nice(all[0]).slice(0,10))}${stat('非住房消费',active.length+' 笔','按付款日扣减原单退款')}${stat('归类进度',rate(active.length-u.length,active.length),u.length+' 笔待确认')}</div>`+
 card('导入账单',`<label class="drop" id="drop">${ico('CloudUpload',38)}<strong>${busy?'正在本机核对账单…':'将账单拖到这里，或点击选择文件'}</strong><small>微信 XLSX / CSV　·　支付宝 CSV　·　Yulin 备份 JSON</small><input type="file" id="files" accept=".xlsx,.csv,.json" multiple ${busy?'disabled':''}></label><p class="tip">从微信或支付宝下载个人对账单，解压后拖进来即可。支持多份账单一起导入，单独导入 JSON 可合并之前的分类。按渠道和交易单号去重，新增退款关联到原单。</p>`+(report?`<div class="answer">${esc(report)}</div>`:'')+`<div class="buttons">${btn('page','智能分析','agent','btn primary')}${btn('latest','查看最近一个月','','btn primary')}${btn('allreview','处理全部待分类')}${btn('undo','撤销上次修改','','btn','',!undo.length)}</div>`,btn('dup','测试重复导入','','blue'))+
 card('按年度查看',years().map(y=>btn('year',`<span class="flex1">${title(y)}</span><small>${all.filter(r=>scope(r,y)).length} 笔流水</small><b>${money(sum(get(y,false,'all')))}</b>${ico('ChevronRight',15)}`,y,'line')).join(''),tiny('净消费 · 不含住房'))+
 card('我的账本',`<p class="read">仅统计自行导入的账单。自动分类参考平台分类和通用关键词，明细中可以手动更正。请定期导出完整备份。</p>`,btn('page','管理备份','settings','blue'))
}
function settings(){
 return syncPanel()+backupControls()+card('大额交易门槛',`<form class="search" id="threshold"><input type="number" id="limit" value="${db.limit/100}" required min="1" max="10000000" step=".01" aria-label="单笔金额门槛"><span>元</span><button class="btn primary">保存</button></form><p class="tip">单笔达到门槛即算大额。有效消费按退款后的金额筛选，入账和原始流水按原额筛选。复盘中「不足 50 元」的观察标准固定不变。</p>`)+
 card('已记住的商户',db.rules.length?db.rules.map(([m,k],i)=>`<div class="line"><span class="flex1">${esc(m)}</span>${cats[k]}${btn('forget','移除',i)}</div>`).join(''):empty('在待分类页勾选「记住」后，规则会出现在这里'))+
 card('关于 Yulin 账单',`<p class="read">分类修正优先于商户规则。更换设备前请导出备份。</p><details><summary>开源项目与许可</summary><pre>${esc($('license').textContent)}</pre></details>`)
}
function download(name,s,type){
 if(isNative){bridge.postMessage({action:'download',name,text:s});return}
 const link=document.createElement('a'),url=URL.createObjectURL(new Blob([s],{type}));
 link.href=url;link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)
}
function csv(){
 const cell=x=>'"'+String(x).replace(/^\s*[=+\-@\t\r]/,s=>"'"+s).replace(/"/g,'""')+'"';
 const lines=exportRows.map(r=>[nice(r),sourceName(r),r[2],kinds[r[1]],(r[3]/100).toFixed(2),(r[4]/100).toFixed(2),r[1]<2?(net(r)/100).toFixed(2):'',expense(r)?cats[cat(r)]:''].map(cell).join(','));
 download('Yulin账单-交易-'+title(period)+'.csv','\ufeff交易日期,渠道,交易对象,类型,原额,原单已退,净消费,分类\r\n'+lines.join('\r\n'),'text/csv;charset=utf-8')
}
function importRows(rows,trial=false){
 const result=merge(all,rows);
 if(result.conflict)throw Error('有 '+result.conflict+' 笔交易单号相同但日期、类型或原额不符，本批未导入。');
 if(!trial&&(result.added||result.updated)){
  const before=new Map(all.map(r=>[r[6],r]));result.updated=result.rows.filter(r=>before.has(r[6])&&(before.get(r[6])[4]<r[4]||before.get(r[6])[1]!==r[1]||r[2]==='交易关闭'&&before.get(r[6])[2]!==r[2])).length;
  const additions=result.rows;
  if(!additions.every(valid))throw Error('有无法识别的交易，账本未改变。');
  backup();db.adds=additions;
  update();selectNewest();save()
 }
 report=(trial?'使用全部已解析流水模拟重复合并。':'导入完成。')+'新增 '+result.added+' 笔，更新退款 '+result.updated+' 笔，跳过重复 '+result.skipped+' 笔。'
}
async function readBills(files){
 if(!files.length||busy||readError)return;
 if(files.length===1&&/\.json$/i.test(files[0].name))return previewBackup(files[0]);
 busy=true;report='';go('home');
 try{let batch=[];for(let f of files){const {rows}=await parseWxFile(f);batch.push(...parseRows(rows,normalize))}importRows(batch)}
 catch(e){report='导入未完成。'+e.message}
 finally{busy=false;go('home');msg(report)}
}
function selectNewest(){
 source='all'; period=lastMonth=all.length?ym(all[0]):'';
 ask='';focusSkip.clear();size='all';housing=false;reset();
 if(!all.length)page='home';
}
function clearScope(){restrict=null;merchant='';focusName='';skip=0}
function reset(){clearScope();filterCat=-1;q='';kind='expense';orderby='latest'}
function go(p){
 if(!all.length&&p!=='settings')p='home';
 if(p==='home')source='all';page=p;drawer=false;reset();pendingRestore=null;
 if(p==='monthly'&&period.length!==4)period=lastMonth.startsWith(period)?lastMonth:monthList(period).at(-1)||monthKeys()[0];
 if(p==='yearly')period=(period||lastMonth).slice(0,2);
 if(period.length===4)lastMonth=period;
 if(p==='category'&&!housing&&selected===1)selected=2;
 render(true)
}
function openCat(k){selected=+k;if(selected===1)housing=true;go('category')}
function jump({p=period,k=-1,type='expense',test=null,label='',m=''}={}){
 page='transactions';reset();period=p.slice(0,4);if(period.length===4)lastMonth=period;
 filterCat=k;kind=type;merchant=m;restrict=p.length===6?r=>day(r)===p:test;focusName=p.length===6?title(p):label||m;
 render(true)
}
function setDate(p){period=p;if(p.length===4)lastMonth=p;clearScope();render(true)}
function welcome() {
 const footer=`<div id="toast" role="status" ${toast?'':'hidden'}>${esc(toast)}</div>`;
 if(readError)return '<main class="welcome"><div class="first"><h1>无法读取本地存储</h1><p>请重新打开应用，检查本机账本或浏览器的本地存储权限。为防止覆盖，已暂停写入。</p></div></main>';
 return `<main class="welcome">
  <header><span><img src="icon.svg" width="38" height="38" alt="">Yulin 账单</span><button id="sync-label" data-a="page" data-v="settings">${ico('ShieldCheck',16)}${esc(reportLabel())}${ico('ChevronRight',14)}</button></header>
  <div class="first">
  <div class="intro"><span>新账本　 /　 0 笔流水</span>
  <h1>从第一份账单开始</h1>
  <p>导入微信或支付宝账单，自动去重、分类，看看钱都花在了哪里。</p></div>
  <label class="firstDrop" id="drop">
   <span class="papers" aria-hidden="true"><i></i><i></i><i>${ico('Receipt',32)}</i><b>${ico('Upload',18)}</b></span>
   <strong>${busy?'正在本机核对…':'把账单拖到这里'}</strong>
   <small>微信 XLSX / CSV　 ·　 支付宝 CSV</small>
   <span class="pick">${ico('CloudUpload',18)}选择账单文件</span>
   <input type="file" id="files" accept=".xlsx,.csv,.json" multiple ${busy?'disabled':''}>
  </label>
  ${report?`<div class="answer" role="status">${esc(report)}</div>`:''}
  <div class="help"><details><summary>如何获取账单？</summary><p>从微信支付或支付宝的账单页面导出个人对账明细，收到压缩包后先在本地解压。可一次选取多份文件，重复交易会跳过。</p></details>
  <label class="recover">从备份恢复<input type="file" id="restore" accept=".json"></label></div>
  <p class="privacy">${ico('ShieldCheck',16)}账单在本机解析，导入时不会上传。请定期导出备份。</p>
  </div></main>`+footer;
}
function render(top=false){
 charts.forEach(c=>c.dispose());charts=[];pending=[];
 if(readError||(!all.length && page!=='settings')){root.innerHTML=welcome();return}
 const folded=collapse&&innerWidth>760;document.documentElement.dataset.sidebar=folded?'collapsed':'expanded';
 const s=statistics(period),t=compareTo(s);
 const view=({home,yearly:overview,monthly:overview,category,time:timePage,insights,transactions:transaction,review,audit,agent:agentPage,settings})[page](s,t);

 
 const mismatch=period&&coverage(last(period)).size&&!sameCoverage(period,last(period))?'两期渠道不一致，未比较总额':'';
 const scopeNote=['home','settings'].includes(page)?'':`<div class="scope">${[mismatch,page==='audit'?'全部金额，含住房':kind==='expense'?(housing?'含住房':'不含住房'):'原始流水含住房',page==='audit'||size==='all'?'':(size==='large'?'单笔 ≥ ':'单笔 < ')+money(db.limit)].filter(Boolean).join('　·　')}</div>`;
 const srcPicker=['home','settings'].includes(page)?'':toggle('platform',[['all','全部渠道'],['wechat','微信'],['alipay','支付宝']].filter(([k])=>k==='all'||all.some(r=>channelOf(r)===k)),source);

 root.innerHTML=`<div class="app-shell ${folded?'sidebar-collapsed':''} ${drawer?'drawer':''}">${nav()}${drawer?btn('side','','','shade','关闭菜单'):''}<main class="content">${header()}<div class="pad"><div class="monthly-page">${!stored?'<div class="warn">本地保存异常，请在设置中导出完整备份后重试。</div>':''}<div class="sync-scope">${srcPicker}${scopeNote}<button class="blue" data-a="page" data-v="settings" id="sync-label">${esc(reportLabel())}</button></div>${view}<footer>Yulin 账单　·　本地账本</footer></div></div></main></div><div id="toast" role="status" ${toast?'':'hidden'}>${esc(toast)}</div>`;
 for(let [id,fn] of pending){const c=echarts.init($(id),null,{renderer:'canvas'});charts.push(c);fn(c)}
 paintStatus();verifyLedger();if(top)window.scrollTo(0,0)
}

// No merchant text, item descriptions, IDs or free-form questions leave this view.
function aggregate(){
 const s=statistics(period),t=compareTo(s),prev=!!t.rows.length;
 const yuan=n=>(n/100).toFixed(2);
 const range=period?'20'+period.slice(0,2)+(period.length===4?'-'+period.slice(2):''):'全部年份';
 return [
  ['时段',range,sourceTitle(),housing?'含住房':'不含住房',size==='all'?'全部金额':(size==='large'?'>=':'<')+yuan(db.limit)],
  ['本期',s.n,yuan(s.tot)],
  ['上期',prev?t.n:'-',prev?yuan(t.tot):'-'],
  ['类别','本期笔数','本期金额','上期笔数','上期金额'],
  ...compare(s,t).map(x=>[cats[x.k],x.a.length,yuan(sum(x.a)),prev?x.b.length:'-',prev?yuan(sum(x.b)):'-'])
 ].map(row=>row.join(' | ')).join('\n')
}
async function copy(){
 const txt=aggregate();
 if(isNative){bridge.postMessage({action:'copy',text:txt});return msg('已复制分类汇总，请粘贴到对话中')}
 try{await navigator.clipboard.writeText(txt);msg('已复制分类汇总，不含商户和单号')}catch{
 const box=document.createElement('textarea');box.value=txt;document.body.append(box);box.select();let ok=false;try{ok=document.execCommand('copy')}catch{}box.remove();if(ok)msg('已复制分类汇总');else window.prompt('按 ⌘C 或 Ctrl+C 复制',txt)}
}


function committed(text='已更新'){save();render();msg(stored?text:'本地存储不可用，请导出备份')}
root.addEventListener('click',e=>{
 const target=e.target.closest('[data-a]');if(!target||target.disabled)return;
 const {a,v}=target.dataset;
 switch(a){
 case 'ylSkip':if(focusSkip.has(+v))focusSkip.delete(+v);else focusSkip.add(+v);break;
case 'ylReset':focusSkip.clear();break;
case 'ylVerify':verifyLedger(true);return render();
case 'ylStatus':return runCodex(true);
case 'ylLaunch':return runCodex(false);
case 'platform':{
 source=v;reset();ask='';
 if(period&&!monthKeys().some(k=>k.startsWith(period)))period=monthKeys()[0].slice(0,period.length);
 if(!monthKeys().includes(lastMonth))lastMonth=monthKeys()[0];
 break
}
case 'tinyrows':return jump({m:v,test:r=>net(r)<3000,label:v+' · 单笔不足 30 元'});
case 'page':return go(v);
 case 'side':if(innerWidth<=760)drawer=!drawer;else collapse=!collapse;break;
 case 'period':return setDate(v);
 case 'size':size=v;drawer=false;skip=0;break;
 case 'channel':channel=v;break;
 case 'category':return openCat(+v);
 case 'focusCat':return jump({k:+v});
 case 'catrows':return jump({k:selected});
 case 'catmerchant':return jump({k:selected,m:v});
 case 'night':return jump({test:r=>hour(r)>=22||hour(r)<5,label:v+' · 深夜',m:v});
 case 'merchant':return jump({m:v});
 case 'time':timeView=v;break;
 case 'date':return jump({p:v,type:timeView==='in'?'in':'expense'});
 case 'ask':ask=v;break;
 case 'copy':return copy();
 case 'bigpair':{const r=get(period).filter(o=>cat(o)===+v).sort((a,b)=>net(b)-net(a)).slice(0,2);return jump({k:+v,test:x=>r.some(a=>a[6]===x[6]),label:cats[+v]+' · 两笔最大消费'})}
 case 'low':return jump({test:r=>net(r)<5000,label:'单笔不足 50 元'});

 case 'csv':return csv();
 case 'auditrows':size='all';return v==='full'||v==='partial'?jump({type:'returns',test:r=>v==='full'?net(r)===0:net(r)>0,label:v==='full'?'全额退款':'部分退款'}):jump({type:v});
 case 'skip':skip=+v;return render(true);
 case 'reset':reset();size='all';break;
 case 'clear':clearScope();break;
 case 'assign':{
  const b=batches[+v].b,k=+$('c'+v).value;if(!k)return msg('请先选择分类');
  backup();for(let r of b)db.changes[r[6]]=k;
  if($('keep'+v)?.checked){db.rules=db.rules.filter(x=>x[0]!==b[0][2]);db.rules.push([b[0][2],k])}
  return committed('已将 '+b.length+' 笔归入'+cats[k])
 }
 case 'import':return go('home');
 case 'year':period=v;housing=false;size='all';return go('yearly');
 case 'latest':period=monthKeys()[0];size='all';return go('monthly');
 case 'allreview':period='';size='all';return go('review');
 case 'dup':importRows(all,true);msg(report);break;
 case 'backup':return download('Yulin账单-完整备份.json',JSON.stringify({version:cache,db}),'application/json');
 case 'undo':if(!undo.length)return;db=JSON.parse(undo.pop());update();selectNewest();pendingRestore=null;report='';return committed('已撤销上次修改');
case 'newrows':return jump({test:r=>cat(r)&&!Object.hasOwn(db.changes,r[6]),label:'规则新归类'});
case 'retry':save();return;
case 'preserve':case 'restore':{
 if(!pendingRestore)return;backup();db=blend(db,pendingRestore,a!=='preserve');pendingRestore=null;update();selectNewest();report='';return committed('已合并，两个版本的新增记录均已保留')
}


 case 'cancel':pendingRestore=null;break;
 case 'forget':backup();db.rules.splice(+v,1);return committed('已移除规则，保留手动修改');
 }
 render()
});
root.addEventListener('change',async e=>{
 const el=e.target,v=el.value;
 if(el.dataset.code){backup();db.changes[el.dataset.code]=+v;return committed('已调整分类，图表已更新')}
 switch(el.id){
 case 'ym':return setDate(v);
 case 'hh':housing=el.checked;break;
 case 'choose':return openCat(+v);
 case 'sort':orderby=v;break;
 case 'filterCat':filterCat=+v;if(filterCat===1)housing=true;break;
 case 'kind':kind=v;filterCat=-1;clearScope();break;
 case 'files':return readBills(Array.from(el.files));
 case 'restore':return previewBackup(el.files[0]);
 default:return
 }
 skip=0;render()
});
root.addEventListener('submit',e=>{
 e.preventDefault();
 if(e.target.id==='question')ask=$('ask').value.trim();
 if(e.target.id==='search'){q=$('term').value.trim();skip=0}
 if(e.target.id==='threshold'){const n=Math.round(Number($('limit').value)*100);if(n>=100&&Number.isSafeInteger(n)){backup();db.limit=n;return committed('已更新大额门槛')}}
 render()
});

document.addEventListener('dragover',e=>{if(e.dataTransfer.types.includes('Files')){e.preventDefault();$('drop')?.classList.add('over')}});
document.addEventListener('dragleave',()=>{$('drop')?.classList.remove('over')});
document.addEventListener('drop',e=>{if(e.dataTransfer.files.length){e.preventDefault();readBills(Array.from(e.dataTransfer.files))}});
let small=innerWidth<=760,resizeTimer;
window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if((innerWidth<=760)!==small){small=innerWidth<=760;drawer=false;render()}else charts.forEach(c=>c.resize())},100)});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&drawer){drawer=false;render()}});
render();
}


// Lucide icon geometry. See THIRD_PARTY_NOTICES.md.
ledger({"House":[["path",{"d":"M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"}],["path",{"d":"M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"}]],"CalendarDays":[["path",{"d":"M8 2v4"}],["path",{"d":"M16 2v4"}],["rect",{"width":"18","height":"18","x":"3","y":"4","rx":"2"}],["path",{"d":"M3 10h18"}],["path",{"d":"M8 14h.01"}],["path",{"d":"M12 14h.01"}],["path",{"d":"M16 14h.01"}],["path",{"d":"M8 18h.01"}],["path",{"d":"M12 18h.01"}],["path",{"d":"M16 18h.01"}]],"ChartLine":[["path",{"d":"M3 3v16a2 2 0 0 0 2 2h16"}],["path",{"d":"m19 9-5 5-4-4-3 3"}]],"Tags":[["path",{"d":"M13.172 2a2 2 0 0 1 1.414.586l6.71 6.71a2.4 2.4 0 0 1 0 3.408l-4.592 4.592a2.4 2.4 0 0 1-3.408 0l-6.71-6.71A2 2 0 0 1 6 9.172V3a1 1 0 0 1 1-1z"}],["path",{"d":"M2 7v6.172a2 2 0 0 0 .586 1.414l6.71 6.71a2.4 2.4 0 0 0 3.191.193"}],["circle",{"cx":"10.5","cy":"6.5","r":".5","fill":"currentColor"}]],"Clock":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M12 6v6l4 2"}]],"Lightbulb":[["path",{"d":"M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"}],["path",{"d":"M9 18h6"}],["path",{"d":"M10 22h4"}]],"Receipt":[["path",{"d":"M12 17V7"}],["path",{"d":"M16 8h-6a2 2 0 0 0 0 4h4a2 2 0 0 1 0 4H8"}],["path",{"d":"M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z"}]],"Bot":[["path",{"d":"M12 8V4H8"}],["rect",{"width":"16","height":"12","x":"4","y":"8","rx":"2"}],["path",{"d":"M2 14h2"}],["path",{"d":"M20 14h2"}],["path",{"d":"M15 13v2"}],["path",{"d":"M9 13v2"}]],"Settings":[["path",{"d":"M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"}],["circle",{"cx":"12","cy":"12","r":"3"}]],"CircleUserRound":[["path",{"d":"M17.925 20.056a6 6 0 0 0-11.851.001"}],["circle",{"cx":"12","cy":"11","r":"4"}],["circle",{"cx":"12","cy":"12","r":"10"}]],"CircleDollarSign":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"}],["path",{"d":"M12 18V6"}]],"Coins":[["path",{"d":"M13.744 17.736a6 6 0 1 1-7.48-7.48"}],["path",{"d":"M15 6h1v4"}],["path",{"d":"m6.134 14.768.866-.5 2 3.464"}],["circle",{"cx":"16","cy":"8","r":"6"}]],"Coffee":[["path",{"d":"M10 2v2"}],["path",{"d":"M14 2v2"}],["path",{"d":"M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"}],["path",{"d":"M6 2v2"}]],"List":[["path",{"d":"M3 5h.01"}],["path",{"d":"M3 12h.01"}],["path",{"d":"M3 19h.01"}],["path",{"d":"M8 5h13"}],["path",{"d":"M8 12h13"}],["path",{"d":"M8 19h13"}]],"ChevronDown":[["path",{"d":"m6 9 6 6 6-6"}]],"ChevronRight":[["path",{"d":"m9 18 6-6-6-6"}]],"ChevronLeft":[["path",{"d":"m15 18-6-6 6-6"}]],"ArrowUp":[["path",{"d":"m5 12 7-7 7 7"}],["path",{"d":"M12 19V5"}]],"ArrowDown":[["path",{"d":"M12 5v14"}],["path",{"d":"m19 12-7 7-7-7"}]],"Minus":[["path",{"d":"M5 12h14"}]],"ArrowDownToLine":[["path",{"d":"M12 17V3"}],["path",{"d":"m6 11 6 6 6-6"}],["path",{"d":"M19 21H5"}]],"Search":[["path",{"d":"m21 21-4.34-4.34"}],["circle",{"cx":"11","cy":"11","r":"8"}]],"ListChecks":[["path",{"d":"M13 5h8"}],["path",{"d":"M13 12h8"}],["path",{"d":"M13 19h8"}],["path",{"d":"m3 17 2 2 4-4"}],["path",{"d":"m3 7 2 2 4-4"}]],"ArrowUpDown":[["path",{"d":"m21 16-4 4-4-4"}],["path",{"d":"M17 20V4"}],["path",{"d":"m3 8 4-4 4 4"}],["path",{"d":"M7 4v16"}]],"Plus":[["path",{"d":"M5 12h14"}],["path",{"d":"M12 5v14"}]],"Undo2":[["path",{"d":"M9 14 4 9l5-5"}],["path",{"d":"M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"}]],"X":[["path",{"d":"M18 6 6 18"}],["path",{"d":"m6 6 12 12"}]],"Wallet":[["path",{"d":"M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"}],["path",{"d":"M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"}]],"Upload":[["path",{"d":"M12 3v12"}],["path",{"d":"m17 8-5-5-5 5"}],["path",{"d":"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"}]],"CloudUpload":[["path",{"d":"M12 13v8"}],["path",{"d":"M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"}],["path",{"d":"m8 17 4-4 4 4"}]],"CircleHelp":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"}],["path",{"d":"M12 17h.01"}]],"BookOpen":[["path",{"d":"M12 7v14"}],["path",{"d":"M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"}]],"Sparkles":[["path",{"d":"M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z"}],["path",{"d":"M20 2v4"}],["path",{"d":"M22 4h-4"}],["circle",{"cx":"4","cy":"20","r":"2"}]],"PanelLeft":[["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"}],["path",{"d":"M9 3v18"}]],"Eye":[["path",{"d":"M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"}],["circle",{"cx":"12","cy":"12","r":"3"}]],"EyeOff":[["path",{"d":"M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"}],["path",{"d":"M14.084 14.158a3 3 0 0 1-4.242-4.242"}],["path",{"d":"M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"}],["path",{"d":"m2 2 20 20"}]],"Menu":[["path",{"d":"M4 5h16"}],["path",{"d":"M4 12h16"}],["path",{"d":"M4 19h16"}]],"ArrowRight":[["path",{"d":"M5 12h14"}],["path",{"d":"m12 5 7 7-7 7"}]],"Calendar":[["path",{"d":"M8 2v4"}],["path",{"d":"M16 2v4"}],["rect",{"width":"18","height":"18","x":"3","y":"4","rx":"2"}],["path",{"d":"M3 10h18"}]],"Check":[["path",{"d":"M20 6 9 17l-5-5"}]],"CheckCircle":[["path",{"d":"M21.801 10A10 10 0 1 1 17 3.335"}],["path",{"d":"m9 11 3 3L22 4"}]],"CircleCheck":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"m9 12 2 2 4-4"}]],"Download":[["path",{"d":"M12 15V3"}],["path",{"d":"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"}],["path",{"d":"m7 10 5 5 5-5"}]],"FolderOpen":[["path",{"d":"m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"}]],"Sun":[["circle",{"cx":"12","cy":"12","r":"4"}],["path",{"d":"M12 2v2"}],["path",{"d":"M12 20v2"}],["path",{"d":"m4.93 4.93 1.41 1.41"}],["path",{"d":"m17.66 17.66 1.41 1.41"}],["path",{"d":"M2 12h2"}],["path",{"d":"M20 12h2"}],["path",{"d":"m6.34 17.66-1.41 1.41"}],["path",{"d":"m19.07 4.93-1.41 1.41"}]],"Moon":[["path",{"d":"M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"}]],"TrendingUp":[["path",{"d":"M16 7h6v6"}],["path",{"d":"m22 7-8.5 8.5-5-5L2 17"}]],"TrendingDown":[["path",{"d":"M16 17h6v-6"}],["path",{"d":"m22 17-8.5-8.5-5 5L2 7"}]],"ChartPie":[["path",{"d":"M21 12c.552 0 1.005-.449.95-.998a10 10 0 0 0-8.953-8.951c-.55-.055-.998.398-.998.95v8a1 1 0 0 0 1 1z"}],["path",{"d":"M21.21 15.89A10 10 0 1 1 8 2.83"}]],"MessageCircle":[["path",{"d":"M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719"}]],"Ellipsis":[["circle",{"cx":"12","cy":"12","r":"1"}],["circle",{"cx":"19","cy":"12","r":"1"}],["circle",{"cx":"5","cy":"12","r":"1"}]],"Info":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M12 16v-4"}],["path",{"d":"M12 8h.01"}]],"ShieldCheck":[["path",{"d":"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"}],["path",{"d":"m9 12 2 2 4-4"}]],"ScanLine":[["path",{"d":"M3 7V5a2 2 0 0 1 2-2h2"}],["path",{"d":"M17 3h2a2 2 0 0 1 2 2v2"}],["path",{"d":"M21 17v2a2 2 0 0 1-2 2h-2"}],["path",{"d":"M7 21H5a2 2 0 0 1-2-2v-2"}],["path",{"d":"M7 12h10"}]],"RefreshCw":[["path",{"d":"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"}],["path",{"d":"M21 3v5h-5"}],["path",{"d":"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"}],["path",{"d":"M8 16H3v5"}]],"Filter":[["path",{"d":"M10 20a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341L21.74 4.67A1 1 0 0 0 21 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14z"}]],"ChevronUp":[["path",{"d":"m18 15-6-6-6 6"}]],"CircleAlert":[["circle",{"cx":"12","cy":"12","r":"10"}],["line",{"x1":"12","x2":"12","y1":"8","y2":"12"}],["line",{"x1":"12","x2":"12.01","y1":"16","y2":"16"}]],"Trash2":[["path",{"d":"M10 11v6"}],["path",{"d":"M14 11v6"}],["path",{"d":"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"}],["path",{"d":"M3 6h18"}],["path",{"d":"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"}]],"SlidersHorizontal":[["path",{"d":"M10 5H3"}],["path",{"d":"M12 19H3"}],["path",{"d":"M14 3v4"}],["path",{"d":"M16 17v4"}],["path",{"d":"M21 12h-9"}],["path",{"d":"M21 19h-5"}],["path",{"d":"M21 5h-7"}],["path",{"d":"M8 10v4"}],["path",{"d":"M8 12H3"}]],"Star":[["path",{"d":"M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"}]],"WandSparkles":[["path",{"d":"m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72"}],["path",{"d":"m14 7 3 3"}],["path",{"d":"M5 6v4"}],["path",{"d":"M19 14v4"}],["path",{"d":"M10 2v2"}],["path",{"d":"M7 8H3"}],["path",{"d":"M21 16h-4"}],["path",{"d":"M11 3H9"}]],"ClipboardList":[["rect",{"width":"8","height":"4","x":"8","y":"2","rx":"1","ry":"1"}],["path",{"d":"M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"}],["path",{"d":"M12 11h4"}],["path",{"d":"M12 16h4"}],["path",{"d":"M8 11h.01"}],["path",{"d":"M8 16h.01"}]],"FileSpreadsheet":[["path",{"d":"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"}],["path",{"d":"M14 2v5a1 1 0 0 0 1 1h5"}],["path",{"d":"M8 13h2"}],["path",{"d":"M14 13h2"}],["path",{"d":"M8 17h2"}],["path",{"d":"M14 17h2"}]],"RotateCcw":[["path",{"d":"M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"}],["path",{"d":"M3 3v5h5"}]],"FileDown":[["path",{"d":"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"}],["path",{"d":"M14 2v5a1 1 0 0 0 1 1h5"}],["path",{"d":"M12 18v-6"}],["path",{"d":"m9 15 3 3 3-3"}]],"SquareArrowOutUpRight":[["path",{"d":"M21 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h6"}],["path",{"d":"m21 3-9 9"}],["path",{"d":"M15 3h6v6"}]]});
})();
