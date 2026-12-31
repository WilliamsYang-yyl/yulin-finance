(()=>{
// Both parsers use local calendar minutes and integer cents. Never turn a damaged ID
// into a common placeholder, or a malformed date into an unrelated valid date.
function platformDate(value){
 const m=String(value).trim().match(/^20(\d{2})[/-](\d{1,2})[/-](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/);
 if(!m)return '';
 const [,y,mo,d,h,mi,sec='00']=m;
 if(+mo<1||+mo>12||+d<1||+d>new Date(Date.UTC(2000+Number(y),+mo,0)).getUTCDate()||+h>23||+mi>59||+sec>59)return '';
 return '20'+y+'-'+mo.padStart(2,'0')+'-'+d.padStart(2,'0')+' '+h.padStart(2,'0')+':'+mi;
}
function platformOrder(value){
 const id=String(value??'').trim();
 return !!id&&id.length<=256&&!/^(?:[-/—＊*]+|无|暂无|空|null|undefined|nan|#?n\/a|#value!|0+)$/i.test(id)&&
   !/^[+-]?\d+(?:\.\d+)?e[+-]?\d+$/i.test(id)&&!/^\d+\.\d+$/.test(id)&&
   !/[\s\u0000-\u001f\u200b-\u200f\ufeff]|[*＊]{2,}/.test(id);
}
function platformYuan(value){
 const parts=String(value).trim().replace(/^[¥￥]\s*/,'').match(/^(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/);
 if(!parts)return NaN;
 const result=Number(parts[1].replace(/,/g,'')+(parts[2]||'').padEnd(2,'0'));
 return Number.isSafeInteger(result)?result:NaN;
}
function reportedRefund(state,gross){
 const text=String(state??'').replace(/\s/g,'');
 if(/已全额退款|对方已退还|全额退款成功/.test(text))return gross;
 if(!/^(已退款|部分退款|已退(?=[（(￥¥\d]))/.test(text))return 0;
 const cut=platformYuan(text.replace(/^(已退款|部分退款|已退)[(（]?/,'').replace(/[元)）]+$/,''));
 if(!Number.isSafeInteger(cut)||cut>gross)throw Error('原单退款金额缺失、异常或超过原额，请核实原文件');
 return cut
}
function originalRef(value){
 const ref=String(value??'').trim();
 if(!ref||/^(?:[-/—]+|无|暂无)$/.test(ref))return '';
 if(!platformOrder(ref))throw Error('原交易单号不完整，请使用原始账单');
 return ref
}
function common(){
const cats=['待分类','住房相关','餐饮','咖啡茶饮','打车','公共交通与用车','旅行住宿','超市便利','购物','数字消费','游戏娱乐','休闲运动','医疗健康','通信缴费','学习求职','生活服务','工作垫付','其他已确认'];
function hashid(s){
 let a=2166136261,b=5381;
 for(let ch of ('wx:'+s.trim())){let c=ch.charCodeAt(0);a=Math.imul(a^c,16777619);b=(Math.imul(b,33)^c)>>>0}
 return (a>>>0).toString(36).padStart(7,'0')+b.toString(36).padStart(7,'0')
}
function classify(m,p,k) {
 if (k==='扫二维码付款') return 0;
 const z=m+' '+p;
 const rules=[
  [1,/房租|租房|住房租赁|物业费/],
  [4,/打车|网约车|出租车|出租汽车|快车订单|顺风车|专车服务|滴滴出行/],
  [5,/地铁|公交|乘车码|单车|骑行|加油站|停车场|停车费|交通卡|高速公路|过路费/],
  [6,/火车票|铁路客票|动车票|12306|航空|机票|住宿费|酒店住宿|旅行社|民宿|客房|景区门票|旅馆/],
  [12,/医院|门诊|诊所|医疗|药店|药房|药品|医药|体检/],
  [13,/水费|电费|燃气费|通信缴费|手机充值|宽带费|话费/],
  [14,/学费|书店|图书|课程费|教育培训|求职|招聘|考试费/],
  [15,/理发|美发|洗衣|快递|跑腿|打印费|洗车|寄存|干洗/],
  [7,/超市|生鲜|便利店|农贸市场|水果店|买菜|售货机/],
  [10,/游戏|电玩|点卡/],
  [9,/数字订阅|视频会员|音乐会员|网盘会员|连续包月|连续包年|订阅费|云存储|软件服务/],
  [11,/健身|台球|羽毛球|球场|游泳|剧场|影城|影院|电影票|演唱会|体育馆|游乐场|桌游/],
  [8,/茶具|茶杯|咖啡机|咖啡杯|咖啡因|电饭|饭盒|厨具|服饰|百货|电器|数码|服装|家居用品|箱包/],
  [2,/茶餐厅|茶楼|餐厅|餐饮|食堂|快餐|餐馆|饭店/],
  [3,/咖啡|奶茶|果茶|茶饮|柠檬茶|饮品店|鲜榨果汁|coffee|café/i],
  [2,/米饭|炒饭|盖饭|便当|面馆|面食|汉堡|披萨|火锅|小吃|烧烤|饭馆|饺子|甜品|烘焙|牛肉面|麻辣烫|饭团|炸鸡|寿司|轻食|点心|早餐|午餐|晚餐|美团.*饭/]
 ];
 return rules.find(([,rule])=>rule.test(z))?.[0]||0;
}
function normalize(t,k,m,p,d,v,s,id){
 t=platformDate(t);
 if(!t||!platformOrder(id))throw Error('日期或单号异常，请核实原文件');
 const h=hashid(String(id)),amt=typeof v==='number'?v:platformYuan(v);
 let kind=d==='收入'?(/退款/.test(k)?5:6):d==='支出'?(k==='商户消费'?0:k==='扫二维码付款'?1:k==='转账'?2:/红包|群收款/.test(k)?3:4):7;
 let cut=kind>4?0:reportedRefund(s,amt);
 if(!(Number.isSafeInteger(amt)&&amt>=0&&amt>=cut&&cut>=0))throw Error('金额、日期或单号异常，请核实原文件');
 let c=kind<=1?classify(m,p,k):0;
 let label=['商户付款','扫码付款','转账','红包与群收款','其他支出','退款到账','其他入账','中性交易'][kind];
 if(kind===0){
 label=m.replace(/[\r\n\t]/g,'').replace(/\d{5,}/g,'＊').replace(/[\(（].*$/,'').trim().slice(0,28);
 if(/^(微信小店|美团|美团平台商户|大众点评)$/.test(m)){
  let b=p.split(/[-（(【\s]/)[0].slice(0,13).replace(/\d{4,}/g,'');
  if(b.length>=3&&!/^[0-9]+$|订单|大众点评|团购|微信|商户|支付|起购|收款|点击|\/|地址|自提|通兑|https/i.test(b))label+= ' · '+b;
 }
 if(!label||/[\*@＊]|^.{1,3}$/.test(label)&&!c||/^商户[_-]|个体工商户|^个人|^收款/.test(label))label='商户 '+h.substring(2,6);
 }
 return [Number(t.slice(2,16).replace(/\D/g,'')),kind,label,amt,cut,c,h]
}
function merge(old,rs){
 const map=new Map(old.map(r=>[r[6],r]));
 let added=0,skipped=0,updated=0,conflict=0;
 const rank=r=>r[7]!=='alipay'||r[1]!==7?1:r[2]==='交易关闭'?2:r[2]==='待付款'?0:1;
 const known=new Set([...map.keys(),...rs.map(r=>r[6])]);
 for(const r of rs){
  const prev=map.get(r[6]);
  if(!prev){map.set(r[6],r);added++;continue}
  // An order can settle after midnight. Only the pending snapshot can have an
  // earlier creation time. A terminal closure always supersedes an older payment.
  if(prev[3]!==r[3]||!samePlatform(prev,r)||
     (prev[0]!==r[0]&&!(rank(prev)!==rank(r)&&Math.min(rank(prev),rank(r))===0))){conflict++;continue}
  if(rank(r)>rank(prev)){map.set(r[6],r);updated++;continue}
  if(rank(prev)>rank(r)){skipped++;continue}
  if(r[1]!==prev[1]){conflict++;continue}
  if(r[1]===5){
   if(prev[8]&&r[8]&&prev[8]!==r[8]){
    // Never move an already applied refund; an original-reference correction
    // must not also reduce another order. A missing fallback can be improved.
    const authoritative=exactRefundRef(prev),incoming=exactRefundRef(r);
    if(authoritative===incoming||known.has(authoritative?r[8]:prev[8])){conflict++;continue}
    if(incoming){map.set(r[6],r);updated++}else skipped++;
    continue
   }
   if((r[8]&&!prev[8])||(!exactRefundRef(prev)&&exactRefundRef(r))){map.set(r[6],r);updated++}
   else skipped++;
   continue
  }
  if(r[4]>prev[4]){updated++;map.set(r[6],r)}else skipped++
 }
 const rows=reconcileAli(Array.from(map.values())).sort((a,b)=>b[0]-a[0]||(a[6]<b[6]?-1:a[6]>b[6]?1:0));
 return {rows,added,skipped,updated,conflict}
}
return {normalize,merge,cats,hashid,classify}
}
async function parseWxFile(file) {
  const bad=m=>{throw Error(m)}, MiB=1048576;
  if(!file.size||file.size>32*MiB) bad('请选择有效的账单，单个文件不超过 32 MB');
  const a=new Uint8Array(await file.arrayBuffer());
  const match=rows=>isBankSheet(rows)||rows.some(r=>{const c=r.map(x=>x.replace(/\s/g,''));return (c.includes('交易时间')||c.includes('交易创建时间'))&&(c.includes('交易单号')||c.includes('交易订单号')||c.includes('交易号'))});
  const missing='未找到可识别的微信、支付宝或银行表头，请使用原始 XLSX 或 CSV';
  if(/\.csv$/i.test(file.name)){
    let s;if(a[0]===255&&a[1]===254)s=new TextDecoder('utf-16le').decode(a);else if(a[0]===254&&a[1]===255)s=new TextDecoder('utf-16be').decode(a);else try{s=new TextDecoder('utf-8',{fatal:true}).decode(a)}catch{s=new TextDecoder('gb18030').decode(a)}
    const head=s.split(/[\r\n]/,150).find(l=>/交易时间|交易日期|交易创建时间|记账日期|入账日期|交易日|发生日期|交易年月日|日期/.test(l)&&/金额|支出|收入|余额|借方/.test(l))||'';
    const delim=[',','\t',';'].sort((a,b)=>head.split(b).length-head.split(a).length)[0];
    const rows=[];let r=[],v='',q=false,n=0;
    for(let i=0;i<=s.length;i++){
      const c=s[i];
      if(q){
        if(c==='"'){if(s[i+1]==='"'){v+='"';i++}else q=false}
        else if(c===undefined)bad('CSV 引号未闭合');else v+=c;
      }else if(c==='"'&&!v)q=true;
      else if(c===delim||c==='\r'||c==='\n'||i===s.length){
        if(i===s.length&&!v&&!r.length)break;
        if(++n>1200000||r.length>=256||rows.length>=100000)bad('CSV 超出行列限制');
        r.push(v);v='';
        if(c!==delim){rows.push(r);r=[];if(c==='\r'&&s[i+1]==='\n')i++}
      }else v+=c;
    }
    if(!match(rows))bad(missing);
    return {rows,sheet:'CSV'};
  }
  if(!/\.xlsx$/i.test(file.name))bad('请先解压，再选择 XLSX 或 CSV 账单');
  const d=new DataView(a.buffer),u=i=>d.getUint16(i,true),w=i=>d.getUint32(i,true),dec=new TextDecoder(),files=new Map();
  const invalid='XLSX 文件不完整或加密，请重新导出';
  let e=a.length-22;
  for(;e>=Math.max(0,a.length-65557);e--)if(w(e)===0x06054b50&&e+22+u(e+20)===a.length)break;
  if(e<Math.max(0,a.length-65557)||u(e+10)>2048)bad(invalid);
  for(let i=0,o=w(e+16);i<u(e+10);i++){
    if(o+46>e||w(o)!==0x02014b50||u(o+8)&1)bad(invalid);
    const len=u(o+28),name=dec.decode(a.subarray(o+46,o+46+len));
    files.set(name,o);o+=46+len+u(o+30)+u(o+32);
  }
  let budget=64*MiB;
  const xml=async name=>{
    const o=files.get(name);if(o===undefined)bad(invalid);
    const p=w(o+42),size=w(o+24),mode=u(o+10);
    if(p+30>e||w(p)!==0x04034b50||size>32*MiB||(budget-=size)<0)bad('工作表过大或文件损坏');
    const start=p+30+u(p+26)+u(p+28),end=start+w(o+20);
    if(end>e||![0,8].includes(mode))bad(invalid);
    let buf=a.subarray(start,end);
    if(mode===8){
      let stream;try{stream=new DecompressionStream('deflate-raw')}catch{bad('请更新 Safari 或系统 WebKit，或将表格另存为 CSV 再导入')}
      const rd=new Blob([buf]).stream().pipeThrough(stream).getReader();
      buf=new Uint8Array(size);let n=0;
      for(;;){const {value,done}=await rd.read();if(done)break;
        if(n+value.length>size){rd.cancel();bad(invalid)}buf.set(value,n);n+=value.length}
      if(n!==size)bad(invalid);
    }
    if(buf.length!==size)bad(invalid);
    const s=dec.decode(buf);if(/<!DOCTYPE|<!ENTITY/i.test(s))bad(invalid);
    const doc=new DOMParser().parseFromString(s,'application/xml');
    if(doc.getElementsByTagName('parsererror').length)bad(invalid);
    return doc;
  };
  const tags=(el,t)=>Array.from(el.getElementsByTagNameNS('*',t));
  const str=el=>tags(el,'t').filter(x=>x.parentNode.localName!=='rPh').map(x=>x.textContent).join('');
  const ss=files.has('xl/sharedStrings.xml')?tags(await xml('xl/sharedStrings.xml'),'si').map(str):[];
  const links=new Map(tags(await xml('xl/_rels/workbook.xml.rels'),'Relationship').map(t=>[t.getAttribute('Id'),t.getAttribute('Target')]));
  const workbook=await xml('xl/workbook.xml');
  if(tags(workbook,'workbookPr').some(pr=>['1','true'].includes(pr.getAttribute('date1904'))))bad('此表使用 1904 日期系统，请另存为带日期文本的 CSV 后导入。');
  const sheets=tags(workbook,'sheet');
  if(sheets.length>32)bad('工作表过多，请选择微信原始账单');
  let count=0,matchedSheet=null;
  for(const sheet of sheets){
    const rel=Array.from(sheet.attributes).find(x=>x.localName==='id');
    const target=links.get(rel?.value)||'';
    const key=target.startsWith('/')?target.slice(1):'xl/'+target.replace(/^\.\//,'');
    if(!files.has(key)||!key.startsWith('xl/worksheets/'))continue;
    const doc=await xml(key),rows=[];
    for(const row of tags(doc,'row')){
      const r=[];
      for(const c of tags(row,'c')){
        const letters=(c.getAttribute('r')||'').match(/^[A-Z]+/)?.[0]||'';
        let j=0;for(const ch of letters)j=j*26+ch.charCodeAt(0)-64;
        j=j?j-1:r.length;
        if(j>=256||++count>1200000)bad('工作表超出行列限制');
        while(r.length<j)r.push('');
        const t=c.getAttribute('t'),v=tags(c,'v')[0]?.textContent||'';
        r[j]=t==='inlineStr'?str(c):t==='s'&&v!==''?(ss[Number(v)]??bad(invalid)):v;
      }
      const idx=Number(row.getAttribute('r'))||rows.length+1;
      if(idx>100000||!Number.isInteger(idx)||idx<=rows.length)bad('工作表行号异常');
      while(rows.length<idx-1)rows.push([]);
      rows.push(r);
    }
    if(match(rows)){
      if(matchedSheet)bad('该文件包含多张可识别的账单工作表，请拆分后逐份导入，避免漏记。');
      matchedSheet={rows,sheet:sheet.getAttribute('name')||'账单'}
    }
  }
  if(matchedSheet)return matchedSheet;
  bad(missing);
}

function parseRows(rows,normalize){const al=parseAli(rows);if(al)return al;
const field=s=>String(s??'').trim().replace(/（/g,'(').replace(/）/g,')').replace(/\s/g,'');
const ix=rows.findIndex(a=>a.map(field).includes('交易时间')&&a.map(field).includes('交易单号'));if(ix<0)throw Error("缺少微信账单表头");
const keys=rows[ix].map(field);
let cols=['交易时间','交易类型','交易对方','商品','收/支','金额(元)','当前状态','交易单号'].map(n=>keys.indexOf(n));if(cols.includes(-1))throw Error('缺少金额或交易状态等字段，请检查账单版本');
const arr=[];
const origCol=keys.findIndex(k=>['原交易单号','原交易订单号','原交易号','原订单号','原支付交易单号','原支付单号'].includes(k));
const {hashid}=common();
for(const row of rows.slice(ix+1)){
const args=cols.map(j=>String(row[j]??'').trim());
if(args.every(x=>!x))continue;
let time=args[0];if(/^\d{5}(\.\d+)?$/.test(time))time=new Date(Math.round((Number(time)-25569)*86400)*1000).toISOString().slice(0,19).replace("T"," ");
args[0]=platformDate(time);
if(!args[0])throw Error('发现无法识别的交易时间，已取消本次导入');
if(!['收入','支出','/','中性交易','不计收支'].includes(args[4])||!Number.isSafeInteger(platformYuan(args[5]))||!platformOrder(args[7]))throw Error('金额、交易方向或单号异常，已取消本次导入');
if((args[4]==='支出'||/退款/.test(args[1]))&&/关闭|失败|撤销|退款中|待收款|待支付|待付款/.test(args[6]))throw Error('含有未确认支付状态，请先复核，账本未改变');
const entry=normalize(...args);
if(entry[1]===5&&origCol>=0){
 const orig=originalRef(row[origCol]);
 if(orig===args[7])throw Error('微信退款单号与原单号相同，请核实原文件');
 if(orig)entry.push('wechat',hashid(orig))
}
arr.push(entry)
}
let meta=rows.slice(0,ix).flat().join(' ').replace(/\s+|,/g,'');
const n=meta.match(/共(\d+)笔记录/);if((n&&+n[1]!==arr.length)||!arr.length)throw Error("明细笔数与表头不一致，导入已取消");
for(const [type,pred] of [['收入',k=>k===5||k===6],['支出',k=>k<5],['中性交易',k=>k===7]]){
 let a=arr.filter(r=>pred(r[1])),m=meta.match(new RegExp(type+'[：:](\\d+)笔[￥¥]?([0-9.]+)元'));
 if(m&&(a.length!==+m[1]||a.reduce((s,r)=>s+r[3],0)!==Math.round(100*Number(m[2]))))throw Error(type+'与账单汇总不符，导入已取消');
}
return reconcileAli(arr)
}


function aliDisposition(d,state,group,p){
    const closed = /交易关闭|交易取消|交易失败|付款失败|支付失败|已取消|已撤销/.test(state);
    const waiting = /待付款|等待买家付款|待支付|未支付|未付款/.test(state);
    const neutral = closed || waiting || /冻结成功|解冻成功/.test(state) || (d!=='支出' && /退款中|退款失败/.test(state));
    const credit = !neutral && d!=='支出' && (/退款成功|退款到账|已退款|退回成功/.test(state) || /^退款$/.test(group) || /^退款[-－:：]/.test(p));
    return {closed,waiting,neutral,credit};
}
function parseAli(rows) {
  const field = value => String(value ?? '').trim().replace(/\s+/g,'').replace(/（/g,'(').replace(/）/g,')');
  const ix = rows.findIndex(row => {
    const a = row.map(field);
    return (a.includes('交易时间') || a.includes('交易创建时间')) &&
           (a.includes('交易订单号') || a.includes('交易号') || (a.includes('交易单号') && a.includes('交易分类')));
  });
  if (ix < 0) return null;
  const keys = rows[ix].map(field);
  const column = (...names) => keys.findIndex(k => names.includes(k));
  const indices = [
    column('交易时间','交易创建时间'), column('交易分类','分类'), column('交易对方'),
    column('商品说明','商品名称','商品'), column('收/支','收支','收/支类型'), column('金额','金额(元)','交易金额','交易金额(元)'),
    column('交易状态','当前状态'), column('交易订单号','交易号','交易单号'), column('原交易订单号','原交易单号','原交易号','原订单号')
  ];
  if ([0,2,3,4,5,6,7].some(j => indices[j] < 0)) throw Error('支付宝明细缺少必要字段，请使用原始交易明细 CSV');
  const {hashid, normalize, classify} = common();
  // 微信指纹首位只能是 0 或 1。付款、退款命名空间分开，连同号的两条流水也可保留。
  const fingerprint = (id, credit = false) => 'a' + hashid((credit ? 'ali:credit:' : 'ali:pay:') + id).slice(1);
  const mapped = new Map([
    ['餐饮美食',2],['餐饮',2],['交通出行',5],['酒店旅游',6],['旅行度假',6],['超市便利',7],
    ['日用百货',8],['服饰装扮',8],['数码电器',8],['家居家装',8],['母婴亲子',8],['宠物',8],['购物',8],
    ['文化休闲',11],['文体休闲',11],['运动户外',11],['医疗健康',12],['充值缴费',13],
    ['教育培训',14],['图书文具',14],['美容美发',15],['生活服务',15]
  ]);
  const category = (merchant, product, group, amount) => {
    const z=merchant+' '+product, byName=classify(merchant,product,'商户消费');
    if (/服饰|珠宝|饰品/.test(z)) return 8;
    if (/连续包年|连续包月|视频会员|云盘会员/i.test(z)) return 9;
    if (/腕表|手表/.test(merchant) && /美容美发/.test(group)) return 0;
    if (/咖啡因|护肤品|化妆品/.test(z)) return 8;
    if (/茶餐厅|茶餐廳|茶楼|早茶点心/.test(z)) return 2;
    if (/茶具|茶几|茶杯|茶壶|茶盘|茶桌|咖啡机|咖啡杯/.test(z)) return 8;
    if ([1,4,5,6,10,12].includes(byName)) return byName;
    if (byName===9 || /iCloud|App Store|自动续费.*会员|视频会员|音乐会员|网盘会员/i.test(z)) return 9;
    if (group==='交通出行' && /打车|出租车|顺风车|专车|快车|网约车|出行服务|叫车/.test(z)) return 4;
    if (group==='酒店旅游' || group==='医疗健康' || group==='交通出行') return mapped.get(group);
    if (byName===7) return 7;
    if (amount<=30000 && /咖啡|茶|饮品/.test(z) && !/药房|电器|百货|家具|服饰|书籍|美发/.test(group)) return 3;
    if (byName===3) return 3;
    if (group==='餐饮美食' || /美团.*[饭餐]|饿了么.*饭/.test(z)) return 2;
    if (byName===8 && mapped.has(group)) return mapped.get(group);
    return byName || mapped.get(group) || 0;
  };
  const result = [];
  for (let i = ix+1; i < rows.length; i++) {
    const row = rows[i];
    const [time,group,m,p,direction,amt,status,id,explicitOriginal] = indices.map(j => String(row[j] ?? '').trim());
    if (row.every(x => !field(x))) continue;
    if (!id && (/^[-=]{4,}/.test(time) || /^(共\d+笔记录|收入[：:]|支出[：:]|不计收支[：:]|中性交易[：:])/.test(field(time)))) continue;
    const fail = msg => { throw Error('支付宝第 '+(i+1)+' 行'+msg+'，本次导入已取消'); };
    const t=platformDate(time), cents=platformYuan(amt);
    if (!t) fail('日期异常');
    if (!Number.isSafeInteger(cents)) fail('金额异常');
    if (!platformOrder(id)) fail('交易订单号缺失或精度丢失');
    const d=field(direction), state=field(status);
    if (!['收入','支出','不计收支','中性交易','/','不计入收支','其他'].includes(d)) fail('收支方向异常');
    const {closed,waiting,neutral,credit}=aliDisposition(d,state,group,p);
    const uid = fingerprint(id,credit);
    let kind = 7, label = closed ? '交易关闭' : waiting ? '待付款' : '中性交易', cat=0, cut=0;
    if (credit) {
      kind=5; label='退款到账';
    } else if (!neutral && d==='收入') {
      kind=6; label='其他入账';
    } else if (!neutral && d==='支出') {
      if (/信用借还|投资理财|资金周转|金融理财/.test(group) || /还款成功|提现成功/.test(state)) {
        kind=4; label=/还款/.test(state)?'还款':'资金往来';
      } else if (/^(红包|群收款)$/.test(group) || (/红包|群收款/.test(p) && /转账|红包|群收款/.test(group))) {
        kind=3; label='红包与群收款';
      } else if (/转账|人情往来/.test(group) || /转账成功/.test(state) || /^(转账|转账给|转到银行卡)(?:$|[-－:：])/.test(p)) {
        kind=2; label='转账';
      } else {
        kind=0; cat=category(m,p,group,cents);
        label=normalize(t,'商户消费',m,p,'支出',cents,'','ali:pay:'+id)[2];
        if (/[<>@]|https?:|[0-9]{5,}/i.test(label)) label='商户 '+uid.slice(2,6);
        if (/^商户 [a-z0-9]{4}$/i.test(label) && !cat && /保险|商业服务/.test(group)) label=group+' '+uid.slice(2,6);
        cut=reportedRefund(state,cents);
      }
    }
    const item=[Number(t.slice(2).replace(/\D/g,'')),kind,label,cents,cut,cat,uid,'alipay'];
    if (credit) {
      const explicit=originalRef(explicitOriginal);
      const ref=explicit||id.match(/^(\d+)[_*]/)?.[1]||id;
      if(explicit)item[2]='退款到账（含原单号）';
      item.push(fingerprint(ref));
    }
    result.push(item);
  }
  const meta=rows.slice(0,ix).flat().map(field).join('').replace(/,/g,'');
  const n=meta.match(/共(?:计)?(\d+)笔(?:记录|交易)/);
  if (!result.length || (n && Number(n[1])!==result.length)) throw Error('支付宝笔数与表头不一致，导入已取消');
  return reconcileAli(result);
}

// Seven-field legacy rows belong to WeChat. An Alipay fallback reference
// can be replaced by an explicit, verified original number during a later import.
function samePlatform(a,b){return (a[7]||'wechat')===(b[7]||'wechat')}
function exactRefundRef(r){return r[1]===5&&!!r[8]&&(r[7]==='wechat'||r[2]==='退款到账（含原单号）')}
function platformCredit(r){return r&&r[1]===5&&(!r[7]||r[7]==='wechat'||r[7]==='alipay')}
function canLinkRefund(p,r){
 return platformCredit(r)&&p&&samePlatform(p,r)&&p[6]!==r[6]&&p[0]<=r[0]&&
   (p[1]===0||p[1]===1)&&p[4]===0&&r[3]>0&&p[3]>=r[3]&&(!exactRefundRef(r)||p[6]===r[8])
}
function refundCandidates(rows,refundRow){
 return rows.filter(p=>canLinkRefund(p,refundRow)).sort((a,b)=>b[0]-a[0]||a[6].localeCompare(b[6]))
}
function refundReview(rows,links={}){
 const byId=new Map(rows.map(r=>[r[6],r])),seen=new Set(),totals=new Map(),unresolved=[],pending=[],applied={};
 for(const r of rows){
  if(!platformCredit(r)||seen.has(r[6]))continue;
  seen.add(r[6]);
  const p=r[8]&&byId.get(r[8]);
  if(!p||!samePlatform(p,r)||p[0]>r[0]||!(p[1]<=4||p[1]===7&&p[2]==='交易关闭')){
   unresolved.push(r);
   continue
  }
  const total=(totals.get(p[6])||0)+r[3];
  if(total>p[3])throw Error('到账退款超过原交易金额，请复核后重新导入');
  totals.set(p[6],total)
 }
 // Manual choices are a view only. Do not consume a balance already reduced
 // by a reported refund, another choice or an exact reference.
 for(const r of unresolved){
  const p=byId.get(links?.[r[6]]);
  if(!canLinkRefund(p,r)||totals.has(p[6])){pending.push(r);continue}
  applied[r[6]]=p[6];
  totals.set(p[6],r[3])
 }
 const result=rows.map(r=>{
  const total=totals.get(r[6])||0;
  if(total<=r[4])return r;
  const copy=r.slice();
  copy[4]=total;
  return copy
 });
 return {rows:result,pending,applied}
}
function reconcileAli(rows){return refundReview(rows).rows}

// Return a suggestion for a still-unclassified purchase only. The caller must
// check explicit transaction overrides and saved merchant rules first.
function mealCategory(r) {
  if (!r || r[1] !== 0 || r[5] !== 0 || typeof r[2] !== 'string') return 0;
  const cents = r[3] - r[4];
  if (!Number.isSafeInteger(cents) || cents <= 0) return 0;
  const label = r[2].normalize('NFKC').trim();
  if (!label || cents > 50000 || /茶具|咖啡机|茶杯|茶几|厨房用品|商超|药房|住宿费/.test(label)) return 0;
  if (/茶餐厅|茶楼|早茶点心|餐饮|饭店|盖饭|餐馆|小吃|外卖|美团.*饭/.test(label)) return 2;
  if (/咖啡|茶饮|奶茶|果茶|鲜榨果汁|饮品店|coffee|tea shop/i.test(label)) return 3;
  return 0;
}

// Mixed CNY layouts for already decoded bank tables. No requests, workbook macros, or formulas.
function isBankSheet(rows){return bankSheetV12(rows,true)}
function parseBankSheet(rows){return bankSheetV12(rows,false)}
function bankSheetV12(input,probe){
 const fail=(msg,line)=>{throw Error((line?'银行流水第 '+line+' 行':'银行流水')+'：'+msg+'。本次未导入。')};
 if(!Array.isArray(input)||!input.length){if(probe)return false;fail('未找到表格')}
 const str=s=>String(s??'').normalize('NFKC').replace(/[\uFEFF\u200B]/g,'').trim();
 const compact=s=>str(s).replace(/\s/g,'');
 const norm=s=>compact(s).toLowerCase().replace(/[(:【\[]?(?:人民币|rmb|cny|¥)?元[)】\]]?$/,'').replace(/[(:【\[](?:人民币|rmb|cny|¥|单位:元)[)】\]]$/,'').replace(/\([+\-−]\)$/,'').replace(/[()\/、【】:_]/g,'');
 const variants={
  date:'交易日期 交易时间 交易年月日 交易日期时间 交易日期及时间 交易日 交易发生日期 发生日期 交易发生时间 日期时间 日期 记账日期 记帐日期 记账时间 记帐时间 记账日 入账日期 入帐日期 入账时间 入帐时间 入账日 账务日期 交易日期及交易时间 交易日时 date transactiondate postingdate',
  out:'借方发生额 借方发生金额 借方金额 借记金额 借记发生额 借方 借方支出 支出借方 借方金额支出 支出金额借方 借方发生额支出 支出金额 支出发生额 支出额 支出 付出金额 付款金额 转出金额 交易金额支出 发生额支出 支取金额 支出金额负 支出金额元 debit debitamount withdrawal',
  inc:'贷方发生额 贷方发生金额 贷方金额 贷记金额 贷记发生额 贷方 贷方收入 收入贷方 贷方金额收入 收入金额贷方 贷方发生额收入 收入金额 收入发生额 收入额 收入 存入金额 收款金额 转入金额 交易金额收入 发生额收入 收入金额正 收入金额元 credit creditamount deposit',
  amt:'交易金额 金额 交易发生额 发生额 发生金额 本次发生额 发生额人民币 交易发生金额 收支金额 交易金额借贷 收入支出金额 人民币金额 借贷金额 交易金额收入+支出- 金额收入+支出- transactionamount amount',
  dir:'方向 借贷标志 借贷方向 借贷 借贷标识 借贷类型 借贷发生标志 借方贷方 借贷属性 借贷记标志 借贷记 收支 收入支出 收支标志 收支标识 收支方向 收付 收付标识 收付标志 收付方向 交易方向 资金方向 收支类型 进出标志 direction',
  bal:'余额 联机余额 账户余额 帐户余额 账号余额 账面余额 交易余额 交易后余额 交易后账户余额 交易后帐户余额 账后余额 交易后本币余额 本次余额 本金余额 当前余额 balance',
  typ:'摘要 交易摘要 业务摘要 摘要名称 交易类型 交易名称 交易描述 交易用途 交易说明 交易附言 业务种类 业务类型 交易种类 用途 交易备注 附言 备注 description transactiontype',
  who:'对方户名 对方账户名称 对方账号名称 对方账户名 对方帐户名 对方名称 对方姓名 交易对方 对方 交易对手 交易对手名称 交易对方名称 交易对手户名 交易对方户名 对方单位名称 对方信息 交易对方信息 对手信息 对手方信息 对手方户名 对手方名称 对手名称 对手户名 收付款人名称 收付款方名称 商户名称 商家名称 商户 收款人名称 户名对方 counterparty merchant',
  ref:'银行流水号 交易流水号 交易序号 交易编号 流水号 银行交易流水号 银行交易号 交易参考号 交易凭证号 柜员流水号 系统流水号 参考号 交易单号 交易号 reference transactionid',
  cur:'交易币种 币种 账户币种 货币 货币种类 货币种别 货币名称 交易货币 交易币别 枚举币种 币别 币种名称 币种钞汇 货币代码 currency',
  account:'本方卡号 本方账号 本方帐号 账户账号 账号 帐号 卡号 账号卡号 卡号账号 银行卡号 本方账户 交易账号 本方银行账号 本人账号 本方卡号账号 本方账号卡号 账户号码 账号尾号 卡号尾号 本方账号尾号 银行账号 借记卡号',
  bank:'本方银行 开户银行 开户行名称 银行名称 银行 所属银行 本方开户行'
 };
 const names=Object.fromEntries(Object.entries(variants).map(([k,v])=>[k,Array.from(new Set(v.split(' ').map(norm)))]));
 const lookup=cols=>{
  const out={};
  for(const [k,choices] of Object.entries(names)){
   const hit=choices.find(n=>cols.includes(n));out[k]=hit?cols.indexOf(hit):-1
  }
  return out
 };
 const header=(r,i)=>{
  const c=Array.from(r,norm);
  if(c.some(n=>['交易分类','当前状态','交易状态','支付方式','收付款方式','交易对方','收支'].includes(n))&&c.some(n=>['商品','商品说明','交易订单号','商户单号'].includes(n)))return 'platform';
  if(!c.some(n=>names.date.includes(n)))return null;
  const j=lookup(c);
  if(j.amt<0&&(j.inc<0||j.out<0))return null;
  if(j.typ<0&&j.who<0&&j.bal<0&&j.ref<0&&j.account<0&&j.dir<0&&j.inc<0)return null;
  if(j.bal<0&&j.account<0&&j.inc<0&&j.dir<0&&j.typ<0)return null;
  return {j,c,line:i+1}
 };
 let h=null;
 for(let i=0;i<Math.min(input.length,512);i++){
  if(!Array.isArray(input[i]))continue;
  h=header(input[i],i);
  if(h)break
 }
 if(probe)return !!h&&h!=='platform';
 if(!h||h==='platform')fail('没有识别出银行表头，请使用含交易日期、摘要和交易金额的银行明细');
 const {c,j}=h;
 const has=k=>j[k]>=0;
 const pair=has('out')&&has('inc');
 if(has('out')!==has('inc')||(pair&&has('amt')))fail('金额列不完整或含义重复，请仅保留一组收支列或交易金额列',h.line);
 for(const k of ['out','inc','amt','dir','bal','account','cur','date']){
  if(c.filter(n=>k==='date'?n===c[j.date]:names[k].includes(n)).length>1)fail('同类字段重复，请检查日期、金额、方向、账号及余额列',h.line)
 }
 if(input[h.line-1].some(x=>/美元|欧元|港元|港币|日元|英镑|澳元|美金|外币|usd|hkd|eur|jpy|cny分|万元|(?:金额|余额|发生额)[(:【]?分(?:$|[)】])/i.test(compact(x))))fail('只支持以元计价的人民币流水',h.line);
 const checkDate=(raw,line)=>{
  const t=str(raw);
  if(/^\d{5}(?:\.\d+)?$/.test(t)){
   const z=Number(t);
   if(z>=36526&&z<73051)return new Date((Math.floor(z)-25569)*86400000).toISOString().slice(0,10);
  }
  const normalized=t.replace(/^(20\d\d)年(\d{1,2})月(\d{1,2})日/,'$1-$2-$3').replace(/^(20\d\d)(\d\d)(\d\d)(?=\d{6}(?:\.\d+)?$|\s|$)/,'$1-$2-$3 ').replace(/^(20\d\d)(\d\d)(\d\d)T/,'$1-$2-$3T').trim();
  const m=normalized.match(/^(20\d\d)([-/.])(\d{1,2})\2(\d{1,2})(?:(?:\s+|T)(\d{1,2})(:?)(\d\d)(?:\6(\d\d)(?:\.\d{1,6})?)?)?$/);
  if(!m)fail('日期无法识别',line);
  const year=+m[1],month=+m[3],day=+m[4];
  if(month<1||month>12||day<1||day>new Date(Date.UTC(year,month,0)).getUTCDate()||+(m[5]||0)>23||+(m[7]||0)>59||+(m[8]||0)>59)fail('日期或时间无效',line);
  return [year,String(month).padStart(2,'0'),String(day).padStart(2,'0')].join('-')
 };
 const empty=t=>/^(?:|[-—/]+)$/.test(t);
 const cents=(v,line,allowEmpty=false)=>{
  let t=str(v).replace(/−/g,'-');
  if(allowEmpty&&empty(t))return 0;
  t=t.replace(/^\(([^()]+)\)$/,'-$1').replace(/^([+-]?)\s*(?:人民币|CNY|RMB|¥)\s*/i,'$1').replace(/\s*元$/,'');
  const m=t.match(/^([+-]?)(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d{1,2})0*)?$/);
  if(!m)fail('请检查金额、余额或币种，需要以元计价，精确到分',line);
  const n=Number(m[2].replace(/,/g,'')+(m[3]||'').padEnd(2,'0'));
  if(!Number.isSafeInteger(n))fail('金额超出范围',line);
  return m[1]==='-'?-n:n
 };
 const checkCurrency=(raw,line)=>{
  if(!/^(?:CNY|RMB|人民币|人民币元|人民币[（(]?(?:钞|汇|现钞|现汇|CNY|元)[）)]?|元|156|01)$/i.test(compact(raw)))fail('币种未知或含非人民币交易',line)
 };
 const parseDir=(t,line)=>{
  const s=compact(t).toUpperCase().replace(/−/g,'-');
  if(/^(?:借|借方|借记|支出|支|付|出|转出|付款|消费|扣款|借方\(支出\)|D|DR|DEBIT|-)$/i.test(s))return -1;
  if(/^(?:贷|贷方|贷记|收入|收|入|转入|收款|入账|贷方\(收入\)|C|CR|CREDIT|\+)$/i.test(s))return 1;
  fail('收支方向不明确',line)
 };
 let bank='',account='';
 const setAccount=(s,line)=>{
  const v=compact(s).replace(/^['`]/,'').replace(/-/g,'').replace(/[xX]/g,'*');
  if(!v||v==='/'||v==='—')return;
  if(!/^[\d*]{0,28}\d{4}$/.test(v))fail('本方账号格式异常或已转换为科学计数，请检查账号列',line);
  if(account&&account!==v){
   if(account.slice(-4)!==v.slice(-4)||(!account.includes('*')&&!v.includes('*')&&account.length>4&&v.length>4))fail('包含多个本方账号，请按银行卡拆分',line);
   if(account.length>4&&!account.includes('*'))return
  }
  account=v
 };
 const setBank=(s,line)=>{
  const n=compact(s).match(/^(?:中国)?[\u4e00-\u9fa5]{0,16}?银行/)?.[0]||'';
  if(!n)return;
  if(bank&&bank!==n)fail('请按银行拆分后导入',line);
  bank=n
 };
 function metadata(r,line){
  for(let i=0;i<r.length;i++){
   const t=compact(r[i]),next=compact(r[i+1]);
   if(!t)continue;
   const mt=t.match(/^(?:本方)?(?:银行账号|银行卡号|账号\/卡号|卡号\/账号|借记卡号|账号尾号|卡号尾号|账号|卡号|帐号)[:：]?(.*)$/);
   if(mt){const v=mt[1]||next;if(/^[\d*Xx' `-]{4,32}$|^\d+(?:\.\d+)?e[+-]?\d+$/i.test(v))setAccount(v,line)}
   if(/^(?:交易)?(?:币别|币种|货币|金额单位|单位)(?::|$)/.test(t))checkCurrency(t.split(':')[1]||next,line);
   if(/^(?:本方银行|开户银行|开户行|银行名称|银行)(?::|$)/.test(t))setBank(t.split(':')[1]||next,line);
   if(/^(?:中国)?[\u4e00-\u9fa5]{1,10}银行/.test(t)&&/交易|对账|明细|流水|电子回单/.test(t))setBank(t,line)
  }
 }
 for(let i=0;i<h.line-1;i++)if(Array.isArray(input[i]))metadata(input[i],i+1);
 const rows=[],refs=new Map();
 let signSeen=false,unsignedPositive=false,declaredCount=null;
 const byTime=c.indexOf('交易时间');
 if(j.date===byTime)for(const alias of ['记账日期','记帐日期','交易日','日期','入账日期','入帐日期'])if(c.includes(alias)){j.date=c.indexOf(alias);break}
 for(let i=h.line;i<input.length;i++){
  const line=i+1,r=input[i]||[];
  if(!Array.isArray(r))fail('表格行损坏',line);
  const val=k=>str(r[j[k]]);
  const fields=Array.from(r,str).filter(Boolean);
  if(!fields.length)continue;
  const lead=compact(fields[0]);
  if(names.date.includes(norm(val('date')))){
   const a=Array.from(r,norm);
   if(c.some((v,q)=>a[q]!==v))fail('跨页表头不一致，需拆分文件',line);
   continue;
  }
  if(/^(?:第?\d+页(?:共\d+页)?|第?\d+\/\d+页?|[-=]{3,})$/.test(lead)&&fields.length===1)continue;
  if(/^(?:本页合计|本页小计|合计|总计|小计|汇总|收入合计|支出合计|借方合计|贷方合计|合计笔数|交易笔数|总笔数|(?:本页)?共(?:计)?\d+笔(?:记录|交易|明细)?)(?:$|[:(]|\d)/.test(lead)&&(!val('date')||compact(val('date'))===lead)){
   const m=(/^(?:合计笔数|交易笔数|总笔数):?$/.test(lead)?lead+compact(fields[1]):lead).match(/^(?:合计笔数:?|交易笔数:?|总笔数:?|共(?:计)?)(\d+)笔?/);
   if(m){
    if(declaredCount!==null&&declaredCount!==+m[1])fail('合计笔数互相冲突',line);
    declaredCount=+m[1];
   }
   continue;
  }
  if((!val('date')||compact(val('date'))===lead)&&/^(?:账号:|卡号:|帐号:|账户名称:|开户行:|交易币种:|币种:|打印日期:|打印时间:|查询时间:|查询区间:|起止日期:|账户类型:|户名:|本方卡号:|(?:中国)?[\u4e00-\u9fa5]{0,10}银行.{0,15}(?:明细|交易流水|对账单))/.test(lead)){
   metadata(r,line);continue
  }
  if(r.slice(c.length).some(v=>str(v)))fail('数据行比表头多出内容，请检查分隔符或列错位',line);
  const date=checkDate(val('date'),line);
  if(has('account'))setAccount(val('account'),line);
  if(has('bank'))setBank(val('bank'),line);
  if(has('cur'))checkCurrency(val('cur'),line);
  const dir=has('dir')?parseDir(val('dir'),line):0;
  let amount=0;
  if(pair){
   const out=cents(val('out'),line,true),inc=cents(val('inc'),line,true);
   if((out!==0&&inc!==0)||inc<0||/\+/.test(val('out'))&&out>0)fail('收入与支出金额冲突',line);
   amount=inc||-Math.abs(out);
   if(dir&&dir!==Math.sign(amount))fail('借贷方向与金额列不符',line)
  }else{
   const t=val('amt'),n=cents(t,line);
   const pos=/\+/.test(t);
   if(dir){
    if(dir>0&&n<0||dir<0&&pos)fail('金额正负号与收支方向矛盾',line);
    amount=dir*Math.abs(n);
   }else{
    if(n<0||pos)signSeen=true;
    if(n>0&&!pos)unsignedPositive=true;
    amount=n
   }
  }
  if(!amount)fail('交易金额为空或为零，无法判定收支',line);
  const balance=has('bal')?cents(val('bal'),line):null;
  const type=val('typ')||(amount<0?'银行支出':'银行入账');
  const party=val('who')||type;
  let ref=compact(val('ref')).replace(/^['`]/,'');
  if(empty(ref)||/^0+$/.test(ref))ref='';
  if(ref&&(/^[+-]?\d+(?:\.\d+)?[Ee][+-]?\d+$/.test(ref)||/^[=+@]/.test(ref)||ref.length>128))fail('流水编号异常或精度已丢失',line);
  if(ref){
   if(refs.has(ref))fail('存在重复的流水编号，请先确认原文件',line);
   refs.set(ref,true);
  }
  if(type.length>80||party.length>256)fail('摘要过长或列错位',line);
  rows.push({date,amount,balance,type,party,ref});
 }
 if(!rows.length)fail('没有找到有效的交易行');
 if(declaredCount!==null&&rows.length!==declaredCount)fail('实际明细笔数与文件汇总不符');
 if(unsignedPositive&&!signSeen&&!has('dir')&&!pair)fail('全部金额都是无符号正数，请补充收支方向列或改用收入和支出两列');
 const chronological=(a,b)=>a.date<=b.date&&(!has('bal')||a.balance===b.balance-b.amount);
 const asc=rows.every((a,i)=>i===0||chronological(rows[i-1],a));
 const desc=rows.every((a,i)=>i===0||chronological(a,rows[i-1]));
 if(!asc&&!desc)fail('日期排序不连续或余额与相邻交易金额不一致，请使用单张卡的完整原始明细');
 if(!asc)rows.reverse();
 return {rows,start:rows[0].date,end:rows[rows.length-1].date,bank,account}
}

// Local-only reader for the CMB bilingual CNY account statement (openhtmltopdf).
// No PDF rendering, external fetch, code execution or OCR. Reject unfamiliar layouts.
async function parseCmbPdf(bytes) {
  const bad=(s='暂时无法识别此银行版式。请使用与之前相同格式的原始人民币流水 PDF，不支持扫描件或加密文件。')=>{throw new Error(s)};
  const check=(ok,s)=>{if(!ok)bad(s)};
  const match=(s,re)=>re.exec(s)||bad();
  check(bytes instanceof Uint8Array&&bytes.length>200&&bytes.length<=8*1024*1024,'请选择 8 MB 以内的银行流水 PDF。');
  const binary=a=>{let s='';for(let i=0;i<a.length;i+=8192)s+=String.fromCharCode(...a.subarray(i,i+8192));return s};
  const pdf=binary(bytes);
  check(/^%PDF-1\.[4-7][\r\n]/.test(pdf));
  const xref=+match(pdf.slice(-512),/startxref\s+(\d+)\s+%%EOF\s*$/)[1];
  const xs=pdf.slice(xref);
  const head=match(xs,/^xref\s+0\s+(\d+)[ \t]*\r?\n/);
  const count=+head[1];
  check(count>8&&count<=4096&&xs.length<=160000);
  const trailer=xs.indexOf('trailer');
  check(trailer>0&&!/\/(?:Encrypt|Prev|XRefStm)\b/.test(xs.slice(trailer)));
  const table=xs.slice(head[0].length,trailer).trim().split(/\r?\n/);
  check(table.length===count);
  const offsets=[0];
  for(let i=1;i<count;i++)offsets[i]=+match(table[i],/^(\d{10}) 00000 n\s*$/)[1];
  const order=offsets.slice(1).sort((a,b)=>a-b);
  order.push(xref);
  const limits=new Map();
  for(let i=0;i<order.length-1;i++){
    check(order[i]>0&&order[i]<order[i+1]);
    limits.set(order[i],order[i+1]);
  }
  const obj=id=>{
    const off=offsets[id];
    check(!!off);
    const s=pdf.slice(off,limits.get(off)).trim();
    const m=match(s,/^(\d+) 0 obj\s+<</);
    check(+m[1]===id&&s.endsWith('endobj'));
    return s.slice(m[0].length-2,-6).trim();
  };
  const ref=(s,k)=>+match(s,new RegExp('/'+k+'\\s+(\\d+) 0 R\\b'))[1];
  const refs=(s,k)=>{
    const r=match(s,new RegExp('/'+k+'\\s*\\[([^\\]]+)\\]'))[1];
    check(r.replace(/\b\d+ 0 R\b/g,'').trim()==='');
    return Array.from(r.matchAll(/\b(\d+) 0 R\b/g),a=>+a[1]);
  };
  const root=obj(ref(xs.slice(trailer),'Root')),tree=obj(ref(root,'Pages'));
  const pages=refs(tree,'Kids');
  check(pages.length===+match(tree,/\/Count\s+(\d+)\b/)[1]&&pages.length>0&&pages.length<=180&&new Set(pages).size===pages.length);
  let budget=8*1024*1024;
  async function stream(id){
    const s=obj(id),h=match(s,/^<<[^<>]{1,512}>>\s*stream\r?\n/)[0];
    const len=+match(h,/\/Length\s+(\d+)\b/)[1],at=h.length+len;
    check(len>0&&len<=256*1024&&/^\r?\nendstream$/.test(s.slice(at)));
    const data=s.slice(h.length,at);
    if(!/\/Filter\b/.test(h)){check((budget-=len)>=0);return data}
    check(/\/Filter\s*\/FlateDecode\b/.test(h));
    check(typeof DecompressionStream==='function','当前环境不支持 PDF 解压。请更新系统 WebKit，或导入银行 CSV。');
    const rd=new Blob([Uint8Array.from(data,c=>c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
    let out='';
    try{
      for(;;){
        const {done,value}=await rd.read();
        if(done)break;
        if((budget-=value.length)<0||out.length+value.length>262144){rd.cancel().catch(()=>{});bad()}
        out+=binary(value);
      }
    }catch{bad('PDF 数据不完整，未导入任何记录。')}
    return out;
  }
  const fonts=new Map();
  async function loadFont(id){
    if(fonts.has(id))return fonts.get(id);
    check(fonts.size<8);
    const font=obj(id);
    check(/\/Encoding\s*\/Identity-H\b/.test(font));
    const cmap=await stream(ref(font,'ToUnicode'));
    const map=new Map();
    for(const r of cmap.matchAll(/^<([\da-f]{4})>\s+<([\da-f]{4})>\s+<([\da-f]{4})>\s*$/gim)){
      const [lo,hi,u]=r.slice(1).map(x=>parseInt(x,16));
      check(lo<=hi&&u+hi-lo<=65535);
      for(let n=lo;n<=hi;n++){
        check(!map.has(n));map.set(n,String.fromCharCode(u+n-lo));
      }
    }
    check(map.size>0);
    fonts.set(id,map);
    return map;
  }
  function decode(s,map){
    check(s.length<=4096);
    let b;
    if(/^<(?:[\da-f]{4})+>$/i.test(s)){
      b=s.slice(1,-1).replace(/../g,h=>String.fromCharCode(parseInt(h,16)));
    }else{
      check(s.startsWith('(')&&s.endsWith(')'));
      b=s.slice(1,-1).replace(/\\(.)/gs,(_,c)=>'()\\'.includes(c)?c:bad());
    }
    check(b.length%2===0);
    let t='';
    for(let i=0;i<b.length;i+=2)t+=map.get(b.charCodeAt(i)*256+b.charCodeAt(i+1))??bad();
    check(!/[\u0000-\u001f\ufffd]/.test(t));
    return t.trim();
  }
  function cents(s){
    const m=match(s,/^(-?)(\d{1,3}(?:,\d{3})*|\d+)\.(\d{2})$/);
    const n=Number(m[2].replace(/,/g,'')+m[3]);
    check(Number.isSafeInteger(n));
    return m[1]?-n:n;
  }
  function date(s){
    check(/^20\d\d-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s);
    return s;
  }
  const rows=[];
  let start,end,account;
  for(let idx=0;idx<pages.length;idx++){
    const page=idx+1,pg=obj(pages[idx]),ids=refs(pg,'Contents');
    check(ids.length===2&&/\/Type\s*\/Page\b/.test(pg));
    const fs=obj(ref(obj(ref(pg,'Resources')),'Font'));
    const f1=await loadFont(ref(fs,'F1')),f2=await loadFont(ref(fs,'F2'));
    const foot=await stream(ids[0]);
    const seq=match(foot,/540 30 Td\r?\n(.{1,128}) Tj\r?\nET/)[1];
    check(decode(seq,f2)===page+'/'+pages.length,'页码不连续，请使用完整的银行原始 PDF。');
    const text=await stream(ids[1]),cells=[];
    for(const m of text.matchAll(/BT\n\/F1 [\d.]+ Tf\n1 0 0 1 ([\d.]+) ([\d.]+) Tm\n([^\r\n]{1,4096}) Tj\nET\n/g)){
      cells.push({x:+m[1],y:+m[2],t:decode(m[3],f1)});
    }
    check(cells.length>13&&cells.length===(text.match(/^BT$/gm)||[]).length&&cells.length===(text.match(/ Tj$/gm)||[]).length);
    if(!idx){
      check(cells.some(c=>c.t==='招商银行交易流水'));
      const period=cells.map(c=>c.t.match(/^(20\d\d-\d\d-\d\d)\s*--\s*(20\d\d-\d\d-\d\d)$/)).filter(Boolean);
      check(period.length===1);
      const acct=cells.filter(c=>/^[^\d]*[：:]\s*\d{15,19}$/.test(c.t));
      check(acct.length===1,'未能识别银行流水中的账户信息。');
      account=acct[0].t.match(/\d{15,19}$/)[0];
      start=date(period[0][1]);end=date(period[0][2]);check(start<=end);
    }
    const key=cells.findIndex(c=>c.t==='记账日期');
    const header=['记账日期','货币','交易金额','联机余额','交易摘要','对手信息','Date','Currency','Transaction','Amount','Balance','Transaction Type','Counter Party'];
    check(key>=0&&header.every((t,j)=>cells[key+j]?.t===t));
    const xsCol=cells.slice(key,key+6).map(c=>c.x);
    check([36,98.7,156.3,234.7,307.9,417.6].every((v,j)=>Math.abs(v-xsCol[j])<1));
    const col=(i,j)=>!!cells[i]&&Math.abs(cells[i].x-xsCol[j])<0.25;
    let i=key+header.length;
    check(i<cells.length);
    while(i<cells.length){
      const y=cells[i].y;
      check([0,1,2,3,4].every(j=>col(i+j,j)&&Math.abs(cells[i+j].y-y)<0.25));
      const [d,cur,a,b,type]=cells.slice(i,i+5).map(c=>c.t);
      check(cur==='CNY'&&type&&date(d)>=start&&d<=end);
      i+=5;
      let party='';
      while(col(i,5)){check(Math.abs(cells[i].y-y)<20);party+=cells[i++].t}
      check(party.length>0&&party.length<=240);
      const amount=cents(a),balance=cents(b),prev=rows[rows.length-1];
      if(prev){
        check(prev.date<=d,'流水顺序异常，导入已取消。');
        check(prev.balance+amount===balance,'相邻流水金额与余额不一致，导入已取消。');
      }
      rows.push({date:d,amount,balance,type,party,page});
    }
  }
  return {rows,start,end,account};
}

const BANK_DOMAIN='year-by-year/public/bank/v1';
async function bankDigest(value){
 if(!globalThis.crypto?.subtle)throw Error('当前环境无法生成本地交易标记。请更新系统 WebKit 或使用新版浏览器。');
 const bytes=new TextEncoder().encode(BANK_DOMAIN+'|'+JSON.stringify(value));
 const ans=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
 return Array.from(ans,b=>b.toString(16).padStart(2,'0')).join('');
}
function cleanParty(row){
 const generic={'信用卡还款':'信用卡还款','掌上生活还款':'掌上生活还款','汇入汇款':'汇入款项','银联代付':'代付入账','代发工资':'工资入账','账户结息':'存款利息','一网通支付鼓励金':'支付奖励'};
 if(Object.hasOwn(generic,row.type))return generic[row.type];
 let name=row.party.replace(/\s*[0-9A-Za-z*＊/\-]{5,}\s*$/g,'').replace(/（个体工商户）?/g,'').replace(/[0-9]{4,}/g,'＊').trim();
 if(!name||name.length<=3||/[<>&@]|https?:/i.test(name))return row.amount<0?'个人收款方':'个人付款方';
 return name.slice(0,32)
}
function ledger(icons){
'use strict';
const root=document.getElementById('finance'),{cats,normalize,merge}=common();

const kinds=['商户消费','扫码付款','转账','红包及群收款','其他支出','退款到账','其他入账','中性交易'],colors=['#8e8e93','#ac8e68','#ff3b30','#e39d46','#007aff','#51a5ff','#5856d6','#34c759','#ff9500','#32ade6','#af52de','#ff2d55','#30b0c7','#6dccc6','#bc8be5','#669d83','#977856','#9fa7ba'];
const $=id=>document.getElementById(id),esc=s=>String(s).replace(/[<>&"']/g,a=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[a]));
const ico=(n,size=17,cl='')=>`<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" width="${size}" height="${size}" class="${cl}">${(icons[n]||icons.Info).map(([tag,attrs])=>`<${tag} ${Object.entries(attrs).map(([k,v])=>`${k}="${esc(v)}"`).join(' ')}/>`).join('')}</svg>`;
const btn=(a,txt,v='',cl='btn',ttl='',dis=false)=>`<button type="button" data-a="${a}" data-v="${esc(v)}" class="${cl}" ${ttl?`aria-label="${esc(ttl)}" title="${esc(ttl)}"`:''} ${dis?'disabled':''}>${txt}</button>`;
const opts=(a,v)=>a.map(([val,txt])=>`<option value="${esc(val)}" ${String(val)===String(v)?'selected':''}>${esc(txt)}</option>`).join('');
const sel=(id,a,v,label,cl='')=>`<select id="${id}" class="${cl}" aria-label="${label}">${opts(a,v)}</select>`;
function emptyBook(){
 return {schema:12,limit:100000,adds:[],rules:[],changes:{},refundLinks:{},
  bank:{accounts:{},route:{},proof:{},allow:{},actions:{},bRefund:{},origins:{},list:[],start:'',end:''}};
}
let db=emptyBook(),undo=[],all=[],toast='',timer,stored=true,busy=false;
const valid=r=>Array.isArray(r)&&(r.length===7||(r[7]==="wechat"&&r.length===9&&r[1]===5&&/^[a-z0-9]{14}$/.test(r[8]))||(r[7]==="alipay"&&(r.length===8||r.length===9&&r[1]===5&&/^[a-z0-9]{14}$/.test(r[8]))))&&Number.isSafeInteger(r[0])&&Number.isInteger(r[1])&&kinds[r[1]]&&typeof r[2]==='string'&&Number.isSafeInteger(r[3])&&Number.isSafeInteger(r[4])&&r[3]>=r[4]&&r[4]>=0&&Number.isInteger(r[5])&&cats[r[5]]&&/^[\da-z]{14}$/.test(r[6]);
function validate(o){if(!o||!Array.isArray(o.adds)||!o.adds.every(valid)||!Number.isInteger(o.limit)||o.limit<100||!o.changes||!Object.entries(o.changes).every(([k,v])=>/^[\da-z]{14}$/.test(k)&&Number.isInteger(v)&&cats[v])||!Array.isArray(o.rules)||!o.rules.every(p=>Array.isArray(p)&&typeof p[0]==='string'&&Number.isInteger(p[1])&&cats[p[1]]))throw Error('备份格式不正确');if(new Set(o.adds.map(r=>r[6])).size!==o.adds.length)bkFail();if(o.bank)checkBook(o.bank);
 if(o.schema>12||o.refundLinks&&Object.entries(o.refundLinks).some(([k,v])=>!(/^[a-z0-9]{14}$/.test(k)&&(v===''||/^[a-z0-9]{14}$/.test(v)))))bkFail();
 return o}
const bankKey=x=>'b'+x.id.slice(0,13);
const bkDate=d=>d.slice(2).replace(/-/g,'');
const bkFmt=n=>'¥'+(n/100).toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const bkFail=()=>{throw Error('对账备份不完整，未修改原账本')};
const routeName=s=>String(s||'').normalize('NFKC').replace(/\s|股份有限公司|有限责任公司|\(中国\)/g,'').replace(/^中国(?=(工商|农业|建设|邮政储蓄|民生|光大|银行银行))/,'').replace(/(储蓄卡|借记卡|信用卡|贷记卡)$/,'').replace(/银行$/,'');
const cardRoute=(name,tailHash,kind)=>routeName(name)+'|'+(kind==='信用卡'?'C':'D')+'|'+tailHash;
function fixAccounts(b){
 for(const k of ['accounts','route','proof','actions','allow','origins','bRefund']){
  b[k]??={};
  if(typeof b[k]!=='object'||Array.isArray(b[k]))bkFail()
 }
 return b
}
const routeIsOk=v=>typeof v==='string'&&/^[\u3400-\u9fffA-Za-z .·()]{1,45}\|[CD]\|[a-f0-9]{64}$/.test(v);
const maskText=(s,lim=26)=>String(s||'').replace(/[\r\n\t<>]/g,'').replace(/\d{4,}/g,'＊').slice(0,lim);
const lineCode=r=>String(r[0]).padStart(10,'0').slice(0,6);
const methods=r=>r[7]==='alipay'?'alipay':r[7]==='bank'?'bank':'wechat';
function bankLine(x){return x.account}
function descriptiveBankKind(t){return /工资|薪酬|奖金|结息|利息|分红|鼓励金|奖励|劳务费|薪金/.test(t)}
function checkBook(b){
 const iso=v=>typeof v==='string'&&/^20\d\d-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
 const id64=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
 if(!b||'tag' in b||'tag4' in b||!b.accounts||!b.proof||!b.actions||!Array.isArray(b.list)||b.list.length>50000)bkFail();
 if(b.list.length?(!iso(b.start)||!iso(b.end)||b.start>b.end):(b.start!==''||b.end!==''||Object.keys(b.accounts).length))bkFail();
 fixAccounts(b);
 const ids=new Set(),keys=new Set(),routes=new Set(),identity=new Map();
 for(const [k,spans] of Object.entries(b.origins)){
  if(!b.accounts[k]||!Array.isArray(spans)||spans.some(a=>!Array.isArray(a)||a.length!==2||!iso(a[0])||!iso(a[1])||a[0]>a[1]))bkFail()
 }
 for(let [tag,obj] of Object.entries(b.accounts)){
  if(obj.full&&!id64(obj.full))bkFail();
  if(!id64(tag)||!routeIsOk(obj.key)||typeof obj.title!=='string'||obj.title.length>56||routes.has(obj.key))bkFail();
  routes.add(obj.key)
 }
 for(let x of b.list){
  if(!id64(x.id)||!b.accounts[bankLine(x)]||!id64(bankLine(x))||ids.has(x.id)||keys.has(bankKey(x))||!Number.isSafeInteger(x.amount)||!iso(x.date)||x.date<b.start||x.date>b.end||typeof x.name!=='string'||x.name.length>55||typeof x.type!=='string'||x.type.length>65)bkFail();
  for(const item of [x.id,...(x.aliases||[])]){
   if(!id64(item)||(identity.has(item)&&identity.get(item)!==x.id))bkFail();
   identity.set(item,x.id)
  }
  ids.add(x.id);keys.add(bankKey(x))
 }
 for(let [k,v] of Object.entries(b.actions))if(!ids.has(k)||!['skip','pay','wait','in','repay','reset'].includes(v))bkFail();
 for(let [k,v] of Object.entries(b.proof))if(!/^[a-z0-9]{14}$/.test(k)||!['pay','refund','closed','repay','income'].includes(v))bkFail();
 for(let [k,v] of Object.entries(b.route))if(!/^[a-z0-9]{14}$/.test(k)||!routeIsOk(v))bkFail();
 for(let [k,v] of Object.entries(b.allow))if(!ids.has(k)||typeof v!=='string')bkFail();
 for(let [k,v] of Object.entries(b.bRefund))if(!ids.has(k)||(v&&!ids.has(v)))bkFail();
 return b
}
function mergeBook(a,c,preferNew){
 if(!c)return a;checkBook(c);
 const items=new Map(a.list.map(x=>[x.id,x]));
 for(let x of c.list){
  const old=items.get(x.id);
  if(old&&(old.date!==x.date||old.amount!==x.amount||old.type!==x.type||bankLine(old)!==bankLine(x)))bkFail();
  if(!old)items.set(x.id,x);
  else if(x.aliases||old.aliases)items.set(x.id,{...old,aliases:[...new Set([...(old.aliases||[]),...(x.aliases||[])])]})
 }
 const out={...a,list:[...items.values()].sort((x,y)=>x.date.localeCompare(y.date)),start:[a.start,c.start].filter(Boolean).sort()[0]||'',end:a.end>c.end?a.end:c.end};
 for(const field of ['proof','route','accounts','allow','actions','bRefund','origins'])out[field]=preferNew?{...a[field],...c[field]}:{...c[field],...a[field]};
 for(const tag of Object.keys(out.accounts)){
  const l=a.accounts[tag],r=c.accounts[tag];
  if(l&&r&&(l.key!==r.key||(l.full&&r.full&&l.full!==r.full)))bkFail();
  if(l?.full||r?.full)out.accounts[tag]={...out.accounts[tag],full:l?.full||r.full};
  const parts=[...(a.origins[tag]||[]),...(c.origins[tag]||[])].sort((u,v)=>u[0].localeCompare(v[0]));
  const spans=[];
  for(const [start,end] of parts){
   const last=spans.at(-1);
   if(!last||Date.parse(start)-Date.parse(last[1])>86400000)spans.push([start,end]);
   else if(last[1]<end)last[1]=end
  }
  out.origins[tag]=spans
 }
 return checkBook(out)
}
async function sheetAsLedger(parsed,bank,last4,kind,fromPdf=false){
 const {rows,start,end}=parsed;
 const tail=await bankDigest(['suffix',last4]),key=cardRoute(bank,tail,kind);
 if(!routeIsOk(key))throw Error('请填写有效的银行名称和卡号末四位。');
 const existing=Object.keys(db.bank.accounts).find(t=>db.bank.accounts[t].key===key);
 const tag=existing||(fromPdf?await bankDigest(['account',parsed.account]):await bankDigest(['bank',key]));
 const knownFull=db.bank.accounts[tag]?.full;
 const full=fromPdf||/^\d{6,}$/.test(parsed.account)?await bankDigest(['account',parsed.account]):knownFull;
 if(knownFull&&full!==knownFull)throw Error('检测到卡尾相同、卡号不同。不能将两张卡混合导入。');
 const title=existing?db.bank.accounts[tag].title:routeName(bank)+'银行 · '+kind+' '+(Object.keys(db.bank.accounts).length+1);
 const used=new Set(),list=[],freq=new Map(),weak=new Set();
 const lookup=new Map();
 for(const x of db.bank.list)for(const k of [x.id,...(x.aliases||[])])lookup.set(k,x.id);
 for(const r of rows){
  const type=maskText(r.type||'其他',55),name=cleanParty({...r,type})||type;
  const weakKey=[tag,r.date,r.amount,type,name],abstract=JSON.stringify(weakKey);
  let id,ordinal=(freq.get(abstract)||0)+1;freq.set(abstract,ordinal);
  const keys=[];
  if(r.balance!=null)keys.push(await bankDigest(['txn',tag,r.date,r.amount,r.balance,r.type]));
  if(r.ref)keys.push(await bankDigest(['ref',tag,r.ref]));
  const matches=new Set(keys.map(k=>lookup.get(k)).filter(Boolean));
  if(matches.size>1)throw Error('流水号与余额指向不同记录，请核对导出文件。');
  if(keys.length)id=[...matches][0]||keys[0];
  else {id=await bankDigest(['weak',...weakKey,ordinal]);weak.add(id)}
  if(used.has(id))throw Error('文件中有无法区分的重复记录，请核对银行原表。');
  used.add(id);
  list.push({id,date:r.date,amount:r.amount,type,name,account:tag,aliases:keys.filter(k=>k!==id),...(weak.has(id)?{weak:true}:{})})
 }
 return {accounts:{[tag]:{key,title,...(full?{full}:{})}},origins:{[tag]:[[start,end]]},start,end,list,proof:{},actions:{},weakCount:weak.size,cardTitle:title}
}
function bindFacts(rows){
 const tidy=x=>String(x??'').replace(/\s/g,'');
 const idx=rows.findIndex(row=>row.some(x=>['支付方式','收/付款方式','收付款方式','付款方式'].includes(tidy(x)))&&row.some(x=>['交易单号','交易订单号','交易号'].includes(tidy(x))));
 if(idx<0)return [];
 const h=rows[idx].map(tidy),wx=h.includes('交易类型')&&h.includes('交易单号')&&!h.includes('交易分类'),col=(...labels)=>h.findIndex(k=>labels.includes(k));
 const data=[];
 for(const r of rows.slice(idx+1)){
  const id=String(r[col('交易单号','交易订单号','交易号')]||'').trim(),mode=tidy(r[col('支付方式','收/付款方式','收付款方式','付款方式')]);
  const cards=Array.from(mode.matchAll(/([\u4e00-\u9fffA-Za-z]+?银行)(储蓄卡|信用卡|借记卡|贷记卡)?[（(]?(?:尾号)?(?:\*+)?(\d{4})[）)]/g));
  if(!id||cards.length!==1)continue;
  const [,bank,card,last4]=cards[0],status=tidy(r[col('当前状态','交易状态')]),kind=tidy(r[col('交易分类','交易类型','分类')]),sign=tidy(r[col('收/支','收支','收/支类型')]);
  const product=String(r[col('商品说明','商品名称','商品')]??'').trim();
  const group=String(r[col('交易分类','分类')]??'').trim();
  const refund=wx?sign==='收入'&&/退款/.test(kind):aliDisposition(sign,status,group,product).credit;
  const key=wx?common().hashid(id):'a'+common().hashid((refund?'ali:credit:':'ali:pay:')+id).slice(1);
  data.push({key,bank,card:/信用|贷记/.test(card)?'信用卡':'储蓄卡',last4,info:refund?'refund':/还款/.test(status)?'repay':/关闭/.test(status)?'closed':sign==='收入'?'income':'pay'})
 }
 return data
}
async function checkFacts(flags){
 const proof={},route={},known=new Map();
 for(const f of flags){
  if(!known.has(f.last4))known.set(f.last4,await bankDigest(['suffix',f.last4]));
  const t=cardRoute(f.bank,known.get(f.last4),f.card);
  if(!routeIsOk(t))continue;
  if((route[f.key]&&route[f.key]!==t)||(db.bank.route[f.key]&&db.bank.route[f.key]!==t))throw Error('同一平台单号的银行卡不一致，请核对导出文件。');
  proof[f.key]=f.info;route[f.key]=t
 }
 return {proof,route}
}
function bankModel(book,base){
 fixAccounts(book);
 const exact=new Map(),possible=new Map(),groups=new Map(),platformHits=new Set(),cross=new Map();
 const add=(m,k,v)=>{if(!m.has(k))m.set(k,[]);m.get(k).push(v)};
 const repayment=x=>x.amount<0&&/还款|还贷|归还贷款/.test(x.type);
 const personalTransfer=x=>x.amount>0&&/还款|还贷/.test(x.type)||/本人互转|账户互转|同名转账|转入理财|转出理财|定活互转|取现|ATM取款|理财申购/.test(x.type);
 const back=x=>x.amount>0&&/退[款货回费]|撤销|冲正|退汇/.test(x.type);
 const code=x=>bkDate(x.date)+'/'+x.amount;
 const bucket=x=>book.accounts[bankLine(x)].key+'/'+code(x);
 for(const x of book.list){
  if(!repayment(x)&&!personalTransfer(x))add(groups,bucket(x),x);
  add(cross,[bankLine(x),code(x),x.name].join('/'),x)
 }
 for(const r of base){
  const flag=book.proof[r[6]],credit=r[1]===5||r[1]===6||r[1]===7&&(flag==='refund'||flag==='income');
  const s=lineCode(r)+'/'+(credit?r[3]:-r[3]);
  if(flag&&(r[1]!==7||flag==='repay'||(r[2]==='交易关闭'&&r[4]>0))){
   const token=book.route[r[6]];
   if(token)add(exact,token+'/'+s,r)
  }
  if(r[1]<7)add(possible,s,r)
 }
 const entries=book.list.map((x,i)=>{
  const same=groups.get(bucket(x))||[],strong=exact.get(bucket(x))||[],hints=(possible.get(code(x))||[]).filter(r=>!book.proof[r[6]]||!book.route[r[6]]||book.route[r[6]]===book.accounts[bankLine(x)].key);
  const peers=cross.get([bankLine(x),code(x),x.name].join('/'));
  const risk=peers.length>1&&peers.some(z=>!!z.weak!==!!x.weak||z.type!==x.type);
  const isRefund=back(x),incoming=x.amount>=0&&!isRefund,repay=repayment(x),move=personalTransfer(x);
  const match=!!same.length&&same.length===strong.length&&!repay&&!move;
  const action=book.actions[x.id]||'reset',signature=common().hashid(hints.map(r=>r[6]).concat(peers.map(z=>z.id)).sort().join('|'));
  const confirmed=book.allow[x.id]===signature;
  let status=match?'linked':repay?'repay':move?'skip':incoming?(hints.length||risk?'wait':'in'):isRefund?((hints.length||risk)&&!confirmed&&!book.bRefund[x.id]?'wait':'refund'):'wait';
  // Strong evidence suppresses a previously booked item regardless of import order.
  if(action==='skip')status='skip';
  else if(action==='wait')status='wait';
  else if(action==='repay'&&x.amount<0)status='repay';
  else if(action==='pay'&&x.amount<0||action==='in'&&incoming){
   if(match)status='linked';
   else if((hints.length||risk)&&!confirmed)status='wait';
   else status=action
  }
  if(status==='linked')for(const r of strong)platformHits.add(r[6]);
  const conflict=(action==='pay'||action==='in')&&status!==action;
  return {...x,i,status,group:same.length,match,hits:match?strong:[],hints:match||repay?[]:hints,
    reason:match?book.proof[strong[0][6]]:'',signature,risk,conflict,isRefund,incoming,
    suggest:/台球|羽毛球|运动馆/.test(x.name)?11:common().classify(x.name,'','商户消费')}
 });
 const extra=[],byId=new Map();
 for(const x of entries){
  const kind={pay:0,in:6,repay:4,refund:5,skip:7}[x.status];
  if(kind===undefined)continue;
  const line=[Number(bkDate(x.date)+'0000'),kind,x.status==='repay'?'银行还款':x.name,Math.abs(x.amount),0,kind===0?x.suggest:0,bankKey(x),'bank'];
  byId.set(x.id,line);extra.push(line)
 }
 for(const x of entries.filter(z=>z.status==='refund')){
  const target=book.bRefund[x.id],to=byId.get(target);
  if(!to||to[1]!==0||to[0]>Number(bkDate(x.date)+'0000')||to[3]-to[4]<x.amount)continue;
  if(bankLine(x)!==bankLine(book.list.find(z=>z.id===target)))continue;
  to[4]+=x.amount;x.linkedRefund=target
 }
 return {entries,extra,platformHits,byId}
}
function describeAccount(id){return db.bank.accounts[id]?.title||'银行卡'}
let awaitingSheet=null,rfIndex=0,rfOpen=false,refundState=null,rfPicked='',rfPickPage=0;
const stateId='yy-open-v1.4';
function resetBankPreview(){awaitingSheet=null;bankDraft=null}
function bankError(e){bankNote='未导入。'+(e.message||'请检查银行文件。');resetBankPreview()}
async function prepareStatement(parsed,name,last,kind,pdf){
 const fresh=await sheetAsLedger(parsed,name,last,kind,pdf);
 const old=new Set(db.bank.list.map(x=>x.id)),diff=fresh.list.filter(x=>!old.has(x.id));
 const next=mergeBook(db.bank,fresh,false);
 const view=bankModel(next,db.adds),newSet=new Set(diff.map(x=>x.id));
 const counts=t=>view.entries.filter(x=>newSet.has(x.id)&&x.status===t).length;
 bankNote=fresh.cardTitle+' · '+fresh.start+' 至 '+fresh.end+'，识别 '+fresh.list.length+' 笔。跳过重复 '+(fresh.list.length-diff.length)+' 笔。';
 const knownCounts=new Map(db.bank.list.map(x=>[x.id,x.aliases?.length||0]));
 const newInfo=JSON.stringify(next.origins)!==JSON.stringify(db.bank.origins)||next.list.some(x=>x.aliases?.length&&x.aliases.length>(knownCounts.get(x.id)||0))||Object.keys(next.accounts).some(tag=>next.accounts[tag].full&&!db.bank.accounts[tag]?.full);
 if(!diff.length&&!newInfo){bankNote+='没有新增记录，账本未改变。';resetBankPreview();return}
 if(newInfo)bankNote+='可补充核对依据，不重复增加金额。';
 bankNote+='新增 '+diff.length+' 笔，其中平台已有 '+counts('linked')+' 笔，待确认 '+counts('wait')+' 笔。';
 if(fresh.weakCount)bankNote+=' 部分记录无余额及流水号，将按同卡、日期、金额、摘要、对手方和出现次数去重。若文件部分重叠，请核对同额笔数。';
 bankDraft={fresh,ids:[...newSet]};awaitingSheet=null
}
async function readBank(file,rows){
 if(busy)return;
 busy=true;resetBankPreview();bankNote='正在本机核对流水…';revealBank();
 try{
  if(rows){
   const parsed=parseBankSheet(rows);awaitingSheet=parsed;
   bankNote='已识别银行表格，共 '+parsed.rows.length+' 笔。请核对银行和卡片，重复导入时应选用相同信息。';
  }else{
   if(!file.size||file.size>8388608)throw Error('请选择 8 MB 以内的银行流水 PDF。');
   const parsed=await parseCmbPdf(new Uint8Array(await file.arrayBuffer()));
   await prepareStatement(parsed,'招商银行',parsed.account.slice(-4),'储蓄卡',true)
  }
 }catch(e){bankError(e)}
 finally{busy=false;revealBank()}
}
function sheetForm(){
 if(!awaitingSheet)return '';
 const b=awaitingSheet,tail=String(b.account||'').replace(/\D/g,'').slice(-4);
 return '<form class="bkOps" id="sheetForm"><input id="siName" aria-label="银行全称" required maxlength="36" placeholder="银行全称" value="'+esc(b.bank||'')+'"><input type="text" id="siLast" aria-label="卡号末四位" maxlength="4" inputmode="numeric" pattern="[0-9]{4}" required placeholder="卡号末四位" value="'+(tail.length===4?tail:'')+'">'+sel('siKind',[['储蓄卡','储蓄卡'],['信用卡','信用卡']],'储蓄卡','卡类型')+'<button class="btn primary" type="submit">预览核对</button>'+btn('bkCancel','取消')+'</form><small>按银行、卡类型和尾号区分账户。同一家银行同类卡尾号相同请勿混用。请勿填写完整卡号。</small>'
}
async function confirmSheet(){
 if(!awaitingSheet||busy)return;
 const name=$('siName').value.trim(),tail=$('siLast').value.trim(),kind=$('siKind').value;
 if(!name||!/^\d{4}$/.test(tail))return msg('请输入正确的银行名称及末四位');
 if(awaitingSheet.bank&&routeName(name)!==routeName(awaitingSheet.bank))return msg('银行名称与文件不一致，请核对');
 const detected=String(awaitingSheet.account||'').replace(/\D/g,'').slice(-4);
 if(detected.length===4&&detected!==tail)return msg('尾号与文件不符，未导入');
 busy=true;
 try{await prepareStatement(awaitingSheet,name,tail,kind,false)}catch(e){bankError(e)}
 finally{busy=false;revealBank()}
}
function adoptBank(){
 if(!bankDraft||busy)return;
 const updated=mergeBook(db.bank,bankDraft.fresh,false);
 backup();db.bank=updated;resetBankPreview();bankNote='已保存。待确认流水未计入统计，银行还款不计入消费。';bankOffset=0;update();chooseLatest();bankView=recon.entries.some(x=>x.status==='wait')?'wait':'';committed('已加入账单核对')
}
function confirmStandaloneRefund(i){
 const x=recon.entries[i];
 if(!x||busy||x.status!=='wait'||!x.isRefund||x.match)return;
 if(!window.confirm('确认这是一笔独立的银行退款，平台没有重复记录？确认后计入退款到账，关联原单后才会冲减消费。'))return;
 backup();db.bank.actions[x.id]='reset';db.bank.allow[x.id]=x.signature;update();
 if(bankView!=='all'&&!bankRows().some(z=>z.status===bankView))bankView='';
 committed('已计入独立银行退款，可在银行退款中核对原单')
}
function decideBank(i,act){
 const x=recon.entries[i];if(!x||busy||!['pay','in','repay','skip','wait','reset'].includes(act))return;
 if(act==='pay'||act==='in'){
  if(x.match)return msg('该笔已有对应的平台流水，已防止重复记账。');
  if((act==='pay'&&x.amount>=0)||(act==='in'&&!x.incoming))return;
  if((x.risk||x.hints.length||x.status==='repay')&&!window.confirm('有相近交易或还款标记，请确认这是一笔独立的收支。'))return
 }
 const c=$('bc'+i)?.value;
 backup();db.bank.actions[x.id]=act;db.bank.allow[x.id]=act==='pay'||act==='in'?x.signature:'';
 if(act!=='reset'&&act!=='wait')db.bank.bRefund[x.id]='';
 if(act==='pay'&&c!==undefined&&cats[+c])db.changes[bankKey(x)]=+c;
 bankNote='已更新核对结果，可撤销。';update();
 if(bankView!=='all'&&!bankRows().some(z=>z.status===bankView))bankView='';
 committed('已更新银行核对结果')
}

let recon=null,bankView='',bankNote='',bankDraft=null,bankOffset=0;
function bankRows(){
 return recon.entries.filter(x=>bkDate(x.date).startsWith(period)&&
 (source==='all'||source==='bank'||(x.status==='linked'&&x.hits.some(r=>channelOf(r)===source))))
}
function revealBank(){
 page='audit';drawer=false;pendingRestore=null;reset();bankOffset=0;render(true)
}
function seeAllBank(tab){
 source='all';period='';bankView=tab;revealBank()
}
function bankFilter(tab){
 bankView=bankView===tab?'':tab;bankOffset=0;render()
}
function bankReturnControl(x){
 if(x.status!=='refund')return '';
 const available=recon.entries.filter(z=>bankLine(z)===bankLine(x)&&z.status==='pay'&&z.date<=x.date&&net(recon.byId.get(z.id))>=x.amount);
 if(x.linkedRefund){const orig=recon.entries.find(z=>z.id===x.linkedRefund);return '<span>原单 '+esc(orig.date+' '+orig.name)+' · '+money(-orig.amount)+'</span>'+btn('bankDetach','撤销关联',x.i,'blue')}
 if(!available.length)return '<span>暂无同卡可冲减的独立消费。请检查平台原单是否已退款。</span>';
 return sel('orig'+x.i,[['','选择同卡原单'],...available.map(z=>[z.id,z.date+' '+z.name+' · '+money(net(recon.byId.get(z.id)))])],'','原单')+btn('bankAttach','确认关联',x.i)
}
function applyBankRefund(i,detach){
 const x=recon.entries[i],id=detach?'':$('orig'+i)?.value;
 if(x?.status!=='refund'||busy)return;
 if(!detach){
  const r=recon.entries.find(z=>z.id===id);
  if(r?.status!=='pay'||r.date>x.date||bankLine(r)!==bankLine(x)||net(recon.byId.get(id))<x.amount)return msg('请选择尚可冲减的同卡原单');
  if(!window.confirm('确认这笔退款属于所选原单，并按付款日冲减 '+money(x.amount)+'？'))return
 }
 backup();db.bank.bRefund[x.id]=id;update();committed(detach?'已撤销退款关联':'已关联到原单')
}
function refundBox(){
 const missing=refundState.pending.filter(r=>scope(r,period)),manual=refundState.rows.filter(r=>scope(r,period)&&refundState.applied[r[6]]),items=[...missing,...manual];
 if(!items.length)return '';
 const n=6;
 rfIndex=Math.max(0,Math.min(rfIndex,Math.floor((items.length-1)/n)*n));
 function renderOne(r){
  const id=r[6],linked=refundState.applied[id],p=linked&&refundState.rows.find(o=>o[6]===linked);
  const options=rfPicked===id?refundCandidates(refundState.rows,r):[];
  let pick='';
  if(rfPicked===id){
   rfPickPage=Math.max(0,Math.min(rfPickPage,Math.max(0,Math.floor((options.length-1)/40)*40)));
   pick=options.length?sel('rfOrder',[['','按付款日期选择原单'],...options.slice(rfPickPage,rfPickPage+40).map(z=>[z[6],nice(z)+' '+z[2]+' · '+money(z[3])])],'','选择要冲减的原单')+btn('rfAttach','确认关联',id,'btn primary')+(options.length>40?btn('rfNext','较新订单',-40,'blue','',!rfPickPage)+btn('rfNext','更早订单',40,'blue','',rfPickPage+40>=options.length):''):'没有可冲减的原单。请确认原始付款是否已导入或已核减。'
  }
  return '<div class="bkItem"><div class="bkOps"><b>'+sourceName(r)+' '+nice(r)+' · '+money(r[3])+'</b> '+(p?'已关联 '+esc(nice(p)+' '+p[2])+btn('rfDetach','撤销关联',id,'blue'):btn('rfSelect',rfPicked===id?'收起':'选择原单',id,'blue'))+'</div>'+(pick?'<div class="bkOps">'+pick+'</div>':'')+'</div>'
 }
 return card('平台退款核对', '<p class="sm">无可验证原单 '+missing.length+' 笔，手动关联 '+manual.length+' 笔。原单可能已按付款状态扣减，只有确认尚未扣减时才需关联。相同金额不会自动匹配。</p>'+(rfOpen?items.slice(rfIndex,rfIndex+n).map(renderOne).join('')+(items.length>n?'<div class="bkPager">'+btn('rfPage','上一页',-n,'btn','',!rfIndex)+tiny((rfIndex+1)+'–'+Math.min(rfIndex+n,items.length)+' / '+items.length)+btn('rfPage','下一页',n,'btn','',rfIndex+n>=items.length)+'</div>':''):''),btn('rfToggle',rfOpen?'收起':'查看明细','','blue'))
}
function linkCredit(id,detach){
 const value=detach?'':$('rfOrder')?.value;
 if(busy)return;
 if(!detach){
  const r=refundState.pending.find(r=>r[6]===id),p=refundState.rows.find(z=>z[6]===value);
  if(!r||!canLinkRefund(p,r))return msg('请选择可关联的原单');
  if(!window.confirm('确认该笔未在原订单内冲减，且属于 '+nice(p)+' '+p[2]+'？将从付款月份扣减 '+money(r[3])+'。'))return
 }
 backup();db.refundLinks[id]=value;rfPicked='';update();committed(detach?'已撤销关联':'已冲减原单，可撤销')
}

function bankSection(){
 const items=bankRows(),b=db.bank;
 const outside=recon.entries.filter(x=>x.status==='wait').length-items.filter(x=>x.status==='wait').length;
 const totalOpen=recon.entries.filter(x=>x.status==='wait').length;
 const labels={wait:'待确认',pay:'补记消费',linked:'平台已有',repay:'还款',in:'非退款入账',refund:'银行退款',skip:'不计收支',all:'全部'};
 const set=t=>t==='all'?items:items.filter(x=>x.status===t);
 const total=t=>set(t).reduce((s,x)=>s+Math.abs(x.amount),0);
 const pay=set('pay'),todo=set('wait'),links=set('linked'),added=sum(pay.map(x=>recon.byId.get(x.id)).filter(r=>cat(r)!==1));
 const linkedKinds={pay:'平台付款',refund:'退款到账',repay:'还款',closed:'已关闭的付款',income:'入账'};
 const note=x=>{
  if(x.status==='pay')return '已补入 · '+cats[cat(recon.extra.find(r=>r[6]===bankKey(x)))];
  if(x.status==='skip')return '已保留原始流水，不计入消费';
  if(x.status==='repay')return '银行还款，不计消费';
  if(x.status==='in')return '计入非退款入账，若为本人互转可改为不计收支';
  if(x.status==='refund')return x.linkedRefund?'已按付款日冲减原单':'未关联原单，仅显示到账，不冲减消费';
  if(x.conflict)return x.status==='linked'?'后续匹配到平台订单，已取消重复补记':'发现新的相似流水，已暂停补记';
  if(x.status==='linked')return x.group>1?'同日同额的 '+x.group+' 笔按组对应，均已保留':sourceName(x.hits[0])+' · '+linkedKinds[x.reason]+'已记录';
  if(x.status==='wait'&&!x.match&&x.isRefund)return '待核实是否重复，尚未计入退款到账或冲减原单';
  return x.match?'已解除关联，待重新确认':x.hints.length?'仅日期和金额相近，需人工核对':x.amount>0?'退款尚未关联原单，暂不冲减':'未找到匹配的付款，暂不计入消费'
 };
 const line=x=>{
  const link=x.hits.length?x.hits:x.hints;
  const proof=link.length?'<div class="bkProof">'+(x.match?'平台明细中的银行卡尾号、日期、方向和金额均相符。':'以下只按日期和金额列出，不能据此认定重复。')+(x.match&&x.group>1?'银行未提供时刻，因此整组核对，不逐笔指定先后。':'')+link.map(r=>'<div>'+sourceName(r)+'　'+nice(r)+'　'+esc(r[2])+'　'+bkFmt(r[3])+(r[4]?'　已退 '+bkFmt(r[4]):'')+'</div>').join('')+'</div>':'';
  const choose=x.amount<0&&!x.match?sel('bc'+x.i,cats.map((n,j)=>[j,n]),db.changes[bankKey(x)]??x.suggest,'补记分类')+btn('bkPay',x.status==='pay'?'更新分类':'记为消费',x.i,'btn primary'):'';
  const skip=(x.isRefund&&x.status==='wait'&&!x.match?btn('bkRefund','单独计为退款',x.i):'')+
    (x.incoming&&x.status!=='in'&&!x.match?btn('bkIn','计入非退款入账',x.i):'')+
    (x.amount<0&&x.status!=='repay'&&!x.match?btn('bkRepay','记为还款',x.i):'')+
    (x.status!=='skip'&&!x.match?btn('bkSkip',x.incoming?'本人互转 / 不计收支':'不计收支',x.i):'')+bankReturnControl(x);
  const reset=Object.hasOwn(b.actions,x.id)?btn('bkReset','恢复自动判断',x.i,'blue'):'';
  const hold=x.status!=='wait'?btn('bkWait',x.status==='linked'?'解除关联':'转待确认',x.i,'blue'):'';
  const contents=proof+'<div class="bkOps">'+choose+skip+hold+reset+'</div>';
  return '<article class="bkItem"><div class="bkLine"><div class="bkWhen">'+esc(x.date)+'<small>'+esc(describeAccount(bankLine(x)))+' · '+esc(x.type)+'</small></div><div class="bkWho"><strong>'+esc(x.name)+'</strong><small>'+esc(note(x))+'</small></div><div class="bkValue">'+(x.amount<0?'−':'+')+bkFmt(Math.abs(x.amount))+'<small class="bks-'+x.status+'">'+labels[x.status]+'</small></div></div>'+
    (x.status==='wait'?contents:'<details><summary>'+(link.length?'查看匹配依据':'查看处理方式')+'</summary>'+contents+'</details>')+'</article>'
 };
 const upload='<label class="btn plain bkUpload">'+ico('Upload',15)+'导入银行流水<input type="file" id="bankFile" accept=".pdf,.csv,.xlsx,application/pdf" '+(busy?'disabled':'')+'></label>';
 const tabs=Object.entries(labels).filter(([t])=>t==='all'||set(t).length).map(([t,l])=>
   '<button type="button" data-a="bkTab" data-v="'+t+'" aria-expanded="'+(bankView===t)+'" aria-controls="bkRows" class="bkTab '+(bankView===t?'on':'')+' '+(t==='wait'?'bkOrange':'')+'">'+l+' <b>'+set(t).length+'</b></button>').join('');
 const active=bankView?set(bankView):[],n=10;
 bankOffset=Math.max(0,Math.min(bankOffset,Math.floor((active.length-1)/n)*n));
 const paging=active.length<=n?'':'<div class="bkPager">'+btn('bkMore','上一页',-n,'btn','',bankOffset===0)+'<small>'+ (bankOffset+1)+'–'+Math.min(bankOffset+n,active.length)+' / '+active.length+'</small>'+btn('bkMore','下一页',n,'btn','',bankOffset+n>=active.length)+'</div>';
 const rows=active.length?'<div class="bkPanel"><div class="bkHead"><b>'+labels[bankView]+' · '+active.length+' 笔</b>'+btn('bkTab','收起明细',bankView,'blue')+'</div>'+active.slice(bankOffset,bankOffset+n).map(line).join('')+paging+'</div>':'';
 const follow=outside>0?btn('bkScope','查看全部待确认（'+totalOpen+'）','wait','blue'):period||source!=='all'?btn('bkScope','查看全部流水（'+recon.entries.length+'）','all','blue'):'';
 const status=source==='wechat'||source==='alipay'?'仅列出与'+sourceTitle()+'匹配的银行流水。':!items.length?'当前时段没有银行流水。':'平台已记 '+links.length+' 笔，已补记 '+pay.length+' 笔。';
 const summary='<div class="bkIntro"><div><span>'+status+'</span>'+(pay.length?'<span>净消费增加 <strong id="bkNet">'+bkFmt(added)+'</strong>（不含住房）</span>':'')+'</div>'+follow+'</div>';
 const notice='<details class="bkHelp"><summary>导入格式与统计说明</summary><p>'+(b.list.length?'已记录 '+Object.keys(b.accounts).length+' 张卡。银行流水最早 '+esc(b.start)+'，最晚 '+esc(b.end)+'。':'尚未添加银行卡。')+'支持常见人民币 CSV / XLSX，PDF 仅限已验证的文字版式，每次一份，最大 8 MB。扫描件或加密文件暂不支持。</p><p>已匹配的交易沿用平台原单。银行筛选也能查看这些原单，全部渠道合计只记一次。同卡同日同额笔数不一致时不自动核销。待确认、还款及本人互转不计消费。非退款入账可能含转账，不等同于净收入。银行没有时刻的记录不参与小时分析。</p><p>仅保留核对摘要及本地识别标记。请在设置中导出完整备份。</p></details>';
 const draft=bankDraft?'<div class="bkDraft"><div class="bkOps">'+btn('bkAdopt','确认加入账单核对','','btn primary')+btn('bkCancel','取消','','btn')+'</div><details><summary>预览新增流水</summary>'+bankDraft.fresh.list.filter(x=>bankDraft.ids.includes(x.id)).map(x=>'<p>'+x.date+'　'+esc(x.type)+' · '+esc(x.name)+'　'+signed(x.amount)+'</p>').join('')+'</details></div>':'';
 const actions='<div class="bkActions">'+(undo.length?btn('undo',ico('Undo2',15)+' 撤销上次修改','','blue','',busy):'')+upload+'</div>';
 const noticeBox=bankNote?'<div class="bkNotice" role="status">'+esc(bankNote)+sheetForm()+draft+'</div>':'';
 return card('银行流水',noticeBox+summary+(items.length?'<div class="bkTabs" aria-label="按核对结果查看银行流水">'+tabs+'</div>':'')+'<div id="bkRows">'+rows+'</div>'+notice,actions,'bk')
}

const platformNote="仅有平台名的美团订单可按金额成组确认。";


const host=window.__YY_OPEN__,bridge=window.webkit?.messageHandlers?.ledger;
if(!!host!==!!bridge){root.textContent='桌面账本连接异常，已停止写入。请退出后重新打开应用。';return}
const isNative=!!(host&&bridge),cache=stateId,data=[];
let rev=host?.rev||0,sending=false,dirty=false,pendingConflict=0,saveProblem='',warning='',source='all';
const channelOf=r=>r[7]==='bank'?'bank':r[7]==='alipay'?'alipay':'wechat',sourceName=r=>channelOf(r)==='bank'?'银行':channelOf(r)==='alipay'?'支付宝':'微信支付',selectedSource=r=>source==='all'||channelOf(r)===source||(source==='bank'&&recon.platformHits.has(r[6]));
const sourceTitle=()=>source==='all'?'全部渠道':source==='bank'?'银行':source==='alipay'?'支付宝':'微信支付';

function blend(a,b,preferIncoming=true){
 const plus=merge(a.adds,b.adds);if(plus.conflict)throw Error('交易冲突');
 const bank=mergeBook(a.bank,b.bank,preferIncoming),lookup=new Set(plus.rows.map(r=>r[6]).concat(bank.list.map(bankKey)));
 if(Object.keys(b.changes).some(id=>!lookup.has(id)))throw Error('备份中的订单不属于这个账本');
 const left=preferIncoming?a:b,right=preferIncoming?b:a;
 const out=validate({schema:12,bank,adds:plus.rows,changes:{...left.changes,...right.changes},rules:Array.from(new Map([...left.rules,...right.rules])),limit:right.limit,refundLinks:{...left.refundLinks,...right.refundLinks}});
 refundReview(out.adds,out.refundLinks);
 return out
}
const migrating=isNative&&!!host.db&&host.db.schema!==12;
let cacheLocked=false;
try{
 let saved=null;
 if(isNative)saved=host.db;
 else{
  let raw=null;
  try{raw=localStorage.getItem(cache)}catch{stored=false}
  if(raw){try{saved=JSON.parse(raw)}catch{cacheLocked=true;throw Error('浏览器旧账本不可读')}}
 }
 if(saved?.schema>12)throw Error('请使用较新的版本打开已有账本');
 if(saved?.schema===12){db=validate(saved);checkBook(db.bank)}
 else if(saved)db=blend(emptyBook(),validate(saved),true);
 db.schema=12;db.refundLinks??={};
}catch(e){
 root.textContent='原账本无法安全合并，已停止加载，没有写入任何修改。请保留原账本与备份。'+e.message;
 return
}

let learned=new Map(db.rules),autoMap=new Map();
function refreshRules(){learned=new Map(db.rules);autoMap=new Map(all.filter(r=>channelOf(r)==='wechat'&&r[1]===0&&!r[5]&&r[3]>r[4]).map(r=>[r[6],mealCategory(r)]))}
let coverageMap;
function update(){
 const base=merge(data,db.adds).rows;
 refundState=refundReview(base,db.refundLinks);
 recon=bankModel(db.bank,refundState.rows);
 all=[...refundState.rows,...recon.extra].sort((a,b)=>b[0]-a[0]);
 if(new Set(all.map(r=>r[6])).size!==all.length)bkFail();
 refreshRules();if(coverageMap)coverageMap=listCoverage()
}
function choice(r){
 if(Object.hasOwn(db.changes,r[6]))return db.changes[r[6]];
 return r[5]||(safe(r)?learned.get(r[2]):0)||autoMap.get(r[6])||0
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
 return card('账本存储',`<div class="read"><b>${esc(reportLabel())}</b><p>${isNative?'岁余 1.4 · 导入和修改会自动写入当前 Mac。通过左上角的应用菜单可打开本地账本目录，Backups 文件夹保留最近 8 个版本。':'本页独立保存在浏览器中。切换浏览器、移动文件或清理网站数据可能导致修改不可见。请定期导出 JSON。'}</p><p>${esc(saveProblem||warning||'当前不使用云同步。整本备份含商户简称和金额，请妥善保管。')}</p>${!stored?btn('retry','重试保存','','btn primary'):''}</div>`)
}
function save(){
 refreshRules();
 if(!isNative){try{localStorage.setItem(cache,JSON.stringify(db));stored=true}catch{stored=false}paintStatus();return}
 dirty=true;flushLedger()
}
function flushLedger(){
 if(sending||!dirty)return;
 sending=true;dirty=false;
 const rows=all.map(r=>({id:r[6],source:channelOf(r),time:nice(r)+(r[7]==='bank'?' 00:00':''),kind:r[1],merchant:r[2],gross:r[3],refund:r[4],category:expense(r)?cats[cat(r)]:'不适用',origin:provenance(r)}));
 try{bridge.postMessage({action:'save',rev,db,rows});paintStatus()}catch{window.yySaved({ok:false,error:'本地写入失败，请先导出备份。'})}
}
window.yySaved=result=>{
 sending=false;
 if(!result.ok){dirty=true;stored=false;saveProblem=result.error||'暂未保存，请导出备份';render();msg(saveProblem);return}
 const recovered=!stored;stored=true;rev=result.rev;saveProblem='';warning=result.warning||'';
 if(dirty)flushLedger();else if(recovered||page==='settings'||page==='agent')render();
 paintStatus();if(warning)msg(warning)
};
window.yyCanClose=()=>!dirty&&!sending&&stored&&!busy;

async function previewBackup(file){
 if(!file)return;
 try{
  const raw=JSON.parse(await file.text());
  if(raw.version===cache){if(!raw.db?.bank||raw.db.schema!==12)throw Error()}
  else if(!/^[a-z]+-open-v1$/.test(String(raw.version))||raw.db?.bank||raw.db?.schema>1)throw Error();
  const other=validate(raw.db);blend(db,other);
  go('settings');pendingRestore=other;
  const map=new Map(db.rules);
  pendingConflict=[other.refundLinks,other.bank?.bRefund,other.bank?.allow].reduce((s,m,i)=>s+Object.entries(m||{}).filter(([k,v])=>{const d=[db.refundLinks,db.bank.bRefund,db.bank.allow][i];return Object.hasOwn(d,k)&&d[k]!==v}).length,0)+(db.limit!==other.limit?1:0)+Object.entries(other.bank?.actions||{}).filter(([k,v])=>db.bank.actions[k]!==v).length+Object.keys(other.changes).filter(k=>Object.hasOwn(db.changes,k)&&db.changes[k]!==other.changes[k]).length+other.rules.filter(([k,c])=>map.has(k)&&map.get(k)!==c).length;
  render(true)
 }catch{pendingRestore=null;render();msg('备份格式不符或包含冲突交易，当前账本未修改')}
}
function backupControls(){
 return card('接着上次分类',`<p class="read">当前有 ${Object.keys(db.changes).length} 笔手动分类和 ${db.rules.length} 条商户规则。支持合并开源版 1.0 的完整 JSON 备份。网页版和桌面版可在此合并备份，二者不会自动同步。</p>
 <div class="buttons"><label class="btn primary">合并最新 JSON<input id="restore" hidden type="file" accept=".json"></label>${btn('backup',ico('Download')+'导出备份')}${btn('undo','撤销上次修改','','btn','',!undo.length)}</div>
 ${pendingRestore?`<div class="answer">文件有 ${Object.keys(pendingRestore.changes).length} 笔修正、${pendingRestore.rules.length} 条规则。${pendingConflict?`两边有 <b>${pendingConflict}</b> 处不同，请选择这些项目以哪边为准。`:'没有冲突，只补充缺失数据。'}<div class="buttons">${btn('restore',pendingConflict?'采用文件中的修改':'确认合并','','btn primary')}${pendingConflict?btn('preserve','保留本页的修改'):''}${btn('cancel','取消')}</div></div>`:''}<p class="tip">备份包含微信、支付宝、银行流水、核对结果和个人分类，请妥善保管，勿公开分享。</p>`)
}
function reviewTools(s){
 const v=s.v,ruleRows=v.filter(r=>!r[5]&&cat(r)&&!Object.hasOwn(db.changes,r[6])),auto=ruleRows.filter(r=>provenance(r)==='自动'),m=v.filter(r=>Object.hasOwn(db.changes,r[6]));
 const special=[['meet','美团平台商户',10000],['rest','美团平台商户',30000],['code','扫码付款',10000]];
 collections=special.map(([id,n,lim])=>({id,n,label:n+' · '+(id==='rest'?'100 至 300 元':'100 元以内'),b:s.unknown.filter(r=>r[2]===n&&net(r)<=lim&&(id!=='rest'||net(r)>10000)&&!Object.hasOwn(db.changes,r[6]))})).filter(o=>o.b.length);
 return card('分类助手',`<div class="read">手动指定 ${m.length} 笔，记住的规则补上 ${ruleRows.length-auto.length} 笔，新规则补上 ${auto.length} 笔。手动修改始终优先。${btn('newrows','复查自动分类 ↗','','blue','',!ruleRows.length)}</div><p class="sm">有饭菜线索的店名归餐饮，茶饮店归咖啡茶饮。匿名商户缺少明确线索时保留在待分类。明确的茶餐厅仍算餐饮。${platformNote}</p>`+
 collections.map((o,i)=>`<div class="line batch"><span class="flex1">${o.label}${tiny('<br>'+o.b.length+' 笔 · '+money(sum(o.b)))}</span>${btn('peekgroup','明细',i,'blue')}${sel('bulk'+i,cats.map((x,y)=>[y,y?x:'选择分类']),0,'批量归类')}${btn('applygroup','应用 '+o.b.length+' 笔',i)}</div>`).join(''),btn('allreview','查看全部年份','','blue'))
}
let collections=[];


update();
const pad=x=>String(x).padStart(2,'0'),dt=r=>String(r[0]).padStart(10,'0'),ym=r=>dt(r).slice(0,4),day=r=>dt(r).slice(0,6),hour=r=>r[7]==='bank'?NaN:+dt(r).slice(6,8),nice=r=>r[7]==='bank'?dt(r).replace(/(..)(..)(..)(....)/,'20$1-$2-$3'):dt(r).replace(/(..)(..)(..)(..)(..)/,'20$1-$2-$3 $4:$5'),net=r=>r[3]-r[4],cat=choice,expense=r=>r[1]<2&&net(r)>0;
const sum=(a,f=net)=>a.reduce((s,r)=>s+f(r),0),raw=a=>sum(a,r=>r[3]),avg=a=>a.length?sum(a)/a.length:0,rate=(v,d)=>d?(100*v/d).toFixed(1)+'%':'—',fmt=(v,n=2)=>(v/100).toLocaleString('zh-CN',{maximumFractionDigits:n,minimumFractionDigits:n}),money=v=>fmt(v)+' 元',signed=v=>(v>0?'+':v<0?'−':'')+fmt(Math.abs(v)),uniq=a=>[...new Set(a)];
function group(a,f,g=net){const m=new Map;for(const r of a){let id=f(r);if(!m.has(id))m.set(id,[]);m.get(id).push(r)}return [...m].map(([k,b])=>({k,b,s:sum(b,g),n:b.length})).sort((a,b)=>b.s-a.s)}
const pages={home:['首页','House'],yearly:['年度总览','CalendarDays'],monthly:['月度分析','ChartLine'],category:['分类分析','Tags'],time:['时间分析','Clock'],insights:['消费洞察','Lightbulb'],transactions:['交易记录','Receipt'],agent:['智能分析','Bot'],review:['待分类','ListChecks'],audit:['账单核对','ShieldCheck'],settings:['设置','Settings']};
function currentMonth(){
 const d=new Date();
 return pad(d.getFullYear()%100)+pad(d.getMonth()+1)
}
function chooseLatest(){
 lastMonth=auditMonths()[0]||currentMonth();
 period=page==='yearly'?lastMonth.slice(0,2):lastMonth;
}
let page='monthly',period=auditMonths()[0]||currentMonth(),lastMonth=period,size='all',housing=false,collapse=window.innerWidth<1060,drawer=false,channel='money',selected=2,q='',kind='expense',filterCat=-1,orderby='latest',skip=0,restrict=null,merchant='',focusName='',timeView='money',ask='',charts=[],pending=[],report='',pendingRestore=null;
coverageMap=listCoverage();
const monthKeys=()=>auditMonths(),years=()=>uniq(monthKeys().map(m=>m.slice(0,2))),title=p=>!p?'全部年份':p.length===2?'20'+p+'年':'20'+p.slice(0,2)+'年'+Number(p.slice(2,4))+'月'+(p.length===6?Number(p.slice(4,6))+'日':''),last=p=>!p?'_':p.length===2?pad(+p-1):p.endsWith('01')?pad(+p.slice(0,2)-1)+'12':String(Number(p)-1).padStart(4,'0');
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
const dot=k=>`<b class="dot" data-yy-color="${k}"></b>`,delta=v=>`<span class="${v>0?'red':v<0?'green':''}">${signed(v)}</span>`,tiny=s=>`<small>${s}</small>`,empty=(t='当前范围没有记录')=>`<div class="empty">${t}</div>`;
const card=(h,body,ct='',cl='')=>`<section class="card ${cl}"><div class="chart-header"><div class="chart-title-row"><h2 class="chart-title">${h}</h2>${ct}</div></div>${body}</section>`;
function stat(label,value,trend,comp='',accent=''){return `<div class="stat-card"><h3>${label}</h3><div class="value ${accent}">${value}</div><div class="trend">${trend}</div>${comp?`<div class="comparison">${comp}</div>`:''}</div>`}
function diff(a,b,suffix='元',has=true){if(!has)return yyComparable(period)||'暂无可比时段';let v=a-b;if(!v)return '与'+timeTitle(period)+'持平';return ico(v>0?'ArrowUp':'ArrowDown',15,v>0?'round up':'round down')+`<span>较${timeTitle(period)}${v>0?'增加':'减少'} ${suffix==='元'?fmt(Math.abs(v)):Math.abs(v)} ${suffix}${b?' ('+rate(Math.abs(v),b)+')':''}</span>`}
function toggle(a,list,value){return `<div class="chart-toggle">${list.map(([v,k])=>btn(a,k,v,'toggle-btn '+(value===v?'active':''))).join('')}</div>`}
function nav(){
 const collapseNow=false;
 return `<aside class="sidebar" id="yy-pages" aria-label="全部页面"><div class="logo"><img class="logo-icon" src="data:image/svg+xml;base64,${yyMarks[yyTheme]}" alt="${collapseNow?'岁余 · Year by Year':''}" title="岁余 · Year by Year"><span class="yy-wordmark">岁余<small lang="en">Year by Year</small></span>${btn('side',ico(collapseNow?'ChevronRight':'ChevronLeft',16),'','sidebar-toggle','展开或收起菜单')}</div>
 <nav class="nav-menu">${Object.entries(pages).map(([k,[name,ic]])=>btn("page",ico(ic,18,'nav-icon icon-'+k)+`<span>${name}</span>`,k,'nav-item '+(k===page?'active':''),name)).join('')}</nav>
 <div class="floating-menu ${collapseNow?'collapsed':''}">${[['all','全部交易','List'],['large','仅大额交易','Coins'],['small','仅小额交易','Coffee']].map(([k,n,i])=>btn('size',ico(i,16)+`<span>${n}</span>`,k,'filter-btn '+(size===k?'active':''),n+(k==='all'?'':k==='large'?' ≥ '+money(db.limit):' < '+money(db.limit)),page==='audit'||page==='settings'||page==='home')).join('')}</div></aside>`
}
function auditMonths(){
 return uniq([...all.map(ym),...recon.entries.map(x=>bkDate(x.date).slice(0,4))]).sort().reverse()
}
function available(){if(page==='audit'){const months=auditMonths();return ['',...uniq(months.map(m=>m.slice(0,2))).flatMap(y=>[y,...months.filter(m=>m.startsWith(y))])]}return page==='yearly'?years():page==='monthly'?monthKeys():['',...years().flatMap(y=>[y,...monthKeys().filter(k=>k.startsWith(y))])]}
const yyMarks={"A": "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxNzcuNSA5OSIgY29sb3I9IiM1NDJiMWUiIHJvbGU9ImltZyIgYXJpYS1sYWJlbD0i5bKB5L2ZIMK3IFllYXIgYnkgWWVhciI+PHRpdGxlPllZIMK3IOWygeS9mTwvdGl0bGU+PHBhdGggZmlsbD0iY3VycmVudENvbG9yIiBzdHJva2U9Im5vbmUiIGQ9Ik0wIDBINDRMNzQgMzBMOTQgMEgxMzJMNjYgOTlIMjhMNTYuNCA1Ni40WiIvPjxwYXRoIGZpbGw9IiNkYjc0NDAiIHN0cm9rZT0ibm9uZSIgZD0iTTUzIDBIODYuNUw3My4xIDIwLjFaIE0xMzkuNSAwSDE3Ny41TDExMS41IDk5SDczLjVaIi8+PC9zdmc+", "B": "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxNzcuNSA5OSIgY29sb3I9IiMxMTE2MTciIHJvbGU9ImltZyIgYXJpYS1sYWJlbD0i5bKB5L2ZIMK3IFllYXIgYnkgWWVhciI+PHRpdGxlPllZIMK3IOWygeS9mTwvdGl0bGU+PHBhdGggZmlsbD0iY3VycmVudENvbG9yIiBzdHJva2U9Im5vbmUiIGQ9Ik0wIDBINDRMNzQgMzBMOTQgMEgxMzJMNjYgOTlIMjhMNTYuNCA1Ni40WiIvPjxwYXRoIGZpbGw9IiNmZmNhMTIiIHN0cm9rZT0ibm9uZSIgZD0iTTUzIDBIODYuNUw3My4xIDIwLjFaIE0xMzkuNSAwSDE3Ny41TDExMS41IDk5SDczLjVaIi8+PC9zdmc+", "C": "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxNzcuNSA5OSIgY29sb3I9IiNmOGY5ZmYiIHJvbGU9ImltZyIgYXJpYS1sYWJlbD0i5bKB5L2ZIMK3IFllYXIgYnkgWWVhciI+PHRpdGxlPllZIMK3IOWygeS9mTwvdGl0bGU+PHBhdGggZmlsbD0iY3VycmVudENvbG9yIiBzdHJva2U9Im5vbmUiIGQ9Ik0wIDBINDRMNzQgMzBMOTQgMEgxMzJMNjYgOTlIMjhMNTYuNCA1Ni40WiIvPjxwYXRoIGZpbGw9IiM5MWE5ZmYiIHN0cm9rZT0ibm9uZSIgZD0iTTUzIDBIODYuNUw3My4xIDIwLjFaIE0xMzkuNSAwSDE3Ny41TDExMS41IDk5SDczLjVaIi8+PC9zdmc+", "D": "PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxNzcuNSA5OSIgY29sb3I9IiMxNjMzMDAiIHJvbGU9ImltZyIgYXJpYS1sYWJlbD0i5bKB5L2ZIMK3IFllYXIgYnkgWWVhciI+PHRpdGxlPllZIMK3IOWygeS9mTwvdGl0bGU+PHBhdGggZmlsbD0iY3VycmVudENvbG9yIiBzdHJva2U9Im5vbmUiIGQ9Ik0wIDBINDRMNzQgMzBMOTQgMEgxMzJMNjYgOTlIMjhMNTYuNCA1Ni40WiIvPjxwYXRoIGZpbGw9IiM3MWM2NDIiIHN0cm9rZT0ibm9uZSIgZD0iTTUzIDBIODYuNUw3My4xIDIwLjFaIE0xMzkuNSAwSDE3Ny41TDExMS41IDk5SDczLjVaIi8+PC9zdmc+"};

let yyDetails=false
const appearanceKey='yy.open.appearance.v1', yyNames={A:'暖纸月刊',B:'黑白仪表',C:'雪山夜色',D:'青柠绿'};
let yyTheme='A'
try {const pref=isNative?window.__YY_THEME__:localStorage.getItem(appearanceKey);if(Object.hasOwn(yyNames,pref))yyTheme=pref}catch{}
document.documentElement.dataset.theme=yyTheme
function yySwitcher(big=false){
 return `<div class="yy-switch ${big?'yy-cards':''}" role="group" aria-label="外观主题">${Object.keys(yyNames).map(k=>`<button type="button" data-a="yyTheme" data-v="${k}" data-yy-theme="${k}" aria-pressed="${k===yyTheme}" title="${k} · ${yyNames[k]}" aria-label="${k} · ${yyNames[k]}">${big?`<span class="yy-swatch" aria-hidden="true">${k==='A'?yySun():k==='C'?'<span class="yy-mini-peak"></span>':k==='D'?'<span class="yy-mini-ring"></span>':[3,7,5,9,2,14,8,3,6,12,5,9,4,7].map(n=>`<i style="height:${n*5}%"></i>`).join('')}</span><span>${k}　${yyNames[k]}</span><span class="yy-check">${ico('Check',16)}</span>`:k}</button>`).join('')}</div>`
}
function yySettings(){
 return card('外观主题',yySwitcher(true)+`<p class="tip">顶部的 A、B、C、D 可以随时切换。外观只保存在本机，四个主题共用同一份账本。</p>`,'','yy-appearance')
}
function yyApply(next){
 if(!Object.hasOwn(yyNames,next)||next===yyTheme)return
 const r=document.documentElement, pinned=root.querySelector('.yy-mast')
 const anchor=Array.from(root.querySelectorAll('.monthly-page section, .yy-data, .yy-board')).find(x=>x.getBoundingClientRect().bottom>(pinned?.offsetHeight||74)+3)
 const offset=anchor&&anchor.getBoundingClientRect().top
 yyTheme=next;r.dataset.theme=next
 root.querySelectorAll('[data-yy-theme]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.yyTheme===next)))
 try{
  if(isNative){bridge.postMessage({action:'theme',theme:next});window.__YY_THEME__=next}
  else localStorage.setItem(appearanceKey,next)
 }catch{msg('本次已切换主题，无法记住本机偏好')}
 yyColor()
 charts.forEach(c=>{c.resize();yyPaint(c)})
 if(anchor&&window.scrollY>150&&Number.isFinite(offset))window.scrollBy(0,anchor.getBoundingClientRect().top-offset)
}
function yyMast(){
 const mainKeys=['home','monthly','transactions','agent']
 return `<header class="yy-mast"><div class="yy-mast-in"><div class="yy-ctitle">${pages[page][0]}</div>
  <div class="yy-brand">${btn('side',ico('Menu',20),'','narrow','全部页面和交易筛选')}<button type="button" class="yy-logo" data-a="page" data-v="home" title="岁余 · Year by Year"><img alt="" class="yy-mobile" width="43" height="24" src="data:image/svg+xml;base64,${yyMarks[yyTheme]}"><strong>岁余</strong><small lang="en">Year by Year</small></button></div>
  <nav class="yy-jump" aria-label="常用页面">${mainKeys.map(k=>btn('page',pages[k][0],k,'yy-nav '+(page===k?'here':''))).join('')}${btn('side','更多'+ico('ChevronDown',14),'','yy-nav '+(!mainKeys.includes(page)&&page!=='settings'?'here':''),'更多页面')}</nav>
  <div class="yy-acts">${yySwitcher()}${btn('page',ico('Settings',19),'settings','yy-settings '+(page==='settings'?'here':''),'设置')}${btn('import',ico('Upload',16)+'<span>导入账单</span>','','yy-upload','导入账单')}</div>
 </div></header>`
}
let yyLastTrigger=null
function yyDrawer(next=false){
 const shell=root.querySelector('.app-shell')
 if(!shell)return
 if(next&&!drawer)yyLastTrigger=document.activeElement
 drawer=next
 shell.classList.toggle('drawer',drawer)
 const main=shell.querySelector('main')
 if(main)main.inert=drawer
 root.querySelectorAll('main [data-a="side"]').forEach(b=>{b.setAttribute('aria-expanded',String(drawer));b.setAttribute('aria-controls','yy-pages')})
 document.documentElement.classList?.toggle('yy-menu-open',drawer)
 const aside=shell.querySelector('aside')
 if(drawer)aside?.querySelector('.sidebar-toggle')?.focus?.({preventScroll:true})
 else (yyLastTrigger?.isConnected?yyLastTrigger:main?.querySelector('.narrow'))?.focus?.({preventScroll:true})
}
function yyTitle(){
 if(page!=='monthly'||period.length!==4)return pages[page][0]
 const i=+period.slice(2)-1,m=['一','二','三','四','五','六','七','八','九','十','十一','十二'][i]
 const en=['January','February','March','April','May','June','July','August','September','October','November','December'][i]
 return `<span class="yy-dateCD">${title(period)}</span><span class="yy-dateA">${m}月 <i lang="en">${en}</i><small>20${period.slice(0,2)}</small></span><span class="yy-dateB">20${period.slice(0,2)} <span>/</span> ${period.slice(2)}</span>`
}
function yyDetail(btn){
  yyDetails=!yyDetails
  const items=root.querySelector('.yy-data')
  if(items)items.dataset.extra=String(yyDetails)
  btn.setAttribute('aria-expanded',String(yyDetails))
  btn.innerHTML=(yyDetails?'收起详情':'指标详情')+ico('ChevronDown',13)
}
function yyHeading(srcPicker,scopeNote){
 const ps=page==='audit'?available().filter(z=>z.length===(period.length===4?4:2)):period.length===4?monthKeys():years(),idx=ps.indexOf(period),fixed=page==='home'||page==='settings',isMonth=page==='monthly'&&period.length===4
 const picker=fixed?'':`<div class="control-group">${btn('period',ico('ChevronLeft',15),ps[idx+1]||'','control-button','上一期',idx<0||idx>=ps.length-1)}
 ${isMonth?'':`<label class="control-display">${title(period)}${sel("ym",available().map(p=>[p,title(p)]),period,'选择年份或月份')}</label>`}
 ${btn('period',ico('ChevronRight',15),ps[idx-1]||'','control-button','下一期',idx<=0)}</div>`
 return `<div class="page-header ${isMonth?'yy-month':''}">
 <div class="yy-date"><h1 class="page-title">${isMonth?`<label class="control-display">${yyTitle()}${sel("ym",available().map(p=>[p,title(p)]),period,'月度分析，选择月份')}</label>`:pages[page][0]}</h1>${picker}</div>
 <div class="bar-actions">${fixed||page==='audit'?'':`<label class="switchLabel"><input id="hh" type="checkbox" ${housing?'checked':''}><i></i>含住房</label>`}${srcPicker}</div></div>
 <div class="sync-scope">${scopeNote}${page==='monthly'||page==='yearly'?`<button type="button" data-a="yyDetail" class="blue yy-detail" aria-expanded="${yyDetails}">${yyDetails?'收起详情':'指标详情'}${ico('ChevronDown',13)}</button>`:''}<button class="blue" data-a="page" data-v="settings" id="sync-label">${esc(reportLabel())}</button></div>`
}
function yySun(){
 let paths=''
 for(let i=0;i<35;i++){
  const v=i/34,x=460+v*26,y=453+v*38
  let q=`M${x} ${y}C${558+v*58} ${446-v*80} ${566+v*88} ${285+v*162} 697 ${313+v*150} S${855+v*40} ${453-v*83} 900 269`
  if(i===0)paths+=`<path d="${q}V500H460Z" fill="#fbe1d1"/>`
  paths+=`<path d="${q}" fill="none" stroke="#7e3928" stroke-width="1.05"/>`
 }
 return `<svg aria-hidden="true" viewBox="453 207 359 237" preserveAspectRatio="xMaxYMax meet" class="yy-sun"><circle cx="704" cy="301" r="57" fill="#e88b60"/>${paths}</svg>`
}
const yyPalettes={
 C:['#9ea8ef','#86a5be','#9daaff','#bb9de0','#6c9cd9','#98caba','#deba91','#88c1c9','#6e82c8','#b9b9d2','#8f96b6','#d89cae','#cbc5eb','#8cd6ee','#a286c9','#8e99c0','#94b087','#907686','#7193a2','#bcc8d3'],
 D:['#8ba087','#728352','#163300','#4c763c','#64b32a','#77c99f','#959637','#e0bc6a','#4b9543','#afd885','#66795d','#619366','#9cd993','#72b48b','#c0a78b','#1a674b','#397477','#779756','#808f45','#bca76b'],
 A:['#bc7146','#938374','#deb898','#924d38','#64746b','#c99467','#967466','#c7847c','#b7a58d','#baa67d','#887466','#bf9060','#8b9081','#5a4334','#885e53','#ad8265','#787363','#9f8879','#584d46','#d7ad9c'],
 B:['#7d8081','#bbbdb9','#ffca12','#313136','#62686c','#959796','#c9c9c3','#464748','#6b6863','#968564','#262726','#8b8b86','#494a4a','#deddd6','#cfb559','#5f5e59','#c8c9c7','#8b8c8b','#6d6d6a','#a9a49c']
}
function yyColor(){
 root.querySelectorAll('.yy-mobile,.logo-icon').forEach(el=>{el.src='data:image/svg+xml;base64,'+yyMarks[yyTheme]})
 root.querySelectorAll('[data-yy-color]').forEach(el=>{const palette=yyPalettes[yyTheme];el.style.background=palette[(+el.dataset.yyColor)%palette.length]})
}
function yyPaint(c){
 if(typeof c.getOption!=='function')return
 const palette=yyPalettes[yyTheme],options=c.getOption()
 if(!options||!Array.isArray(options.series))return
 const [fill,line,accent,ink,grid]={A:['#cc8057','#633728','#843c21','#655a53','#dedbd3'],B:['#202123','#b98700','#ffca12','#444744','#d7d9d7'],C:['#91a4ff','#82d5ce','#dce1ff','#c3c8dc','#3a3d50'],D:['#69b33e','#174528','#3b7821','#375132','#e2eadb']}[yyTheme]
 const pie=options.series[0]?.type==='pie'
 const series=options.series.map((v,i)=>v.type==='pie'?{label:{color:ink},data:v.data.map((r,j)=>({...r,itemStyle:{color:palette[cats.indexOf(r.name)>=0?cats.indexOf(r.name)%palette.length:j%palette.length]}})),itemStyle:{borderRadius:yyTheme==='B'?0:3}}:
 {itemStyle:{color:i?line:fill,borderRadius:yyTheme==='B'?0:[4,4,0,0]},label:{color:ink},...(v.type==='line'?{lineStyle:{color:line}}:{}),emphasis:{itemStyle:{color:accent}}})
 const axis={nameTextStyle:{color:ink},axisLabel:{color:ink},axisLine:{lineStyle:{color:ink}},splitLine:{lineStyle:{color:grid}}}
 c.setOption({series,animationDurationUpdate:0,...(pie?{}:{xAxis:axis,yAxis:([].concat(options.yAxis||[])).map(()=>axis),...(options.legend?.length?{legend:{textStyle:{color:ink}}}:{})})})
}
function yyPlot(y,labels,monthly){
 const counts=channel==='count',hi=Math.max(...y,0),hot=y.indexOf(hi),n=y.length||1
 const mag=10**Math.floor(Math.log10((hi||1)/3)),tick=Math.max(counts?1:.01,Math.ceil((hi||1)/(3*mag))*mag),cap=tick*3
 const human=n=>counts?n+' 笔':'¥'+fmt(Math.round(n*100))
 const points=y.map((value,i)=>({x:(i+.5)*1000/n,y:200-value/cap*200}))
 const curve=points.map(({x,y},i)=>!i?`M0 ${y}L${x} ${y}`:`C${x-530/n} ${points[i-1].y} ${x-470/n} ${y} ${x} ${y}`).join(' ')+`L1000 ${points.at(-1)?.y||0}`
 const guides=[0,1,2,3].map(i=>`<div class="yy-guide" style="bottom:${100*i/3}%"><span>${(tick*i).toLocaleString('zh-CN',{maximumFractionDigits:2})}</span></div>`).join('')
 const svg=`<svg aria-hidden="true" viewBox="0 0 1000 200" preserveAspectRatio="none" class="yy-curve"><defs><linearGradient id="yyFade" x1="0" x2="0" y1="0" y2="1"><stop stop-color="#f1ac82" stop-opacity=".8"/><stop offset="1" stop-color="#fbe1d1" stop-opacity=".18"/></linearGradient></defs>${hi?`<path d="${curve}V200H0Z" fill="url(#yyFade)"/><path d="${curve}" fill="none" stroke="#522b1e" stroke-width="2.4" vector-effect="non-scaling-stroke"/>`:''}</svg>`
 let buttons=y.map((amt,j)=>{
  const date=labels[j],name=monthly?date.slice(4):date.slice(2)+'月',display=monthly?date.slice(2,4)+'/'+name:name,top=j===hot&&hi>0
  return `<button type="button" data-a="yyPoint" data-v="${esc(date)}" aria-label="${title(date)}，${human(amt)}，${monthly?'查看明细':'月度分析'}" class="yy-day ${top?'yy-high':''} ${j%5===0&&n-j>3||j===n-1?'yy-show':''} ${j%2===0?'yy-even':''}" style="--value:${Math.min(100,100*amt/cap)}%;"><i></i><em></em><span>${name}</span><b>${display}　${human(amt)}</b></button>`
 }).join('')
 return `<div class="yy-graph ${cap>=10000?'yy-long':''} ${monthly?'':'is-year'}" role="group" aria-label="收支趋势，选择${monthly?'日期查看当日交易':'月份查看月度分析'}"><div class="yy-coords">${guides}${svg}<div class="yy-bars">${buttons}</div></div></div>`
}
function yyPoint(v){
 if(v.length===6)jump({p:v,type:channel==='income'?'in':channel==='refund'?'refund':'expense'})
 else{period=v;lastMonth=v;go('monthly')}
}
function yyBoard(s,t,y,labels,monthly,cards){
 const metric=toggle('channel',[['money','支出'],['income','入账'],['refund','退款'],['count','笔数']],channel)
 const daily=monthly&&s.d.length&&coverage(s.p).size&&![...coverage(s.p)].some(k=>k.endsWith('~'))&&channel==='money'?`<small>日均 ¥${fmt(s.daily)}</small>`:''
 const moneyLabel=['支出','入账','退款','笔数'][['money','income','refund','count'].indexOf(channel)]
 const rows=s.groups.map((g,i)=>btn('category',`<span class="rank">${pad(i+1)}</span><span class="yy-cat-name">${esc(cats[g.k])}</span><i><em style="width:${(g.s/Math.max(1,s.groups[0].s))*100}%"></em></i><b>${fmt(g.s)}</b><small>${rate(g.s,s.tot)}</small>`,g.k,'yy-cat',cats[g.k]+'，'+money(g.s)+'，'+rate(g.s,s.tot))).join('')
 return `<div class="yy-layout"><div class="yy-data" data-extra="${yyDetails}">${cards}${yyLimeStats(s,t)}<div class="yy-snow-daily"><h3>日均消费</h3><div class="value">${yyFull(s.p)&&s.d.length?'¥'+fmt(s.daily):'—'}</div></div></div>
 <div class="yy-board">
 <section class="yy-trend"><div class="chart-title-row"><h2 class="chart-title">${monthly?'每日':'每月'}${moneyLabel}${daily}</h2>${metric}</div>${yyPlot(y,labels,monthly)}</section>
 <section class="yy-categories"><div class="chart-title-row"><h2 class="chart-title">支出分类</h2><div class="buttons">${s.n?'<button type="button" data-a="yyRing" class="blue" aria-expanded="false" aria-controls="yy-ring">环形图</button>':''}${btn('page','全部'+ico('ChevronRight',14),'category','blue','查看全部分类')}</div></div>${yyLime(s)}<div class="yy-ranks">${rows||empty()}</div></section>
 <section class="yy-insight"><div class="chart-title-row"><h2 class="chart-title">本期变化</h2>${btn('page','展开复盘 '+ico('ArrowRight',16),'agent','blue')}</div>${brief(s,t)}</section>
 </div></div>`
}
function yyRing(s){
 if(!s.n)return ''
 return `<div id="yy-ring" hidden>${donut(s)}</div>`
}
function yyShowRing(el){
 const ring=$('yy-ring')
 if(!ring)return
 ring.hidden=!ring.hidden
 el.setAttribute('aria-expanded',String(!ring.hidden))
 el.textContent=ring.hidden?'环形图':'收起环形图'
 if(!ring.hidden){yyMount();charts.forEach(c=>c.resize());ring.scrollIntoView?.({block:'nearest'})}
}
function yyMount(){
 for(const [id,fn] of pending){
  const node=$(id)
  if(!node||node.dataset.yyReady||node.closest('#yy-ring')?.hidden)continue
  const c=echarts.init(node,null,{renderer:'canvas'})
  charts.push(c);fn(c);yyPaint(c);node.dataset.yyReady='true'
 }
}


function yyDrawerState(){
 if(drawer){yyDrawer(true);return}
 document.documentElement.classList?.remove('yy-menu-open')
 root.querySelectorAll('main [data-a="side"]').forEach(b=>{b.setAttribute('aria-expanded','false');b.setAttribute('aria-controls','yy-pages')})
}
// Theme D renders the same filtered groups as the full list. No independent roll-up.
function yyLime(s){
 if(!s.tot||!s.groups.length)return ''
 const leader=s.groups[0],name=esc(cats[leader.k]),pct=rate(leader.s,s.tot)
 const tau=2*Math.PI,xy=(a,r)=>[100+r*Math.sin(a),100-r*Math.cos(a)].join(' ')
 let total=0
 const chart=s.groups.map((g,i)=>{
   const left=tau*total/s.tot,right=tau*(total+=g.s)/s.tot,span=right-left
   const gap=Math.min(.009,span*.08),start=left+gap,end=right-gap
   const arc=+(end-start>Math.PI)
   const d=s.groups.length===1
    ? 'M100 1A99 99 0 0 1 100 199A99 99 0 0 1 100 1M100 32A68 68 0 0 0 100 168A68 68 0 0 0 100 32'
    : 'M'+xy(start,99)+'A99 99 0 '+arc+' 1 '+xy(end,99)+'L'+xy(end,68)+'A68 68 0 '+arc+' 0 '+xy(start,68)+'Z'
   return `<path d="${d}" data-a="category" data-v="${g.k}"><title>${esc(cats[g.k])}　${fmt(g.s)} 元　${rate(g.s,s.tot)}</title></path>`
 }).join('')
 const glyph=leader.k===2
  ? '<svg width="23" height="23" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 3V8Q4 12 8 12Q12 12 12 8V3M8 3V21M19 21V3Q15 5 15 14H19"/></svg>'
  :ico(({0:'CircleHelp',1:'House',3:'Coffee',8:'Wallet',14:'BookOpen'})[leader.k]||'ChartPie',23)
 const heading=btn('category',glyph+`<span>${name}</span><strong>${pct}</strong>`,leader.k,'yy-lime-main','支出最多，'+cats[leader.k]+'，'+pct+'，查看分类')
 return `<div class="yy-lime"><div class="yy-lime-circle"><svg class="yy-lime-pie" viewBox="0 0 200 200" aria-hidden="true" fill-rule="evenodd">${chart}</svg>${heading}</div><div class="yy-lime-summary"><small>支出最多</small>${btn('category',`<span>${name}</span> ${pct}`,leader.k,'yy-lime-name')}<span>¥${fmt(leader.s)}</span></div></div>`
}
function yyLimeStats(s,t){
 const change=s.tot-t.tot,ratio=t.rows.length&&t.tot>0?rate(Math.abs(change),t.tot):''
 const arrow=change>0?'↗':change<0?'↘':''
 const cue=ratio&&ratio.length<=7?`<div class="yy-lime-delta" aria-label="较${timeTitle(s.p)}${change>0?'增加':change<0?'减少':'持平'} ${ratio}"><span aria-hidden="true">${arrow} ${ratio}</span></div>`:''
 const coverageSet=coverage(s.p)
 const mean=s.d.length&&coverageSet.size&&![...coverageSet].some(k=>k.endsWith('~'))?'¥'+fmt(s.daily):'—'
 return cue+`<div class="yy-lime-daily"><h3>日均消费</h3><div class="value">${mean}</div></div>`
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
 if(!auditMonths().length)return card('导入第一份账单', '<p class="read">从微信、支付宝或银行导出账单，再选择文件。导入后，这里会显示每月支出和分类变化。</p><div class="buttons">'+btn('import',ico('Upload',16)+' 选择账单','','btn primary')+btn('page','从备份恢复','settings','btn')+'</div><p class="tip">账单保存在这台设备上。换设备前请导出完整备份。</p>');

 const yr=period.length===2,stamp=yr?'年度':'月度',has=!!t.rows.length,change=s.tot-t.tot,{labels,monthly}=timeline(s);
 const sub=channel==='money'?s.v:channel==='income'?s.income:channel==='refund'?s.refund:s.v;
 const list=labels.map(p=>sub.filter(r=>scope(r,p))),y=list.map(v=>channel==='count'?v.length:channel==='money'?sum(v)/100:raw(v)/100);
 const a=s.v.filter(r=>!cat(r)),h=get(period,true).filter(r=>cat(r)===1);
 const cards=stat(stamp+'净消费',`<span class="yy-amount ${fmt(s.tot).length>9?'yy-longnum':''}" style="--digits:${fmt(s.tot).length}">${fmt(s.tot)}</span>`+yySun(),`${s.n} 笔付款　日均 ${s.d.length&&coverage(s.p).size&&![...coverage(s.p)].some(k=>k.endsWith('~'))?fmt(s.daily)+' 元':'—'}`,diff(s.tot,t.tot,'元',has),has?(change>0?'red':'green'):'')
 +stat('非退款入账','¥'+fmt(raw(s.income)),`${s.income.length} 笔入账　含转账和红包`,diff(raw(s.income),raw(t.income),'元',has))
 +stat('退款到账','¥'+fmt(raw(s.refund)),`${s.refund.length} 笔退款　按到账日`,diff(raw(s.refund),raw(t.refund),'元',has))
 +stat('消费笔数',s.n+' 笔',`均价 ${fmt(s.mean)} 元　${s.active} 个消费日`,diff(s.n,t.n,'笔',has));
 return yyBoard(s,t,y,labels,monthly,cards)+yyRing(s)+`<div class="cols">${rank('商户排行',group(s.v,r=>r[2]),'merchant',6)}${card('账单概况',rowInfo('待分类',a.length+' 笔 · '+money(sum(a)))+rowInfo(housing?'其中住房相关':'已剔除住房相关',money(sum(h)))+rowInfo('已归类笔数占比',rate(s.n-a.length,s.n))+`<div class="buttons">${btn('page','核对原始流水','audit')}${btn('page','处理待分类','review','btn primary')}</div>`)}</div>`
}


function rowInfo(k,v){return `<div class="line"><span class="flex1">${k}</span><strong>${v}</strong></div>`}
function oneCat(s,k){return s.v.filter(r=>cat(r)===k)}
function explain(x){
 const {a,b,d,freq,price,k}=x;
 if(!a.length||!b.length)return `${cats[k]}${a.length?'本期':'上期'}有 ${a.length||b.length} 笔，另一期没有记录。`;
 return `${cats[k]}从 ${b.length} 笔变为 ${a.length} 笔，均价从 ${fmt(avg(b))} 元变为 ${fmt(avg(a))} 元。按上期均价估算，笔数变化贡献 ${signed(freq)} 元，均价变化贡献 ${signed(price)} 元。`
}
function brief(s,t){
 if(!t.rows.length)return `<p>${s.n?'消费最多的分类是「'+cats[s.groups[0].k]+'」，合计 '+money(s.groups[0].s)+'。':''}本期金额按已入账记录汇总。${yyComparable(s.p)||'没有可比的上期流水'}。</p>`;
 const a=compare(s,t),change=s.tot-t.tot,key=change===0?null:change>0?a[0]:a.at(-1),f=s.v.filter(r=>net(r)<5000),g=t.v.filter(r=>net(r)<5000);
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
 return `<div class="rowhead"><div class="buttons">${choose}${tiny('统计当前分类')}</div>${btn('catrows','查看交易 '+ico('ArrowRight',16),'','btn')}</div><div class="stats-grid">${stat('分类总支出',money(total),rows.length+' 笔交易')}${stat('支出占比',rate(total,s.tot),'占当前净消费')}${stat('平均每笔',money(avg(rows)),t.rows.length?'上期 '+money(avg(before)):'缺少可比时段')}${stat('消费频率',yyFull(s.p)?(rows.length/(s.d.length||1)).toFixed(2)+' 次':'—',yyFull(s.p)?'日均付款笔数':yyDailyNote(s.p))}</div>`+
 card('支出趋势',!rows.length?empty(selected===1&&!housing?'打开右上角「含住房」后可查看这类支出':'本期没有这类付款'):bar(s,[['支出金额',vals,'#ff7369'],['支出占比',vals.map((v,i)=>allValues[i]?+(v/allValues[i]*100).toFixed(2):0),'#ff9500']],p=>jump({p,k:selected}),true)+`<p class="tip">${a&&t.rows.length?explain(a):''}</p>`)+rank('分类商户排行',group(rows,r=>r[2]),'catmerchant',10)+breakdown(s,t)
}
function timePage(s){
 const rs=timeView==='in'?s.income:s.v,measure=z=>timeView==='cnt'?z.length:timeView==='in'?raw(z):sum(z),au=v=>timeView==='cnt'?v+' 笔':money(v);
 const ds=new Map(group(rs,day).map(g=>[g.k,measure(g.b)])),top=Math.max(1,...ds.values());
 let cal;
 if(period.length===4){
  const first=weekday(period+'01');
  cal=`<div class="cal">${[...'一二三四五六日'].map(a=>`<small>周${a}</small>`).join('')}${'<i></i>'.repeat(first)}${Array.from({length:daysIn(period)},(_,i)=>{const d=period+pad(i+1),v=ds.get(d)||0,ok=!!v||yyHasDate(d);return `<button data-a="date" data-v="${d}" class="calday" ${ok?'':'disabled'} style="--depth:${v?(.1+.88*Math.sqrt(v/top)).toFixed(2):0};color:${v/top>.36?'white':'#27272b'}"><span>${i+1}</span><b>${ok?(v?timeView==='cnt'?v:fmt(v,v>=100000?0:2):'—'):'未覆盖'}</b></button>`}).join('')}</div>`
 }else cal=`<div class="heat">${monthList(period).map(m=>`<div class="heatrow"><span>${title(m)}</span>${Array.from({length:31},(_,i)=>{let d=m+pad(i+1),v=ds.get(d)||0;return days(m).includes(d)&&(v||yyHasDate(d))?`<button data-a="date" data-v="${d}" style="--depth:${v?.16+.84*Math.sqrt(v/top):0}" aria-label="${title(d)} ${au(v)}" title="${title(d)} · ${au(v)}"></button>`:'<i></i>'}).join('')}</div>`).join('')}</div>`;
 function hchart(type,labels){let vs=labels.map((_,i)=>measure(rs.filter(r=>(type==='hour'?hour(r):weekday(day(r)))===i))/(timeView==='cnt'?1:100));return addChart('short',c=>{c.setOption({grid:{containLabel:true,left:5,right:16,top:38,bottom:14},tooltip:{trigger:'axis',confine:true},xAxis:{type:'category',data:labels},yAxis:{type:'value',name:timeView==='cnt'?'笔':'元'},series:[{type:'bar',itemStyle:{color:type==='hour'?'#6e7079':'#007aff',borderRadius:[4,4,0,0]},data:vs,barMaxWidth:36}]});c.on('click',p=>jump({test:r=>(type==='hour'?hour(r):weekday(day(r)))===p.dataIndex,label:p.name,type:timeView==='in'?'in':'expense'}))},'时段分布')}
 return card('日历热力图',cal+`<div class="smallnote">金额或笔数越高颜色越深。点日期查看流水。　最高 ${au(top===1&&!rs.length?0:top)}</div>`,toggle('time',[['money','日支出'],['in','日入账'],['cnt','消费笔数']],timeView))+card('24 小时分布（不含无时刻的银行补记）',hchart('hour',Array.from({length:24},(_,i)=>pad(i)+'时')))+card('星期分布',hchart('week',[...'一二三四五六日'].map(n=>'周'+n)))
}


function yyFull(p){
 if(!p||p==='_')return false
 const keys=[...coverage(p)]
 return !!keys.length&&keys.every(k=>!k.endsWith('~'))
}
function yyHasRows(p){return all.some(r=>scope(r,p))}
function yyComparable(p){
 if(!p||p==='_')return '全部年份不做环比'
 const prev=last(p)
 if(!yyHasRows(p))return '本期没有流水'
 if(!yyHasRows(prev))return timeTitle(p)+'没有流水'
 if(!yyFull(p)||!yyFull(prev))return '账单范围未覆盖完整时段'
 return sameCoverage(p,prev)?'':'两期覆盖的渠道不同'
}
function yyDailyNote(p){
 return p?'日期范围不完整，暂不计算日均。':'请选择覆盖完整的月份或年份查看日均。'
}
function yyHasDate(d){
 const m=d.slice(0,4)
 for(const [k,z] of coverageMap){
  if(source!=='all'&&k.split('/')[0]!==source)continue
  if(z.bank?z.parts.some(([a,b])=>a<=d&&d<=b):z.months.has(m)&&z.first<=d&&z.last>=d)return true
 }
 return false
}
function yyHistory(s){
 if(!s.p)return ''
 const history=[s.p]
 while(history.length<4)history.unshift(last(history[0]))
 const months=history.map(p=>{
  const value=yyHasRows(p)?sum(get(p)):null
  const incomplete=value!=null&&!yyFull(p)
  const changed=value!=null&&!incomplete&&p!==s.p&&yyFull(s.p)&&!sameCoverage(s.p,p)
  return {p,value,incomplete,changed}
 })
 const peak=Math.max(1,...months.map(x=>x.value||0))
 const columns=months.map(({p,value,incomplete,changed})=>{
  const label=p.length===4?Number(p.slice(2))+'月':'20'+p+'年'
  const info=value==null?'没有流水':money(value)+(incomplete?'，覆盖范围待确认':changed?'，渠道有差异':'')
  const height=value?Math.max(2,Math.round(82*value/peak)):0
  return `<button type="button" data-a="period" class="ylColumn ${p===s.p?'active':''} ${incomplete||changed?'partial':''}" data-v="${esc(p)}" ${value==null?'disabled':''} title="${esc(title(p)+' · '+info)}" aria-label="${esc(title(p)+'，'+info)}"><strong>${value===null?'—':fmt(value)}</strong><i style="height:${height}px"></i><small>${label}${incomplete||changed?' *':''}</small></button>`
 }).join('')
 const notes=[]
 if(months.some(m=>m.incomplete))notes.push('* 日期范围待确认')
 if(months.some(m=>m.changed))notes.push('* 渠道不同')
 if(months.some(m=>m.value===null))notes.push('— 没有流水')
 if(months.some(m=>m.value===0))notes.push('0.00 有流水，筛选后无净消费')
 const reason=yyComparable(s.p)
 if(reason)notes.push((reason.includes('范围未覆盖')&&months.some(m=>m.incomplete)?'':reason+'，')+'暂停'+(s.p.length===4?'整月环比':'年度对比'))
 return `<section class="ylPlot"><div class="ylPlotLabel">净消费趋势 <small>按已入账金额 · 元</small></div><div class="ylGraph">${columns}</div>${notes.length?`<small class="yy-plot-note">${notes.join('。')}。</small>`:''}</section>`
}


function listCoverage(){
 const map=new Map();
 for(const r of all){
  if(channelOf(r)==='bank')continue;
  const key=channelOf(r);
  if(!map.has(key))map.set(key,{title:sourceName(r),months:new Set(),first:day(r),last:day(r)});
  const z=map.get(key),date=day(r);z.first=date<z.first?date:z.first;z.last=date>z.last?date:z.last;z.months.add(ym(r))
 }
 for(const k of Object.keys(db.bank.accounts)){
  const key='bank/'+k,parts=db.bank.origins[k]||[];
  if(parts.length)map.set(key,{title:describeAccount(k),bank:true,parts:parts.map(([a,b])=>[bkDate(a),bkDate(b)])});
  else{
   const x=db.bank.list.filter(r=>bankLine(r)===k).map(r=>bkDate(r.date)).sort();
   if(x.length)map.set(key,{title:describeAccount(k),bank:true,parts:[[x[0],x.at(-1)]]})
  }
 }
 return map
}
function coverage(p){
 const res=new Set();
 if(!p||p==='_')return res;
 const ms=p.length===2?Array.from({length:12},(_,i)=>p+pad(i+1)):[p];
 for(const [key,z] of coverageMap){
  if(source!=='all'&&source!==key.split('/')[0])continue;
  let any=false,full=true;
  for(const m of ms){
   const a=m+'01',b=m+pad(daysIn(m));
   if(z.bank){
    any||=z.parts.some(([lo,hi])=>hi>=a&&lo<=b);
    full&&=z.parts.some(([lo,hi])=>lo<=a&&hi>=b)
   }else{
    any||=z.months.has(m);
    full&&=z.months.has(m)&&z.first<=a&&z.last>=b
   }
  }
  if(any)res.add(key+(full?'':'~'))
 }
 return res
}
function sameCoverage(p,q){
 const a=coverage(p),b=coverage(q);
 if(!a.size||a.size!==b.size)return false;
 return [...a].every(k=>!k.endsWith('~')&&b.has(k))
}
function coverageNote(p){
 const tips=[];
 if(source==='bank')tips.push('银行含平台已匹配记录，合计只记一次');
 const show=d=>'20'+d.slice(0,2)+'/'+d.slice(2,4)+'/'+d.slice(4,6);
 for(const [k,z] of coverageMap){
  if(source!=='all'&&source!==k.split('/')[0])continue;
  const end=z.bank?z.parts.map(x=>x[1]).sort().at(-1):z.last;
  if(!p||end.startsWith(p))tips.push((z.bank?'银行账期至 ':z.title+'末笔 ')+show(end))
 }
 const waiting=bankRows().filter(x=>x.status==='wait');
 if(waiting.length)tips.push('银行待确认 '+waiting.length+' 笔，未计入');
 if(p&&auditMonths().length&&!coverage(p).size)tips.push('本期暂无该渠道的数据');
 return [...new Set(tips)].join(' · ')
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
 const baseline=ms.length&&ms.every(p=>sameCoverage(s.p,p)&&yyHasRows(p))?ms.map(p=>get(p)):null;
 const unusual=baseline?s.groups.map(g=>{
  const amts=baseline.map(a=>sum(a.filter(r=>cat(r)===g.k)));
  const base=Math.round(amts.reduce((a,b)=>a+b,0)/3);
  return {...g,base,d:g.s-base};
 }).filter(g=>g.d>0).sort((a,b)=>b.d-a.d).slice(0,3):[];
 const stress=baseline?card('哪些开销超出平时',`<p class="sm">对照前三个自然月的月均金额，按多花的金额排序。点选可核对本期明细。</p>`+(unusual.map(g=>btn('focusCat',`${dot(g.k)}<span class="flex1">${cats[g.k]}<small>　月均 ${fmt(g.base)} → 本期 ${fmt(g.s)}</small></span><b class="red">+${money(g.d)}</b>`,g.k,'line')).join('')||empty('各类消费均未高于前三个月的平均值'))):'';
 const wc=!yyFull(s.p)?rowInfo('周六、周日 · 已记',money(costBreak))+rowInfo('周一至周五 · 已记',money(costBiz))+'<p class="tip">'+yyDailyNote(s.p)+'</p>':breaks&&biz?`<p class="read">周末日均 <b>${money(costBreak/breaks)}</b>，周一至周五日均 <b>${money(costBiz/biz)}</b>。${Math.round(costBreak/breaks)===Math.round(costBiz/biz)?'两者日均相同。':'周末每天'+(costBreak/breaks>costBiz/biz?'多':'少')+'花 '+money(Math.abs(costBreak/breaks-costBiz/biz))+'。'}</p>`+rowInfo('周六、周日 · '+breaks+' 天',money(costBreak))+rowInfo('周一至周五 · '+biz+' 天',money(costBiz))+'<p class="tip">按日历计算，包含零消费日，未按节假日调休。</p>':empty();
 return stress+`<div class="cols">${card('小额累积',`<p class="sm">同一商户单笔不足 30 元，至少 6 次。点选查看明细。</p>`+(lines||empty('当前没有达到条件的商户')))}${card('周末花得更多吗？',wc)}</div>`
}

function insights(s,t){
 const z=s.v,night=z.filter(r=>hour(r)>=22||hour(r)<5),end=z.filter(r=>weekday(day(r))>=5),lo=z.filter(r=>net(r)<5000),hi=z.filter(r=>net(r)>=db.limit),daysOff=s.d.filter(d=>weekday(d)>=5).length;
 const subs=group((s.p.length===4?get(s.p.slice(0,2)):z).filter(r=>r[1]===0&&net(r)>=500&&cat(r)!==1),r=>r[2]+'|'+net(r)).filter(o=>uniq(o.b.map(ym)).length>=3&&o.n<=uniq(o.b.map(ym)).length*1.4&&(s.p.length!==4||o.b.some(r=>ym(r)===s.p)));
 return `<div class="stats-grid">${stat('小额高频',money(sum(lo)),`不足 50 元 · ${lo.length} 笔`)}${stat('深夜消费',money(sum(night)),`22:00 至次日 05:00 · ${night.length} 笔`)}${stat('周末消费',money(sum(end)),`${yyFull(s.p)?daysOff+' 天 · 日均 '+money(sum(end)/(daysOff||1)):'按已入账统计 · 暂不算日均'}`)}${stat('大额消费',money(sum(hi)),`${hi.length} 笔 · 占 ${rate(sum(hi),s.tot)}`)}</div>`+
 localStory(s,t)+card('消费变化',brief(s,t),btn('page','查看智能分析 ↗','agent','blue'))+
 `<div class="cols">${rank('最常付款的商户',group(z.filter(r=>r[1]===0),r=>r[2]).sort((a,b)=>b.n-a.n),'yyPaidMerchant')}${rank('深夜消费排行',group(night,r=>r[2]),'night')}</div>`+
 card('疑似周期扣费',`<p class="sm">${s.p.length===4?'本月有付款，且在所选年份内':''}同一商户、同金额，在至少 3 个不同月份出现，且接近每月一笔。仅为线索，不能据此确定订阅。</p>`+(subs.length?subs.slice(0,12).map(o=>btn('yySub',`<span class="flex1">${esc(o.b[0][2])}</span><small>${uniq(o.b.map(ym)).length} 个月</small><b>${o.n} × ${money(net(o.b[0]))}</b>`,JSON.stringify([o.b[0][2],net(o.b[0])]),'line')).join(''):empty(period.length===4?'本月未发现满足条件的周期支出':'没有满足条件的记录')))+breakdown(s,t)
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
 const earlierMonths=s.p.length===4?[last(s.p),last(last(s.p)),last(last(last(s.p)))]:[],recent=earlierMonths.length===3&&earlierMonths.every(m=>sameCoverage(m,s.p)&&yyHasRows(m))?earlierMonths.map(m=>get(m).filter(r=>cat(r)===x.k)):null;
 
 const sorted=x.a.slice().sort((a,b)=>net(b)-net(a)),pair=sorted.slice(0,2),big=sum(pair),diffWithout=x.d-big;
 const impact=x.d>0&&pair.length===2&&sorted.length>2&&big>=x.d*.45?
 `<p><b>先核对两笔最大的${cats[x.k]}付款。</b> ${pair.map(r=>fmt(net(r))+' 元').join(' 和 ')}，合计 ${money(big)}。若只扣掉本期这两笔，再与${timeTitle(s.p)}该类全部消费相比，差额为 ${signed(diffWithout)} 元。${btn('bigpair','查看这两笔 ↗',x.k,'blue')}</p>`:'';

 const base=recent?recent.reduce((v,b)=>v+sum(b),0)/3:0;
 return card('本期消费拆解',`<div class="read"><p><b>净消费较${timeTitle(s.p)}${d?'变动 '+signed(d)+' 元':'持平'}${d&&main.d?`，同方向变动中${cats[main.k]}贡献最大`:''}。</b> ${cats[main.k]}从 ${money(sum(main.b))} 变为 ${money(sum(main.a))}。若剔除该分类，其余支出合计变动 ${signed(remaining)} 元${prior?'（'+(remaining<0?'下降 ':remaining>0?'增加 ':'持平 ')+rate(Math.abs(remaining),prior)+'）':''}。</p><p><b>${pos.length?'增加最多的分类':'变化较大的分类'} · ${cats[x.k]}</b>　${explain(x)}${piece}</p>${impact}${base?`<p>${cats[x.k]}在前三个自然月平均为 ${money(base)}，本月比这个平均值${sum(x.a)>=base?'高':'低'} ${money(Math.abs(sum(x.a)-base))}。</p>`:''}<div class="buttons">${btn('category','查看'+cats[x.k]+'的趋势',x.k,'btn primary')}${btn('focusCat','查看这组消费',x.k)}${main.k!==x.k?btn('category','查看'+cats[main.k],main.k):''}</div></div>`,tiny(title(s.p)+' · 按当前筛选计算'))
}


let checkId=0,checkWait=false,statusWait=false,checkMemo=null,codexState='',nonceId=0,aiMemo=null,onlineLive=false,focusSkip=new Set(),previewed=false;
const reviewKey=()=>[rev,period,source,housing,size,db.limit].join('|');
const sub50=rows=>rows.filter(r=>net(r)<5000);
const moreLess=n=>n===0?'持平':(n>0?'增加 ':'减少 ')+money(Math.abs(n));
const catN=(v,k)=>v.filter(r=>cat(r)===k);
function pattern(s,t){
 const now=sub50(s.v),old=sub50(t.v),smallDiff=sum(now)-sum(old),d=s.tot-t.tot,has=t.rows.length>0;
 const values=compare(s,t),rise=values.filter(o=>o.d>0),major=values.slice().sort((x,y)=>Math.abs(y.d)-Math.abs(x.d))[0];
 const smallChanges=values.map(x=>({k:x.k,d:sum(sub50(x.a))-sum(sub50(x.b))})).sort((x,y)=>y.d-x.d);
 const up=smallChanges.filter(v=>v.d>0).slice(0,2);
 const taxi=catN(s.v,4),am=taxi.filter(r=>hour(r)>=5&&hour(r)<12);
 return {now,old,smallDiff,d,has,values,rise,major,up,taxi,am}
}
function analysisHero(s,t){
 const {now,smallDiff,d,has,major}=pattern(s,t);
 const deltaLabel=has?(t.tot?rate(Math.abs(d),t.tot):money(Math.abs(d))):'';
 const opposite=has&&d*smallDiff<0;
 const heading=!s.n?'当前范围没有消费':!has?(s.groups.length?cats[s.groups[0].k]+'支出最高':'本期净消费'):d===0?'净消费与上期持平':`总额${d<0?'下降':'上升'} ${deltaLabel}`+(opposite?`，小额消费${smallDiff>0?'却在增加':'反而减少'}`:'');
 const insight=has&&major&&major.d?`${cats[major.k]}变化最大，比${timeTitle(s.p)}${moreLess(major.d)}。`+(d!==major.d?`两期都不计${cats[major.k]}，其他消费合计${moreLess(d-major.d)}。`:''):s.n?`最大一类合计 ${money(s.groups[0].s)}，占净消费的 ${rate(s.groups[0].s,s.tot)}。`:'试试切换月份或重置金额筛选。';
 const graph=yyHistory(s);
 return `<div class="card ylHero"><div><div class="ylCap">${ico('Sparkles',15)} ${title(s.p)} · 本机分析</div><h2>${heading}</h2><p>${insight}</p><div class="ylNumbers"><div><small>净消费</small><b>¥${fmt(s.tot)}</b></div><div><small>消费笔数</small><b>${s.n}</b></div><div><small>不足 50 元</small><b>¥${fmt(sum(now))}</b></div></div></div>${graph}</div>`;
}
function signals(s,t){
 const {now,old,has,smallDiff,rise,up,taxi,am,values}=pattern(s,t);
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
 const useCab=taxi.length>=3;
 const target=useCab?4:values.filter(x=>x.a.length>2&&x.k!==rise[0]?.k).sort((a,b)=>b.a.length-a.a.length)[0]?.k;
 if(target!=null){
  const x=values.find(v=>v.k===target),a=x.a,b=x.b;
  signal(cats[target]+' · 消费频率',target,a.length+' 笔 / '+uniq(a.map(day)).length+' 天',(useCab?`其中 ${am.length} 笔在早上 5 点至中午 12 点前，合计 ${money(sum(am))}。`:`本期合计 ${money(sum(a))}。`)+(has&&b.length?`单笔均价由 ${fmt(avg(b))} 变为 ${fmt(avg(a))} 元。`:`平均每笔 ${money(avg(a))}。`),btn('focusCat','查看'+cats[target]+'明细 ↗',target,'blue'))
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
function enrich(s,t){
 const {now,old,has,taxi,am,values}=pattern(s,t);
 return [
  `本期不足50元的消费 ${now.length} 笔，合计 ${money(sum(now))}。`+(has?`上期 ${old.length} 笔，合计 ${money(sum(old))}。`:''),
  taxi.length?`打车覆盖 ${uniq(taxi.map(day)).length} 天，其中5点至12点前 ${am.length} 笔，合计 ${money(sum(am))}。`:'',
  ...values.filter(x=>x.a.length>=3).slice(0,6).map(x=>`${cats[x.k]}中金额最高的两笔合计 ${money(sum(x.a.slice().sort((a,b)=>net(b)-net(a)).slice(0,2)))}，单笔低于50元的合计 ${money(sum(sub50(x.a)))}。`)
 ].filter(Boolean)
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
 if(!isNative)return card('GPT 智能分析 · 网页离线模式','<p class="read">此文件仅在本机计算，可复制分类汇总到 ChatGPT。使用 Mac 桌面版可通过 Codex 登录或自备 OpenAI API 密钥解读，网页不会索取密钥。</p>',btn('copy','复制分类汇总','','btn primary'));
 const ok=checkMemo?.key===keyVerify()&&checkMemo.result;
 const full=!housing&&size==='all'&&source==='all'&&period.length===4;
 const info=!full?'选择全部渠道、全部金额的单月并关闭住房，即可核对本地账本。':dirty||sending||!stored?'保存完成后再核验':ok?.ok?`MCP 已核对 · 版本 ${ok.revision} · ${ok.count} 笔 · ${money(ok.net)}`:ok?.error||'正在对比本机数据库…';
 const live=aggregate(),show=aiMemo?.key===live&&aiMemo.value;
 const api=reviewSummary===live&&reviewResult;
 const detail=show?`<div class="ylReply"><b>${aiMemo.ok?'Codex 解读 · 请核对数字':'未生成在线解读'}</b><p>${esc(show)}</p></div>`:'';
 return `<section class="card ylActions"><div class="ylFlex"><div><b>${ico('Bot',17)} GPT 智能分析 · Codex 解读</b><p>预览后可用 ChatGPT 登录分析分类汇总。会消耗 Codex 用量，无需填写密钥。</p></div><div class="buttons">${btn('ylStatus',statusWait?'检测中…':'检测连接','','btn','',statusWait||onlineLive)}${btn('ylLaunch',onlineLive?'正在解读…':'预览并解读','','btn primary','',onlineLive||statusWait||!s.n||reviewLive)}</div></div>${codexState?`<p class="ylNote">${esc(codexState)}</p>`:''}${detail}<div class="ylFoot"><span>${esc(info)}</span>${full?btn('ylVerify','重新核验','','blue','',checkWait||dirty||sending||!stored):''}${btn('copy','复制汇总','','blue')}</div><details open><summary>使用 OpenAI API 密钥</summary><p class="sm">API 另行计费，密钥仅本次使用。${btn('reviewApi',reviewLive?'等待解读…':'预览 API 请求','','blue','',reviewLive||onlineLive||!s.n)}</p>${api?`<p class="ylApi">${esc(api)}</p>`:''}</details></section>`
}
function runCodex(status){
 if(statusWait||onlineLive||reviewLive||!isNative)return;
 const ticket=++nonceId;
 if(status){statusWait=true;codexState='正在检测 Codex 登录与可用性，不发送账单。'}
 else {onlineLive=true;aiMemo={key:aggregate(),ticket}}
 render();bridge.postMessage(status?{action:'codexStatus',ticket}:{action:'codexReview',ticket,summary:aiMemo.key})
}
window.yyLocalDone=(op,ticket,res)=>{
 if(op==='verifyLedger'){
  if(checkMemo?.ticket!==ticket)return;
  checkWait=false;checkMemo.result=res;
  if(page==='agent'){
    const el=document.querySelector?.('.ylFoot span');
    if(!el||checkMemo.key!==keyVerify()||source!=='all'||size!=='all'||housing||dirty||sending)render();
    else {el.textContent=res.ok?`MCP 已核对 · 版本 ${res.revision} · ${res.count} 笔 · ${money(res.net)}`:res.error||'本机核验失败';const b=document.querySelector?.('[data-a="ylVerify"]');if(b)b.disabled=false}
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
 const top=compare(s,t),taxi=top.find(x=>x.k===4),growth=top.filter(x=>x.d>0).slice(0,3);
 const qs=['最近哪里花多了？','打车为什么变多？','不算购物还差多少？','50 元以下都花在哪？','住房影响有多大？'];
 function answer(str){
 let k=cats.findIndex(n=>str.includes(n)||str.includes(n.slice(0,2))),kind=k;
 if(str.includes('外卖')){
  const delivery=s.v.filter(r=>cat(r)===2&&/外卖|饿了么|美团专送/.test(r[2]));
  return '明确含外卖线索的餐饮有 '+delivery.length+' 笔，共 '+money(sum(delivery))+'。全部餐饮为 '+money(sum(s.v.filter(r=>cat(r)===2)))+'，无法仅凭店名区分其余堂食和外卖。'+btn('category','查看全部餐饮 ↗',2,'blue')
 }
 if(!str||str===qs[0]||str.includes('最多'))return brief(s,t)+(t.rows.length?`<p>增加最多的几项为 ${growth.map(o=>cats[o.k]+' '+signed(o.d)+' 元').join('、')||'无'}。</p>`:'');
 if(str===qs[2]||/去掉购物|不算购物|除去购物/.test(str)){let u=s.v.filter(r=>cat(r)!==8),w=t.v.filter(r=>cat(r)!==8);return `去掉购物后，本期为 ${money(sum(u))}，${t.rows.length?'上期为 '+money(sum(w))+'，差额为 '+signed(sum(u)-sum(w))+' 元。':'暂无可比的上期数据。'}`}
 if(str.includes('住房')||str.includes('房租'))return `当前时段住房类付款 ${money(sum(get(s.p,true).filter(r=>cat(r)===1)))}，剔除后剩余 ${money(sum(get(s.p,false)))}。账单只显示付款，未分摊到各月，也不推断个人承担比例。`;
 if(str.includes('50')||str.includes('小额')){const a=s.v.filter(r=>net(r)<5000),b=t.v.filter(r=>net(r)<5000);return `本期 ${a.length} 笔共 ${money(sum(a))}。${t.rows.length?'比上期 '+delta(sum(a)-sum(b))+' 元。':''}金额最高的分类为 ${group(a,cat).slice(0,4).map(o=>cats[o.k]+' '+money(o.s)).join('、')||'无'}。`+btn('low','看这组交易 ↗','','blue')}
 if(kind>=0){const item=top.find(o=>o.k===kind);return !item?'当前筛选条件下没有此类记录。':`本期${cats[kind]} ${money(sum(item.a))}。${t.rows.length?explain(item):''}`+btn('category','查看分类 ↗',kind,'blue')}
 const found=s.v.filter(r=>r[2].toLowerCase().includes(str.trim().toLowerCase()));return found.length?`${esc(str)}相关交易 ${found.length} 笔，合计 ${money(sum(found))}。`:'未匹配到商户或分类。请试试「美团」「餐饮」或上方示例。'
 }
 return autoReport(s,t)+
 card('按当前筛选查账',`<div class="buttons">${qs.map(a=>btn('ask',a,a,'btn '+(a===ask?'primary':''))).join('')}</div><form id="question" class="search"><input type="text" id="ask" value="${esc(ask)}" placeholder="输入商户名或分类，如美团、打车" maxlength="80"><button class="btn primary">查询</button></form><div class="read answer">${answer(ask)}</div><p class="sm">这里的查账在本机完成。桌面版的在线解读只接收经你预览确认的分类汇总。</p>`,btn('copy',ico('ClipboardList')+'复制给 ChatGPT'))+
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
function safe(r){return r[1]===0&&!/^(美团|美团平台商户|微信小店|扫码付款|拼多多|淘宝|微店|京东|Apple|群接龙|华为支付|商户 .{4}|其他|京东商城平台商户|零售商户|财付通|商户付款)$/.test(r[2])}
let batches=[];
function review(s){
 batches=group(s.unknown,r=>safe(r)?r[2]:r[6]);if(skip>=batches.length)skip=Math.max(0,skip-20);
 return reviewTools(s)+card('待分类',`<div class="read">本期有 <b>${s.unknown.length} 笔</b> 待分类，共 ${money(sum(s.unknown))}，已计入净消费。勾选「记住」后，历史和将来的同名待分类商户也会使用这条规则。可在设置中移除。</div>`+(batches.length?batches.slice(skip,skip+20).map(({b,n,s},i)=>`<div class="line batch"><span class="flex1">${esc(b[0][2])}${tiny('<br>'+nice(b[0])+(n>1?' 等 '+n+' 笔':''))}</span><strong>${money(s)}</strong>${safe(b[0])?`<label class="sm"><input type="checkbox" id="keep${i+skip}"> 记住</label>`:''}${sel('c'+(i+skip),cats.map((x,y)=>[y,y?x:'选择分类']),0,'给商户归类')}${btn('assign','应用',i+skip)}</div>`).join('')+pager(batches.length):empty('本期没有待分类的消费')),btn('undo',ico('Undo2')+'撤销上次修改','','btn','',undo.length===0))
}
function audit(s){
 let a=s.rows,exp=a.filter(r=>r[1]<5),cm=exp.filter(r=>r[1]<2),ex=exp.filter(r=>r[1]>1),full=cm.filter(r=>r[4]>0&&net(r)===0),part=cm.filter(r=>r[4]>0&&net(r)>0),inc=a.filter(r=>r[1]===6),rf=a.filter(r=>r[1]===5),ne=a.filter(r=>r[1]===7);
 return bankSection()+refundBox()+card('从支出到净消费',`<p class="sm">此处核对选中时段及渠道的主账本流水。原单按付款日冲减，到账退款单独核对。</p>`+
 [['支出原额（不含已关闭）',exp,'out'],['减　转账、红包和其他支出',ex,'other'],['减　商户与扫码全额退款',full,'full'],['减　商户与扫码部分退款',part,'partial']].map(([n,r,type],i)=>btn('auditrows',`<span class="flex1">${n}</span><small>${r.length} 笔</small><b>${money(i===3?sum(r,o=>o[4]):raw(r))}</b>${ico('ChevronRight')}`,type,'line')).join('')+
 rowInfo('净消费（含住房）',money(sum(cm)))+rowInfo('其中住房',money(sum(cm.filter(r=>cat(r)===1))))+rowInfo('净消费（不含住房）',money(sum(cm.filter(r=>cat(r)!==1)))))+
 card('入账与中性交易',rowInfo('非退款入账（含转账） · '+inc.length+' 笔',money(raw(inc)))+rowInfo('退款到账 · '+rf.length+' 笔',money(raw(rf)))+rowInfo('入账与退款合计',money(raw(inc)+raw(rf)))+rowInfo('中性交易 · '+ne.length+' 笔',money(raw(ne)))+`<p class="tip">非退款入账未扣除转账，不等同于净收入。原单按支付日期扣减，退款按到账日期展示，避免重复冲减。已关闭的支付宝订单归入中性交易。</p>`)+
 card('数据来源',`<div class="read">微信 ${db.adds.filter(r=>channelOf(r)==='wechat').length} 笔、支付宝 ${db.adds.filter(r=>channelOf(r)==='alipay').length} 笔、银行 ${recon.entries.length} 笔。银行中 ${recon.entries.filter(x=>x.status==='linked').length} 笔平台已有，${recon.entries.filter(x=>x.status==='pay').length} 笔独立消费。主账本共 ${all.length.toLocaleString()} 笔。</div>`,btn('dup','测试平台去重'))
}


function home(){
 const active=get('',false,'all'),u=active.filter(r=>!cat(r));
 return `<div class="stats-grid">${stat('主账本流水',all.length.toLocaleString()+' 笔','已去重的原始流水')}${stat('账本跨度',monthKeys().length+' 个月',all.length?nice(all.at(-1)).slice(0,10)+' 至 '+nice(all[0]).slice(0,10):'暂无入账记录')}${stat('非住房消费',active.length+' 笔','按付款日扣减原单退款')}${stat('归类进度',rate(active.length-u.length,active.length),u.length+' 笔待确认')}</div>`+
 card('导入账单',`<label class="drop" id="drop">${ico('CloudUpload',38)}<strong>${busy?'正在本机核对账单…':'将账单拖到这里，或点击选择文件'}</strong><small>微信 XLSX / CSV　·　支付宝 CSV　·　银行 PDF / CSV / XLSX　·　岁余备份 JSON</small><input type="file" id="files" accept=".xlsx,.csv,.json,.pdf" multiple ${busy?'disabled':''}></label><p class="tip">微信、支付宝明细可一起导入。银行流水每次单独导入一份，在「账单核对」确认。其他银行优先用 CSV 或 XLSX，PDF 只支持已验证版式。备份 JSON 请单独导入。</p>`+(report?`<div class="answer">${esc(report)}</div>`:'')+`<div class="buttons">${btn('latest','查看最近一个月','','btn primary')}${btn('allreview','处理全部待分类')}${btn('undo','撤销上次修改','','btn','',!undo.length)}</div>`,btn('dup','测试平台去重','','blue'))+
 card('按年度查看',years().map(y=>btn('year',`<span class="flex1">${title(y)}</span><small>${all.filter(r=>scope(r,y)).length} 笔流水</small><b>${money(sum(get(y,false,'all')))}</b>${ico('ChevronRight',15)}`,y,'line')).join(''),tiny('净消费 · 不含住房'))+
 card('我的账本',`<p class="read">银行流水在「账单核对」中查看。已匹配的交易只算一次，独立消费需要确认。非退款入账包含部分转账，不等同于净收入。分类依据平台分类和关键词推断，可在交易记录中修正。</p>`,btn('page','管理备份','settings','blue'))
}
function settings(){
 return yySettings()+syncPanel()+card('GPT 智能分析',isNative?'<p class="read">在「智能分析」中检测本机 Codex 登录，或使用自己的 OpenAI API 密钥。预览后确认才会发送分类汇总，密钥仅当次使用。</p>':'<p class="read">当前为网页离线版，可在智能分析复制汇总。Codex 和 OpenAI API 入口在 Mac 桌面版。</p>',btn('page','前往智能分析','agent','blue'))+backupControls()+card('大额交易门槛',`<form class="search" id="threshold"><input type="number" id="limit" value="${db.limit/100}" required min="1" max="10000000" step=".01" aria-label="单笔金额门槛"><span>元</span><button class="btn primary">保存</button></form><p class="tip">单笔达到门槛即算大额。有效消费按退款后的金额筛选，入账和原始流水按原额筛选。复盘中「不足 50 元」的观察标准固定不变。</p>`)+
 card('已记住的商户',db.rules.length?db.rules.map(([m,k],i)=>`<div class="line"><span class="flex1">${esc(m)}</span>${cats[k]}${btn('forget','移除',i)}</div>`).join(''):empty('在待分类页勾选「记住」后，规则会出现在这里'))+
 card('关于岁余 · Year by Year',`<p class="yy-tagline">记录日常，岁岁有余。<span lang="en">Every little thing adds up.</span></p><p class="read">分类修正优先于商户规则。更换设备前请导出备份。</p><details><summary>开源项目与许可</summary><pre>${esc($('license').textContent)}</pre></details>`)
}
function download(name,s,type){
 if(isNative){bridge.postMessage({action:'download',name,text:s});return}
 const link=document.createElement('a'),url=URL.createObjectURL(new Blob([s],{type}));
 link.href=url;link.download=name;document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000)
}
function csv(){
 const cell=x=>'"'+String(x).replace(/^\s*[=+\-@\t\r]/,s=>"'"+s).replace(/"/g,'""')+'"';
 const lines=exportRows.map(r=>[nice(r),sourceName(r),r[2],kinds[r[1]],(r[3]/100).toFixed(2),(r[4]/100).toFixed(2),r[1]<2?(net(r)/100).toFixed(2):'',expense(r)?cats[cat(r)]:''].map(cell).join(','));
 download('岁余-交易-'+title(period)+'.csv','\ufeff交易日期,渠道,交易对象,类型,原额,原单已退,净消费,分类\r\n'+lines.join('\r\n'),'text/csv;charset=utf-8')
}
function importRows(rows,trial=false,facts={}){
 const result=merge(db.adds,rows);
 if(result.conflict)throw Error('有 '+result.conflict+' 笔交易单号相同但日期、类型或原额不符，本批未导入。');
 if(!trial&&(result.added||result.updated||Object.keys(facts.proof||{}).some(k=>db.bank.proof[k]!==facts.proof[k]||!db.bank.route[k]))){
  const additions=result.rows;
  if(!additions.every(valid))throw Error('有无法识别的交易，账本未改变。');
  backup();db.adds=additions;Object.assign(db.bank.proof,facts.proof||{});Object.assign(db.bank.route,facts.route||{});

  update();chooseLatest();save()
 }
 report=(trial?'模拟重复合并微信与支付宝。':'导入完成。')+'新增 '+result.added+' 笔，更新状态或退款 '+result.updated+' 笔，跳过重复 '+result.skipped+' 笔。'
}
async function readBills(files){
 if(!files.length||busy)return;
 if(files.some(f=>/\.pdf$/i.test(f.name))){
  if(files.length>1){bankDraft=null;bankNote='银行流水 PDF 请单独导入，每次一份。本批文件尚未写入。';return revealBank()}
  return readBank(files[0])
 }
 if(files.length===1&&/\.json$/i.test(files[0].name))return previewBackup(files[0]);
 busy=true;report='';go('home');let sheet=null;
 try{
  let batch=[],facts=[];
  for(let f of files){
   const {rows}=await parseWxFile(f);
   if(isBankSheet(rows)){
    if(files.length!==1)throw Error('银行表格请单独导入。本批没有写入。');
    sheet=rows;break
   }
   batch.push(...parseRows(rows,normalize));facts.push(...bindFacts(rows))
  }
  if(!sheet)importRows(batch,false,await checkFacts(facts))
 }catch(e){report='导入未完成。'+e.message}
 finally{busy=false}
 if(sheet)return readBank(files[0],sheet);
 go('home');msg(report)
}
function clearScope(){restrict=null;merchant='';focusName='';skip=0}
function reset(){clearScope();filterCat=-1;q='';kind='expense';orderby='latest'}
function go(p){
 if(p==='home')source='all';
 if(p!=='audit'){resetBankPreview();bankNote=''}
 if(p==='audit'&&page!=='audit'){bankView='';bankOffset=0}
 page=p;drawer=false;reset();pendingRestore=null;
 if(p==='monthly'&&(period.length!==4||!monthKeys().includes(period)))period=lastMonth.startsWith(period)&&monthKeys().includes(lastMonth)?lastMonth:monthList(period).at(-1)||monthKeys()[0]||currentMonth();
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
function setDate(p){if(page==='audit'){bankView='';bankOffset=0}period=p;if(p.length===4)lastMonth=p;clearScope();render(true)}
function render(top=false){
 charts.forEach(c=>c.dispose());charts=[];pending=[];
 const folded=false;document.documentElement.dataset.sidebar=folded?'collapsed':'expanded';
 const s=statistics(period),t=compareTo(s);
 document.documentElement.dataset.page=page;
 const view=({home,yearly:overview,monthly:overview,category,time:timePage,insights,transactions:transaction,review,audit,agent:agentPage,settings})[page](s,t);

 
 const covers=coverageNote(period);
 const mismatch=page!=='audit'&&period&&coverage(last(period)).size&&!sameCoverage(period,last(period))?yyComparable(period)+'，暂停'+(period.length===4?'整月环比':'年度对比'):'';
 const scopeNote=['home','settings'].includes(page)?'':`<div class="scope">${[covers,mismatch,page==='audit'?'全部金额，含住房':kind==='expense'?(housing?'含住房':'不含住房'):'原始流水含住房',page==='audit'||size==='all'?'':(size==='large'?'单笔 ≥ ':'单笔 < ')+money(db.limit)].filter(Boolean).join('　·　')}</div>`;
 const srcPicker=['home','settings'].includes(page)?'':toggle('platform',[['all','全部渠道'],['wechat','微信'],['alipay','支付宝'],['bank','银行']],source);

 root.innerHTML=`<div class="app-shell ${folded?'sidebar-collapsed':''} ${drawer?'drawer':''}">${nav()}${btn('side','','','shade','关闭菜单')}<main class="content"><div class="yy-top">${yyMast()}</div><div class="pad"><div class="monthly-page">${!stored?'<div class="warn">本地保存异常，请在设置中导出完整备份后重试。</div>':''}${yyHeading(srcPicker,scopeNote)}${view}<footer>岁余　·　1.4.0　·　Year by Year</footer></div></div></main></div><div id="toast" role="status" ${toast?'':'hidden'}>${esc(toast)}</div>`;
 yyMount();yyColor();yyDrawerState();
 paintStatus();verifyLedger();if(top)window.scrollTo(0,0)
}

let reviewTicket=0,reviewLive=false,reviewResult='',reviewOK=false,reviewSummary='';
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

function copySummary(){
 const s=statistics(period),t=compareTo(s);
 const txt=['请根据以下分类汇总复盘支出，说明哪些变化来自次数、哪些来自均价，区分已知与推测，列出最值得核对的两件事。金额单位为元。',title(period)+' '+sourceTitle()+'消费，'+(housing?'含住房':'不含住房')+'，'+(size==='all'?'全部金额':(size==='large'?'≥':'<')+money(db.limit))+'，合计 '+s.n+' 笔 '+money(s.tot),
 t.rows.length?'上期为'+title(t.p)+'，合计 '+t.n+' 笔 '+money(t.tot)+'，本期相比上期变化 '+signed(s.tot-t.tot)+' 元。':'两期数据不足或来源不同，不可比较。',
 coverageNote(period)+' 按已导入流水计算，账单可能不完整。',
 ...enrich(s,t),
 '类别 | 本期笔数 | 本期金额 | 上期笔数 | 上期金额 | 增减',
 ...compare(s,t).map(x=>[cats[x.k],x.a.length,fmt(sum(x.a)),t.rows.length?x.b.length:'—',t.rows.length?fmt(sum(x.b)):'—',t.rows.length?signed(x.d):'—'].join(' | '))].join('\n');
 return txt
}

function reviewApi(){
 if(!isNative||reviewLive||onlineLive)return;
 reviewLive=true;reviewResult='';reviewSummary=aggregate();render();
 bridge.postMessage({action:'review',ticket:++reviewTicket,summary:reviewSummary})
}
window.yyReviewDone=(ticket,value,ok)=>{
 if(ticket!==reviewTicket)return;
 reviewLive=false;reviewOK=ok;reviewResult=value;
 if(page==='agent')render();
 if(!value)msg('已取消，未发送');
 else if(page!=='agent'||reviewSummary!==aggregate())msg('复盘已返回，请回到原时段和渠道查看')
};
async function copy(){
 const txt=copySummary();
 if(isNative){bridge.postMessage({action:'copy',text:txt});return msg('已复制分类汇总，请粘贴到对话中')}
 try{await navigator.clipboard.writeText(txt);msg('已复制分类汇总，不含商户和单号')}catch{
 const box=document.createElement('textarea');box.value=txt;document.body.append(box);box.select();let ok=false;try{ok=document.execCommand('copy')}catch{}box.remove();if(ok)msg('已复制分类汇总');else window.prompt('按 ⌘C 或 Ctrl+C 复制',txt)}
}


function committed(text='已更新'){save();render();msg(stored?text:'本地存储不可用，请导出备份')}
root.addEventListener('click',e=>{
 const target=e.target.closest('[data-a]');if(!target||target.disabled)return;
 const {a,v}=target.dataset;
 switch(a){
 case 'bkTab':return bankFilter(v);
 case 'bkScope':return seeAllBank(v);
 case 'bkMore':bankOffset+=Number(v);render();$('bkRows')?.scrollIntoView({block:'start'});return;
 case 'rfToggle':rfOpen=!rfOpen;rfIndex=0;rfPicked='';break;
 case 'rfPage':rfIndex+=Number(v);rfPicked='';break;
 case 'rfSelect':rfPicked=rfPicked===v?'':v;rfPickPage=0;break;
 case 'rfNext':rfPickPage+=Number(v);break;
 case 'rfAttach':case 'rfDetach':return linkCredit(v,a==='rfDetach');
 case 'bankAttach':case 'bankDetach':return applyBankRefund(+v,a==='bankDetach');
 case 'bkRefund':return confirmStandaloneRefund(+v);
 case 'bkIn':return decideBank(+v,'in');
 case 'bkRepay':return decideBank(+v,'repay');
 case 'bkPay':return decideBank(+v,'pay');
 case 'bkWait':return decideBank(+v,'wait');
 case 'bkReset':return decideBank(+v,'reset');
 case 'bkSkip':return decideBank(+v,'skip');
 case 'bkAdopt':return adoptBank();
 case 'bkCancel':resetBankPreview();bankNote='已取消，账本未改变。';return revealBank();
 case 'ylSkip':if(focusSkip.has(+v))focusSkip.delete(+v);else focusSkip.add(+v);break;
case 'ylReset':focusSkip.clear();break;
case 'ylVerify':verifyLedger(true);return render();
case 'ylStatus':return runCodex(true);
case 'ylLaunch':return runCodex(false);
case 'platform':{
 source=v;reset();ask='';
 if(page==='audit'){bankView='';bankOffset=0;break}
 break
}
case 'tinyrows':return jump({m:v,test:r=>safe(r)&&net(r)<3000,label:v+' · 单笔不足 30 元'});
case 'page':return go(v);
 case 'side':return yyDrawer(!drawer);
 case 'yySub':{const [m,amt]=JSON.parse(v);return jump({p:period.length===4?period.slice(0,2):period,m,test:r=>r[1]===0&&net(r)===amt&&cat(r)!==1,label:m+' · '+money(amt)})}
 case 'yyTheme':return yyApply(v);
 case 'yyDetail':return yyDetail(target);
 case 'yyPoint':return yyPoint(v);
 case 'yyRing':return yyShowRing(target);
 case 'period':return setDate(v);
 case 'size':size=v;drawer=false;skip=0;break;
 case 'channel':channel=v;break;
 case 'category':return openCat(+v);
 case 'focusCat':return jump({k:+v});
 case 'catrows':return jump({k:selected});
 case 'catmerchant':return jump({k:selected,m:v});
 case 'night':return jump({test:r=>hour(r)>=22||hour(r)<5,label:v+' · 深夜',m:v});
 case 'yyPaidMerchant':return jump({m:v,test:r=>r[1]===0,label:v+' · 商户消费'});
 case 'merchant':return jump({m:v});
 case 'time':timeView=v;break;
 case 'date':return jump({p:v,type:timeView==='in'?'in':'expense'});
 case 'ask':ask=v;break;
 case 'copy':return copy();case 'reviewApi':return reviewApi();
 case 'bigpair':{const r=get(period).filter(o=>cat(o)===+v).sort((a,b)=>net(b)-net(a)).slice(0,2);return jump({k:+v,test:x=>r.some(a=>a[6]===x[6]),label:cats[+v]+' · 两笔最大消费'})}
 case 'low':return jump({test:r=>net(r)<5000,label:'单笔不足 50 元'});
 case 'dec':case 'taxi':housing=false;size='all';return a==='taxi'?jump({p:period,k:4}):jump({p:period,test:r=>net(r)<5000,label:'单笔不足 50 元'});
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
 case 'latest':period=monthKeys()[0]||currentMonth();size='all';return go('monthly');
 case 'allreview':period='';size='all';return go('review');
 case 'dup':importRows(db.adds,true);msg(report);break;
 case 'backup':return download('岁余-完整备份.json',JSON.stringify({version:cache,db}),'application/json');
 case 'undo':if(!undo.length)return;resetBankPreview();bankNote='';bankOffset=0;db=JSON.parse(undo.pop());update();bankView=bankRows().some(x=>x.status==='wait')?'wait':'';if(!available().includes(period))chooseLatest();pendingRestore=null;report='';return committed('已撤销上次修改');

case 'applygroup':{
 const k=+$('bulk'+v).value,b=collections[+v].b;if(!k)return msg('先选一个类别');
 backup();for(const r of b)db.changes[r[6]]=k;
 skip=0;return committed('已将 '+b.length+' 笔归为'+cats[k]+'，可撤销')
}
case 'peekgroup':{const o=collections[+v],ids=new Set(o.b.map(r=>r[6]));return jump({test:r=>ids.has(r[6]),label:o.label})}
case 'newrows':return jump({test:r=>!r[5]&&cat(r)&&!Object.hasOwn(db.changes,r[6]),label:'规则新归类'});
case 'retry':save();return;
case 'preserve':case 'restore':{
 if(!pendingRestore)return;backup();db=blend(db,pendingRestore,a!=='preserve');pendingRestore=null;update();chooseLatest();report='';return committed('已合并，两个版本的新增记录均已保留')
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
 case 'bankFile':case 'files':return readBills(Array.from(el.files));
 case 'restore':return previewBackup(el.files[0]);
 default:return
 }
 skip=0;render()
});
root.addEventListener('submit',e=>{
 e.preventDefault();
 if(e.target.id==='sheetForm')return confirmSheet();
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
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&drawer)yyDrawer(false)});
render();if(isNative&&migrating)save();
}
ledger({"House":[["path",{"d":"M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"}],["path",{"d":"M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"}]],"CalendarDays":[["path",{"d":"M8 2v4"}],["path",{"d":"M16 2v4"}],["rect",{"width":"18","height":"18","x":"3","y":"4","rx":"2"}],["path",{"d":"M3 10h18"}],["path",{"d":"M8 14h.01"}],["path",{"d":"M12 14h.01"}],["path",{"d":"M16 14h.01"}],["path",{"d":"M8 18h.01"}],["path",{"d":"M12 18h.01"}],["path",{"d":"M16 18h.01"}]],"ChartLine":[["path",{"d":"M3 3v16a2 2 0 0 0 2 2h16"}],["path",{"d":"m19 9-5 5-4-4-3 3"}]],"Tags":[["path",{"d":"M13.172 2a2 2 0 0 1 1.414.586l6.71 6.71a2.4 2.4 0 0 1 0 3.408l-4.592 4.592a2.4 2.4 0 0 1-3.408 0l-6.71-6.71A2 2 0 0 1 6 9.172V3a1 1 0 0 1 1-1z"}],["path",{"d":"M2 7v6.172a2 2 0 0 0 .586 1.414l6.71 6.71a2.4 2.4 0 0 0 3.191.193"}],["circle",{"cx":"10.5","cy":"6.5","r":".5","fill":"currentColor"}]],"Clock":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M12 6v6l4 2"}]],"Lightbulb":[["path",{"d":"M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"}],["path",{"d":"M9 18h6"}],["path",{"d":"M10 22h4"}]],"Receipt":[["path",{"d":"M12 17V7"}],["path",{"d":"M16 8h-6a2 2 0 0 0 0 4h4a2 2 0 0 1 0 4H8"}],["path",{"d":"M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z"}]],"Bot":[["path",{"d":"M12 8V4H8"}],["rect",{"width":"16","height":"12","x":"4","y":"8","rx":"2"}],["path",{"d":"M2 14h2"}],["path",{"d":"M20 14h2"}],["path",{"d":"M15 13v2"}],["path",{"d":"M9 13v2"}]],"Settings":[["path",{"d":"M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915"}],["circle",{"cx":"12","cy":"12","r":"3"}]],"CircleUserRound":[["path",{"d":"M17.925 20.056a6 6 0 0 0-11.851.001"}],["circle",{"cx":"12","cy":"11","r":"4"}],["circle",{"cx":"12","cy":"12","r":"10"}]],"CircleDollarSign":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"}],["path",{"d":"M12 18V6"}]],"Coins":[["path",{"d":"M13.744 17.736a6 6 0 1 1-7.48-7.48"}],["path",{"d":"M15 6h1v4"}],["path",{"d":"m6.134 14.768.866-.5 2 3.464"}],["circle",{"cx":"16","cy":"8","r":"6"}]],"Coffee":[["path",{"d":"M10 2v2"}],["path",{"d":"M14 2v2"}],["path",{"d":"M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"}],["path",{"d":"M6 2v2"}]],"List":[["path",{"d":"M3 5h.01"}],["path",{"d":"M3 12h.01"}],["path",{"d":"M3 19h.01"}],["path",{"d":"M8 5h13"}],["path",{"d":"M8 12h13"}],["path",{"d":"M8 19h13"}]],"ChevronDown":[["path",{"d":"m6 9 6 6 6-6"}]],"ChevronRight":[["path",{"d":"m9 18 6-6-6-6"}]],"ChevronLeft":[["path",{"d":"m15 18-6-6 6-6"}]],"ArrowUp":[["path",{"d":"m5 12 7-7 7 7"}],["path",{"d":"M12 19V5"}]],"ArrowDown":[["path",{"d":"M12 5v14"}],["path",{"d":"m19 12-7 7-7-7"}]],"Minus":[["path",{"d":"M5 12h14"}]],"ArrowDownToLine":[["path",{"d":"M12 17V3"}],["path",{"d":"m6 11 6 6 6-6"}],["path",{"d":"M19 21H5"}]],"Search":[["path",{"d":"m21 21-4.34-4.34"}],["circle",{"cx":"11","cy":"11","r":"8"}]],"ListChecks":[["path",{"d":"M13 5h8"}],["path",{"d":"M13 12h8"}],["path",{"d":"M13 19h8"}],["path",{"d":"m3 17 2 2 4-4"}],["path",{"d":"m3 7 2 2 4-4"}]],"ArrowUpDown":[["path",{"d":"m21 16-4 4-4-4"}],["path",{"d":"M17 20V4"}],["path",{"d":"m3 8 4-4 4 4"}],["path",{"d":"M7 4v16"}]],"Plus":[["path",{"d":"M5 12h14"}],["path",{"d":"M12 5v14"}]],"Undo2":[["path",{"d":"M9 14 4 9l5-5"}],["path",{"d":"M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11"}]],"X":[["path",{"d":"M18 6 6 18"}],["path",{"d":"m6 6 12 12"}]],"Wallet":[["path",{"d":"M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"}],["path",{"d":"M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"}]],"Upload":[["path",{"d":"M12 3v12"}],["path",{"d":"m17 8-5-5-5 5"}],["path",{"d":"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"}]],"CloudUpload":[["path",{"d":"M12 13v8"}],["path",{"d":"M4 14.899A7 7 0 1 1 15.71 8h1.79a4.5 4.5 0 0 1 2.5 8.242"}],["path",{"d":"m8 17 4-4 4 4"}]],"CircleHelp":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"}],["path",{"d":"M12 17h.01"}]],"BookOpen":[["path",{"d":"M12 7v14"}],["path",{"d":"M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"}]],"Sparkles":[["path",{"d":"M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z"}],["path",{"d":"M20 2v4"}],["path",{"d":"M22 4h-4"}],["circle",{"cx":"4","cy":"20","r":"2"}]],"PanelLeft":[["rect",{"width":"18","height":"18","x":"3","y":"3","rx":"2"}],["path",{"d":"M9 3v18"}]],"Eye":[["path",{"d":"M2.062 12.348a1 1 0 0 1 0-.696 10.75 10.75 0 0 1 19.876 0 1 1 0 0 1 0 .696 10.75 10.75 0 0 1-19.876 0"}],["circle",{"cx":"12","cy":"12","r":"3"}]],"EyeOff":[["path",{"d":"M10.733 5.076a10.744 10.744 0 0 1 11.205 6.575 1 1 0 0 1 0 .696 10.747 10.747 0 0 1-1.444 2.49"}],["path",{"d":"M14.084 14.158a3 3 0 0 1-4.242-4.242"}],["path",{"d":"M17.479 17.499a10.75 10.75 0 0 1-15.417-5.151 1 1 0 0 1 0-.696 10.75 10.75 0 0 1 4.446-5.143"}],["path",{"d":"m2 2 20 20"}]],"Menu":[["path",{"d":"M4 5h16"}],["path",{"d":"M4 12h16"}],["path",{"d":"M4 19h16"}]],"ArrowRight":[["path",{"d":"M5 12h14"}],["path",{"d":"m12 5 7 7-7 7"}]],"Calendar":[["path",{"d":"M8 2v4"}],["path",{"d":"M16 2v4"}],["rect",{"width":"18","height":"18","x":"3","y":"4","rx":"2"}],["path",{"d":"M3 10h18"}]],"Check":[["path",{"d":"M20 6 9 17l-5-5"}]],"CheckCircle":[["path",{"d":"M21.801 10A10 10 0 1 1 17 3.335"}],["path",{"d":"m9 11 3 3L22 4"}]],"CircleCheck":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"m9 12 2 2 4-4"}]],"Download":[["path",{"d":"M12 15V3"}],["path",{"d":"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"}],["path",{"d":"m7 10 5 5 5-5"}]],"FolderOpen":[["path",{"d":"m6 14 1.5-2.9A2 2 0 0 1 9.24 10H20a2 2 0 0 1 1.94 2.5l-1.54 6a2 2 0 0 1-1.95 1.5H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h3.9a2 2 0 0 1 1.69.9l.81 1.2a2 2 0 0 0 1.67.9H18a2 2 0 0 1 2 2v2"}]],"Sun":[["circle",{"cx":"12","cy":"12","r":"4"}],["path",{"d":"M12 2v2"}],["path",{"d":"M12 20v2"}],["path",{"d":"m4.93 4.93 1.41 1.41"}],["path",{"d":"m17.66 17.66 1.41 1.41"}],["path",{"d":"M2 12h2"}],["path",{"d":"M20 12h2"}],["path",{"d":"m6.34 17.66-1.41 1.41"}],["path",{"d":"m19.07 4.93-1.41 1.41"}]],"Moon":[["path",{"d":"M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401"}]],"TrendingUp":[["path",{"d":"M16 7h6v6"}],["path",{"d":"m22 7-8.5 8.5-5-5L2 17"}]],"TrendingDown":[["path",{"d":"M16 17h6v-6"}],["path",{"d":"m22 17-8.5-8.5-5 5L2 7"}]],"ChartPie":[["path",{"d":"M21 12c.552 0 1.005-.449.95-.998a10 10 0 0 0-8.953-8.951c-.55-.055-.998.398-.998.95v8a1 1 0 0 0 1 1z"}],["path",{"d":"M21.21 15.89A10 10 0 1 1 8 2.83"}]],"MessageCircle":[["path",{"d":"M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719"}]],"Ellipsis":[["circle",{"cx":"12","cy":"12","r":"1"}],["circle",{"cx":"19","cy":"12","r":"1"}],["circle",{"cx":"5","cy":"12","r":"1"}]],"Info":[["circle",{"cx":"12","cy":"12","r":"10"}],["path",{"d":"M12 16v-4"}],["path",{"d":"M12 8h.01"}]],"ShieldCheck":[["path",{"d":"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"}],["path",{"d":"m9 12 2 2 4-4"}]],"ScanLine":[["path",{"d":"M3 7V5a2 2 0 0 1 2-2h2"}],["path",{"d":"M17 3h2a2 2 0 0 1 2 2v2"}],["path",{"d":"M21 17v2a2 2 0 0 1-2 2h-2"}],["path",{"d":"M7 21H5a2 2 0 0 1-2-2v-2"}],["path",{"d":"M7 12h10"}]],"RefreshCw":[["path",{"d":"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8"}],["path",{"d":"M21 3v5h-5"}],["path",{"d":"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16"}],["path",{"d":"M8 16H3v5"}]],"Filter":[["path",{"d":"M10 20a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341L21.74 4.67A1 1 0 0 0 21 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14z"}]],"ChevronUp":[["path",{"d":"m18 15-6-6-6 6"}]],"CircleAlert":[["circle",{"cx":"12","cy":"12","r":"10"}],["line",{"x1":"12","x2":"12","y1":"8","y2":"12"}],["line",{"x1":"12","x2":"12.01","y1":"16","y2":"16"}]],"Trash2":[["path",{"d":"M10 11v6"}],["path",{"d":"M14 11v6"}],["path",{"d":"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6"}],["path",{"d":"M3 6h18"}],["path",{"d":"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"}]],"SlidersHorizontal":[["path",{"d":"M10 5H3"}],["path",{"d":"M12 19H3"}],["path",{"d":"M14 3v4"}],["path",{"d":"M16 17v4"}],["path",{"d":"M21 12h-9"}],["path",{"d":"M21 19h-5"}],["path",{"d":"M21 5h-7"}],["path",{"d":"M8 10v4"}],["path",{"d":"M8 12H3"}]],"Star":[["path",{"d":"M11.525 2.295a.53.53 0 0 1 .95 0l2.31 4.679a2.123 2.123 0 0 0 1.595 1.16l5.166.756a.53.53 0 0 1 .294.904l-3.736 3.638a2.123 2.123 0 0 0-.611 1.878l.882 5.14a.53.53 0 0 1-.771.56l-4.618-2.428a2.122 2.122 0 0 0-1.973 0L6.396 21.01a.53.53 0 0 1-.77-.56l.881-5.139a2.122 2.122 0 0 0-.611-1.879L2.16 9.795a.53.53 0 0 1 .294-.906l5.165-.755a2.122 2.122 0 0 0 1.597-1.16z"}]],"WandSparkles":[["path",{"d":"m21.64 3.64-1.28-1.28a1.21 1.21 0 0 0-1.72 0L2.36 18.64a1.21 1.21 0 0 0 0 1.72l1.28 1.28a1.2 1.2 0 0 0 1.72 0L21.64 5.36a1.2 1.2 0 0 0 0-1.72"}],["path",{"d":"m14 7 3 3"}],["path",{"d":"M5 6v4"}],["path",{"d":"M19 14v4"}],["path",{"d":"M10 2v2"}],["path",{"d":"M7 8H3"}],["path",{"d":"M21 16h-4"}],["path",{"d":"M11 3H9"}]],"ClipboardList":[["rect",{"width":"8","height":"4","x":"8","y":"2","rx":"1","ry":"1"}],["path",{"d":"M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"}],["path",{"d":"M12 11h4"}],["path",{"d":"M12 16h4"}],["path",{"d":"M8 11h.01"}],["path",{"d":"M8 16h.01"}]],"FileSpreadsheet":[["path",{"d":"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"}],["path",{"d":"M14 2v5a1 1 0 0 0 1 1h5"}],["path",{"d":"M8 13h2"}],["path",{"d":"M14 13h2"}],["path",{"d":"M8 17h2"}],["path",{"d":"M14 17h2"}]],"RotateCcw":[["path",{"d":"M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"}],["path",{"d":"M3 3v5h5"}]],"FileDown":[["path",{"d":"M6 22a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h8a2.4 2.4 0 0 1 1.704.706l3.588 3.588A2.4 2.4 0 0 1 20 8v12a2 2 0 0 1-2 2z"}],["path",{"d":"M14 2v5a1 1 0 0 0 1 1h5"}],["path",{"d":"M12 18v-6"}],["path",{"d":"m9 15 3 3 3-3"}]],"SquareArrowOutUpRight":[["path",{"d":"M21 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h6"}],["path",{"d":"m21 3-9 9"}],["path",{"d":"M15 3h6v6"}]]});
})();
