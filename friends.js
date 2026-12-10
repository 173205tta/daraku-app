import {auth,db} from './firebase-prod.js';
import {onAuthStateChanged} from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js';
import {doc,collection,query,where,getDocs,getDocsFromServer,documentId,getDocFromServer,runTransaction,setDoc,serverTimestamp,arrayUnion,arrayRemove} from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js';
const $=id=>document.getElementById(id), D=(c,id)=>doc(db,c,id), P='friendProfilesV1', I='friendIdsV1', R='friendRelationsV1', S='friendStatsV1', A='friendActivityV1';
let uid=null,profile=null,relations=[],people=[],period='today',busy=false,epoch=0,view='ranking';
const msg=t=>$('friend-status').textContent=t, key=(a,b)=>[a,b].sort().join('_'), dateKey=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const get=async(c,id)=>{const s=await getDocFromServer(D(c,id));return s.exists()?s.data():null;};
const other=r=>r.sender===uid?r.receiver:r.sender;
function row(root,title,detail,actions=[],self=false){const el=document.createElement('div');el.className='card friend-row'+(self?' friend-self':'');const b=document.createElement('strong');b.textContent=title;const p=document.createElement('p');p.textContent=detail;el.append(b,p);for(const [label,fn] of actions){const btn=document.createElement('button');btn.className='friend-action';btn.textContent=label;btn.onclick=()=>label==='プロフィール'?fn():act(fn);el.append(btn);}root.append(el);}
async function act(fn){if(!uid||window.darakuDeleting||!navigator.onLine){msg('オンラインでログインしてください');return;}try{await fn();await refresh();}catch(e){msg(e.message);}}
async function ensure(){const u=uid;let p=await get(P,u);if(p){if(typeof p.subPublic!=='boolean'||typeof p.timelinePublic!=='boolean'){const yes=confirm('新機能：承認済みフレンドに過去の小項目別時間と一日の行動（堕落・開始終了時刻を含む）を公開できます。初期設定はONです。OKで公開、キャンセルで非公開。設定から個別に変更できます。');const flags={subPublic:p.subPublic??yes,timelinePublic:p.timelinePublic??yes};await runTransaction(db,async tx=>{const ref=D(P,u),snap=await tx.get(ref);const old=snap.data();tx.update(ref,{subPublic:old.subPublic??flags.subPublic,timelinePublic:old.timelinePublic??flags.timelinePublic});});return get(P,u);}return p;}const id=crypto.randomUUID().replaceAll('-','').slice(0,16).toUpperCase();await runTransaction(db,async tx=>{const pr=D(P,u),ir=D(I,id);const a=await tx.get(pr),b=await tx.get(ir);if(a.exists())return;if(b.exists())throw Error('ID発行を再試行してください');tx.set(pr,{friendId:id,name:'ユーザー',public:true,subPublic:true,timelinePublic:true});tx.set(ir,{uid:u,name:'ユーザー'});});return get(P,u);}
// Release notices are append-only; IDs increase with each release.
const RELEASES=[{id:1,title:'Ver.4.1 アップデート',detail:'履歴・プロフィールの活動グラフを刷新。日別・週間・月間・最高記録、活動時間の文字色、堕落グラフ、お知らせの未読表示を追加しました。'},{id:2,title:'Ver.4.2 アップデート',detail:'全ランクのエンブレムを刷新。ランク専用のプロフィール・ランキングフレームを追加し、昇格RP・維持コスト・連続達成ボーナスを調整しました。新たな隠しランクを追加し、活動時間の文字色と起動時のお知らせの未読表示も改善しました。既存のRP・活動履歴・銀行残高は引き継がれます。'},{id:3,title:'Ver.4.2.1 機能改善アップデート',detail:'フレンド申請の未読通知を追加し、追加カテゴリーの上限を4個に拡張しました。生活時間・目標時間の設定画面と新規登録時の初日設定を改善。履歴画面に個人目標・活動詳細を追加し、RPランキングに昇格進捗バーを導入しました。ランク別のバーの色やエンブレム位置も調整しました。'},{id:4,title:'Ver.4.3 ソーシャルアップデート',detail:'ランキングに一言コメント機能を追加しました。コメントは毎日0時まで表示され、自由に編集・削除できます。コメントへのいいね、プロフィールの累計いいね数、コメントの公開・表示設定、フレンドのフレンド一覧・直接申請機能を追加しました。'},{id:5,title:'Ver.4.3.1 コメント改善',detail:'一言コメントは毎日0時まで表示され、自分の吹き出しから編集・削除できます。入力欄をランキングの最下部に移動しました。コメント変更時は個別のいいね数をリセットし、累計いいね数は維持します。コメント表示のON・OFF切り替えも追加しました。'},{id:6,title:'Ver.4.3.2 活動表示改善',detail:'ランキングに活動カテゴリーを表示し、プロフィールでは最後に同期した活動を表示するようにしました。'}];
const NOTICE='friendNoticeReadsV1';
let releaseSeen=0,noticeBusy=false,noticeLoaded=false;
function cachedNotice(u){try{const n=Number(localStorage.getItem('daraku.noticeSeen.v1:'+u));return Number.isSafeInteger(n)&&n>=0?n:0;}catch{return 0;}}
function cacheNotice(u){try{localStorage.setItem('daraku.noticeSeen.v1:'+u,String(releaseSeen));}catch{}}
function newsVisible(){return view==='news'&&document.querySelector('[data-page=friends]').classList.contains('active')&&!document.hidden;}
let seenRequests=new Set(),relationsReady=false;
function requestVisible(){return view==='requests'&&document.querySelector('[data-page=friends]').classList.contains('active')&&!document.hidden;}
function paintNoticeCount(){
 const incoming=relations.filter(r=>r.state==='pending'&&r.receiver===uid); const keys=new Set(incoming.map(r=>r.id));
 if(relationsReady)for(const k of seenRequests)if(!keys.has(k))seenRequests.delete(k);
 if(requestVisible())for(const k of keys)seenRequests.add(k);
 if(uid&&relationsReady)try{localStorage.setItem('daraku.requestsSeen.v1:'+uid,JSON.stringify([...seenRequests]));}catch{}
 const requests=uid?incoming.filter(r=>!seenRequests.has(r.id)).length:0;
 const news=uid?(noticeLoaded?RELEASES.filter(x=>x.id>releaseSeen).length:0)+relations.filter(r=>r.state==='accepted'&&r.sender===uid&&!r.seen).length:0;
 for(const [id,n] of [['news-unread',news],['requests-unread',requests],['nav-news-unread',news+requests]]){$(id).textContent=n?(n<=20?String.fromCodePoint(0x2460+n-1):n<=35?String.fromCodePoint(0x3251+n-21):n<=50?String.fromCodePoint(0x32B1+n-36):'㊿+'):'';$(id).hidden=!n;}
}
async function readNotices(){if(!uid||noticeBusy||!newsVisible()||!navigator.onLine)return;const u=uid,e=epoch;noticeBusy=true;try{const max=RELEASES.at(-1)?.id||0;if(releaseSeen<max){await runTransaction(db,async tx=>{const ref=D(NOTICE,u),snap=await tx.get(ref);if((snap.data()?.lastRelease||0)<max)tx.set(ref,{lastRelease:max});});if(e!==epoch)return;releaseSeen=Math.max(releaseSeen,max);noticeLoaded=true;cacheNotice(u);paintNoticeCount();}for(const r of relations.filter(r=>r.state==='accepted'&&r.sender===u&&!r.seen)){if(e!==epoch||!newsVisible())break;await runTransaction(db,async tx=>{const ref=D(R,r.id),snap=await tx.get(ref),v=snap.data();if(v?.state==='accepted'&&v.sender===u&&!v.seen)tx.update(ref,{seen:true});});if(e!==epoch)return;r.seen=true;paintNoticeCount();}if(e===epoch&&$('friend-status').textContent.startsWith('既読同期：'))msg('既読同期完了');}catch(err){if(e===epoch)msg('既読同期：'+err.message);}finally{noticeBusy=false;if(e===epoch)paintNoticeCount();}}
function stats(data){const now=new Date(),today=dateKey(now),week=new Date(now);week.setDate(now.getDate()-(now.getDay()+6)%7);const wk=dateKey(week),mo=today.slice(0,7)+'-01';const sums={today:0,week:0,month:0},categories={today:{},week:{},month:{}};let activity='',start=0,category='',color='';for(const d of data.days){if(d.key>today||d.key< (wk<mo?wk:mo))continue;const day=new Date(d.key+'T00:00:00'),wake=+day+d.wakeMinutes*60000,end=new Date(day);end.setDate(end.getDate()+1);const t={...d.totals};const add=(id,n)=>{if(id!=='堕落')t[id]=(t[id]||0)+Math.max(0,n);};for(const x of d.segments||[])add(x.id,Math.min(x.end,+now)-x.start);for(const x of d.sleepSegments||[])add(x.id,Math.min(x.end,wake,+now)-x.start);if(!d.closed){if(d.sleepActive)add(d.sleepActive.id,Math.min(wake,+now)-d.sleepActive.start);if(+now>=wake)add(d.activity,Math.min(+end,+now)-Math.max(wake,d.activityStart));if(d.key===today){const id=+now<wake?d.sleepActive?.id:d.activity;const genre=data.activities.find(a=>a.id===id),sub=+now<wake?d.sleepActive?.sub:d.activitySub;const name=genre?.subItems?.find(x=>x.id===sub)?.name;const sleepIdle=+now<wake&&!d.sleepActive;category=sleepIdle?'睡眠モード':(genre?.name||'');color=sleepIdle?'#94a3b8':(/^#[0-9a-f]{6}$/i.test(genre?.color||'')?genre.color:'');activity=category+(name?'（'+name+'）':'');start=id&&id!=='堕落'?(+now<wake?d.sleepActive.start:Math.max(wake,d.activityStart)):0;}}for(const [k,ok] of Object.entries({today:d.key===today,week:d.key>=wk,month:d.key>=mo})){if(!ok)continue;for(const [id,n] of Object.entries(t)){if(id==='堕落')continue;sums[k]+=Math.max(0,n);if(['勉強','筋トレ','仕事'].includes(id))categories[k][id]=(categories[k][id]||0)+Math.max(0,n);}}}return {today,week:wk,month:mo,sums,categories,activity:profile.public?activity:'',start:profile.public?start:0,category,color,updatedAt:serverTimestamp()};}
function rankSummary(data){const r=data.rankState||{rp:0,peak:0,streak:0};return {rp:r.rp,peak:r.peak,streak:r.streak,...(window.DarakuRank.hiddenActive(r,dateKey(new Date()))?{hiddenSince:r.hiddenSince,hiddenUntil:r.hiddenUntil}:{}),frozen:data.days.some(d=>(d.transactions||[]).some(t=>t.label==='ランク凍結購入'&&t.freezeDate===dateKey(new Date())))};}
const publicRank=p=>p.s?.rank||null;
const displayRank=p=>{const r=publicRank(p), test=window.darakuRankPreviewRP?.();return p.id===uid&&test!=null?{...(r||{peak:0,streak:0,frozen:false}),rp:test}:r;};
const rankText=p=>{const r=publicRank(p);return r?`${hiddenFor(p)?'#・D・PTT':window.DarakuRank.rankFor(r.rp).label} / ${r.rp.toLocaleString()} RP\n最高：${window.DarakuRank.rankFor(r.peak).label} / ${r.peak.toLocaleString()} RP\n連続達成：${r.streak}日${r.frozen?' / 凍結中':''}`:'ランク未同期';};
const displayValue=v=>period==='rp'?v.toLocaleString()+' RP':duration(v);
// Historical public aggregates only; no activity segments or bank data are uploaded.
const HISTORY='friendDailyStatsV1';
let historyOwner=null,historyKnown=new Map();
function dailySummary(d,now,activities){
  const start=+new Date(d.key+'T00:00:00'),endDate=new Date(start);endDate.setDate(endDate.getDate()+1);
  const end=+endDate,wake=start+d.wakeMinutes*60000,cap=Math.min(now,end),t={};
  const add=(id,n)=>{if(id&&id!=='堕落'&&Number.isFinite(n))t[id]=(t[id]||0)+Math.max(0,n);};
  for(const [id,n] of Object.entries(d.totals||{}))add(id,n);
  for(const x of d.segments||[])add(x.id,Math.min(x.end,cap)-Math.max(x.start,wake));
  for(const x of d.sleepSegments||[])add(x.id,Math.min(x.end,wake,cap)-Math.max(x.start,start));
  if(!d.closed){if(d.sleepActive)add(d.sleepActive.id,Math.min(wake,cap)-Math.max(start,d.sleepActive.start));if(cap>=wake)add(d.activity,cap-Math.max(wake,d.activityStart));}
  const total=Math.floor(Object.values(t).reduce((a,b)=>a+b,0)),categories={};
  for(const id of ['勉強','筋トレ','仕事'])categories[id]=Math.floor(t[id]||0);
  if(!Number.isSafeInteger(total)||total<0||total>86400000||!Number.isInteger(d.goalMinutes)||d.goalMinutes<0||d.goalMinutes>1440)return null;
  const parents=Object.entries(t).filter(([id,n])=>n>0).map(([id,n])=>{const a=activities.find(x=>x.id===id);return {id,name:a?.name||id,color:a?.color||"#64748b",ms:Math.floor(n)};});
  return {total,categories,goalMinutes:d.goalMinutes,...(parents.length<=200?{parents}:{})};
}
const dailyFingerprint=x=>JSON.stringify([x.total,x.categories?.['勉強']||0,x.categories?.['筋トレ']||0,x.categories?.['仕事']||0,x.goalMinutes,x.parents??null]);
async function publishHistory(u,data,e){
  const col=collection(db,HISTORY,u,'days');
  if(historyOwner!==u){const snap=await getDocs(col);if(e!==epoch||uid!==u)return;historyKnown=new Map(snap.docs.map(x=>[x.id,dailyFingerprint(x.data())]));historyOwner=u;}
  const now=Date.now(),today=dateKey(new Date(now));let writes=0;
  // Newest dates first; cap the initial backfill per refresh.
  for(const d of [...data.days].sort((a,b)=>b.key.localeCompare(a.key))){
    if(e!==epoch||uid!==u||!window.darakuCanEdit||window.darakuDeleting||writes>=20)break;
    if(d.key>today||!/^\d{4}-\d{2}-\d{2}$/.test(d.key))continue;
    const value=dailySummary(d,now,data.activities);if(!value)continue;const fp=dailyFingerprint(value);
    if(historyKnown.get(d.key)===fp)continue;
    await setDoc(doc(col,d.key),{...value,updatedAt:serverTimestamp()});
    if(e!==epoch||uid!==u)return;historyKnown.set(d.key,fp);writes++;
  }
}

// Stage 1: private daily subitem aggregates; no timeline or bank fields.
const SUB_HISTORY='friendDailySubitemsV1';
let subOwner=null,subKnown=new Map();
function subitemSummary(d,activities,now){
  const start=+new Date(d.key+'T00:00:00'),next=new Date(start);next.setDate(next.getDate()+1);
  const wake=start+d.wakeMinutes*60000,cap=Math.min(now,+next),groups=new Map();
  const add=(id,sub,n)=>{
    if(!id||id==='堕落'||!Number.isFinite(n)||n<=0)return;
    const a=activities.find(x=>x.id===id), name=sub?(a?.subItems?.find(x=>x.id===sub)?.name||'削除済みの小項目'):'小項目なし';
    if(!groups.has(id))groups.set(id,{id,name:a?.name||id,items:new Map()});
    const items=groups.get(id).items,k=sub||'';
    const old=items.get(k);items.set(k,{id:k,name,ms:(old?.ms||0)+n});
  };
  for(const [id,n] of Object.entries(d.totals||{}))add(id,null,n);
  for(const x of d.segments||[])add(x.id,x.sub,Math.min(x.end,cap)-Math.max(x.start,wake));
  for(const x of d.sleepSegments||[])add(x.id,x.sub,Math.min(x.end,wake,cap)-Math.max(x.start,start));
  if(!d.closed){if(d.sleepActive)add(d.sleepActive.id,d.sleepActive.sub,Math.min(wake,cap)-Math.max(start,d.sleepActive.start));if(cap>=wake)add(d.activity,d.activitySub,cap-Math.max(wake,d.activityStart));}
  const categories=[...groups.values()].sort((a,b)=>a.id.localeCompare(b.id)).map(g=>({id:g.id,name:g.name,items:[...g.items.values()].sort((a,b)=>a.id.localeCompare(b.id)).map(x=>({...x,ms:Math.floor(x.ms)}))}));
  const total=categories.reduce((n,g)=>n+g.items.reduce((m,x)=>m+x.ms,0),0);
  if(!Number.isSafeInteger(total)||total<0||total>86400000)return null;
  return {total,categories};
}
const subFingerprint=x=>JSON.stringify([x.total,x.categories.map(g=>[g.id,g.name,g.items.map(i=>[i.id,i.name,i.ms])])]);
async function publishSubitems(u,data,e){
  const col=collection(db,SUB_HISTORY,u,'days');
  if(subOwner!==u){const snap=await getDocs(col);if(e!==epoch||uid!==u)return;subKnown=new Map(snap.docs.map(x=>[x.id,subFingerprint(x.data())]));subOwner=u;}
  const now=Date.now(),today=dateKey(new Date(now));let writes=0;
  for(const d of [...data.days].sort((a,b)=>b.key.localeCompare(a.key))){
    if(e!==epoch||uid!==u||!window.darakuCanEdit||window.darakuDeleting||writes>=20)break;
    if(d.key>today||!/^\d{4}-\d{2}-\d{2}$/.test(d.key))continue;
    const value=subitemSummary(d,data.activities,now);if(!value)continue;
    const fp=subFingerprint(value);if(subKnown.get(d.key)===fp)continue;
    await setDoc(doc(col,d.key),{...value,updatedAt:serverTimestamp()});
    if(e!==epoch||uid!==u)return;subKnown.set(d.key,fp);writes++;
  }
}
// Stage 3: owner-only timeline, separate from ranking aggregates.
const TIMELINE_HISTORY='friendDailyTimelineV1';
let timelineOwner=null,timelineKnown=new Map();
function timelineSummary(d,activities,now){
  const start=+new Date(d.key+'T00:00:00'),next=new Date(start);next.setDate(next.getDate()+1);
  const cap=Math.min(now,+next),wake=start+d.wakeMinutes*60000,segments=[];
  const add=(id,sub,a,b,lo,hi)=>{
    if(!id||!Number.isFinite(a)||!Number.isFinite(b))return;
    const from=Math.max(start,lo,a),to=Math.min(cap,hi,b);
    if(to<=from)return;
    const genre=activities.find(x=>x.id===id);
    segments.push({id:String(id),name:genre?.name||id,sub:sub||'',subName:sub?(genre?.subItems?.find(x=>x.id===sub)?.name||'削除済みの小項目'):'',start:Math.floor(from-start),end:Math.floor(to-start)});
  };
  for(const x of d.sleepSegments||[])add(x.id,x.sub,x.start,x.end,start,wake);
  for(const x of d.segments||[])add(x.id,x.sub,x.start,x.end,wake,cap);
  if(!d.closed){if(d.sleepActive)add(d.sleepActive.id,d.sleepActive.sub,d.sleepActive.start,cap,start,wake);add(d.activity,d.activitySub,d.activityStart,cap,wake,cap);}
  segments.sort((a,b)=>a.start-b.start||a.end-b.end);
  return {segments};
}
const timelineFingerprint=x=>JSON.stringify(x.segments.map(v=>[v.id,v.name,v.sub,v.subName,v.start,v.end]));
async function publishTimeline(u,data,e){
  const col=collection(db,TIMELINE_HISTORY,u,'days');
  if(timelineOwner!==u){const snap=await getDocs(col);if(e!==epoch||uid!==u)return;timelineKnown=new Map(snap.docs.map(x=>[x.id,timelineFingerprint(x.data())]));timelineOwner=u;}
  const now=Date.now(),today=dateKey(new Date(now));let writes=0;
  for(const d of [...data.days].sort((a,b)=>b.key.localeCompare(a.key))){
    if(e!==epoch||uid!==u||!window.darakuCanEdit||window.darakuDeleting||writes>=20)break;
    if(d.key>today||!/^\d{4}-\d{2}-\d{2}$/.test(d.key))continue;
    const value=timelineSummary(d,data.activities,now),fp=timelineFingerprint(value);
    if(timelineKnown.get(d.key)===fp)continue;
    if(value.segments.length>1440||new TextEncoder().encode(JSON.stringify(value)).length>600000){console.warn('行動履歴が保存上限を超えました:',d.key);continue;}
    await setDoc(doc(col,d.key),{...value,updatedAt:serverTimestamp()});
    if(e!==epoch||uid!==u)return;timelineKnown.set(d.key,fp);writes++;
  }
}
async function publish(){if(window.darakuCanEdit&&window.darakuConfirmedData&&profile){const {activity,start,category,color,...summary}=stats(window.darakuConfirmedData);const goal=window.darakuConfirmedData.days.find(d=>d.key===summary.today)?.goalMinutes;await setDoc(D(S,uid),{...summary,rank:rankSummary(window.darakuConfirmedData),...(Number.isInteger(goal)&&goal>=0&&goal<=1440?{goalMinutes:goal}:{})});if(profile.public&&activity)await setDoc(D(A,uid),{activity,start,category,color,updatedAt:serverTimestamp()});const u=uid,e=epoch;try{await publishHistory(u,window.darakuConfirmedData,e);}catch(err){console.warn('過去集計の同期:',err);}if(e===epoch&&uid===u)try{await publishSubitems(u,window.darakuConfirmedData,e);}catch(err){console.warn('小項目集計の同期:',err);}if(e===epoch&&uid===u)try{await publishTimeline(u,window.darakuConfirmedData,e);}catch(err){console.warn('行動履歴の同期:',err);}}}
function lastActivity(p){return p.p.public&&typeof p.a?.activity==='string'?p.a.activity:'';}
function activityCategory(p){return lastActivity(p)?(p.a.category||lastActivity(p).split('（')[0]):'';}
function activityColor(p){const c=activityCategory(p);return /^#[0-9a-f]{6}$/i.test(p.a?.color||'')?p.a.color:({'勉強':'#60a5fa','筋トレ':'#4ade80','仕事':'#c084fc','堕落':'#f87171'}[c]||'#94a3b8');}
function duration(ms){const m=Math.floor(ms/60000);return `${Math.floor(m/60)}時間${m%60}分`;}
let selectedDate=dateKey(new Date()), pastCache=new Map(), pastPending=new Set(), pastErrors=new Set(), pastFetched=new Map();
const PAST_TTL=300000;
function bounds(mode=period,date=selectedDate){const d=new Date(date+'T12:00:00');if(mode==='week')d.setDate(d.getDate()-(d.getDay()+6)%7);if(mode==='month')d.setDate(1);const first=dateKey(d);if(mode==='month')d.setMonth(d.getMonth()+1);else d.setDate(d.getDate()+(mode==='week'?7:1));return [first,dateKey(d)];}
function historical(mode=period,date=selectedDate){if(mode==='rp')return false;const n=new Date(),today=dateKey(n);n.setDate(n.getDate()-(n.getDay()+6)%7);return bounds(mode,date)[0]!==({today,week:dateKey(n),month:today.slice(0,7)+'-01'})[mode];}
function pastKey(p){return JSON.stringify([p.id,...bounds()]);}
async function loadRange(mode,date,targets){if(!uid||!historical(mode,date)||!navigator.onLine)return;const e=epoch,[first,end]=bounds(mode,date);const jobs=targets.filter(p=>{const k=JSON.stringify([p.id,first,end]);return !pastPending.has(k)&&(!pastFetched.has(k)||Date.now()-pastFetched.get(k)>=PAST_TTL);});for(const p of jobs){const k=JSON.stringify([p.id,first,end]);pastPending.add(k);pastErrors.delete(k);}
await Promise.all(jobs.map(async p=>{const k=JSON.stringify([p.id,first,end]);try{const snap=await getDocsFromServer(query(collection(db,HISTORY,p.id,'days'),where(documentId(),'>=',first),where(documentId(),'<',end)));const result={total:0,categories:{},days:snap.size,goalMinutes:null};for(const x of snap.docs){const d=x.data();result.total+=d.total;for(const [id,n] of Object.entries(d.categories||{}))result.categories[id]=(result.categories[id]||0)+n;if(mode==='today')result.goalMinutes=d.goalMinutes;}if(e===epoch&&people.some(x=>x.id===p.id)){pastCache.set(k,snap.empty?null:result);pastFetched.set(k,Date.now());}}catch(err){if(e===epoch)pastErrors.add(k);}finally{if(e===epoch)pastPending.delete(k);}}));if(e===epoch&&jobs.length){render();if(profileDialog.open)renderProfile();}}
// Current RP rank determines the decoration; preview follows the emblem.
function hiddenFor(p){return p.id===uid?(window.darakuRankPreviewRP?.()!=null?!!window.darakuRankPreviewHidden?.():!!window.darakuHiddenRankActive?.()):!!(publicRank(p)&&window.DarakuRank.hiddenActive(publicRank(p),dateKey(new Date())));}
function frameFor(p){if(hiddenFor(p))return 8;const r=displayRank(p);return r&&window.DarakuRank?window.DarakuRank.rankFor(r.rp).tier:-1;}
function applyFrame(el,p){el.dataset.rankFrame=String(frameFor(p));if(el.dataset.rankFrame==='8')queueMicrotask(()=>mountCrimsonFrame(el));}
function mountCrimsonFrame(el){
 if(el.dataset.rankFrame!=='8'||el.querySelector(':scope > .crimson-frame-fx'))return;
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
 svg.setAttribute('class','crimson-frame-fx');svg.setAttribute('aria-hidden','true');svg.setAttribute('viewBox','0 0 400 140');svg.setAttribute('preserveAspectRatio','none');
 function path(d,cls){const p=document.createElementNS(ns,'path');p.setAttribute('d',d);p.setAttribute('class',cls);p.setAttribute('pathLength','100');svg.append(p);}
 const border='M12 2 H388 Q398 2 398 12 V128 Q398 138 388 138 H12 Q2 138 2 128 V12 Q2 2 12 2 Z';
 path(border,'crimson-trace');path(border,'crimson-trace crimson-core');
 path('M2 26 L-5 35 L3 43 L-7 53 L1 62 L-5 73 L4 82 L-6 95 L2 110','crimson-side-bolt');
 path('M398 26 L405 35 L397 43 L407 53 L399 62 L405 73 L396 82 L406 95 L398 110','crimson-side-bolt crimson-side-right');
 path('M200 0 L182 -5 L165 3 L149 -6 L131 1 L112 -5 L94 3 L76 -4 L58 1 L40 -5 L22 2 L2 0','crimson-side-bolt crimson-crown-left');
 path('M200 0 L218 -5 L235 3 L251 -6 L269 1 L288 -5 L306 3 L324 -4 L342 1 L360 -5 L378 2 L398 0','crimson-side-bolt crimson-crown-right');
 path('M4 32 L35 42 L49 34 L70 54 L91 46 L112 66 L137 58 L162 80','crimson-side-bolt crimson-inner-bolt crimson-inner-left');
 path('M200 2 L187 20 L211 32 L193 49 L219 66 L198 83 L214 101 L199 138','crimson-side-bolt crimson-inner-bolt crimson-inner-center');
 path('M398 28 L367 41 L350 33 L334 55 L312 47 L294 68 L270 60 L248 88','crimson-side-bolt crimson-inner-bolt crimson-inner-right');
 el.append(svg);
}
function loadPast(){if(document.querySelector('[data-page=friends]').classList.contains('active')&&view==='ranking')loadRange(period,selectedDate,people);if(profileDialog.open){const p=people.find(x=>x.id===detailId);if(p){if(detailPeriod==='timeline')loadDetailTimeline();else {loadRange(detailPeriod,detailDate,[p]);loadDetailDaraku();}}}}
function value(p){if(period==='rp')return publicRank(p)?.rp??null;if(historical())return pastCache.get(pastKey(p))?.total??null;const n=new Date(),today=dateKey(n);n.setDate(n.getDate()-(n.getDay()+6)%7);const expected={today,week:dateKey(n),month:today.slice(0,7)+'-01'};return p.s?.[period]===expected[period]?p.s.sums[period]||0:null;}
const dateBar=document.createElement('div');dateBar.className='friend-date-bar';const prev=document.createElement('button'),next=document.createElement('button'),dateInput=document.createElement('input'),dateLabel=document.createElement('small');prev.textContent='‹';next.textContent='›';prev.type=next.type='button';prev.setAttribute('aria-label','前の期間');next.setAttribute('aria-label','次の期間');dateInput.type='date';dateInput.setAttribute('aria-label','ランキングの日付');dateBar.append(prev,dateInput,next);$('friend-ranking').before(dateBar);
function chooseDate(v){if(!v||v>dateKey(new Date()))return;selectedDate=bounds(period,v)[0];render();loadPast();}
function shiftDate(n){const d=new Date(bounds()[0]+'T12:00:00');if(period==='month')d.setMonth(d.getMonth()+n);else d.setDate(d.getDate()+n*(period==='week'?7:1));chooseDate(dateKey(d));}
prev.onclick=()=>shiftDate(-1);next.onclick=()=>shiftDate(1);dateInput.onchange=()=>chooseDate(dateInput.value);
function renderDate(){dateBar.hidden=period==='rp';if(dateBar.hidden)return;const today=dateKey(new Date());dateInput.max=today;dateInput.value=bounds()[0];next.disabled=!historical();const [first,end]=bounds();const last=new Date(end+'T12:00:00');last.setDate(last.getDate()-1);dateLabel.textContent=period==='today'?(selectedDate===today?'今日':selectedDate):first+' ～ '+dateKey(last);}
// One current comment per account; server rules enforce the hourly slot.
const COMMENTS='friendCommentsV1', hourSlot=()=>Math.floor((Date.now()+32400000)/86400000)*24-9;
const MUTES='friendCommentAudienceV1', TOTALS='friendLikeTotalsV1';
const totalCache=new Map();
const currentComment=c=>Number.isInteger(c?.slot)&&Math.floor((c.slot+9)/24)*24-9===hourSlot();
let showComments=true;
const commentToggle=node('button','rank-comment-toggle');commentToggle.type='button';document.querySelector('#f-ranking .friend-period-tabs').append(commentToggle);
function paintCommentToggle(){commentToggle.textContent='コメント表示：'+(showComments?'ON':'OFF');commentToggle.setAttribute('aria-pressed',String(showComments));}
commentToggle.onclick=()=>{showComments=!showComments;try{localStorage.setItem('daraku.showComments:'+uid,String(showComments));}catch{} paintCommentToggle();render();void loadComments();};paintCommentToggle();
let muted=new Set(), muteBusy=false, likeBusy=new Set();
let commentSlot=hourSlot(), commentBusy=false, commentCache=new Map(), commentDraft='', commentEditing=false;
async function loadComments(){
 if(!uid||!navigator.onLine||view!=='ranking'||!document.querySelector('[data-page=friends]').classList.contains('active'))return;
 const e=epoch,slot=hourSlot();
 const muteResult=await get(MUTES,uid).catch(()=>undefined);
 if(e!==epoch)return; if(muteResult!==undefined&&!muteBusy)muted=new Set(muteResult?.ids||[]);
 const results=await Promise.all(people.filter(p=>showComments||p.id===uid).map(async p=>{try{return [p.id,await get(COMMENTS,p.id)];}catch{return [p.id,null];}}));
 if(e!==epoch||slot!==hourSlot())return;
 commentCache=new Map(results);render();
}
async function postComment(){
 if(commentBusy||!uid||!navigator.onLine)return;
 const text=commentDraft.trim(),u=uid,e=epoch,slot=hourSlot();if(!text||Array.from(text).length>30)return;
 commentBusy=true;try{const data=await runTransaction(db,async tx=>{const ref=D(COMMENTS,u),snap=await tx.get(ref),old=snap.data();if(currentComment(old)){if(old.text===text)return old;const changes={text,likes:{},createdAt:serverTimestamp()};tx.update(ref,changes);return {...old,...changes};}const next={text,slot,createdAt:serverTimestamp(),likes:{},total:old?.total||0};tx.set(ref,next);return next;});if(e===epoch){commentCache.set(u,data);commentDraft='';commentEditing=false;render();}}catch(err){if(e===epoch)msg('コメント投稿：'+err.message);}finally{commentBusy=false;}
}
async function deleteOwnComment(){
 if(commentBusy||!uid||!navigator.onLine||!confirm('コメントを削除しますか？'))return;
 const u=uid,e=epoch;commentBusy=true;
 try{const data=await runTransaction(db,async tx=>{const ref=D(COMMENTS,u),snap=await tx.get(ref),old=snap.data();if(!currentComment(old)||!old.text)throw Error('コメントがありません');const changes={text:'',likes:{},createdAt:serverTimestamp()};tx.update(ref,changes);return {...old,...changes};});if(e===epoch){commentCache.set(u,data);commentDraft='';commentEditing=false;render();}}catch(err){if(e===epoch)msg('コメント削除：'+err.message);}finally{commentBusy=false;}
}
async function toggleLike(id,slot,wasLiked,version){
 if(!uid||id===uid||likeBusy.has(id)||Math.floor((slot+9)/24)*24-9!==hourSlot())return;
 const u=uid,e=epoch;likeBusy.add(id);
 try{const next=await runTransaction(db,async tx=>{const ref=D(COMMENTS,id),totalRef=D(TOTALS,id),snap=await tx.get(ref),totalSnap=await tx.get(totalRef),c=snap.data();if(!c||c.slot!==slot||c.createdAt?.toMillis?.()!==version||!currentComment(c)||!c.text)throw Error('コメントの期限が切れました');const likes={...(c.likes||{})};const current=likes[u]===true;if(current!==wasLiked)return c;if(current)delete likes[u];else likes[u]=true;const total=(c.total||0)+(current?-1:1);if(totalSnap.exists()&&totalSnap.data().total!==(c.total||0))throw Error('いいね集計が一致しません');tx.update(ref,{likes,total});tx.set(totalRef,{total});return {...c,likes,total};});if(e===epoch){commentCache.set(id,next);totalCache.set(id,next.total);render();}}catch(err){if(e===epoch)msg('いいね：'+err.message);}finally{likeBusy.delete(id);}
}
async function loadSocialProfile(id){const e=epoch;const [t,c,m]=await Promise.all([get(TOTALS,id).catch(()=>undefined),get(COMMENTS,id).catch(()=>null),get(MUTES,uid).catch(()=>undefined)]);if(e!==epoch)return;commentCache.set(id,c);if(t!==undefined)totalCache.set(id,t?.total??c?.total??0);if(m!==undefined&&!muteBusy)muted=new Set(m?.ids||[]);render();}
async function migrateOwnTotal(u){await runTransaction(db,async tx=>{const ref=D(TOTALS,u),t=await tx.get(ref),c=await tx.get(D(COMMENTS,u));if(!t.exists())tx.set(ref,{total:c.data()?.total||0});});}
async function toggleMute(id){if(!uid||id===uid||muteBusy)return;const e=epoch,u=uid,hide=!muted.has(id);muteBusy=true;try{await setDoc(D(MUTES,u),{ids:hide?arrayUnion(id):arrayRemove(id)},{merge:true});if(e===epoch){if(hide)muted.add(id);else muted.delete(id);render();}}catch(err){if(e===epoch)msg('コメント表示設定：'+err.message);}finally{muteBusy=false;}}
const DIRECTORY='friendDirectoryV1';
let directoryCache=new Map(), directoryOpen=null, directoryPublished='', directoryOwner=null;
const directorySetting=document.createElement('label');directorySetting.className='friend-directory-setting';const directoryCheck=document.createElement('input');directoryCheck.type='checkbox';directoryCheck.checked=true;directorySetting.append(directoryCheck,document.createTextNode('フレンド一覧を公開する'));$('friend-timeline-public').closest('label').after(directorySetting);
async function publishDirectory(u,ps,rs){
 if(directoryOwner!==u){directoryOwner=u;directoryPublished='';}
 const entries=ps.filter(x=>x.id!==u&&rs.some(r=>r.state==='accepted'&&other(r)===x.id)).slice(0,50).map(x=>({id:x.id,name:x.p.name,rp:publicRank(x)?.rp??null}));
 const data={entries};const signature=JSON.stringify(data);if(signature===directoryPublished)return;
 await setDoc(D(DIRECTORY,u),data);if(uid===u)directoryPublished=signature;
}
async function loadDirectory(id){const e=epoch;try{const d=await get(DIRECTORY,id);if(e!==epoch)return;directoryCache.set(id,d||{entries:[]});}catch{if(e!==epoch)return;directoryCache.set(id,null);}if(profileDialog.open&&detailId===id)renderProfile();}
async function requestDirectoryFriend(id){await act(async()=>{const u=uid;if(!u||id===u)throw Error('申請できません');if(relations.filter(x=>x.state==='accepted').length>=50)throw Error('上限50人です');await runTransaction(db,async tx=>{const ref=D(R,key(u,id)),snap=await tx.get(ref);if(snap.exists()&&snap.data().state!=='removed')throw Error('申請済みまたはフレンドです');tx.set(ref,{sender:u,receiver:id,members:[u,id].sort(),state:'pending',seen:false});});});}
function appendSocialProfile(body,p){const c=node('div','rank-social-profile');const data=commentCache.get(p.id),d=directoryCache.get(p.id);const line=node('div','rank-social-line');const total=node('span','rank-social-total','いいね：♥'+(totalCache.get(p.id)??data?.total??0));line.append(total);const list=node('button','rank-directory-toggle',d?'♧ フレンド '+d.entries.length+'人 ›':'♧ フレンド一覧 ›');list.type='button';list.onclick=()=>{directoryOpen=directoryOpen===p.id?null:p.id;renderProfile();if(directoryOpen)void loadDirectory(p.id);};line.append(list);c.append(line);if(p.id!==uid){const b=node('button','rank-mute-toggle',muted.has(p.id)?'自分のコメントを表示する':'自分のコメントを非表示にする');b.type='button';b.onclick=()=>void toggleMute(p.id);c.append(b);}body.append(c);
 if(directoryOpen!==p.id)return;const panel=node('div','friend-detail-card rank-directory-panel');panel.append(node('strong','','フレンド一覧'));if(!d){panel.append(node('small','friend-detail-muted',directoryCache.has(p.id)?'非公開または取得できません':'取得中…'));}else if(!d.entries.length){panel.append(node('small','friend-detail-muted','フレンドなし／未同期'));}else for(const x of d.entries){if(!x||typeof x.id!=='string')continue;const row=node('div','rank-directory-row'),badge=node('div','rank-directory-emblem'),info=node('div','rank-directory-info');if(Number.isSafeInteger(x.rp)&&x.rp>=0&&window.darakuRankEmblem){badge.innerHTML=window.darakuRankEmblem(x.rp);info.append(node('strong','',String(x.name)),node('small','friend-detail-muted',window.DarakuRank.rankFor(x.rp).label));}else info.append(node('strong','',String(x.name)));row.append(badge,info);const rel=relations.find(r=>other(r)===x.id&&r.state!=='removed');if(x.id===uid||rel)row.append(node('small','friend-detail-muted',x.id===uid?'自分':rel.state==='accepted'?'フレンド済み':'申請中'));else{const b=node('button','friend-action','＋申請');b.type='button';b.onclick=async()=>{b.disabled=true;await requestDirectoryFriend(x.id);renderProfile();};row.append(b);}panel.append(row);}body.append(panel);
}
function appendComment(root,p){
 if(!showComments)return;
 const c=commentCache.get(p.id),current=currentComment(c);
 if(!current||!c.text)return;
 const wrap=node('div','rank-comment-wrap');wrap.dataset.commentFrame=String(frameFor(p));
 if(current){const bubble=node('button','rank-comment-bubble rank-like-bubble');const liked=c.likes?.[uid]===true;bubble.append(node('span','rank-comment-text',c.text),node('span','rank-like-count'+(liked?' liked':''),(liked?'♥':'♡')+' '+Object.keys(c.likes||{}).length));if(p.id!==uid){bubble.type='button';bubble.setAttribute('aria-pressed',String(liked));bubble.onclick=()=>void toggleLike(p.id,c.slot,liked,c.createdAt?.toMillis?.());}else{bubble.type="button";bubble.setAttribute("aria-label","自分のコメントを編集");bubble.onclick=()=>{commentEditing=true;commentDraft=c.text;render();const input=document.querySelector(".rank-comment-composer input");input?.focus({preventScroll:true});requestAnimationFrame(()=>document.querySelector(".rank-comment-composer")?.scrollIntoView({behavior:"smooth",block:"end"}));};}wrap.append(bubble);}

 root.append(wrap);
}
function appendCommentComposer(summary){
 if(!uid|| (currentComment(commentCache.get(uid))&&commentCache.get(uid)?.text&&!commentEditing&&showComments))return;
 if(!showComments&&!commentEditing&&currentComment(commentCache.get(uid))&&commentCache.get(uid)?.text){const edit=node('button','rank-comment-toggle rank-comment-edit-hidden','自分のコメントを編集');edit.type='button';edit.onclick=()=>{commentEditing=true;commentDraft=commentCache.get(uid).text;render();};summary.append(edit);return;}
 const wrap=node('div','rank-comment-composer');wrap.append(node('small','rank-comment-label',commentEditing?'コメントを編集':'一言コメント'));const form=node('form','rank-comment-form');const input=document.createElement('input');input.placeholder='今の気持ちを一言！';input.maxLength=30;input.value=commentDraft;input.setAttribute('aria-label','一言コメント');input.oninput=()=>{commentDraft=input.value;};const btn=node('button','',commentEditing?'保存':'投稿');btn.setAttribute('aria-label',commentEditing?'コメントを保存':'コメントを投稿');btn.type='submit';form.append(input,btn);if(commentEditing){const del=node('button','rank-comment-delete','削除');del.type='button';del.onclick=()=>void deleteOwnComment();const actions=node('div','rank-comment-actions');actions.append(btn,del);form.append(actions);form.classList.add('rank-comment-editing');}form.onsubmit=e=>{e.preventDefault();void postComment();};wrap.append(form,node('small','rank-comment-hint','毎日0時にリセット・自分の吹き出しから編集可能'));
 summary.append(wrap);
}
setInterval(()=>{const slot=hourSlot();if(slot!==commentSlot){commentSlot=slot;commentDraft='';commentEditing=false;render();void loadComments();}},1000);
let rankingSignature=null;
function render(){renderDate();const ranking=$('friend-ranking'),list=$('friend-list'),req=$('friend-requests'),news=$('friend-news');const visible=document.querySelector('[data-page=friends]').classList.contains('active');
const signature=JSON.stringify([uid,period,selectedDate,dateKey(new Date()),hourSlot(),showComments,commentEditing,[...commentCache],[...muted],people.map(p=>[p.id,p.p.name,value(p),frameFor(p),displayRank(p),p.s?.today,activityCategory(p),activityColor(p),pastPending.has(pastKey(p)),pastErrors.has(pastKey(p)),pastCache.has(pastKey(p))])]);
if(visible&&view==='ranking'&&signature!==rankingSignature){ranking.replaceChildren();const sorted=people.filter(p=>value(p)!==null).sort((a,b)=>value(b)-value(a));let rank=0,last=-1;const ranked=sorted.map((p,i)=>{const v=value(p);if(v!==last)rank=i+1;last=v;return {p,v,rank};});const leader=ranked[0]?.v||0;const me=ranked.find(x=>x.p.id===uid);if(me){const summary=document.createElement('div');summary.className='rank-summary';const label=document.createElement('span');label.textContent='あなたの順位';const main=document.createElement('strong');main.textContent=`${me.rank}位　${displayValue(me.v)}`;const gap=document.createElement('small');gap.textContent=me.rank===1?'現在トップ！':`1位まであと${displayValue(period==='rp'?leader-me.v:Math.ceil((leader-me.v)/60000)*60000)}`;summary.append(label,main,gap);ranking.append(summary);}if(!me&&people.length)row(ranking,'あなたの順位','データなし');for(const {p,v,rank} of ranked){const el=document.createElement('div');el.className='rank-card rank-'+Math.min(rank,4)+(p.id===uid?' rank-self':'');applyFrame(el,p);const line=document.createElement('div');line.className='rank-line';const medal=document.createElement('span');medal.className='rank-medal';medal.textContent=rank===1?'♛':rank===2?'🥈':rank===3?'🥉':String(rank);medal.setAttribute('aria-hidden','true');const info=document.createElement('div');info.className='rank-info';const name=document.createElement('strong');name.textContent=`${rank}位 ${p.p.name}${p.id===uid?'（自分）':''}`;const time=document.createElement('span');time.textContent=displayValue(v);const values=node("div","rank-value-line");values.append(time);if(activityCategory(p)){const status=node("small","rank-activity", "● "+activityCategory(p));status.style.color=activityColor(p);values.append(status);}info.append(name,values);line.append(medal,info);const badge=document.createElement('div');badge.className='friend-rank-emblem';const r=displayRank(p);if(r){if(hiddenFor(p)){const img=document.createElement('img');img.src='./hidden-rank-emblem.webp';img.alt='#・D・PTT';img.className='hidden-ranking-emblem';badge.append(img);badge.title='#・D・PTT';}else{badge.innerHTML=window.darakuRankEmblem(r.rp);const scale=[1,1,1,1,1.15,1.30,1.75,1.95][window.DarakuRank.rankFor(r.rp).tier];const svg=badge.querySelector('svg');svg.style.width=`${64*scale}px`;svg.style.height=`${58*scale}px`;const label=document.createElement('small');label.textContent=window.DarakuRank.rankFor(r.rp).label+(r.frozen&&p.s?.today===dateKey(new Date())?' ❄':'');badge.append(label);badge.title=window.DarakuRank.rankFor(r.rp).label;}}else{badge.textContent='未同期';}line.append(badge);const track=document.createElement('div');track.className='rank-track';track.setAttribute('aria-hidden','true');const fill=document.createElement('div');let progress=leader?Math.max(0,Math.min(100,v/leader*100)):0;let hideTrack=false;if(period==='rp'&&window.DarakuRank){const engine=window.DarakuRank,current=engine.rankFor(v),next=engine.ranks.find(x=>x.minRP>v);progress=next?(v-current.minRP)/(next.minRP-current.minRP)*100:100;hideTrack=!next||hiddenFor(p)|| (r&&engine.rankFor(r.rp).tier>=7);}fill.style.width=progress+'%';track.append(fill);if(hideTrack)track.style.visibility='hidden';el.append(line,track);el.tabIndex=0;el.setAttribute("role","button");el.setAttribute("aria-label",p.p.name+"のプロフィール");el.onclick=()=>openProfile(p.id);el.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();openProfile(p.id);}};appendComment(ranking,p);ranking.append(el);}for(const p of people.filter(p=>value(p)===null)){const k=pastKey(p);row(ranking,p.p.name,historical()?(pastPending.has(k)?'取得中…':pastErrors.has(k)?'取得失敗（再同期してください）':pastCache.has(k)?'データなし':'未取得'):'未同期',[['プロフィール',()=>openProfile(p.id)]]);}for(const btn of document.querySelectorAll('#f-ranking [data-period]'))btn.setAttribute('aria-pressed',String(btn.dataset.period===period));for(const btn of document.querySelectorAll('[data-fview]'))btn.setAttribute('aria-pressed',String(btn.dataset.fview===view));if(people.length===1)row(ranking,'フレンドを追加しよう','申請タブからID検索できます');appendCommentComposer(ranking);rankingSignature=signature;}for(const btn of document.querySelectorAll('#f-ranking [data-period]'))btn.setAttribute('aria-pressed',String(btn.dataset.period===period));for(const btn of document.querySelectorAll('[data-fview]'))btn.setAttribute('aria-pressed',String(btn.dataset.fview===view));const live=lastActivity;if(visible&&view==='list'){list.replaceChildren();people.filter(p=>p.id!==uid).sort((a,b)=>Number(!!live(b))-Number(!!live(a))||a.p.name.localeCompare(b.p.name,'ja')).forEach(p=>row(list,p.p.name,`${live(p)||(p.p.public?'活動未同期':'活動状況非公開')} / ${value(p)===null?'未取得':displayValue(value(p))} / 最終同期 ${p.s?.updatedAt?.toDate().toLocaleString()||'なし'}`, [['プロフィール',()=>openProfile(p.id)],['解除',()=>{if(confirm('フレンドを解除しますか？'))return change(p.r,'removed');}]]));}if(visible&&view==='requests')req.replaceChildren();if(visible&&view==='news'){news.replaceChildren();for(const item of [...RELEASES].reverse())row(news,item.title,item.detail);}let count=0;for(const r of relations){if(r.state==='pending'){const incoming=r.receiver===uid;if(incoming)count++;if(visible&&view==='requests')row(req,r.label||other(r),incoming?'受信申請':'送信済み',incoming?[['承認',()=>change(r,'accepted')],['拒否',()=>change(r,'removed')]]:[['取り消し',()=>change(r,'removed')]]);}if(r.state==='accepted'&&r.sender===uid){const seen=r.seen===true;if(!seen)count++;if(visible&&view==='news')row(news,r.label||other(r),'フレンド申請が承認されました',seen?[]:[['既読',()=>change(r,'accepted',true)]]);}}$('friend-badge').textContent=count?`(${count})`:'';paintNoticeCount();if(newsVisible())void readNotices();if(document.querySelector(".friend-detail-dialog[open]"))renderProfile();}
async function change(r,state,seen=false){const u=uid;await runTransaction(db,async tx=>{const ref=D(R,r.id),snap=await tx.get(ref);if(!snap.exists()||snap.data().state!==r.state)throw Error('申請状態が変化しました');if(state==='accepted'&&r.state==='pending'&&relations.filter(x=>x.state==='accepted').length>=50)throw Error('上限50人です');tx.update(ref,{state,seen});});}
async function refresh(){if(!uid||busy||window.darakuDeleting||!navigator.onLine)return;busy=true;const e=epoch,u=uid;try{const p=await ensure();if(e!==epoch)return;profile=p;$('friend-id').textContent='フレンドID：'+p.friendId;if(! $('friend-profile-form').contains(document.activeElement)){$('friend-name').value=p.name;$('friend-public').checked=p.public;$('friend-sub-public').checked=p.subPublic!==false;$('friend-timeline-public').checked=p.timelinePublic!==false;directoryCheck.checked=p.directoryPublic!==false;}try{const seen=await get(NOTICE,u);if(e!==epoch)return;releaseSeen=Math.max(releaseSeen,seen?.lastRelease||0);noticeLoaded=true;cacheNotice(u);paintNoticeCount();}catch{}await publish();const q=await getDocs(query(collection(db,R),where('members','array-contains',u)));const rs=await Promise.all(q.docs.map(async x=>{const r={id:x.id,...x.data()};if(r.state==='removed')return r;const id=other(r);try{const z=await get(P,id);r.label=z?.name||id;r.loadedProfile=z;}catch{r.label=id;}return r;}));const ps=await Promise.all([{id:u},...rs.filter(r=>r.state==='accepted').map(r=>({id:other(r),r}))].map(async x=>({...x,p:x.id===u?p:(x.r.loadedProfile??await get(P,x.id)),s:await get(S,x.id),a:await get(A,x.id).catch(()=>null)})));if(e!==epoch)return;relationsReady=true;relations=rs;people=ps.filter(x=>x.p);if(p.directoryPublic!==false)void publishDirectory(u,people,rs).catch(err=>msg('一覧同期：'+err.message));void loadComments();if(profileDialog.open){if(!canDetail('timelinePublic')){graphCache.delete('daraku');timelineDetail=null;timelineRequest++;detailDaraku=null;darakuRequest++;}if(!canDetail('subPublic')){detailSubResult=null;detailSubRequest++;}}const allowed=new Set(people.map(p=>p.id));for(const cache of [pastCache,pastFetched,pastErrors,pastPending])for(const k of cache.keys())if(!allowed.has(JSON.parse(k)[0]))cache.delete(k);render();loadPast();msg('最終更新 '+new Date().toLocaleTimeString());}catch(e){msg('フレンド同期：'+e.message);}finally{busy=false;}}
$('friend-profile-form').onsubmit=async e=>{
  e.preventDefault();
  const form=e.currentTarget,button=form.querySelector('button[type="submit"]'),status=$('friend-profile-result'),summary=$('friend-profile-saved');
  if(button.disabled)return;
  summary.textContent='';status.textContent='';
  if(!uid||!profile||window.darakuDeleting||!navigator.onLine){status.textContent='オンラインでログインしてください';return;}
  const name=$('friend-name').value.trim(),pub=$('friend-public').checked,subPublic=$('friend-sub-public').checked,timelinePublic=$('friend-timeline-public').checked,directoryPublic=directoryCheck.checked;
  if(!name){status.textContent='表示名を入力してください';return;}
  const u=uid,p=profile,currentEpoch=epoch;
  button.disabled=true;button.textContent='保存中…';
  try{
    await runTransaction(db,async tx=>{tx.update(D(P,u),{name,public:pub,subPublic,timelinePublic,directoryPublic});tx.update(D(I,p.friendId),{name});});
    if(uid!==u||epoch!==currentEpoch)return;
    profile={...p,name,public:pub,subPublic,timelinePublic,directoryPublic};
    summary.textContent='保存しました';
    form.closest('details').open=false;
    void refresh();
  }catch(err){status.textContent='保存できませんでした：'+err.message;}
  finally{button.disabled=false;button.textContent='プロフィールを保存';}
};
$('friend-search').onsubmit=e=>{e.preventDefault();act(async()=>{const root=$('friend-found');root.replaceChildren();const id=$('friend-query').value.trim().toUpperCase(),p=await get(I,id);if(!p||p.uid===uid){row(root,'対象なし','IDを確認してください');return;}row(root,p.name,id,[['申請する',async()=>{const u=uid;if(relations.filter(x=>x.state==='accepted').length>=50)throw Error('上限50人です');await runTransaction(db,async tx=>{const ref=D(R,key(u,p.uid)),s=await tx.get(ref);if(s.exists()&&s.data().state!=='removed')throw Error('申請済みまたはフレンドです');tx.set(ref,{sender:u,receiver:p.uid,members:[u,p.uid].sort(),state:'pending',seen:false});});root.replaceChildren();}]]);});};
for(const b of document.querySelectorAll('[data-fview]'))b.onclick=()=>{view=b.dataset.fview;for(const v of ['ranking','list','requests','news'])$('f-'+v).hidden=v!==view;render();refresh();};for(const b of document.querySelectorAll('#f-ranking [data-period]'))b.onclick=()=>{period=b.dataset.period;selectedDate=bounds(period,dateKey(new Date()))[0];render();loadPast();};document.querySelector('[data-page=friends]').addEventListener('click',()=>{queueMicrotask(()=>{render();loadPast();});refresh();});onAuthStateChanged(auth,u=>{epoch++;totalCache.clear();directoryCache.clear();directoryOpen=null;directoryOwner=null;directoryPublished="";muted=new Set();commentCache.clear();commentDraft="";commentEditing=false;relationsReady=false;releaseSeen=0;noticeLoaded=false;clearGraph();resetDetailSub();if(profileDialog.open)profileDialog.close();rankingSignature=null;for(const id of ['friend-ranking','friend-list','friend-requests','friend-news'])$(id).replaceChildren();pastFetched.clear();pastCache.clear();pastPending.clear();pastErrors.clear();selectedDate=dateKey(new Date());historyOwner=null;historyKnown=new Map();subOwner=null;subKnown=new Map();timelineOwner=null;timelineKnown=new Map();uid=u?.uid||null;showComments=true;try{showComments=localStorage.getItem('daraku.showComments:'+uid)!=='false';}catch{}paintCommentToggle();seenRequests=new Set();if(uid){releaseSeen=cachedNotice(uid);try{seenRequests=new Set(JSON.parse(localStorage.getItem('daraku.requestsSeen.v1:'+uid)||'[]'));}catch{}}profile=null;relations=[];people=[];render();$('friend-id').textContent='ログインしてください';$('friend-name').value='';$('friend-found').replaceChildren();if(uid){void migrateOwnTotal(uid).catch(()=>{});refresh();}});setInterval(refresh,300000);window.addEventListener('online',refresh);

// Read-only profile presentation; no additional cloud reads or writes.
const profileDialog=document.createElement('dialog');profileDialog.className='friend-detail-dialog';profileDialog.setAttribute('aria-label','フレンドプロフィール');document.body.append(profileDialog);
let detailId=null,detailPeriod='today',detailDate=dateKey(new Date());
let detailCategory=null, detailSubResult=null, detailSubRequest=0;
function canDetail(field){return detailId===uid||people.find(x=>x.id===detailId)?.p?.[field]===true;}
function resetDetailSub(){detailCategory=null;detailSubResult=null;detailSubRequest++;timelineDetail=null;timelineRequest++;detailDaraku=null;darakuRequest++;}

let timelineDetail=null,timelineRequest=0;
let detailDaraku=null,darakuRequest=0;
async function loadDetailDaraku(){
  if(!profileDialog.open||detailPeriod==='timeline'||!canDetail('timelinePublic'))return;
  if(detailDaraku?.pending||detailDaraku?.fetched&&Date.now()-detailDaraku.fetched<PAST_TTL)return;
  const request=++darakuRequest,e=epoch,id=detailId,[first,end]=bounds(detailPeriod,detailDate);
  detailDaraku={...detailDaraku,pending:true};
  try{
    const snap=await getDocsFromServer(query(collection(db,TIMELINE_HISTORY,id,'days'),where(documentId(),'>=',first),where(documentId(),'<',end)));
    if(request!==darakuRequest||e!==epoch||!profileDialog.open)return;
    let ms=0;for(const d of snap.docs){let cursor=0;for(const v of (d.data().segments||[]).filter(v=>v.id==='堕落'&&Number.isFinite(v.start)&&Number.isFinite(v.end)).sort((a,b)=>a.start-b.start)){const start=Math.max(cursor,0,v.start),end=Math.min(86400000,v.end);if(end>start){ms+=end-start;cursor=end;}}}
    detailDaraku={ms,days:snap.size,fetched:Date.now()};
  }catch(err){if(request!==darakuRequest||e!==epoch||!profileDialog.open)return;detailDaraku={message:'取得失敗',fetched:Date.now()};}
  renderProfile();
}
function appendDetailDaraku(c,denom){
  const line=node('div','friend-detail-line'),label=node('span','','堕落');label.style.color='#b84444';
  const r=detailDaraku,valid=canDetail('timelinePublic')&&r&&r.days>0;
  line.append(label,node('span','',valid?duration(r.ms):!canDetail('timelinePublic')?'非公開・未設定':r?.message||(r?.fetched?'未同期':'取得中…')));
  const track=node('div','friend-detail-track'),fill=node('div');fill.style.background='#b84444';fill.style.width=(valid&&denom>0?Math.min(100,100*r.ms/denom):0)+'%';track.append(fill);c.append(line,track);
  if(valid)c.append(node('small','friend-detail-muted','堕落：行動履歴取得済み '+r.days+'日分'));
}
async function loadDetailTimeline(){
  if(!profileDialog.open||detailPeriod!=='timeline')return;
  const id=detailId,day=detailDate,e=epoch,u=uid;
  if(!canDetail('timelinePublic')){timelineDetail={message:'行動履歴は非公開または未設定です。'};renderProfile();return;}
  if(timelineDetail?.pending||timelineDetail?.fetched&&Date.now()-timelineDetail.fetched<PAST_TTL)return;
  const request=++timelineRequest;timelineDetail={...timelineDetail,pending:true};
  try{const snap=await getDocFromServer(doc(db,TIMELINE_HISTORY,id,'days',day));
    if(request!==timelineRequest||e!==epoch||uid!==u||!profileDialog.open||detailPeriod!=='timeline'||detailDate!==day||detailId!==id)return;
    timelineDetail=snap.exists()?{data:snap.data(),fetched:Date.now()}:{message:'行動履歴が未同期です。',fetched:Date.now()};
  }catch(err){if(request!==timelineRequest||e!==epoch||uid!==u||!profileDialog.open)return;timelineDetail={message:'取得できませんでした。通信状態を確認してください。',fetched:Date.now()};}
  renderProfile();
}
function timelineRows(segments,cap){
  const rows=[];let cursor=0;
  const gap=(start,end,name)=>{if(end>start)rows.push({start,end,name,color:'#475569'});};
  const colors={'堕落':'#b84444','勉強':'#60a5fa','筋トレ':'#4ade80','仕事':'#c084fc'};
  for(const v of [...segments].filter(v=>v&&Number.isFinite(v.start)&&Number.isFinite(v.end)).sort((a,b)=>a.start-b.start||a.end-b.end)){
    const start=Math.max(cursor,0,v.start),end=Math.min(cap,v.end);if(end<=start)continue;
    gap(cursor,start,'記録なし');rows.push({start,end,name:String(v.name||v.id||'活動')+(v.subName?'（'+v.subName+'）':''),color:colors[v.id]||'#94a3b8'});cursor=end;
  }
  gap(cursor,cap,'記録なし');gap(cap,86400000,'未経過');return rows;
}
function appendDetailTimeline(body,p){
  const c=node('div','friend-detail-card');c.append(node('strong','','一日のタイムスケジュール'));body.append(c);
  if(!canDetail('timelinePublic')){c.append(node('small','friend-detail-muted','行動履歴は非公開または未設定です。'));return;}const result=timelineDetail;if(!result?.data){c.append(node('small','friend-detail-muted',result?.message||'取得中…'));return;}
  const data=result.data,now=new Date(),today=dateKey(now),cap=detailDate===today?Math.min(86400000,Math.max(0,Date.now()- +new Date(today+'T00:00:00'))):86400000;
  const synced=detailDate===today?Math.min(cap,Math.max(0,(data.updatedAt?.toMillis()||0)- +new Date(today+'T00:00:00'))):cap;
  const rows=timelineRows(Array.isArray(data.segments)?data.segments:[],synced);
  if(synced<cap){rows.pop();rows.push({start:synced,end:cap,name:'未同期',color:'#64748b'});if(cap<86400000)rows.push({start:cap,end:86400000,name:'未経過',color:'#475569'});}
  const clock=ms=>{const m=Math.floor(ms/60000);return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');};
  const track=node('div','friend-timeline-track');for(const r of rows){const seg=node('div');seg.style.flexBasis=(r.end-r.start)/86400000*100+'%';seg.style.background=r.color;track.append(seg);}c.append(track);
  const axis=node('div','friend-timeline-axis');for(const h of ['0','6','12','18','24'])axis.append(node('span','',h));c.append(axis);const legend=node('div','friend-timeline-legend');for(const [name,color] of [['堕落','#b84444'],['勉強','#60a5fa'],['筋トレ','#4ade80'],['仕事','#c084fc'],['その他','#94a3b8'],['記録なし・未経過','#475569'],['未同期','#64748b']]){const item=node('span');const dot=node('i');dot.style.background=color;item.append(dot,document.createTextNode(name));legend.append(item);}c.append(legend);

  c.append(node('small','friend-detail-muted','行動履歴の最終同期：'+(data.updatedAt?.toDate().toLocaleString()||'不明')));
}

function aggregateSubitems(docs,category){
  const items=new Map();
  for(const d of docs)for(const g of d.categories||[]){
    if(category==='その他'?['勉強','筋トレ','仕事'].includes(g.id):g.id!==category)continue;
    for(const i of g.items||[]){if(!Number.isFinite(i.ms)||i.ms<0)continue;
      const k=JSON.stringify([g.id,i.id]);const old=items.get(k);
      items.set(k,{name:(category==='その他'?g.name+'：':'')+i.name,ms:(old?.ms||0)+i.ms});
    }
  }
  return [...items.values()].sort((a,b)=>b.ms-a.ms);
}
async function selectDetailCategory(name){
  detailCategory=name;detailSubResult=null;const request=++detailSubRequest,e=epoch,u=uid,id=detailId;
  renderProfile();
  if(!canDetail('subPublic')){detailSubResult={message:'小項目は非公開または未設定です。'};renderProfile();return;}
  const [first,end]=bounds(detailPeriod,detailDate);
  try{const snap=await getDocsFromServer(query(collection(db,SUB_HISTORY,id,'days'),where(documentId(),'>=',first),where(documentId(),'<',end)));
    if(request!==detailSubRequest||e!==epoch||uid!==u||!profileDialog.open)return;
    detailSubResult={items:aggregateSubitems(snap.docs.map(x=>x.data()),name),days:snap.size};
  }catch(err){if(request!==detailSubRequest||e!==epoch||uid!==u||!profileDialog.open)return;detailSubResult={message:'取得できませんでした。通信状態を確認してください。'};}
  renderProfile();
}
function appendDetailBreakdown(c,entries,total){
  const addBar=(root,name,ms,color,denom)=>{const line=node('div','friend-detail-line');const label=node('span','',name);label.style.color=color;line.append(label,node('span','',duration(ms)));const track=node('div','friend-detail-track'),fill=node('div');fill.style.background=color;fill.style.width=(denom?Math.min(100,ms/denom*100):0)+'%';track.append(fill);root.append(line,track);};
  if(!detailCategory){for(const [name,ms,color] of entries){const b=node('button','friend-detail-drill');b.type='button';b.setAttribute('aria-label',name+'の小項目を表示');addBar(b,name+' ›',ms,color,total);b.onclick=()=>selectDetailCategory(name);c.append(b);}return;}
  const back=node('button','friend-detail-drill-back','‹ 戻る');back.type='button';back.onclick=()=>{detailCategory=null;detailSubResult=null;detailSubRequest++;renderProfile();};c.append(back);
  if(!canDetail('subPublic')){c.append(node('small','friend-detail-muted','小項目は非公開または未設定です。'));return;}if(!detailSubResult){c.append(node('small','friend-detail-muted','取得中…'));return;}
  if(detailSubResult.message){c.append(node('small','friend-detail-muted',detailSubResult.message));return;}
  const items=detailSubResult.items, sum=items.reduce((n,i)=>n+i.ms,0),color=entries.find(x=>x[0]===detailCategory)?.[2]||'#94a3b8';
  items.forEach((i,j)=>{const shade='color-mix(in srgb, '+color+' '+(100-(j%5)*12)+'%, #1e293b)';addBar(c,i.name,i.ms,shade,sum);});
  if(!items.length)c.append(node('small','friend-detail-muted','小項目の記録なし'));
  c.append(node('small','friend-detail-muted','同期済み '+detailSubResult.days+'日分'));
}

function node(tag,cls,txt){const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n;}
let graphMode='productive',graphPeriod='day';
const graphCache=new Map(),graphPending=new Map();let graphGeneration=0;
function clearGraph(){graphGeneration++;graphCache.clear();graphPending.clear();}
async function loadGraph(p,mode){
 if(mode==='daraku'&&!canDetail('timelinePublic'))return;
 if(graphPending.has(mode))return;
 const generation=graphGeneration,e=epoch,id=p.id;graphPending.set(mode,generation);
 const valid=()=>generation===graphGeneration&&e===epoch&&detailId===id&&(mode!=='daraku'||canDetail('timelinePublic'));
 try{
 const snap=await getDocsFromServer(collection(db,mode==='daraku'?TIMELINE_HISTORY:HISTORY,id,'days'));
 if(!valid())return;
 const colors={'勉強':'#2563eb','筋トレ':'#15803d','仕事':'#7e22ce','その他':'#94a3b8'},names={},days=[];
 for(const doc of snap.docs){const d=doc.data(),totals=Object.create(null);if(!/^\d{4}-\d{2}-\d{2}$/.test(doc.id)||doc.id>dateKey(new Date()))continue;
 if(mode==='daraku'){let cursor=0,ms=0;for(const v of (d.segments||[]).filter(v=>v.id==='堕落'&&Number.isFinite(v.start)&&Number.isFinite(v.end)).sort((a,b)=>a.start-b.start)){const start=Math.max(cursor,0,v.start),end=Math.min(86400000,v.end);if(end>start){ms+=end-start;cursor=end;}}totals['堕落']=ms;}
 else {if(!Number.isFinite(d.total)||d.total<0||d.total>86400000)continue;let remaining=d.total;const parents=Array.isArray(d.parents)?d.parents:Object.entries(d.categories||{}).map(([id,ms])=>({id,ms}));for(const v of parents){if(typeof v.id!=='string'||v.id==='堕落'||!Number.isFinite(v.ms)||v.ms<=0)continue;const n=Math.min(remaining,v.ms);totals[v.id]=(totals[v.id]||0)+n;remaining-=n;if(typeof v.name==='string')names[v.id]=v.name;if(v.id==='筋トレ')colors[v.id]='#15803d';else if(/^#[0-9a-f]{6}$/i.test(v.color||''))colors[v.id]=v.color;}if(remaining)totals['その他']=(totals['その他']||0)+remaining;}
 days.push({key:doc.id,totals});}
 graphCache.set(mode,{id,at:Date.now(),days,colors,names});
 }catch(err){if(valid())graphCache.set(mode,{id,at:Date.now(),error:true});}
 finally{if(graphPending.get(mode)===generation)graphPending.delete(mode);if(valid()&&profileDialog.open)renderProfile();}
}
function appendProfileGraph(body,p){
 const api=window.DarakuActivityChart,c=node('div','friend-detail-card');c.append(node('strong','','活動グラフ'));const modes=node('div','friend-tabs'),tabs=node('div','friend-tabs');
 const btn=(parent,label,active,fn)=>{const b=node('button','',label);b.type='button';b.setAttribute('aria-pressed',String(active));b.onclick=fn;parent.append(b);};
 for(const [k,label] of [['productive','非堕落'],['daraku','堕落']])if(k==='productive'||canDetail('timelinePublic'))btn(modes,label,graphMode===k,()=>{graphMode=k;if(k==='daraku'&&graphPeriod==='best')graphPeriod='day';renderProfile();});
 if(!canDetail('timelinePublic'))graphMode='productive';
 for(const [k,label] of [['day','日別'],['week','週間'],['month','月間'],['best','最高']])if(k!=='best'||graphMode==='productive')btn(tabs,label,graphPeriod===k,()=>{graphPeriod=k;renderProfile();});
 c.append(modes,tabs);const root=node('div','');c.append(root);body.append(c);
 const mode=graphMode, today=dateKey(new Date()), entry=graphCache.get(mode);
 if(!entry||entry.id!==p.id||Date.now()-entry.at>300000){root.append(node('small','friend-detail-muted','取得中…'));loadGraph(p,mode);return;}
 if(entry.error){root.append(node('small','friend-detail-muted','取得失敗（再度プロフィールを開いてください）'));return;}
 const days=entry.days, colors=entry.colors,names=entry.names;
 const items=graphPeriod==='best'?api.best(days):api.aggregate(days,graphPeriod,mode);
 api.render(root,graphPeriod==='day'?api.dayWindow(items,today):items,{period:graphPeriod,mode,format:duration,colors,names,legend:true});
 c.append(node('small','friend-detail-muted','同期済み '+days.length+'日分・未同期期間は集計対象外'));

}
function openProfile(id){directoryOpen=null;directoryCache.delete(id);void loadDirectory(id);void loadSocialProfile(id);clearGraph();graphMode='productive';graphPeriod='day';resetDetailSub();detailId=id;detailPeriod='today';detailDate=dateKey(new Date());renderProfile();if(!profileDialog.open)profileDialog.showModal();loadPast();}
function renderProfile(){const p=people.find(x=>x.id===detailId);if(!p){if(profileDialog.open)profileDialog.close();return;}applyFrame(profileDialog,p);const scroll=profileDialog.querySelector('.friend-detail-body')?.scrollTop||0;profileDialog.replaceChildren();const head=node('div','friend-detail-head');const back=node('button','','‹ 戻る');back.type='button';back.onclick=()=>profileDialog.close();head.append(back,node('strong','','プロフィール'));profileDialog.append(head);const body=node('div','friend-detail-body');profileDialog.append(body);const hero=node('div','friend-detail-hero'),r=displayRank(p);if(r&&window.darakuRankEmblem){const badge=node('div','friend-detail-emblem');if(hiddenFor(p)){const canvas=document.createElement('canvas');canvas.width=540;canvas.height=490;canvas.className='hidden-rank-aura hidden-profile-aura';badge.append(canvas);window.darakuMountHiddenAura?.(canvas);}else{badge.innerHTML=window.darakuRankEmblem(r.rp);const scale=[1,1,1,1,1.15,1.30,1.75,1.95][window.DarakuRank.rankFor(r.rp).tier];const svg=badge.querySelector('svg');svg.style.width=`${125*scale}px`;svg.style.height=`${125*scale}px`;}hero.append(badge);}hero.append(node('h2','',p.p.name),node('strong','friend-detail-rank',hiddenFor(p)?'#・D・PTT':r?window.DarakuRank.rankFor(r.rp).label:'ランク未同期'),node('div','friend-detail-rp',r?r.rp.toLocaleString()+' RP':'—'));const live=lastActivity(p);const status=node('div',live?'friend-detail-live':'friend-detail-muted',live?'● '+live:p.p.public?'活動未同期':'活動状況非公開');if(live){status.style.color=activityColor(p);status.title='最後に同期した活動';}hero.append(status);if(r?.frozen&&p.s?.today===dateKey(new Date()))hero.append(node('small','friend-detail-muted','❄ 本日ランク凍結中'));appendSocialProfile(hero,p);body.append(hero);const peaks=node('div','friend-detail-grid');for(const [label,val,sub] of [['最高到達ランク',r?window.DarakuRank.rankFor(r.peak).label:'—',r?r.peak.toLocaleString()+' RP':''],['連続達成',r?'🔥 '+r.streak+'日':'—','ランク目標']]){const c=node('div','friend-detail-card');c.append(node('small','friend-detail-muted',label),node('strong','',val),node('small','friend-detail-muted',sub));peaks.append(c);}body.append(peaks);const goalCard=node('div','friend-detail-card friend-detail-goal');const goal=p.s?.goalMinutes;const goalValid=p.s?.today===dateKey(new Date())&&Number.isInteger(goal)&&goal>=0&&goal<=1440;goalCard.append(node('strong','','本日の個人目標'));if(goalValid){const actual=p.s.sums.today, target=goal*60000, achieved=actual>=target;const line=node('div','friend-detail-line');line.append(node('strong','friend-detail-total',duration(actual)+' / '+duration(target)),node('span',achieved?'friend-detail-live':'friend-detail-muted',achieved?'達成済み':'未達成'));const track=node('div','friend-detail-track'),fill=node('div');fill.style.background='#22c55e';fill.style.width=(target?Math.min(100,actual/target*100):100)+'%';track.append(fill);const detail=node('div','friend-detail-line');detail.append(node('span','friend-detail-muted',target?'達成率 '+Math.floor(actual/target*100)+'%':'目標0分'),node('span','',achieved?'超過 '+duration(actual-target):'残り '+duration(target-actual)));goalCard.append(line,track,detail);}else goalCard.append(node('span','friend-detail-muted','目標未同期'));body.append(goalCard);appendProfileGraph(body,p);body.append(node('h3','','非堕落活動'));const tabs=node('div','friend-tabs');for(const [k,label] of Object.entries({today:'日別',week:'週間',month:'月間',timeline:'一日の行動'})){const b=node('button','',label);b.type='button';b.setAttribute('aria-pressed',String(k===detailPeriod));b.onclick=()=>{resetDetailSub();detailPeriod=k;detailDate=bounds(k,dateKey(new Date()))[0];renderProfile();loadPast();};tabs.append(b);}body.append(tabs);const bar=node('div','friend-date-bar');const left=node('button','','‹'),right=node('button','','›'),input=node('input');left.type=right.type='button';left.setAttribute('aria-label','前の期間');right.setAttribute('aria-label','次の期間');input.type='date';input.max=dateKey(new Date());input.value=bounds(detailPeriod,detailDate)[0];input.setAttribute('aria-label','プロフィールの日付');const choose=v=>{if(v&&v<=dateKey(new Date())){resetDetailSub();detailDate=bounds(detailPeriod,v)[0];renderProfile();loadPast();}};const shift=n=>{const d=new Date(bounds(detailPeriod,detailDate)[0]+'T12:00:00');if(detailPeriod==='month')d.setMonth(d.getMonth()+n);else d.setDate(d.getDate()+n*(detailPeriod==='week'?7:1));choose(dateKey(d));};left.onclick=()=>shift(-1);right.onclick=()=>shift(1);right.disabled=detailPeriod==='timeline'?detailDate===dateKey(new Date()):!historical(detailPeriod,detailDate);input.onchange=()=>choose(input.value);const dateWrap=node('div');dateWrap.style.cssText='position:relative;display:flex;align-items:center;justify-content:center;min-width:0;min-height:44px;white-space:nowrap;font-size:14px';const dateText=input.value.replaceAll('-','/')+((detailPeriod==='today'||detailPeriod==='timeline')?'（'+'日月火水木金土'[new Date(input.value+'T12:00:00').getDay()]+'）':'');dateWrap.append(node('span','',dateText));input.style.cssText='position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;';dateWrap.append(input);dateWrap.onclick=()=>{try{input.showPicker?.();}catch{}};bar.style.gridTemplateColumns='36px minmax(0,190px) 36px';bar.append(left,dateWrap,right);body.append(bar);if(detailPeriod==='timeline'){appendDetailTimeline(body,p);body.scrollTop=scroll;return;}const c=node('div','friend-detail-card'),now=new Date(),today=dateKey(now);now.setDate(now.getDate()-(now.getDay()+6)%7);const expected={today,week:dateKey(now),month:today.slice(0,7)+'-01'};const past=historical(detailPeriod,detailDate),k=JSON.stringify([p.id,...bounds(detailPeriod,detailDate)]),record=pastCache.get(k);const valid=past?!!record:p.s?.[detailPeriod]===expected[detailPeriod];const total=valid?(past?record.total:p.s.sums?.[detailPeriod]||0):0;c.append(node('small','friend-detail-muted','合計非堕落時間'),node('strong','friend-detail-total',valid?duration(total):pastPending.has(k)?'取得中…':pastErrors.has(k)?'取得失敗':pastCache.has(k)?'データなし':'未取得'));if(valid){const cats=(past?record.categories:p.s.categories?.[detailPeriod])||{};const entries=[['勉強',cats['勉強']||0,'#60a5fa'],['筋トレ',cats['筋トレ']||0,'#4ade80'],['仕事',cats['仕事']||0,'#c084fc']];const rest=Math.max(0,total-entries.reduce((a,x)=>a+x[1],0));if(rest)entries.push(['その他',rest,'#94a3b8']);const barMax=Math.max(0,...entries.map(x=>x[1]),canDetail('timelinePublic')&&detailDaraku?.days>0?detailDaraku.ms:0);appendDetailBreakdown(c,entries,barMax);if(!detailCategory)appendDetailDaraku(c,barMax);}if(past&&record)c.append(node('small','friend-detail-muted','取得済み '+record.days+'日分'));if(past&&detailPeriod==='today'&&record&&Number.isInteger(record.goalMinutes))c.append(node('small','friend-detail-muted','当日の個人目標：'+duration(record.goalMinutes*60000)+' / 達成率 '+(record.goalMinutes?Math.floor(total/(record.goalMinutes*60000)*100)+'%':'—')));body.append(c,node('p','friend-detail-muted friend-detail-sync','最終同期：'+(p.s?.updatedAt?.toDate().toLocaleString()||'未取得')));body.scrollTop=scroll;}
profileDialog.addEventListener('click',e=>{if(e.target===profileDialog){const r=profileDialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)profileDialog.close();}});

document.addEventListener('visibilitychange',()=>{if(newsVisible())void readNotices();});

window.addEventListener("daraku-rank-preview",()=>{rankingSignature=null;render();if(profileDialog.open)renderProfile();});


