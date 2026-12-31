'use strict';
// Internal record: YYMMDDHHmm, type, display label, gross cents, refunded
// cents, category, transaction fingerprint, optional source and original payment fingerprint.
// Source is implicit for WeChat. The Alipay namespace is separate.
function common(){
const cats=['待分类','住房相关','餐饮','咖啡茶饮','打车','公共交通与用车','旅行住宿','超市便利','购物','数字消费','游戏娱乐','休闲运动','医疗健康','通信缴费','学习求职','生活服务','工作垫付','其他已确认'];
function hashid(s){
 let a=2166136261,b=5381;
 for(let ch of ('wx:'+s.trim())){let c=ch.charCodeAt(0);a=Math.imul(a^c,16777619);b=(Math.imul(b,33)^c)>>>0}
 return (a>>>0).toString(36).padStart(7,'0')+b.toString(36).padStart(7,'0')
}
// General categories only. Ambiguous payments stay unclassified.
function classify(m,p,k) {
 if (k==='扫二维码付款') return 0;
 const z=m+' '+p;
 const rules=[
  [1,/房租|租房|住房租赁|物业费/],
  [4,/打车|网约车|出租车|出租汽车|快车订单|顺风车|专车服务|滴滴出行/],
  [5,/地铁|公交|乘车码|单车|骑行|加油站|停车场|停车费|交通卡|高速公路|过路费/],
  [6,/火车票|铁路客票|动车票|12306|航空|机票|住宿费|酒店住宿|旅行社|民宿|景区门票|旅馆/],
  [12,/医院|门诊|诊所|医疗|药店|药房|药品|医药|体检/],
  [13,/水费|电费|燃气费|通信缴费|手机充值|宽带费|话费/],
  [14,/学费|书店|图书|课程费|教育培训|求职|招聘|考试费/],
  [15,/理发|美发|洗衣|快递|跑腿|打印费|洗车|寄存|干洗/],
  [7,/超市|生鲜|便利店|农贸市场|水果店|买菜|售货机/],
  [10,/游戏|电玩|点卡/],
  [9,/视频会员|音乐会员|网盘会员|连续包月|连续包年|订阅费|云存储|软件服务/],
  [11,/健身|球场|游泳|剧场|影城|影院|电影票|演唱会|体育馆|游乐场|桌游/],
  [8,/茶具|茶杯|咖啡机|咖啡杯|咖啡因|电饭|饭盒|厨具|服饰|百货|电器|数码|服装|家居用品|箱包/],
  [2,/茶餐厅|茶楼|餐厅|餐饮|食堂|快餐|餐馆|饭店/],
  [3,/咖啡|奶茶|果茶|茶饮|柠檬茶|饮品店|鲜榨果汁|coffee|café/i],
  [2,/米饭|炒饭|盖饭|便当|面馆|面食|汉堡|披萨|火锅|小吃|烧烤|饭馆|饺子|甜品|烘焙|牛肉面|麻辣烫|饭团|炸鸡|寿司|轻食|点心|早餐|午餐|晚餐|美团.*饭/]
 ];
 return rules.find(([,rule])=>rule.test(z))?.[0]||0;
}
function normalize(t,k,m,p,d,v,s,id){
 const h=hashid(id),amt=typeof v==='number'?v:Math.round(Number(String(v).replace(/[¥￥,\s]/g,''))*100);
 let kind=d==='收入'?(/退款/.test(k)?5:6):d==='支出'?(k==='商户消费'?0:k==='扫二维码付款'?1:k==='转账'?2:/红包|群收款/.test(k)?3:4):7;
 let cut=kind>4?0:/已全额退款|对方已退还/.test(s)?amt:/^已退款/.test(s)?Math.round(Number(s.replace(/[^\d.]/g,''))*100):0;
 if(!(Number.isSafeInteger(amt)&&amt>=0&&amt>=cut&&cut>=0&&id.trim()&&t.length>=10))throw Error('金额、日期或单号异常，请核实原文件');
 let c=kind<=1?classify(m,p,k):0;
 let label=['商户付款','扫码付款','转账','红包与群收款','其他支出','退款到账','其他入账','中性交易'][kind];
 if(kind===0){
 label=m.replace(/[\r\n\t]/g,'').replace(/\d{5,}/g,'＊').replace(/[\(（].*$/,'').trim().slice(0,28);
 if(/^(微信小店|美团|美团平台商户|大众点评)$/.test(m)){
  let b=p.split(/[-（(【\s]/)[0].slice(0,13).replace(/\d{4,}/g,'');
  if(b.length>=3&&!/^[0-9]+$|订单|大众点评|团购|微信|商户|支付|起购|收款|点击|\/|地址|自提|通兑|https/i.test(b))label+= ' · '+b;
 }
 if(/[<>]|https?:/i.test(label)||!label||/[\*@＊]|^.{1,3}$/.test(label)&&!c||/^商户[_-]|个体工商户|^个人|^收款/.test(label))label='商户 '+h.substring(2,6);
 }
 return [Number(t.slice(2,16).replace(/\D/g,'')),kind,label,amt,cut,c,h]
}
function merge(old,rs){
 const map=new Map(old.map(r=>[r[6],r]));
 let added=0,skipped=0,updated=0,conflict=0;
 const closed=r=>r[7]==='alipay'&&r[1]===7&&r[2]==='交易关闭';
 for(const r of rs){
  const prev=map.get(r[6]);
  if(!prev){map.set(r[6],r);added++;continue}
  if(prev[3]!==r[3]||prev[0]!==r[0]||r[7]!==prev[7]){conflict++;continue}
  if(closed(r)&&!closed(prev)){map.set(r[6],r);updated++;continue}
  if(closed(prev)&&!closed(r)){skipped++;continue}
  if(r[1]!==prev[1]){conflict++;continue}
  if(r[4]>prev[4]){updated++;map.set(r[6],r)}else skipped++
 }
 return {rows:reconcileAli(Array.from(map.values())).sort((a,b)=>b[0]-a[0]),added,skipped,updated,conflict}
}
return {normalize,merge,cats,hashid,classify}
}
async function parseWxFile(file) {
  const bad=m=>{throw Error(m)}, MiB=1048576;
  if(!file.size||file.size>32*MiB) bad('请选择有效的账单，单个文件不超过 32 MB');
  const a=new Uint8Array(await file.arrayBuffer());
  const match=rows=>rows.some(r=>{const c=r.map(x=>x.replace(/\s/g,''));return (c.includes('交易时间')||c.includes('交易创建时间'))&&(c.includes('交易单号')||c.includes('交易订单号')||c.includes('交易号'))});
  const missing='未找到微信或支付宝账单表头，请使用个人对账导出的 XLSX 或 CSV';
  if(/\.csv$/i.test(file.name)){
    let s;try{s=new TextDecoder('utf-8',{fatal:true}).decode(a)}catch{s=new TextDecoder('gb18030').decode(a)}
    const rows=[];let r=[],v='',q=false,n=0;
    for(let i=0;i<=s.length;i++){
      const c=s[i];
      if(q){
        if(c==='"'){if(s[i+1]==='"'){v+='"';i++}else q=false}
        else if(c===undefined)bad('CSV 引号未闭合');else v+=c;
      }else if(c==='"'&&!v)q=true;
      else if(c===','||c==='\r'||c==='\n'||i===s.length){
        if(i===s.length&&!v&&!r.length)break;
        if(++n>1200000||r.length>=256||rows.length>=100000)bad('CSV 超出行列限制');
        r.push(v);v='';
        if(c!==','){rows.push(r);r=[];if(c==='\r'&&s[i+1]==='\n')i++}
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
      let stream;try{stream=new DecompressionStream('deflate-raw')}catch{bad('请使用新版 Chrome 或 Safari 读取 XLSX')}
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
  const sheets=tags(await xml('xl/workbook.xml'),'sheet');
  if(sheets.length>32)bad('工作表过多，请选择微信原始账单');
  let count=0;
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
    if(match(rows))return {rows,sheet:sheet.getAttribute('name')||'微信账单'};
  }
  bad(missing);
}

function parseRows(rows,normalize){const al=parseAli(rows);if(al)return al;
const field=s=>String(s??'').trim().replace(/（/g,'(').replace(/）/g,')').replace(/\s/g,'');
const ix=rows.findIndex(a=>a.map(field).includes('交易时间')&&a.map(field).includes('交易单号'));if(ix<0)throw Error("缺少微信账单表头");
const keys=rows[ix].map(field);
let cols=['交易时间','交易类型','交易对方','商品','收/支','金额(元)','当前状态','交易单号'].map(n=>keys.indexOf(n));if(cols.includes(-1))throw Error('缺少金额或交易状态等字段，请检查账单版本');
const arr=[];
for(const row of rows.slice(ix+1)){
const args=cols.map(j=>String(row[j]??'').trim());
if(args.every(x=>!x))continue;
let time=args[0];if(/^\d{5}(\.\d+)?$/.test(time))time=new Date(Math.round((Number(time)-25569)*86400)*1000).toISOString().slice(0,19).replace("T"," ");
const mt=time.match(/^20(\d\d)[/-](\d{1,2})[/-](\d{1,2})[ T](\d{1,2}):(\d{2})/);
if(!mt || +mt[2]<1 || +mt[2]>12 || +mt[3]<1 || +mt[3]>new Date(Date.UTC(2000+Number(mt[1]),+mt[2],0)).getUTCDate() || +mt[4]>23 || +mt[5]>59)throw Error('发现无法识别的交易时间，已取消本次导入');
args[0]='20'+mt[1]+'-'+mt[2].padStart(2,'0')+'-'+mt[3].padStart(2,'0')+' '+mt[4].padStart(2,'0')+':'+mt[5];
if(!['收入','支出','/','中性交易','不计收支'].includes(args[4])||!/^[¥￥]?\s*[\d,]+(\.\d{1,2})?$/.test(args[5])||!args[7]||/[eE]\+\d+/.test(args[7]))throw Error('金额、交易方向或单号异常，已取消本次导入');
if(args[4]==='支出'&&/关闭|失败|撤销|退款中|待收款/.test(args[6]))throw Error('含有未确认支付状态，请先复核，账本未改变');
arr.push(normalize(...args))
}
let meta=rows.slice(0,ix).flat().join(' ').replace(/\s+|,/g,'');
const n=meta.match(/共(\d+)笔记录/);if((n&&+n[1]!==arr.length)||!arr.length)throw Error("明细笔数与表头不一致，导入已取消");
for(const [type,pred] of [['收入',k=>k===5||k===6],['支出',k=>k<5],['中性交易',k=>k===7]]){
 let a=arr.filter(r=>pred(r[1])),m=meta.match(new RegExp(type+'[：:](\\d+)笔[￥¥]?([0-9.]+)元'));
 if(m&&(a.length!==+m[1]||a.reduce((s,r)=>s+r[3],0)!==Math.round(100*Number(m[2]))))throw Error(type+'与账单汇总不符，导入已取消');
}
return arr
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
  const category = (merchant, product, group) => {
    const byName=classify(merchant,product,'商户消费');
    if (group==='交通出行' && byName===4) return 4;
    if (group==='餐饮美食' && byName===3) return 3;
    return mapped.get(group) || byName;
  };
  const result = [];
  for (let i = ix+1; i < rows.length; i++) {
    const row = rows[i];
    const [time,group,m,p,direction,amt,status,id,explicitOriginal] = indices.map(j => String(row[j] ?? '').trim());
    if (row.every(x => !field(x))) continue;
    if (!id && (/^[-=]{4,}/.test(time) || /^(共\d+笔记录|收入[：:]|支出[：:]|不计收支[：:]|中性交易[：:])/.test(field(time)))) continue;
    const fail = msg => { throw Error('支付宝第 '+(i+1)+' 行'+msg+'，本次导入已取消'); };
    const mt = time.match(/^20(\d\d)[/-](\d{1,2})[/-](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?$/);
    if (!mt) fail('时间异常');
    const [,y,mo,da,hh,mi,ss='00'] = mt;
    if (+mo<1 || +mo>12 || +da<1 || +da>new Date(Date.UTC(2000+Number(y),+mo,0)).getUTCDate() ||
        +hh>23 || +mi>59 || +ss>59) fail('日期异常');
    const t = '20'+y+'-'+mo.padStart(2,'0')+'-'+da.padStart(2,'0')+' '+hh.padStart(2,'0')+':'+mi;
    const match = amt.replace(/^[￥¥]\s*/, '').match(/^(\d+|\d{1,3}(?:,\d{3})+)(?:\.(\d{1,2}))?$/);
    if (!match) fail('金额异常');
    const cents = Number(match[1].replace(/,/g,''))*100 + Number((match[2]||'').padEnd(2,'0'));
    if (!Number.isSafeInteger(cents)) fail('金额超出范围');
    if (!id || id==='/' || /[eE]\+\d+$/.test(id)) fail('交易订单号缺失或精度丢失');
    const d=field(direction), state=field(status);
    if (!['收入','支出','不计收支','中性交易','/','不计入收支','其他'].includes(d)) fail('收支方向异常');
    const closed = /交易关闭|交易取消|交易失败|付款失败|支付失败|已取消|待付款|等待买家付款|未支付|未付款|已撤销/.test(state);
    const neutral = closed || /冻结成功|解冻成功/.test(state) || (d!=='支出' && /退款中|退款失败/.test(state));
    const credit = !neutral && d!=='支出' && (/退款成功|退款到账|已退款|退回成功/.test(state) || /^退款$/.test(group) || /^退款[-－:：]/.test(p));
    const uid = fingerprint(id,credit);
    let kind = 7, label = closed ? '交易关闭' : '中性交易', cat=0, cut=0;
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
        kind=0; cat=category(m,p,group);
        label=normalize(t,'商户消费',m,p,'支出',cents,'','ali:pay:'+id)[2];
        if (/[<>@]|https?:|[0-9]{5,}/i.test(label)) label='商户 '+uid.slice(2,6);
        if (/^商户 [a-z0-9]{4}$/i.test(label) && !cat && /保险|商业服务/.test(group)) label=group+' '+uid.slice(2,6);
        if (/已全额退款|全额退款成功/.test(state)) cut=cents;
        else {
          const r=state.match(/^(?:已退款|已退|部分退款)[￥¥]?(\d+(?:\.\d{1,2})?)元?$/);
          if (r) cut=Math.round(Number(r[1])*100);
        }
        if (cut>cents) fail('退款超过原额');
      }
    }
    const item=[Number(t.slice(2).replace(/\D/g,'')),kind,label,cents,cut,cat,uid,'alipay'];
    if (credit) {
      const ref=(explicitOriginal && explicitOriginal!=='/' && explicitOriginal!=='-' ? explicitOriginal :
        id.match(/^(\d+)[_*]/)?.[1] || id);
      item.push(fingerprint(ref));
    }
    result.push(item);
  }
  const meta=rows.slice(0,ix).flat().map(field).join('').replace(/,/g,'');
  const n=meta.match(/共(?:计)?(\d+)笔(?:记录|交易)/);
  if (!result.length || (n && Number(n[1])!==result.length)) throw Error('支付宝笔数与表头不一致，导入已取消');
  return reconcileAli(result);
}

// 只对精确匹配的原单扣退款，保留独立的退款到账流水。返回新行，不修改旧账本。
function reconcileAli(rows) {
  const refundByOrder=new Map(), seen=new Set();
  for (const r of rows) {
    if (r[7]!=='alipay' || r[1]!==5 || !r[8] || seen.has(r[6])) continue;
    seen.add(r[6]);
    refundByOrder.set(r[8], (refundByOrder.get(r[8])||0)+r[3]);
  }
  if (!refundByOrder.size) return rows;
  return rows.map(r => {
    if (r[7]!=='alipay' || r[1]===5 || r[1]===6) return r;
    const total=refundByOrder.get(r[6])||0;
    if (total>r[3]) throw Error('支付宝到账退款超过原交易金额，请复核后重新导入');
    if (total<=r[4]) return r;
    const copy=r.slice();
    copy[4]=total;
    return copy;
  });
}
