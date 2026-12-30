const pages=[['companies','기업 검색'],['home','대시보드'],['issues','공시 이슈'],['orders','수주잔고'],['events','기업 일정'],['watch','관심 기업']];
let marketQuery='',marketLimit=100;
const marketMatch=name=>page!=='orders'&&page!=='events'||String(name||'').toLowerCase().split(' ').join('').includes(marketQuery.toLowerCase().split(' ').join(''));
function marketSearch(){return '<div class="toolbar"><input id="market-search" aria-label="기업명 검색" placeholder="기업명 검색" value="'+esc(marketQuery)+'"></div>'}
let page='home',data={disclosures:{updated:null,items:[]},orders:[],events:[]},query='',kind='전체',orderBy='amount',watch=[];
try{watch=JSON.parse(localStorage.getItem('stockfit-watch')||'[]');if(!Array.isArray(watch))watch=[]}catch{watch=[]}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const category=t=>/수주|공급계약|판매계약/.test(t)?'계약':/실적|영업\(잠정\)|매출액|손익/.test(t)?'실적':/주주총회|기업설명회|IR\b/.test(t)?'주주·IR':/증자|사채|자기주식/.test(t)?'자금·주식':'기타';
const stamp=s=>s?new Date(s).toLocaleString('ko-KR',{timeZone:'Asia/Seoul',hour12:false}):'아직 수집되지 않음';
const date=s=>/^\d{8}$/.test(s)?s.slice(0,4)+'.'+s.slice(4,6)+'.'+s.slice(6):esc(s);
const dart=n=>/^\d{14}$/.test(n)?'https://dart.fss.or.kr/dsaf001/main.do?rcpNo='+n:null;
function toggle(name){watch=watch.includes(name)?watch.filter(n=>n!==name):[...watch,name];localStorage.setItem('stockfit-watch',JSON.stringify(watch));render()}
function title(t,d){return '<div class="eyebrow">STOCKFIT RESEARCH</div><h1>'+t+'</h1><p class="sub">'+d+'</p>'}
function head(t,p){return '<div class="head"><h2>'+t+'</h2>'+(p?'<button class="link" data-go="'+p+'">전체 보기 →</button>':'')+'</div>'}
function filings(items){return items.slice(0,100).map(i=>{let link=dart(i.rcept_no),c=category(i.report_nm);return '<article class="issue"><span class="tag">'+c+'</span> <span class="muted">'+esc(i.corp_name)+' · '+date(i.rcept_dt)+'</span><h3>'+esc(i.report_nm)+'</h3><div class="toolbar">'+(link?'<a href="'+link+'" target="_blank" rel="noopener">공시 원문 ↗</a>':'')+'<button class="link" data-watch="'+esc(i.corp_name)+'">'+(watch.includes(i.corp_name)?'관심 해제':'관심 등록')+'</button></div></article>'}).join('')||'<div class="empty">표시할 공시가 없습니다. 데이터 수집 상태를 확인하세요.</div>'}
function marketResults(){
 let isOrders=page==='orders';
 let count=isOrders?data.orders.filter(o=>Number.isFinite(o.amount)&&o.amount>=0&&marketMatch(o.company)).length:data.events.filter(e=>String(e.date).slice(0,10)>=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'})&&marketMatch(e.company)).length;
 return (isOrders?orders():events())+(count>marketLimit?'<button class="link" data-more="1">더 보기</button>':'');
}
function orders(){let list=[...data.orders].filter(o=>Number.isFinite(o.amount)&&o.amount>=0&&(orderBy!=='ratio'||Number.isFinite(o.ratio))).sort((a,b)=>(orderBy==='ratio'?b.ratio-a.ratio:b.amount-a.amount));return list.map((o,i)=>({...o,rank:i+1})).filter(o=>marketMatch(o.company)).slice(0,page==='home'?5:marketLimit).map((o,i)=>'<div class="row"><span class="tag">'+o.rank+'</span><div class="body"><b>'+esc(o.company)+'</b><small>기준일 '+esc(o.asOf)+' · '+esc(o.scope)+'</small>'+(/^https:\/\//.test(o.url||'')?'<a href="'+esc(o.url)+'" target="_blank" rel="noopener">출처 ↗</a>':'')+'</div><b>'+(orderBy==='ratio'?o.ratio.toFixed(1)+'배':(o.amount/10000).toLocaleString('ko-KR')+'조 원')+'</b></div>').join('')||'<div class="empty">'+(marketQuery&&page==='orders'?'검색 결과가 없습니다. 해당 기업의 수주잔고 자료가 아직 없을 수 있습니다.':'검증된 수주잔고 자료가 아직 등록되지 않았습니다.')+'</div>'}
function events(){let today=new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Seoul'});return [...data.events].filter(e=>String(e.date).slice(0,10)>=today&&marketMatch(e.company)).sort((a,b)=>String(a.date).localeCompare(String(b.date))).slice(0,page==='home'?5:marketLimit).map(e=>'<div class="row"><span class="date">'+esc(e.date)+'</span><div class="body"><b>'+esc(e.company)+'</b><small>'+esc(e.title)+'</small></div>'+(/^https:\/\//.test(e.url||'')?'<a href="'+esc(e.url)+'" target="_blank" rel="noopener">출처 ↗</a>':'')+'</div>').join('')||'<div class="empty">'+(marketQuery&&page==='events'?'검색 결과가 없습니다.':'확인된 기업 일정이 아직 등록되지 않았습니다.')+'</div>'}
function chips(list,current,attr){return '<div class="toolbar">'+list.map(([v,l])=>'<button class="chip '+(v===current?'active':'')+'" data-'+attr+'="'+v+'">'+l+'</button>').join('')+'</div>'}
function render(){
 document.getElementById('nav').innerHTML=pages.map(([id,l])=>'<button data-go="'+id+'" class="'+(page===id?'active':'')+'">'+l+'</button>').join('');
 document.getElementById('status').textContent='공시 자료 기준 '+stamp(data.disclosures.updated);
 let items=data.disclosures.items||[],body='';
 if(page==='home')body=title('투자 대시보드','기업 공시와 수주, 일정을 한눈에 살펴보세요.')+
 '<section class="hero"><div class="eyebrow">CORPORATE DISCLOSURES</div><h2>기업의 변화를 공시에서 찾다</h2><p>공시 원문을 확인하고 관심 기업을 저장하세요.</p><button class="action" data-go="issues">공시 살펴보기 →</button></section>'+
 '<div class="metrics"><div class="metric"><small>수집 공시</small><strong>'+items.length+'건</strong></div><div class="metric"><small>등록 일정</small><strong>'+data.events.length+'건</strong></div><div class="metric"><small>관심 기업</small><strong>'+watch.length+'개</strong></div></div>'+
 '<div class="grid"><section class="card">'+head('최근 공시','issues')+filings(items.slice(0,5))+'</section><div class="stack"><section class="card">'+head('수주잔고 순위','orders')+orders()+'</section><section class="card">'+head('기업 일정','events')+events()+'</section></div></div>';
 if(page==='issues'||page==='watch'){
  let watching=page==='watch';
  body=title(watching?'관심 기업':'공시 이슈',watching?'이 브라우저에 저장한 기업의 공시를 확인하세요.':'공시 제목과 기업명을 검색하고 원문을 확인하세요.')+
  '<section class="card section">'+(watching?'<form id="addwatch" class="toolbar"><input name="company" maxlength="80" required placeholder="공식 기업명 입력"><button class="action" type="submit">관심 추가</button></form>':'')+'<div class="toolbar"><input id="search" placeholder="기업명 또는 공시 제목 검색" value="'+esc(query)+'" aria-label="공시 검색"></div>'+
  (watching?'<div class="toolbar">'+watch.map(n=>'<button class="chip" data-watch="'+esc(n)+'">'+esc(n)+' ×</button>').join('')+'</div>':chips(['전체','계약','실적','주주·IR','자금·주식','기타'].map(x=>[x,x]),kind,'kind'))+
  '<div id="results">'+filings(items.filter(i=>(!watching||watch.includes(i.corp_name))&&(watching||kind==='전체'||category(i.report_nm)===kind)&&((i.corp_name+' '+i.report_nm).toLowerCase().includes(query.toLowerCase()))))+'</div></section>';
 }
 if(page==='companies')body=companyPage();
 if(page==='orders')body=title('수주잔고 순위','공시 원문에서 확인한 기업의 수주잔고를 비교합니다.')+'<section class="card section">'+marketSearch()+'<div id="market-results">'+marketResults()+'</div><p class="note">현재 확인된 기업 중 총액 순위입니다. 보고서 기준일과 연결·별도 범위가 달라 전체 시장 순위로 해석할 수 없습니다.</p></section>';
 if(page==='events')body=title('기업 일정','공식 자료로 확인한 기업별 일정을 모았습니다.')+'<section class="card section">'+head('등록 일정')+marketSearch()+'<div id="market-results">'+marketResults()+'</div></section>';
 if((page==='home'||page==='issues'||page==='watch')&&data.disclosures.scope)body+='<p class="note">현재 자료 범위 · '+esc(data.disclosures.scope)+(data.disclosures.scope.includes('초기 수집분')?' · 전체 기업 자동 수집은 아직 연결되지 않았습니다. ':' · 화면은 1분마다 확인합니다. ')+'<a href="https://dart.fss.or.kr/" target="_blank" rel="noopener">DART에서 전체 공시 검색 ↗</a></p>';
 document.getElementById('main').innerHTML=body+'<p class="foot">출처 OpenDART 및 개별 기업 공식 자료. 공시 자료의 수집 범위와 기준 시각을 확인하세요. 투자 판단은 원문을 확인하세요.</p>';
 let mi=document.getElementById('market-search');if(mi)mi.addEventListener('input',e=>{marketQuery=e.target.value;marketLimit=100;document.getElementById('market-results').innerHTML=marketResults()});
 let ci=document.getElementById('company-query');if(ci)ci.addEventListener('input',e=>{companyQuery=e.target.value;document.getElementById('company-results').innerHTML=companyRows(companyQuery)});
 let input=document.getElementById('search');if(input)input.addEventListener('input',e=>{query=e.target.value;let list=items.filter(i=>(page!=='watch'||watch.includes(i.corp_name))&&(page==='watch'||kind==='전체'||category(i.report_nm)===kind)&&(i.corp_name+' '+i.report_nm).toLowerCase().includes(query.toLowerCase()));document.getElementById('results').innerHTML=(page==='issues'&&query.trim()?companyRows(query):'')+filings(list)});
}
document.addEventListener('click',e=>{let b=e.target.closest('button');if(!b)return;let d=b.dataset;if(d.more){marketLimit+=100;document.getElementById('market-results').innerHTML=marketResults();return}if(d.go){page=d.go;query='';marketQuery='';marketLimit=100;kind='전체';render()}else if(d.watch!==undefined)toggle(d.watch);else if(d.kind){kind=d.kind;render()}else if(d.sort){orderBy=d.sort;render()}});
document.addEventListener('submit',e=>{if(e.target.id!=='addwatch')return;e.preventDefault();let n=String(new FormData(e.target).get('company')||'').trim();if(n&&!watch.includes(n))toggle(n)});
async function init(){let files=['disclosures','orders','events','companies'];await Promise.all(files.map(async f=>{try{let r=await fetch('./data/'+f+'.json',{cache:'no-cache'});if(!r.ok)throw Error();let v=await r.json();data[f]=v}catch{}}));render()}

const starterCompanies = [
 ['삼성전자','005930'],['SK하이닉스','000660'],['LG에너지솔루션','373220'],['삼성바이오로직스','207940'],['현대차','005380'],['기아','000270'],['NAVER','035420'],['카카오','035720'],['POSCO홀딩스','005490'],['삼성SDI','006400'],['한화에어로스페이스','012450'],['KB금융','105560'],['신한지주','055550'],['하나금융지주','086790'],['삼성생명','032830'],['LG화학','051910'],['LG전자','066570'],['삼성화재','000810'],['삼성물산','028260'],['LG','003550'],['두산에너빌리티','034020'],['효성중공업','298040'],['LS','006260'],['삼성전기','009150'],['포스코퓨처엠','003670'],['현대모비스','012330'],['HD한국조선해양','009540'],['SK텔레콤','017670'],['KT','030200'],['셀트리온','068270']
].map(([name,code])=>({name,code}));
let companyQuery='';
function companyMatches(q){let all=Array.isArray(data.companies)&&data.companies.length?data.companies:starterCompanies;let term=q.toLowerCase().replace(/\s/g,'');return all.filter(c=>(c.name+' '+c.code).toLowerCase().replace(/\s/g,'').includes(term)).slice(0,50)}
function companyRows(q){let matches=companyMatches(q);return matches.map(c=>'<div class="row"><div class="body"><b>'+esc(c.name)+'</b><small>종목코드 '+esc(c.code)+(c.market?' · '+esc(c.market):'')+'</small></div><button class="link" data-company="'+esc(c.name)+'">공시 보기</button><button class="chip" data-watch="'+esc(c.name)+'">'+(watch.includes(c.name)?'관심 해제':'관심 등록')+'</button></div>').join('')||'<p class="empty">일치하는 기업이 없습니다. 기업명 또는 6자리 종목코드를 확인하세요.</p>'}
function companyPage(){return title('기업 검색','기업명 또는 종목코드로 상장 기업을 찾으세요.')+'<section class="card section"><div class="toolbar"><input id="company-query" placeholder="예: 삼성전자 또는 005930" aria-label="기업 검색" value="'+esc(companyQuery)+'"></div><p class="muted">'+(Array.isArray(data.companies)&&data.companies.length?(data.companies[0].market?'한국거래소 상장기업 목록':'OpenDART 상장 기업 목록')+' · '+data.companies.length.toLocaleString('ko-KR')+'개':'주요 상장 기업 기본 목록')+' · 최대 50개 표시</p><div id="company-results">'+companyRows(companyQuery)+'</div></section>'}
document.addEventListener('click',e=>{let b=e.target.closest('button[data-company]');if(b){page='issues';query=b.dataset.company;kind='전체';render()}});

async function refreshDisclosures(){
 try{
  const base='https://raw.githubusercontent.com/nahoyoung2316-art/stockfit-web/dart-data/StockFit-Web-Beta/site/data/';
  const version='?v='+Math.floor(Date.now()/60000);
  const read=async name=>{let r=await fetch(base+name+version);if(!r.ok)throw Error();return r.json()};
  let next=await read('disclosures.json');
  if(!Array.isArray(next.items)||!next.updated||Number.isNaN(Date.parse(next.updated)))return;
  if(Date.parse(next.updated)<=Date.parse(data.disclosures.updated||'1970-01-01'))return;
  if(next.parts){let parts=await Promise.all(Array.from({length:next.parts},(_,i)=>read('disclosures-part-'+(i+1)+'.json')));next.items=[...next.items,...parts.flatMap(p=>Array.isArray(p.items)?p.items:[])];}
  if(document.activeElement?.matches('input,textarea'))return;
  data.disclosures=next;render();
 }catch{}
}

async function refreshMarket(){
 const base='https://raw.githubusercontent.com/nahoyoung2316-art/stockfit-web/market-data/StockFit-Web-Beta/site/data/';
 const suffix='?v='+Math.floor(Date.now()/60000);
 try{
  let results=await Promise.all(['orders','events'].map(async k=>{try{let r=await fetch(base+k+'.json'+suffix);if(!r.ok)return null;let v=await r.json();return Array.isArray(v)?v:null}catch{return null}}));
  if(document.activeElement?.matches('input,textarea'))return;
  let changed=false;
  ['orders','events'].forEach((k,i)=>{if(results[i]&&JSON.stringify(results[i])!==JSON.stringify(data[k])){data[k]=results[i];changed=true}});
  if(changed)render();
 }catch{}
}
render();init().then(()=>{refreshDisclosures();refreshMarket();setInterval(refreshDisclosures,60000);setInterval(refreshMarket,60000)});
