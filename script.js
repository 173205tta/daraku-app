"use strict";

// 初期設定：起床7時・非堕落目標10時間。
const DEFAULT_WAKE_MINUTES = 9 * 60;
const DEFAULT_GOAL_MINUTES = 8 * 60;
const KEY = "daraku_app_bank_v1";
const OLD_KEY = "daraku_timer_v3";
const DEFAULT_ACTIVITIES = [
  {id:"堕落",name:"堕落",icon:"☕",color:"#9f3030",archived:false},
  {id:"勉強",name:"勉強",icon:"📖",color:"#2563eb",archived:false},
  {id:"筋トレ",name:"筋トレ",icon:"🏋️",color:"#15803d",archived:false},
  {id:"仕事",name:"仕事",icon:"💼",color:"#7e22ce",archived:false}
];
const activityIds=()=>data.activities.map(a=>a.id);
const activityById=id=>data.activities.find(a=>a.id===id);
const subItems=id=>activityById(id)?.subItems||[];
const subName=(id,sub)=>subItems(id).find(x=>x.id===sub)?.name||"";
const activityLabel=(id,sub)=>{const name=activityById(id)?.name||id||"記録なし", n=subName(id,sub);return n?`${name}（${n}）`:name;};
const visibleActivities=()=>data.activities.filter(a=>!a.archived);
const customActivities=()=>data.activities.filter(a=>a.id.startsWith("custom_")&&!a.archived);
const safeColor=value=>/^#[0-9a-fA-F]{6}$/.test(value)?value:"#0f766e";
const HOUR = 3600000;
const BANK_MIN = -10 * HOUR;
const $ = id => document.getElementById(id);

function dayKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}-${String(date.getDate()).padStart(2,"0")}`;
}
function dateFromKey(key) { const [y,m,d] = key.split("-").map(Number); return new Date(y,m-1,d); }
function nextDay(key) { const d=dateFromKey(key); d.setDate(d.getDate()+1); return dayKey(d); }
function wakeMs(key) { const d=dateFromKey(key); const day=data?.days?.find(x=>x.key===key); const minutes=day?.wakeMinutes ?? data?.settings?.wakeMinutes ?? DEFAULT_WAKE_MINUTES; d.setHours(0,minutes,0,0); return d.getTime(); }
function midnightMs(key) { return dateFromKey(nextDay(key)).getTime(); }
function basicBudget(key) { const first=data?.days?.find(x=>x.key===key)?.firstBudgetMinutes; if(Number.isInteger(first))return first*60000; return Math.max(0, midnightMs(key)-wakeMs(key)-(data?.days?.find(x=>x.key===key)?.goalMinutes ?? data?.settings?.goalMinutes ?? DEFAULT_GOAL_MINUTES)*60000); }
function emptyTotals() { return Object.fromEntries(DEFAULT_ACTIVITIES.map(a=>[a.id,0])); }
function newDay(key,openingBank) {
  return {key,openingBank,activity:"堕落",activityStart:dateFromKey(key).getTime() + (data?.settings?.wakeMinutes ?? DEFAULT_WAKE_MINUTES)*60000,wakeMinutes:data?.settings?.wakeMinutes ?? DEFAULT_WAKE_MINUTES,goalMinutes:data?.settings?.goalMinutes ?? DEFAULT_GOAL_MINUTES,totals:Object.fromEntries((data?.activities??DEFAULT_ACTIVITIES).map(a=>[a.id,0])),manualWithdrawn:0,transactions:[],closed:false,segments:[],sleepSegments:[],sleepActive:null};
}
function format(ms) {
  const sign=ms<0?"−":""; const s=Math.floor(Math.abs(ms)/1000);
  return sign+[Math.floor(s/3600),Math.floor(s%3600/60),s%60].map(n=>String(n).padStart(2,"0")).join(":");
}
function readSaved() {
  try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; }
}
function validDay(d) {
  return d && /^\d{4}-\d{2}-\d{2}$/.test(d.key) && typeof d.activity==="string" && Number.isFinite(d.activityStart) && Number.isFinite(d.openingBank) && Number.isFinite(d.manualWithdrawn) && d.totals && Object.values(d.totals).every(v=>Number.isFinite(v)) && Array.isArray(d.transactions);
}
function initialData() {
  const key=dayKey(new Date()); const today={key,openingBank:0,activity:"堕落",activityStart:dateFromKey(key).getTime()+DEFAULT_WAKE_MINUTES*60000,wakeMinutes:DEFAULT_WAKE_MINUTES,goalMinutes:DEFAULT_GOAL_MINUTES,totals:emptyTotals(),manualWithdrawn:0,transactions:[],closed:false,segments:[],sleepSegments:[],sleepActive:null};
  // 既存v3の「今日の活動タイマー」だけ引き継ぐ。銀行残高は新規0から。
  try {
    const old=JSON.parse(localStorage.getItem(OLD_KEY));
    if(old && old.day===key && DEFAULT_ACTIVITIES.some(a=>a.id===old.activity) && Number.isFinite(old.activityStart) && old.totals && DEFAULT_ACTIVITIES.every(a=>Number.isFinite(old.totals[a.id]))) {
      today.activity=old.activity;
      today.activityStart=Math.max(today.activityStart,old.activityStart);
      today.totals={...old.totals};
    }
  } catch { /* no previous data */ }
  return {settings:{wakeMinutes:DEFAULT_WAKE_MINUTES,goalMinutes:DEFAULT_GOAL_MINUTES},activities:structuredClone(DEFAULT_ACTIVITIES),days:[today]};
}
let data=readSaved();
if(!data || !Array.isArray(data.days) || !data.days.length || !data.days.every(validDay)) data=initialData();
// 既存データを壊さず、カスタム活動の設定を追加する。
if (!Array.isArray(data.activities)) data.activities=structuredClone(DEFAULT_ACTIVITIES);
for (const d of data.days) {
  for (const a of data.activities) if (!Number.isFinite(d.totals[a.id])) d.totals[a.id]=0;
}
// 旧データから設定値を補完する。過去の精算値は変更しない。
if (!data.settings) data.settings={wakeMinutes:DEFAULT_WAKE_MINUTES,goalMinutes:DEFAULT_GOAL_MINUTES};
for (const d of data.days) {
  if (!Number.isInteger(d.wakeMinutes)) d.wakeMinutes=DEFAULT_WAKE_MINUTES;
  if (!Number.isInteger(d.goalMinutes)) d.goalMinutes=DEFAULT_GOAL_MINUTES;
  if (!Array.isArray(d.segments)) d.segments=[];
  if (!Array.isArray(d.sleepSegments)) d.sleepSegments=[];
  if (!d.sleepActive || typeof d.sleepActive!=="object") d.sleepActive=null;
}
function save(){ localStorage.setItem(KEY,JSON.stringify(data)); window.dispatchEvent(new Event("daraku-local-save")); }
window.darakuCanEdit = false;
function canEdit(){return window.darakuCanEdit === true;}
document.addEventListener("click",e=>{if(!canEdit() && e.target.closest("#activities-list button, [data-minutes], #activity-editor button, #restore-backup")){e.preventDefault();e.stopImmediatePropagation();alert("設定からこの端末を操作端末にしてください。");}},true);
document.addEventListener("submit",e=>{if(!canEdit() && e.target.closest("#settings-form, #withdraw-form, #history-list, #activity-editor, #add-activity-form")){e.preventDefault();e.stopImmediatePropagation();alert("操作端末でのみ変更できます。");}},true);
function activeDay(){ return data.days[data.days.length-1]; }
// 旧版の累積記録は保持し、今回以降の活動は時刻付き区間として記録する。
function sleepBonus(day,atMs=Infinity) {
  const wake=wakeMs(day.key);
  const finished=(day.sleepSegments||[]).reduce((sum,x)=>sum+Math.max(0,Math.min(x.end,wake,atMs)-Math.max(x.start,dateFromKey(day.key).getTime())),0);
  const live=day.sleepActive?Math.max(0,Math.min(atMs,wake)-Math.max(day.sleepActive.start,dateFromKey(day.key).getTime())):0;
  return finished+live;
}
function totalsAt(day,atMs){
  const t={...day.totals};
  for(const seg of day.segments||[]) t[seg.id]=(t[seg.id]||0)+Math.max(0,Math.min(seg.end,atMs)-seg.start);
  if(!day.closed && atMs>=wakeMs(day.key)) {
    const from=Math.max(day.activityStart,wakeMs(day.key));
    const until=Math.min(atMs,midnightMs(day.key));
    t[day.activity]=(t[day.activity]||0)+Math.max(0,until-from);
  }
  return t;
}
function closeRegular(day,atMs){
  const start=Math.max(day.activityStart,wakeMs(day.key));
  const end=Math.min(atMs,midnightMs(day.key));
  if(end>start)day.segments.push({id:day.activity,sub:day.activitySub||null,start,end});
  day.activityStart=atMs;
}
// 誤タップ対策：通常の手動切替で終了した短い区間だけを直前へ吸収する。
function closeRegularSwitch(day,now,next,sub=null){
  const start=Math.max(day.activityStart,wakeMs(day.key));
  const previous=day.segments.at(-1);
  if(now>=start && now-start<60000 && previous && previous.end===start){
    previous.end=now;
    day.activityStart=now;
  }else{
    closeRegular(day,now);
  }
  // 同じ活動へ戻った場合は連続区間として再開する。
  const last=day.segments.at(-1);
  if(last && last.id===next && (last.sub||null)===sub && last.end===now && !last.generated){
    day.activityStart=last.start;
    day.segments.pop();
  }
  day.activity=next;day.activitySub=sub;
  day.timerSessionStart=now;
}
function closeSleep(day,atMs){
  if(!day.sleepActive)return;
  const end=Math.min(atMs,wakeMs(day.key));
  if(end>day.sleepActive.start)day.sleepSegments.push({id:day.sleepActive.id,sub:day.sleepActive.sub||null,start:day.sleepActive.start,end});
  day.sleepActive=null;
}
function settlementAmounts(day){
  const daraku=totalsAt(day,midnightMs(day.key))["堕落"]||0;
  const basic=basicBudget(day.key)+sleepBonus(day,midnightMs(day.key));
  const unusedBasic=Math.max(0,basic-daraku);
  const manualUsed=Math.min(day.manualWithdrawn,Math.max(0,daraku-basic));
  return {basic,daraku,unusedBasic,refund:day.manualWithdrawn-manualUsed,overrun:Math.max(0,daraku-basic-day.manualWithdrawn),finalBalance:Math.max(BANK_MIN,day.openingBank+basic-daraku-freezeSpent(day)), floorCredit:Math.max(0,BANK_MIN-(day.openingBank+basic-daraku-freezeSpent(day)))};
}
function settle(day) {
  if(day.closed)return;
  closeSleep(day,midnightMs(day.key));
  closeRegular(day,midnightMs(day.key));
  const {unusedBasic,refund,overrun,finalBalance,floorCredit}=settlementAmounts(day);
  if(unusedBasic>0)day.transactions.push({label:"基本予算の貯蓄",amount:unusedBasic,at:midnightMs(day.key)});
  if(refund>0)day.transactions.push({label:"未使用引き出し分の返金",amount:refund,at:midnightMs(day.key)});
  if(overrun>0)day.transactions.push({label:"0:00精算・予算超過",amount:-overrun,at:midnightMs(day.key)});
  if(floorCredit>0)day.transactions.push({label:"銀行下限調整",amount:floorCredit,at:midnightMs(day.key)});
  day.closingBank=finalBalance;
  day.closed=true;
}
function recalculateFrom(index){
  const settlementLabels=new Set(["基本予算の貯蓄","未使用引き出し分の返金","0:00精算・予算超過","自動補填・予算超過","銀行下限調整"]);
  for(let i=index;i<data.days.length;i++){
    const day=data.days[i];
    if(i>0)day.openingBank=data.days[i-1].closingBank+day.transactions.filter(t=>t.label==="銀行下限移行").reduce((sum,t)=>sum+t.amount,0);
    if(!day.closed)day.openingBank=Math.max(day.openingBank,BANK_MIN+day.manualWithdrawn+freezeSpent(day));
    if(!day.closed)break;
    day.transactions=day.transactions.filter(t=>!settlementLabels.has(t.label));
    const {unusedBasic,refund,overrun,finalBalance,floorCredit}=settlementAmounts(day);
    if(unusedBasic>0)day.transactions.push({label:"基本予算の貯蓄",amount:unusedBasic,at:midnightMs(day.key)});
    if(refund>0)day.transactions.push({label:"未使用引き出し分の返金",amount:refund,at:midnightMs(day.key)});
    if(overrun>0)day.transactions.push({label:"0:00精算・予算超過",amount:-overrun,at:midnightMs(day.key)});
    if(floorCredit>0)day.transactions.push({label:"銀行下限調整",amount:floorCredit,at:midnightMs(day.key)});
  day.closingBank=finalBalance;
  }
}
function initialRankState(key){return {rp:0,streak:0,peak:0,startDate:key,lastDate:null,firstDayIncluded:true};}
function rankState(){return data.rankState||initialRankState(dayKey(new Date()));}
// 旧仕様で未精算の導入初日だけを復元する。確定済みRPは変更しない。
function migrateRankFirstDay(){
 const r=data.rankState;
 if(!r||r.firstDayIncluded===true)return false;
 if(r.lastDate===null&&r.rp===0&&r.peak===0&&r.streak===0){
   const prev=dateFromKey(r.startDate);prev.setDate(prev.getDate()-1);
   const key=dayKey(prev),day=data.days.find(d=>d.key===key);
   if(day){r.startDate=key;if(day.closed)settleRank(day);}
 }
 data.rankState.firstDayIncluded=true;
 return true;
}
window.darakuRankState=()=>({...rankState()});
window.darakuHiddenRankActive=()=>DarakuRank.hiddenActive(rankState(),dayKey(new Date()));
function settleRank(day){
 const end=midnightMs(day.key);
 const ms=Math.max(0,Math.floor(metrics(day,end).productive+sleepBonus(day,end)));
 const frozen=data.days.some(d=>d.transactions.some(t=>t.label==="ランク凍結購入"&&t.freezeDate===day.key));
 data.rankState=DarakuRank.settleRecord(rankState(),day.key,ms,frozen);
 // Settlement may revoke eligibility; past days cannot grant it.
 data.rankState=DarakuRank.updateHidden(data.rankState,nextDay(day.key),0,false);
}
function synchronize(now=new Date()) {
  if(!canEdit())return;
  const key=dayKey(now);
  let day=activeDay();
  if(key<day.key) return; // 端末の日付を過去へ変更した場合はデータを壊さない
  let changed=false;
  if(day.openingBank-day.manualWithdrawn-freezeSpent(day)<BANK_MIN){
    const credit=BANK_MIN-(day.openingBank-day.manualWithdrawn-freezeSpent(day));
    day.openingBank+=credit;
    day.transactions.push({label:"銀行下限移行",amount:credit,at:+now});
    changed=true;
  }
  if(!data.rankState){data.rankState=initialRankState(key);changed=true;}
  if(migrateRankFirstDay())changed=true;
  while(day.key<key) {
    settle(day);
    settleRank(day);
    const following=newDay(nextDay(day.key),day.closingBank);
    data.days.push(following);
    day=following;
    changed=true;
  }
  // 起床前に開始した非堕落活動は、起床時刻で記録だけ分割し、計測は継続する。
  // 起床前の区間はボーナス、起床後の区間は通常の活動時間になる。
  const wake=wakeMs(day.key);
  if(!day.closed && now.getTime()>=wake && day.sleepActive){
    const continuingId=day.sleepActive.id, continuingSub=day.sleepActive.sub||null;
    day.timerSessionStart=day.sleepActive.start;
    closeSleep(day,wake);
    day.activity=continuingId;day.activitySub=continuingSub;
    day.activityStart=wake;
    changed=true;
  }
  const previousRank=rankState();
  const updatedRank=DarakuRank.updateHidden(previousRank,key,Math.max(0,Math.floor(metrics(day,+now).productive+sleepBonus(day,+now))));
  if(updatedRank!==previousRank){data.rankState=updatedRank;changed=true;}
  if(changed) save();
}
// Stage 3: purchase ledger, separate from ordinary withdrawals.
function freezeSpent(day){return day.transactions.filter(t=>t.label==="ランク凍結購入").reduce((sum,t)=>sum-t.amount,0);}
function freezeStatus(now=new Date()){
  const today=dayKey(now), tomorrow=nextDay(today), reserved=new Set(data.days.flatMap(d=>d.transactions.filter(t=>t.label==="ランク凍結購入").map(t=>t.freezeDate)));
  let cursor=tomorrow, run=0, gap=0;
  const prev=k=>{const d=dateFromKey(k);d.setDate(d.getDate()-1);return dayKey(d);};
  cursor=prev(cursor);
  while(!reserved.has(cursor)&&gap<3){gap++;cursor=prev(cursor);}
  while(reserved.has(cursor)){run++;cursor=prev(cursor);}
  const cooldown=run>=5&&gap<3?3-gap:0;
  return {today,tomorrow,active:reserved.has(today),reserved:reserved.has(tomorrow),run:gap===0?run:0,cooldown,balance:metrics(activeDay(),+now).bankNow,editable:canEdit()&&activeDay().key===today};
}
window.darakuFreezeStatus=freezeStatus;
window.darakuBuyFreeze=function(){
  if(!canEdit())return;
  synchronize();const before=freezeStatus(),cost=DarakuRank.rankFor(rankState().rp).freezeMinutes*60000;
  if(!before.editable||before.reserved||before.cooldown||before.run>=5||before.balance<cost)return;
  if(!confirm(`${before.tomorrow} のランクを凍結しますか？\n銀行から ${format(cost)} を消費します。返金・取消はできません。`))return;
  synchronize();const after=freezeStatus();if(!after.editable||after.tomorrow!==before.tomorrow||after.reserved||after.cooldown||after.run>=5||after.balance<cost||DarakuRank.rankFor(rankState().rp).freezeMinutes*60000!==cost)return;
  const day=activeDay();day.transactions.push({label:"ランク凍結購入",amount:-cost,at:Date.now(),freezeDate:after.tomorrow});
  try{save();}catch(e){day.transactions.pop();alert("保存できませんでした。");return;}render();
};
function metrics(day,nowMs) {
  const totals=totalsAt(day,nowMs);
  const basic=basicBudget(day.key)+sleepBonus(day,nowMs);
  const daraku=totals["堕落"];
  const manual=day.manualWithdrawn;
  const bankNow=Math.max(BANK_MIN,day.openingBank-manual-freezeSpent(day));
  // ホーム画面は「今日の基本予算＋今日の手動引き出し－今日の堕落時間」。
  // 銀行の未引き出し残高は含めない。予算超過は0:00に精算する。
  const remaining=basic+manual-daraku;
  const productive=Object.entries(totals).filter(([a])=>a!=="堕落").reduce((sum,[,v])=>sum+v,0);
  return {totals,basic,daraku,productive,bankNow,remaining};
}
window.darakuRefreshRank=()=>{const day=activeDay(),now=Date.now();window.darakuRenderRank?.(metrics(day,now).productive+sleepBonus(day,now));};
function lifePreview(){
 const w=$("wake-time").value.split(":").map(Number),wake=w[0]*60+w[1],goal=Number($("goal-hours").value)*60+Number($("goal-minutes").value),total=1440-wake;
 const fmt=n=>`${Math.floor(n/60)}時間${n%60?`${n%60}分`:''}`;
 const valid=Number.isInteger(wake)&&wake>=0&&wake<1440&&Number.isInteger(goal)&&goal>=0&&goal<=total;
 $("life-total").textContent=Number.isFinite(total)?fmt(total):'—';$("life-goal").textContent=valid?fmt(goal):'—';$("life-free").textContent=valid?fmt(total-goal):'設定を確認';$("life-fill").style.width=valid?`${goal/total*100}%`:'0%';
 const d=activeDay(),started=Number.isInteger(d.firstBudgetMinutes)||Date.now()>=wakeMs(d.key)||Object.values(d.totals).some(v=>v>0)||d.manualWithdrawn>0;
 $("life-current").textContent=`今日の設定：起床 ${String(Math.floor(d.wakeMinutes/60)).padStart(2,'0')}:${String(d.wakeMinutes%60).padStart(2,'0')} ／ 目標 ${fmt(d.goalMinutes)}`;
 $("life-apply").textContent=started?'保存した変更は翌日から適用されます。':'保存した変更は今日から適用されます。';
}
function render() {
  synchronize();
  if($("settings-page").classList.contains("active"))lifePreview();
  const day=activeDay(),now=Date.now(),sleeping=now<wakeMs(day.key);
  const m=metrics(day,now);
  $("remaining").textContent=sleeping?"--:--:--":format(m.remaining);
  $("remaining").style.color=m.remaining<0?"#f87171":"#34d399";
  $("status").textContent=sleeping?(day.sleepActive?`${activityLabel(day.sleepActive.id,day.sleepActive.sub)}を計測中（睡眠モード）`:"睡眠モード・活動タイマー停止"):day.activity==="堕落"?"☕ 堕落中・カウントダウン中":`${activityLabel(day.activity)}中${subName(day.activity,day.activitySub)?`（${subName(day.activity,day.activitySub)}）`:""}・カウントダウン停止`;
  $("productive").textContent=format(sleeping?sleepBonus(day,now):m.productive+sleepBonus(day,now));
  $("bank").textContent=format(m.bankNow);
  $("bank-large").textContent=format(m.bankNow);
  $("bank").classList.toggle("negative",m.bankNow<0);
  $("bank-large").classList.toggle("negative",m.bankNow<0);
  $("bank-warning").textContent=m.bankNow<0?"未返済時間があります":"";
  $("saving-estimate").textContent=format(m.basic-m.daraku);
  $("saving-estimate").classList.toggle("negative",m.basic-m.daraku<0);
  $("withdrawn-today").textContent=format(day.manualWithdrawn);
  renderActivityButtons(m.totals,sleeping,day.activity,now);
  const canWithdraw=!sleeping && m.bankNow>0;
  document.querySelectorAll("[data-minutes]").forEach(b=>b.disabled=!canWithdraw);
  $("withdraw-form").querySelector("button").disabled=!canWithdraw;
  renderTransactions();
  window.darakuRenderRank?.(m.productive+sleepBonus(day,now));
  if ($("graphs-page").classList.contains("active")) renderGraphs();
}
function switchActivity(next,sub=null) {
  if(!canEdit())return;
  synchronize();
  const day=activeDay(),now=Date.now();
  if(!visibleActivities().some(a=>a.id===next))return;
  if(now<wakeMs(day.key)){
    if(next==="堕落"){alert("睡眠モード中は堕落タイマーを開始できません");return;}
    if(day.sleepActive){
      if(day.sleepActive.id===next && (day.sleepActive.sub||null)===sub){if(now-day.sleepActive.start<60000)day.sleepActive=null;else closeSleep(day,now);save();render();return;}
      alert("先に計測中の活動をもう一度押して停止してください");return;
    }
    if(!confirm(`${activityLabel(next,sub)}タイマーを進めますか？`))return;
    day.sleepActive={id:next,sub,start:now};save();render();return;
  }
  if(day.activity===next&&(day.activitySub||null)===sub)return;
  closeRegularSwitch(day,now,next,sub);
  save();render();
}
function withdraw(minutes) {
  synchronize();
  const day=activeDay(),now=Date.now();
  if(now<wakeMs(day.key)){alert("起床予定時刻前は引き出せません");return;}
  const amount=minutes*60000;
  if(!Number.isSafeInteger(amount)||amount<=0){$("withdraw-message").textContent="正しい時間を入力してください";return;}
  const available=metrics(day,now).bankNow;
  if(available<=0){$("withdraw-message").textContent="銀行残高がないため引き出せません";return;}
  if(amount>available){$("withdraw-message").textContent="銀行残高が不足しています";return;}
  if(!confirm(`${format(amount)} を銀行から引き出しますか？\n当日中の取り消しはできません。`))return;
  day.manualWithdrawn+=amount;
  day.transactions.push({label:"手動引き出し",amount:-amount,at:now});
  save();$("withdraw-message").textContent=`${format(amount)} を引き出しました`;render();
}
function renderTransactions() {
  const entries=data.days.flatMap(d=>d.transactions.map(t=>({...t,key:d.key}))).sort((a,b)=>b.at-a.at).slice(0,12);
  const root=$("transactions");root.replaceChildren();
  if(!entries.length){root.textContent="取引はまだありません";return;}
  entries.forEach(t=>{
    const row=document.createElement("div");row.className="transaction";
    const left=document.createElement("div");left.textContent=t.label;
    const small=document.createElement("small");small.textContent=new Date(t.at).toLocaleString("ja-JP");left.appendChild(small);
    const right=document.createElement("b");right.className=t.amount>=0?"positive":"negative";right.textContent=(t.amount>=0?"+":"")+format(t.amount);
    row.append(left,right);root.appendChild(row);
  });
}
function localDateTime(ms){
  const d=new Date(ms),pad=n=>String(n).padStart(2,"0");
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
// 現在計測中の区間も、確定済み履歴と同様に編集対象にする。
function historyLiveSegment(day,sleep,now){
  if(day.closed || day!==activeDay() || day.key!==dayKey(new Date(now)))return null;
  const wake=wakeMs(day.key);
  if(sleep){
    if(!day.sleepActive)return null;
    const start=day.sleepActive.start,end=Math.min(now,wake);
    return end>start?{id:day.sleepActive.id,sub:day.sleepActive.sub||null,start,end}:null;
  }
  const start=Math.max(day.activityStart,wake),end=Math.min(now,midnightMs(day.key));
  return end>start?{id:day.activity,sub:day.activitySub||null,start,end}:null;
}
function renderHistory(original=null){
  synchronize();
  const root=$("history-list");root.replaceChildren();root.hidden=false;
  const days=data.days.slice().reverse();
  const editable=days;
  const editor=document.createElement("form");editor.className="card compact-history-editor";
  editor.innerHTML=`<h3>✏️ 記録を修正</h3><label>日付<select id="edit-date" required></select></label><div class="compact-time-row"><label>開始時間<span class="compact-time-input"><input id="edit-start" type="text" inputmode="text" placeholder="HH:MM" maxlength="5" required></span></label><label>終了時間<span class="compact-time-input"><input id="edit-end" type="text" inputmode="text" placeholder="HH:MM" maxlength="5" required></span></label></div><label>変更後の項目<select id="edit-activity" required></select></label><label>小項目<select id="edit-sub"></select></label><button type="submit">この時間帯を修正</button><p id="edit-feedback" class="hint" role="status"></p>`;
  root.appendChild(editor);
  const dateSelect=editor.querySelector("#edit-date"),start=editor.querySelector("#edit-start"),end=editor.querySelector("#edit-end"),activity=editor.querySelector("#edit-activity"),feedback=editor.querySelector("#edit-feedback");
  const subSelect=editor.querySelector("#edit-sub");
  const updateSub=(selected=null)=>{subSelect.replaceChildren(new Option("指定なし",""));for(const x of subItems(activity.value))if(!x.archived||x.id===selected)subSelect.add(new Option(x.name+(x.archived?"（削除済み）":""),x.id));subSelect.value=selected||"";};
  activity.addEventListener("change",()=>updateSub());
  const timeString=ms=>{const d=new Date(ms);return [d.getHours(),d.getMinutes()].map(x=>String(x).padStart(2,"0")).join(":");};
  for(const day of editable){const o=document.createElement("option");o.value=day.key;o.textContent=day.key;dateSelect.appendChild(o);}
  function updateEditor(){
    const day=data.days.find(d=>d.key===dateSelect.value);if(!day)return;
    const now=Date.now();
    const sessions=[...(day.segments||[]),...(day.sleepSegments||[]),historyLiveSegment(day,false,now),historyLiveSegment(day,true,now)].filter(Boolean).sort((x,y)=>x.start-y.start);
    start.value="00:00";
    end.value=timeString(Math.min(now,midnightMs(day.key)-1));
    if(sessions.length){
      start.value=timeString(sessions[0].start);
      end.value=timeString(day.key===dayKey(new Date(now))?now:Math.min(midnightMs(day.key)-1,Math.max(...sessions.map(s=>s.end))));
    }
    activity.replaceChildren();
    data.activities.forEach(a=>{const o=document.createElement("option");o.value=a.id;o.textContent=`${a.icon} ${a.name}`;activity.appendChild(o);});
    activity.value=sessions[0]?.id||"堕落";updateSub(sessions[0]?.sub);
    feedback.textContent="変更する時間帯を選んでください。記録の一部だけでも変更できます。";
  }
  dateSelect.value=$("timeline-date").value;
  dateSelect.addEventListener("change",()=>{original=null;updateEditor();});
  if(editable.length)updateEditor();else{editor.querySelector("button").disabled=true;feedback.textContent="編集できる時刻付き記録がまだありません。";}
  if(original){dateSelect.disabled=true;start.value=timeString(original.start);end.value=original.end===midnightMs(dateSelect.value)?"24:00":timeString(original.end);activity.value=original.id||"堕落";updateSub(original.sub);}
  const cancel=document.createElement("button");cancel.type="button";cancel.textContent="キャンセル";cancel.onclick=()=>{root.hidden=true;root.replaceChildren();};editor.appendChild(cancel);
  editor.addEventListener("submit",e=>{
    e.preventDefault();
    if(!canEdit())return;
    synchronize();
    const day=data.days.find(d=>d.key===dateSelect.value);if(!day)return;
    const parseTime=v=>{if(!/^(?:(?:[01]?\d|2[0-3]):[0-5]\d|24:00)$/.test(v))return NaN;const [h,m,sec=0]=v.split(":").map(Number);return dateFromKey(day.key).getTime()+(h*3600+m*60+sec)*1000;};
    const from=original&&start.value===timeString(original.start)?original.start:parseTime(start.value),to=original&&end.value===(original.end===midnightMs(day.key)?"24:00":timeString(original.end))?original.end:parseTime(end.value);
    if(!Number.isFinite(from)||!Number.isFinite(to)||to<=from){feedback.textContent="開始時間と終了時間を確認してください。";return;}
    const now=Date.now();
    if(to>Math.min(now,midnightMs(day.key))){feedback.textContent="未来の時間は修正できません。";return;}
    const wake=wakeMs(day.key);
    // 時刻のない旧版集計は重複加算を防ぐため編集対象外。
    if(Math.max(to,original?.end||0)>wake && Object.values(day.totals).some(v=>v>0)){feedback.textContent="旧版の時刻なし集計がある日は起床後の修正ができません。";return;}
    const ranges=[];
    if(original&&original.id){if(original.start<from)ranges.push([original.start,Math.min(from,original.end),"堕落",true]);if(original.end>to)ranges.push([Math.max(to,original.start),original.end,"堕落",true]);}
    ranges.push([from,to,activity.value,false,subSelect.value||null]);
    for(const [a,b,id,generated,sub=null] of ranges)for(const sleep of [true,false]){
      const lo=sleep?a:Math.max(a,wake), hi=sleep?Math.min(b,wake):b;
      if(hi<=lo)continue;
      const key=sleep?"sleepSegments":"segments";
      const segments=[...(day[key]||[])];
      const live=historyLiveSegment(day,sleep,now);
      const splitLive=live && hi>live.start && lo<live.end;
      if(splitLive)segments.push({...live,end:hi});
      const result=[];
      for(const seg of segments){
        if(seg.end<=lo||seg.start>=hi){result.push(seg);continue;}
        if(seg.start<lo)result.push({...seg,end:lo});
        if(seg.end>hi)result.push({...seg,start:hi});
      }
      if(!sleep||id!=="堕落")result.push({id,sub,start:lo,end:hi,...(generated&&id==="堕落"?{generated:true}:{})});
      result.sort((a,b)=>a.start-b.start);
      const merged=[];
      for(const seg of result){const last=merged.at(-1);if(last&&last.id===seg.id&&(last.sub||null)===(seg.sub||null)&&!!last.generated===!!seg.generated&&last.end===seg.start)last.end=seg.end;else merged.push({...seg});}
      day[key]=merged;
      if(splitLive){if(sleep)day.sleepActive.start=hi;else day.activityStart=hi;}
    }
    recalculateFrom(data.days.indexOf(day));save();root.hidden=true;root.replaceChildren();render();$("timeline-selection").textContent="記録を修正しました。";
  });
  editor.scrollIntoView({block:"nearest"});
}

function chooseActivity(id){
  if(!canEdit())return;
  synchronize();const day=activeDay();
  if(Date.now()<wakeMs(day.key)&&day.sleepActive?.id===id){switchActivity(id,day.sleepActive.sub||null);return;}
  const items=subItems(id).filter(x=>!x.archived);
  if(!items.length){switchActivity(id);return;}
  const dialog=document.createElement("dialog");dialog.className="sub-dialog card";
  const heading=document.createElement("h3");heading.textContent=activityLabel(id)+"：小項目を選択";dialog.append(heading);
  const list=document.createElement("div");list.className="sub-choices";dialog.append(list);
  for(const x of [...items,{id:null,name:"項目指定なし"}]){const b=document.createElement("button");b.type="button";b.textContent=x.name;b.onclick=()=>{dialog.close();switchActivity(id,x.id);};list.append(b);}
  const cancel=document.createElement("button");cancel.type="button";cancel.textContent="キャンセル";cancel.onclick=()=>dialog.close();dialog.append(cancel);
  dialog.addEventListener("close",()=>dialog.remove(),{once:true});document.body.append(dialog);dialog.showModal();
}
// 表示専用の開始時刻。短い誤タップの履歴統合とは独立させる。
function activityDisplayTime(day,id,totals,sleeping,now){
  const wake=wakeMs(day.key), end=Math.min(now,midnightMs(day.key));
  if(sleeping && day.sleepActive?.id===id)return Math.max(0,Math.min(end,wake)-day.sleepActive.start);
  if(!sleeping && !day.closed && day.activity===id){
    const start=Number.isFinite(day.timerSessionStart)?day.timerSessionStart:day.activityStart;
    return Math.max(0,end-Math.max(dateFromKey(day.key).getTime(),start));
  }
  return activityCumulativeTime(day,id,totals,sleeping,now);
}
// 累計は通常の集計に起床前の確定・進行中の活動を加える。表示専用。
function activityCumulativeTime(day,id,totals,sleeping,now){
  const wake=wakeMs(day.key), midnight=dateFromKey(day.key).getTime();
  const sleepTime=(day.sleepSegments||[]).filter(x=>x.id===id).reduce((v,x)=>v+Math.max(0,Math.min(x.end,wake,now)-Math.max(x.start,midnight)),0);
  const live=day.sleepActive?.id===id?Math.max(0,Math.min(now,wake)-Math.max(day.sleepActive.start,midnight)):0;
  return (sleeping?0:(totals[id]??0))+sleepTime+live;
}
function renderActivityButtons(totals,sleeping,activeId,now) {
  const root=$("activities-list");
  const shown=visibleActivities();
  // 1秒ごとの更新ではボタンを作り直さず、操作中のタップを邪魔しない。
  const signature=shown.map(a=>[a.id,a.name,a.icon,a.color].join("|")).join(";");
  if(root.dataset.signature!==signature) {
    root.replaceChildren();root.dataset.signature=signature;
    shown.forEach(a=>{
      const b=document.createElement("button");b.type="button";b.className="activity";b.dataset.activity=a.id;b.style.backgroundColor=safeColor(a.color);
      const icon=document.createElement("span");icon.className="activity-icon";icon.textContent=a.icon;
      const name=document.createElement("span");name.className="activity-name";name.textContent=a.name;
      const time=document.createElement("small");time.className="activity-time";
      const cumulative=document.createElement("small");cumulative.className="activity-cumulative";cumulative.hidden=true;
      b.append(icon,name,time,cumulative);b.addEventListener("click",()=>chooseActivity(a.id));root.appendChild(b);
    });
  }
  root.querySelectorAll(".activity").forEach(b=>{
    const day=activeDay();
    b.classList.toggle("selected",sleeping?day.sleepActive?.id===b.dataset.activity:b.dataset.activity===activeId);
    b.querySelector(".activity-time").textContent=format(activityDisplayTime(day,b.dataset.activity,totals,sleeping,now));
    const selected=b.classList.contains("selected");
    const id=b.dataset.activity;
    const cumulative=b.querySelector(".activity-cumulative");
    cumulative.hidden=!selected;
    if(selected)cumulative.textContent=format(activityCumulativeTime(day,id,totals,sleeping,now));
    const sub=selected?subName(id,sleeping?day.sleepActive?.sub:day.activitySub):"";
    const label=b.querySelector(".activity-name");
    const main=sub||activityLabel(id)+(selected?(sleeping?" 停止":"中"):"開始");
    const signature=JSON.stringify([main,sub]);
    if(label.dataset.labelSignature!==signature){
      label.dataset.labelSignature=signature;
      label.textContent=main;
      label.title=main;
    }
  });
}
function renderActivityEditor() {
  const root=$("activity-editor");const opened=new Set([...root.querySelectorAll("details[open]")].map(x=>x.dataset.genre));root.replaceChildren();
  const note=document.createElement("p");note.className="hint";note.textContent=`その他の活動：${customActivities().length}/4個（基本項目は対象外）`;root.appendChild(note);
  data.activities.filter(a=>a.id!=="堕落"&&!a.archived).forEach(a=>{
    const form=document.createElement("form");form.className="card editor-form";
    const fold=document.createElement("details");fold.className="activity-fold";fold.dataset.genre=a.id;fold.open=opened.has(a.id);
    const title=document.createElement("summary");
    const swatch=document.createElement("span");swatch.className="activity-swatch";swatch.style.backgroundColor=safeColor(a.color);swatch.textContent=a.icon;
    const titleName=document.createElement("strong");titleName.textContent=a.name;
    const editLabel=document.createElement("span");editLabel.className="activity-edit-label";editLabel.textContent="編集";
    title.append(swatch,titleName,editLabel);fold.append(title,form);
    const nameLabel=document.createElement("label");nameLabel.textContent="活動名 ";
    const name=document.createElement("input");name.required=true;name.maxLength=12;name.value=a.name;nameLabel.appendChild(name);
    const iconLabel=document.createElement("label");iconLabel.textContent="アイコン ";
    const icon=document.createElement("input");icon.required=true;icon.maxLength=8;icon.value=a.icon;iconLabel.appendChild(icon);
    const colorLabel=document.createElement("label");colorLabel.textContent="色 ";
    const color=document.createElement("input");color.type="color";color.value=safeColor(a.color);colorLabel.appendChild(color);
    const actions=document.createElement("div");actions.className="editor-actions";
    const saveBtn=document.createElement("button");saveBtn.type="submit";saveBtn.textContent="変更を保存";
    const deleteBtn=document.createElement("button");deleteBtn.type="button";deleteBtn.className="delete-activity";deleteBtn.textContent="削除";
    actions.append(saveBtn,deleteBtn);form.append(nameLabel,iconLabel,colorLabel,actions);
    form.addEventListener("submit",e=>{
      e.preventDefault();const n=name.value.trim(),i=icon.value.trim();
      if(!n||!i){$("activity-message").textContent="名前とアイコンを入力してください";return;}
      if(data.activities.some(x=>x.id!==a.id&&!x.archived&&x.name===n)){$("activity-message").textContent="同じ名前の活動があります";return;}
      a.name=n;a.icon=i;a.color=color.value;save();renderActivityEditor();render();$("activity-message").textContent="活動の変更を保存しました";
    });
    deleteBtn.addEventListener("click",()=>{
      if(!confirm(`「${a.name}」を削除しますか？ 過去の活動時間は残ります。`))return;
      synchronize();const day=activeDay();
      if(day.activity===a.id){const now=Date.now();closeRegular(day,now);day.activity="堕落";day.activitySub=null;day.activityStart=now;day.timerSessionStart=now;}
      if(day.sleepActive?.id===a.id)closeSleep(day,Date.now());
      a.archived=true;save();renderActivityEditor();render();$("activity-message").textContent="活動を削除しました。過去の記録は保存されています";
    });
    const panel=document.createElement("div");panel.className="sub-editor card";
    const h=document.createElement("h3");h.textContent="小項目の管理";panel.append(h);
    const validName=(n,except)=>n&&n.length<=60&&!subItems(a.id).some(x=>!x.archived&&x.id!==except&&x.name===n);
    for(const x of subItems(a.id).filter(x=>!x.archived)){
      const row=document.createElement("div");row.className="sub-edit-row";
      const label=document.createElement("span");label.className="sub-item-name";label.textContent=x.name;
      const edit=document.createElement("button");edit.type="button";edit.className="sub-icon-button";edit.setAttribute("aria-label",x.name+"の名前を変更");edit.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m16 3 5 5-12 12-6 1 1-6Z M14 5l5 5"/></svg>';edit.onclick=()=>{if(!canEdit())return;const value=prompt("小項目名を変更",x.name);if(value===null)return;const n=value.trim();if(!validName(n,x.id)){alert("名前が空欄、重複、または60文字を超えています");return;}x.name=n;save();renderActivityEditor();render();};
      const del=document.createElement("button");del.type="button";del.className="sub-icon-button sub-delete";del.setAttribute("aria-label",x.name+"を削除");del.innerHTML='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg>';del.onclick=()=>{if(!canEdit()||!confirm("小項目を削除しますか？ 過去の履歴は残ります。"))return;x.archived=true;save();renderActivityEditor();render();};row.style.setProperty("--sub-color",safeColor(a.color));row.append(label,edit,del);panel.append(row);
    }
    const addRow=document.createElement("div");addRow.className="sub-edit-row sub-add-row";const input=document.createElement("input");input.placeholder="例：数学";input.maxLength=60;const add=document.createElement("button");add.type="button";add.textContent="＋ 追加";add.onclick=()=>{if(!canEdit())return;const n=input.value.trim();if(!validName(n)){alert("名前が空欄または重複しています");return;} (a.subItems??=[]).push({id:crypto.randomUUID?.()||String(Date.now())+Math.random(),name:n,archived:false});save();renderActivityEditor();render();};addRow.append(input,add);panel.append(addRow);fold.append(panel);
    root.appendChild(fold);
  });
}
$("add-activity-form").addEventListener("submit",e=>{
  e.preventDefault();
  const name=$("new-activity-name").value.trim(),icon=$("new-activity-icon").value.trim(),color=$("new-activity-color").value;
  if(!name||!icon)return;
  if(customActivities().length>=4){$("activity-message").textContent="その他の活動は最大4個までです。既存の活動を削除すると追加できます。";return;}
  if(visibleActivities().some(a=>a.name===name)){$("activity-message").textContent="同じ名前の活動があります";return;}
  const id=`custom_${Date.now()}_${Math.floor(Math.random()*100000)}`;
  data.activities.push({id,name,icon,color:safeColor(color),archived:false});
  for(const d of data.days)d.totals[id]=0;
  save();$("new-activity-name").value="";renderActivityEditor();render();$("activity-message").textContent=`「${name}」を追加しました`;
});
document.querySelectorAll("[data-minutes]").forEach(b=>b.addEventListener("click",()=>withdraw(Number(b.dataset.minutes))));
$("withdraw-form").addEventListener("submit",event=>{event.preventDefault();const h=Number($("withdraw-hours").value),m=Number($("withdraw-minutes").value);if(!Number.isInteger(h)||h<0||h>999||!Number.isInteger(m)||m<0||m>59){$("withdraw-message").textContent="時間と分を正しく入力してください";return;}withdraw(h*60+m);});
document.querySelectorAll(".nav-item").forEach(b=>b.addEventListener("click",()=>{
  if (b.dataset.page === "history") { showGraphs("timeline","history"); }
  else { showPage(b.dataset.page); }
}));
function showPage(name) {
  document.querySelectorAll(".nav-item").forEach(b=>b.classList.toggle("active",b.dataset.page===(name === "graphs" ? (graphReturnPage === "history" ? "history" : "bank") : name)));
  document.querySelectorAll(".page").forEach(p=>p.classList.toggle("active",p.id===`${name}-page`));
  if (name==="history") { showGraphs("timeline","history"); return; }
  if (name==="settings") {
    document.querySelectorAll("#settings-page details").forEach(d=>d.open=false);
    const wake=data.settings.wakeMinutes;
    $("wake-time").value=`${String(Math.floor(wake/60)).padStart(2,"0")}:${String(wake%60).padStart(2,"0")}`;
    $("goal-hours").value=Math.floor(data.settings.goalMinutes/60);
    $("goal-minutes").value=data.settings.goalMinutes%60;
    $("settings-message").textContent="";
    renderActivityEditor();
  }
  render();
}
$("settings").addEventListener("click",()=>showPage("settings"));
// Contextual help: content will be added separately for each screen.
const pageHelp = {
  "home-page": {title:"ホーム", sections:[
    ["残り堕落時間", "今日、自由に堕落できる残り時間です。基本の堕落可能時間は、起床から午前0時までの時間から、設定した非堕落目標時間を差し引いて算出されます。", "堕落中はカウントダウンが進み、非堕落活動中は停止します。"],
    ["活動の切り替え", "☕ 堕落：ゲームやSNSなど、自由に過ごす時間を計測します。", "📖 非堕落活動：勉強・筋トレ・仕事など、生産的な活動を計測します。活動中は残り堕落時間が減りません。"],
    ["小項目について", "活動をさらに細かく分類できます。設定画面から勉強⇒【数学】【英語】などの小項目を追加すると、活動開始時に選択できます。", "小項目は何個でも追加できます。"],
    ["自由時間銀行", "使わなかった堕落時間を貯蓄する仕組みです。貯蓄した時間は、後日引き出して使用できます。"],
    ["今日の非堕落時間", "今日行ったすべての非堕落活動の合計時間です。目標を達成した後も計測は継続されます。"],
    ["睡眠モード", "毎日午前0時になると、自動的に睡眠モードに切り替わります。", "睡眠モード中は堕落時間が加算されず、残り堕落時間も減りません。ただし、非堕落活動の計測は自由にON・OFFできます。", "睡眠モード中に計測した非堕落時間は、翌日（午前0時を迎えた日）の堕落可能時間に上乗せされます。例えば、午前0時から起床時刻までに2時間勉強した場合、その日の堕落可能時間が2時間増えます。", "設定した起床時刻（初期設定は午前9時）になると、睡眠モードが終了し、自動的に堕落時間の計測が開始されます。ただし、非堕落活動を計測中の場合は、その活動の計測が継続されます。"],
    ["記録を間違えた場合", "履歴画面から活動内容や時間を修正できます。また、誤タップによる1分未満の活動は、原則として直前の活動に吸収されます。"]
  ]},
  "bank-page": {"title": "銀行", "sections": [["自由時間銀行とは", "その日に使わなかった堕落時間を貯蓄し、後日自由に使える仕組みです。非堕落活動を頑張った分だけ、将来の自由時間を増やせます。"], ["時間の貯蓄", "毎日午前0時に未使用の堕落時間が自動で貯蓄されます。例えば残り2時間なら銀行に2時間加算されます。貯蓄に有効期限や上限はありません。"], ["時間の引き出し", "銀行から時間を引き出すと、その日の堕落可能時間が増えます。使わなかった引き出し分は午前0時に自動で返金されます。"], ["堕落時間を使いすぎた場合", "超過分は銀行残高から差し引かれます。銀行残高の下限はマイナス10時間です。"], ["ランク凍結", "銀行の時間を使ってランクの変動を一時的に停止できます。旅行や体調不良などの日に活用できます。詳しくはランク画面の「？」をご覧ください。"], ["銀行の利用履歴", "貯蓄や引き出しなどの利用履歴を確認できます。"]]},
  "graphs-page": {"title": "履歴", "sections": [["活動時間グラフ", "堕落時間や非堕落活動の時間をグラフで確認できます。", "日間・週間・月間を切り替えて生活習慣や活動時間の変化を振り返ることができます。", "グラフをタップすると各活動の時間や小項目ごとの内訳を確認できます。"], ["一日の活動タイムライン", "午前0時から24時までの活動を時系列で確認できます。活動ごとに色分けされています。", "睡眠中など、活動を計測していない時間帯は「記録なし」として扱われます。"], ["自由時間銀行の推移", "自由時間銀行の残高の変化をグラフで確認できます。"], ["活動記録一覧", "一日の活動内容・開始時刻・終了時刻・活動時間を確認できます。小項目も表示されます。"], ["活動記録の修正", "既存の活動記録を個別に修正する機能です。「修正」ボタンから活動内容や開始・終了時刻を変更できます。", "例えば9時から10時までの勉強を9時55分までに修正できます。短縮された時間は堕落または記録なしとして補完されます。"], ["活動記録の上書き", "任意の時間帯を指定し、その範囲の活動記録を別の活動に置き換える機能です。", "例えば9時から12時まで堕落として記録されていても、10時から11時までの1時間だけを勉強に変更できます。複数の活動にまたがる時間帯や記録のない時間帯にも使用できます。"], ["1分未満の活動について", "誤タップによる細かな記録を防ぐため、1分未満で終了した活動は原則として直前の活動に吸収されます。"], ["履歴修正時の注意点", "修正は活動時間やグラフなどの集計に反映されます。ただし確定済みの過去のRP・ランク・連続目標達成日数は変更されません。当日の修正はその日のRP計算に反映されます。"]]},
  "friends-page": {"title": "フレンド", "sections": [["フレンド機能とは", "フレンドと非堕落時間やランクを競い合う機能です。お互いの頑張りを確認し、モチベーションの維持や生活習慣の改善に役立てましょう。"], ["フレンドの追加", "相手の固有のフレンドIDを入力して申請を送り、相手が承認するとフレンドになります。自分のIDは設定画面から確認できます。最大50人まで登録できます。"], ["非堕落時間ランキング", "非堕落時間の合計を競うランキングです。日間・週間・月間を切り替えて比較できます。同じ時間の場合は同順位になります。"], ["RPランキング", "現在のRPを基準に順位を競います。日間・週間・月間の区切りはありません。詳しい仕組みはランク画面の「？」をご覧ください。"], ["フレンドの活動状況", "現在の活動を確認できます。小項目を設定している場合は「勉強（数学）」などの詳しい活動内容も表示されます。"], ["情報の更新について", "アプリを開いている間は約5分ごとに情報が自動更新されます。閉じている間やオフライン中は最新情報が反映されない場合があります。最終同期から10分以上経過すると現在の活動状況は表示されなくなります。"], ["プライバシーについて", "設定画面から活動状況の公開・非公開を切り替えられます。非公開でも非堕落時間やRPのランキングには参加できます。小項目別の活動時間と一日の行動履歴は個別に公開設定できます。行動履歴には堕落時間・活動時刻・小項目名が含まれます。自由時間銀行の残高は公開されません。"], ["フレンドの解除", "フレンド一覧から登録を解除できます。相手に通知されることはありません。"]]},
  "rank-page": {"title": "ランク", "sections": [["ランクシステムとは", "日々の非堕落活動でRP（ランクポイント）を獲得し、より高いランクを目指すシステムです。すべてのユーザーはルーキーⅢ・0RPからスタートします。シーズンによるリセットはありません。"], ["ランクの種類", "ランクは8種類、合計22段階です。", "エリュシオン到達後もRPを獲得できます。"], ["RPの獲得方法", "一日の非堕落時間が長くなるほど、1時間あたりの獲得RPが増加します。各時間帯のRPは段階的に加算されます。"], ["ランク参加コスト", "毎日、所属ランクに応じたRPが差し引かれます。上位ランクほど参加コストが高くなります。"], ["ランク目標時間", "ランクごとに一日の非堕落目標時間が設定されています。ホーム画面の個人目標とは異なります。"], ["連続達成ボーナス", "ランク目標を連続達成すると追加RPを獲得できます。目標未達成の場合は連続達成日数が0日に戻ります。昇格・降格しても連続達成日数は引き継がれます。"], ["ランク凍結", "自由時間銀行の貯蓄を使って翌日分のランクを凍結できます。凍結中はRPの増減がなく、連続達成日数は維持されますが増加しません。", "最大5日間連続で利用でき、その後は3日間の通常ランク期間が必要です。途中解除や返金はできません。凍結中も通常の活動計測や貯蓄は行われます。"], ["最高到達ランク", "これまでの最高ランクと最高RPを確認できます。降格しても最高到達記録は保持されます。"], ["注意事項", "睡眠モード中の非堕落時間もRPの計算対象です。アプリを閉じていた場合は次回起動時に未確定のRPが処理されます。過去の履歴を修正しても確定済みのRP・ランク・連続達成日数は変更されません。"]]},
  "settings-page": {title:"設定", body:"説明は準備中です。"}
};

function helpTable(section, headers, rows) {
  const table=document.createElement('table'); table.className='help-table';
  const head=table.createTHead().insertRow();
  for(const value of headers){const th=document.createElement('th');th.textContent=value;head.append(th);}
  const body=table.createTBody();
  for(const row of rows){const tr=body.insertRow();for(const value of row)tr.insertCell().textContent=value;}
  section.append(table);
}
function rankHelpDetails(section, heading){
  const ranks=window.DarakuRank.ranks, groups=Array.from({length:8},(_,i)=>ranks.filter(r=>r.tier===i));
  const name=g=>g[0].label.replace(/[ⅠⅡⅢ]$/,'');
  const duration=m=>`${Math.floor(m/60)?Math.floor(m/60)+'時間':''}${m%60?m%60+'分':''}`;
  if(heading==='ランクの種類'){
    for(const g of groups){const card=document.createElement('div');card.className='help-rank-card';
      const title=document.createElement('strong');title.textContent=name(g);card.append(title);
      const row=document.createElement('div');row.className='help-rank-divisions';
      for(const r of g){const cell=document.createElement('div');cell.className='help-rank-division';const badge=document.createElement('div');badge.className='help-rank-emblem';badge.innerHTML=window.darakuRankEmblem(r.minRP);const label=document.createElement('span');label.textContent=r.minRP.toLocaleString('ja-JP')+' RP'+(g.length===1?'以上':'');cell.append(badge,label);row.append(cell);}
      card.append(row);section.append(card);}
    const active=window.darakuRankPreviewRP?.()!=null?!!window.darakuRankPreviewHidden?.():window.darakuHiddenRankActive();
    const secret=document.createElement('div');secret.className='help-rank-card help-hidden-rank';
    const emblem=document.createElement('div');emblem.className='help-hidden-emblem';
    if(active){const img=document.createElement('img');img.src='./hidden-rank-emblem.webp';img.alt='#・D・PTT';emblem.append(img);}else{emblem.innerHTML='<svg viewBox="0 0 100 100" aria-label="未解放"><circle cx="50" cy="50" r="46" fill="none" stroke="#a52b49" stroke-dasharray="4 4"/><circle cx="50" cy="50" r="40" fill="none" stroke="#6b2035" stroke-dasharray="2 3"/><path d="M50 12 L83 31 V69 L50 88 L17 69 V31 Z" fill="#200c16" stroke="#b43c58"/><text x="50" y="65" text-anchor="middle" fill="#ef7795" font-size="44" font-weight="bold">?</text></svg>';}
    secret.append(emblem);for(const [tag,value] of [['strong',active?'#・D・PTT':'？？？？？？'],['small','HIDDEN RANK'],['hr',''],['strong','解放条件'],['p','エリュシオンに到達'],['p','1日の非堕落時間が16時間を超える'],['hr',''],['p','条件達成で7日間解放。'],['p','再達成で解放期間を7日間に更新。'],['hr',''],['strong','誕生秘話']]){const el=document.createElement(tag);el.textContent=value;secret.append(el);}section.append(secret);

  }else if(heading==='RPの獲得方法'){
    helpTable(section,['非堕落時間帯','1時間あたり'],[['0～3時間','+10 RP'],['3～5時間','+25 RP'],['5～8時間','+40 RP'],['8～12時間','+50 RP'],['12時間以降','+70 RP']]);
    helpTable(section,['非堕落時間','基本獲得RP'],[3,5,8,10,12,16].map(h=>[h+'時間','+'+DarakuRank.earnedRP(h*3600000)+' RP']));
  }else if(heading==='ランク参加コスト')helpTable(section,['ランク','Ⅲ','Ⅱ','Ⅰ'],groups.map(g=>[name(g),...g.map(r=>r.cost),...(g.length===1?['—','—']:[])]));
  else if(heading==='ランク目標時間')helpTable(section,['ランク','目標時間'],groups.map(g=>[name(g),duration(g[0].goalMinutes)]));
  else if(heading==='連続達成ボーナス')helpTable(section,['連続達成日数','ボーナス'],[['1日目','0 RP'],['2～7日目','+10 RP'],['8～14日目','+20 RP'],['15～29日目','+30 RP'],['30～59日目','+40 RP'],['60日目以降','+50 RP']]);
  else if(heading==='ランク凍結')helpTable(section,['ランク','1日あたりの凍結費用'],groups.map(g=>[name(g),duration(g[0].freezeMinutes)]));
}

$("page-help").addEventListener("click",()=>{
  const current = document.querySelector(".page.active");
  const help = pageHelp[current?.id];
  if (!help) return;
  $("page-help-title").textContent = help.title + (help.sections ? "画面の使い方" : "の説明");
  const content = $("page-help-content");
  content.replaceChildren();
  if (help.sections) {
    for (const [heading, ...paragraphs] of help.sections) {
      const section = document.createElement("section");
      const h = document.createElement("h4"); h.textContent = heading; section.append(h);
      for (const paragraph of paragraphs) {
        const p = document.createElement("p"); p.textContent = paragraph; section.append(p);
      }
      if(current.id==="rank-page") rankHelpDetails(section,heading);
      content.append(section);
    }
  } else { content.textContent = help.body; }
  $("page-help-dialog").showModal();
  content.scrollTop = 0;
});
$("page-help-close").addEventListener("click",()=>$("page-help-dialog").close());
$("page-help-x").addEventListener("click",()=>$("page-help-dialog").close());
$("page-help-dialog").addEventListener("click",event=>{
  if(event.target!==event.currentTarget)return;
  const r=event.currentTarget.getBoundingClientRect();
  if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)event.currentTarget.close();
});


$("settings-form").addEventListener("submit",event=>{
  event.preventDefault();
  synchronize();
  const time=$("wake-time").value;
  const match=/^([01]\d|2[0-3]):([0-5]\d)$/.exec(time);
  const hours=Number($("goal-hours").value),minutes=Number($("goal-minutes").value);
  if (!match || !Number.isInteger(hours) || hours<0 || hours>23 || !Number.isInteger(minutes) || minutes<0 || minutes>59) {
    $("settings-message").textContent="時刻と目標時間を正しく入力してください";return;
  }
  const wake=Number(match[1])*60+Number(match[2]);
  const goal=hours*60+minutes;
  if (goal>1440-wake) {
    $("settings-message").textContent="非堕落目標は起床から0:00までの時間以内にしてください";return;
  }
  const day=activeDay();
  const now=Date.now();
  const oldWake=wakeMs(day.key);
  const newWake=dateFromKey(day.key).getTime()+wake*60000;
  // 当日既に活動が始まっている場合、開始時刻の修正は活動ログなしでは安全に再計算できない。
  // そのため翌日から適用し、今日の計測と銀行精算を保護する。
  const started=Number.isInteger(day.firstBudgetMinutes) || now>=oldWake || Object.values(day.totals).some(v=>v>0) || day.manualWithdrawn>0;
  data.settings={wakeMinutes:wake,goalMinutes:goal};
  if (!started && !day.closed) {
    day.wakeMinutes=wake;
    day.goalMinutes=goal;
    day.activityStart=newWake;
  }
  save();render();
  $("settings-message").textContent=started
    ?"保存しました。今日の記録を守るため、変更は明日から適用されます。"
    :"保存しました。今日から適用されます。";
});
render();setInterval(render,1000);document.addEventListener("visibilitychange",()=>{if(!document.hidden)render();});


// ---- 履歴と銀行のグラフ（外部ライブラリ不要） ----
let chartKind="activity";
let chartPeriod="day";
let activityChartSelection=null;
let graphReturnPage="history";
const NS="http://www.w3.org/2000/svg";
const chartHours=ms=>(ms/3600000).toFixed(1);
function graphText(tag,cls,text){const el=document.createElement(tag);if(cls)el.className=cls;el.textContent=text;return el;}
function showGraphs(kind,origin){
  chartKind=kind;graphReturnPage=origin;
  showPage("graphs");renderGraphs();
}
$("bank-graph-button").addEventListener("click",()=>showGraphs("bank","bank"));

document.querySelectorAll("[data-chart]").forEach(button=>button.addEventListener("click",()=>{chartKind=button.dataset.chart;renderGraphs();}));
document.querySelectorAll("[data-period]:not(#f-ranking [data-period])").forEach(button=>button.addEventListener("click",()=>{chartPeriod=button.dataset.period;activityChartSelection=null;renderGraphs();}));
function renderGraphs(){
  document.querySelectorAll("[data-chart]").forEach(b=>b.classList.toggle("active",b.dataset.chart===chartKind));
  document.querySelectorAll("[data-period]:not(#f-ranking [data-period])").forEach(b=>b.classList.toggle("active",b.dataset.period===chartPeriod));
  $("activity-chart-panel").hidden=chartKind!=="activity";
  $("bank-chart-panel").hidden=chartKind!=="bank";
  $("timeline-chart-panel").hidden=chartKind!=="timeline";
  $("timeline-record-panel").hidden=chartKind!=="timeline";
  if(chartKind==="activity")renderActivityChart();else if(chartKind==="timeline")renderTimelineChart();else renderBankChart();
}
function groupKey(key,period){
  if(period==="day")return key;
  if(period==="month")return key.slice(0,7);
  const d=dateFromKey(key),weekday=(d.getDay()+6)%7;
  d.setDate(d.getDate()-weekday);
  return dayKey(d);
}
function chartDays(){
  const now=Date.now();
  return data.days.filter(d=>d.key<=dayKey(new Date(now))).map(d=>({
    key:d.key,totals:(()=>{const t=totalsAt(d,now);for(const seg of d.sleepSegments||[])t[seg.id]=(t[seg.id]||0)+seg.end-seg.start;if(d.sleepActive){const until=Math.min(now,wakeMs(d.key));t[d.sleepActive.id]=(t[d.sleepActive.id]||0)+Math.max(0,until-d.sleepActive.start);}return t;})(),
    balance:d.closed?d.closingBank:metrics(d,now).bankNow
  }));
}
// 1日の活動タイムライン：X軸0〜24時、Y軸は活動名（堕落を最下段に固定）。
function renderTimelineChart(){
  const dateSelect=$("timeline-date"),root=$("timeline-chart"),message=$("timeline-note");
  const today=dayKey(new Date());
  const available=data.days.filter(d=>d.key<=today).map(d=>d.key).reverse();
  const selected=available.includes(dateSelect.value)?dateSelect.value:available[0];
  if([...dateSelect.options].map(o=>o.value).join()!==available.join()){dateSelect.replaceChildren();
  available.forEach(key=>{const o=document.createElement("option");o.value=key;o.textContent=key;dateSelect.appendChild(o);});}
  if(selected)dateSelect.value=selected;
  root.replaceChildren();
  if(!selected){message.textContent="記録がありません";return;}
  const day=data.days.find(d=>d.key===selected);
  const start=dateFromKey(selected).getTime(),end=midnightMs(selected),now=Date.now();
  const cap=Math.min(now,end);
  const segments=[];
  const add=(seg)=>{
    if(!seg||!Number.isFinite(seg.start)||!Number.isFinite(seg.end))return;
    const a=Math.max(start,seg.start),b=Math.min(cap,seg.end);
    if(b>a)segments.push({id:seg.id,sub:seg.sub||null,start:a,end:b,generated:!!seg.generated,active:!!seg.active});
  };
  (day.sleepSegments||[]).forEach(add);
  (day.segments||[]).forEach(add);
  if(!day.closed&&day.sleepActive)add({id:day.sleepActive.id,sub:day.sleepActive.sub||null,start:day.sleepActive.start,end:Math.min(now,wakeMs(selected)),active:true});
  if(!day.closed&&now>=wakeMs(selected))add({id:day.activity,sub:day.activitySub||null,start:Math.max(day.activityStart,wakeMs(selected)),end:cap,active:true});
  const known=[...new Set([...data.activities.map(a=>a.id),...segments.map(x=>x.id)])];
  const ids=known.filter(id=>id!=="堕落" && segments.some(x=>x.id===id));
  ids.push("堕落");
  const axis=document.createElement("div");axis.className="timeline-axis";
  const spacer=document.createElement("span");axis.appendChild(spacer);
  const labels=document.createElement("div");labels.className="timeline-hours";
  [0,6,12,18,24].forEach(h=>{const el=document.createElement("span");el.textContent=`${h}:00`;labels.appendChild(el);});
  axis.appendChild(labels);root.appendChild(axis);
  for(const id of ids){
    const activity=activityById(id);
    const row=document.createElement("div");row.className="timeline-row";
    const name=document.createElement("span");name.className="timeline-name";name.textContent=activity?.name||id;name.title=activity?.name||id;
    const track=document.createElement("div");track.className="timeline-track";
    for(const seg of segments.filter(x=>x.id===id)){
      const bar=document.createElement("button");bar.type="button";bar.className="timeline-block";
      bar.style.left=`${(seg.start-start)/(end-start)*100}%`;
      bar.style.width=`${(seg.end-seg.start)/(end-start)*100}%`;
      bar.style.backgroundColor=id==="堕落"?"#ef4444":safeColor(activity?.color);
      const clock=ms=>new Date(ms).toLocaleTimeString("ja-JP",{hour:"2-digit",minute:"2-digit",hour12:false});
      bar.title=`${activity?.name||id}: ${clock(seg.start)}〜${clock(seg.end)}`;
      bar.setAttribute("aria-label",bar.title);bar.onclick=()=>{$("timeline-selection").textContent=bar.title;};
      track.appendChild(bar);
    }
    row.append(name,track);root.appendChild(row);
  }
  renderTimelineRecords(segments,start,cap,day);
  root.style.minWidth=($("timeline-zoom").value*100)+"%";
  const recorded=segments.reduce((sum,x)=>sum+x.end-x.start,0);
  const hasLegacy=Object.values(day.totals||{}).some(x=>x>0);
  message.textContent=(hasLegacy?"旧バージョンの合計のみの記録は、時刻が不明なため表示できません。 ":"")+`表示中の時間帯記録：${format(recorded)}。棒をタップすると開始・終了時刻を確認できます。`;
}
function renderTimelineRecords(segments,start,cap,day){
  const root=$("timeline-records");const list=[];let cursor=start;
  for(const seg of segments.slice().sort((a,b)=>a.start-b.start)){if(seg.start>cursor)list.push({id:null,start:cursor,end:seg.start});list.push(seg);cursor=Math.max(cursor,seg.end);}
  if(cursor<cap)list.push({id:null,start:cursor,end:cap,active:true});
  const signature=JSON.stringify([day.key,list.map(x=>[x.id,x.sub,activityLabel(x.id,x.sub),Math.floor(x.start/1000),Math.floor(x.end/60000),x.generated,x.active]),canEdit()]);
  if(root.dataset.signature===signature)return;root.dataset.signature=signature;root.replaceChildren();
  const clock=ms=>ms===midnightMs(day.key)?"24:00":new Date(ms).toLocaleTimeString("ja-JP",{hour:"2-digit",minute:"2-digit",hour12:false});
  const duration=ms=>{const m=Math.floor(ms/60000);return m<1?"1分未満":(m>=60?Math.floor(m/60)+"時間":"")+(m%60||m<60?m%60+"分":"");};
  for(const seg of list){
    const a=activityById(seg.id),row=document.createElement("div");row.className="card timeline-record";
    row.style.setProperty("--record-color",seg.id===null?"#94a3b8":seg.id==="堕落"?"#f87171":safeColor(a?.color));
    const info=document.createElement("div");info.className="timeline-record-info";
    const title=graphText("b","timeline-record-name",activityLabel(seg.id,seg.sub));
    if(seg.generated&&seg.id==="堕落")title.append(graphText("span","timeline-generated","修正により生成"));
    if(seg.active)title.append(graphText("span","timeline-active","計測中"));
    info.append(title,graphText("div","timeline-record-clock",clock(seg.start)+" 〜 "+clock(seg.end)),graphText("small","hint",duration(seg.end-seg.start)));
    const b=document.createElement("button");b.type="button";b.textContent="修正";b.disabled=!canEdit();b.onclick=()=>renderHistory(seg);row.append(info,b);root.append(row);
  }
}
$("timeline-date").addEventListener("change",()=>{$("history-list").hidden=true;$("history-list").replaceChildren();$("timeline-selection").textContent="";renderTimelineChart();});
$("timeline-zoom").addEventListener("change",renderTimelineChart);
$("range-edit").onclick=()=>{if(canEdit())renderHistory();};
let activityMode='productive',activityPeriod='day',activityPage=0;
function renderActivityChart(){
  const root=$('activity-chart'),legend=$('activity-legend'),summary=$('activity-chart-summary'),detail=$('activity-chart-detail'),api=window.DarakuActivityChart;
  detail.hidden=true;legend.replaceChildren();summary.replaceChildren();
  const controls=$('activity-new-controls');controls.replaceChildren();
  const button=(parent,label,active,fn)=>{const b=graphText('button','',label);b.type='button';b.classList.toggle('active',active);b.onclick=fn;parent.append(b);};
  for(const [mode,label] of [['productive','非堕落'],['daraku','堕落']])button(controls,label,activityMode===mode,()=>{activityMode=mode;if(mode==='daraku'&&activityPeriod==='best')activityPeriod='day';activityPage=0;renderActivityChart();});
  const tabs=$('activity-new-periods');tabs.replaceChildren();for(const [period,label] of [['day','日別'],['week','週間'],['month','月間'],['best','最高']])if(period!=='best'||activityMode==='productive')button(tabs,label,activityPeriod===period,()=>{activityPeriod=period;activityPage=0;renderActivityChart();});
  const days=chartDays(),all=activityPeriod==='best'?api.best(days):api.aggregate(days,activityPeriod,activityMode),size=activityPeriod==='day'?7:6,end=Math.max(0,all.length-activityPage*size),items=activityPeriod==='best'?all:all.slice(Math.max(0,end-size),end);
  if(activityPeriod==='day'){const d=new Date();d.setDate(d.getDate()-activityPage*7);items.splice(0,items.length,...api.dayWindow(all,dayKey(d)));}
  const nav=$('activity-new-nav');nav.replaceChildren();const cutoff=new Date();cutoff.setDate(cutoff.getDate()-activityPage*7-6);const canOlder=activityPeriod==='day'?all.some(x=>x.key<dayKey(cutoff)):end>size;if(activityPeriod!=='best'){button(nav,'‹ 過去',false,()=>{if(canOlder){activityPage++;renderActivityChart();}});button(nav,'最近 ›',false,()=>{if(activityPage){activityPage--;renderActivityChart();}});nav.firstChild.disabled=!canOlder;nav.lastChild.disabled=!activityPage;}
  const colors=Object.fromEntries(data.activities.map(a=>[a.id,safeColor(a.color)])),names=Object.fromEntries(data.activities.map(a=>[a.id,a.name]));
  api.render(root,items,{colors,names,period:activityPeriod,mode:activityMode,format:n=>format(n)});
  for(const id of new Set(items.flatMap(x=>Object.keys(x.totals)))){const tag=graphText('span','',names[id]||id),dot=document.createElement('i');dot.style.backgroundColor=id==='堕落'?'#ff5656':colors[id]||'#64748b';tag.prepend(dot);legend.append(tag);}
  if(activityPeriod!=='best')summary.append(graphText('div','',`表示期間の合計：${format(items.reduce((a,b)=>a+b.total,0))}`));
  summary.hidden=activityPeriod==='best';
  renderLocalHistoryDetail(days);
}
let localDetailPeriod='day',localDetailDate=null,localDetailCategory=null;
const localDuration=ms=>`${Math.floor(Math.max(0,ms)/3600000)}時間${Math.floor(Math.max(0,ms)/60000)%60}分`;
function localSegments(day,now){
  const start=+dateFromKey(day.key),end=Math.min(now,midnightMs(day.key)),out=[];
  const add=x=>{const a=Math.max(start,x.start),b=Math.min(end,x.end);if(b>a)out.push({...x,start:a,end:b});};
  for(const x of [...(day.segments||[]),...(day.sleepSegments||[])])add(x);
  if(!day.closed){if(day.sleepActive)add({...day.sleepActive,end:Math.min(now,wakeMs(day.key))});if(now>=wakeMs(day.key))add({id:day.activity,sub:day.activitySub,start:Math.max(day.activityStart,wakeMs(day.key)),end});}return out;
}
function renderLocalHistoryDetail(days){
  const now=Date.now(),today=dayKey(new Date(now)),day=activeDay(),goal=$('history-goal'),target=day.goalMinutes*60000,actual=metrics(day,now).productive+sleepBonus(day,now);
  const el=graphText, line=(a,b)=>{const r=el('div','friend-detail-line','');r.append(a,b);return r;}, track=(n,max,color)=>{const t=el('div','friend-detail-track',''),f=el('div','','');f.style.width=(max?Math.min(100,n/max*100):0)+'%';f.style.background=color;t.append(f);return t;};
  goal.replaceChildren(el('strong','','本日の個人目標'),line(el('strong','friend-detail-total',localDuration(actual)+' / '+localDuration(target)),el('span',actual>=target?'friend-detail-live':'friend-detail-muted',actual>=target?'達成済み':'未達成')),track(target?actual:1,target||1,'#22c55e'),line(el('span','friend-detail-muted',target?'達成率 '+Math.floor(actual/target*100)+'%':'目標0分'),el('span','',actual>=target?'超過 '+localDuration(actual-target):'残り '+localDuration(target-actual))));
  const tabs=$('history-detail-tabs'),nav=$('history-detail-date'),card=$('history-detail-card'),api=window.DarakuActivityChart;
  const period=localDetailPeriod==='timeline'?'day':localDetailPeriod;
  const key=api.periodKey(localDetailDate||today,period),current=api.periodKey(today,period);
  const choose=v=>{if(v&&v<=today){localDetailDate=api.periodKey(v,period);localDetailCategory=null;renderActivityChart();}};
  const button=(label,fn,active=false)=>{const b=el('button',active?'active':'',label);b.type='button';b.onclick=fn;return b;};
  // Keep native date picker mounted during periodic refresh.
  if(nav.contains(document.activeElement))return;
  tabs.replaceChildren();for(const [k,label] of [['day','日別'],['week','週間'],['month','月間'],['timeline','一日の行動']])tabs.append(button(label,()=>{localDetailPeriod=k;localDetailDate=null;localDetailCategory=null;renderActivityChart();},k===localDetailPeriod));
  const shift=n=>{const d=dateFromKey(key);if(period==='month')d.setMonth(d.getMonth()+n);else d.setDate(d.getDate()+n*(period==='week'?7:1));choose(dayKey(d));};
  const left=button('‹',()=>shift(-1)),right=button('›',()=>shift(1));right.disabled=key>=current;left.setAttribute('aria-label','前の期間');right.setAttribute('aria-label','次の期間');
  const wrap=el('div','history-date-wrap',''),input=document.createElement('input');input.type='date';input.value=key;input.max=today;input.setAttribute('aria-label','履歴の日付');input.onchange=()=>{input.blur();choose(input.value);};wrap.append(el('span','',key.replaceAll('-','/')+(period==='day'?'（'+'日月火水木金土'[dateFromKey(key).getDay()]+'）':'')),input);nav.replaceChildren(left,wrap,right);
  const selected=days.filter(x=>api.periodKey(x.key,period)===key),totals=Object.create(null);for(const d of selected)for(const [id,n] of Object.entries(d.totals))totals[id]=(totals[id]||0)+n;
  const records=data.days.filter(x=>api.periodKey(x.key,period)===key),segments=records.flatMap(d=>localSegments(d,now));
  const color=id=>id==='堕落'?'#ef4444':safeColor(activityById(id)?.color),name=id=>activityById(id)?.name||id;
  card.replaceChildren();
  if(localDetailPeriod==='timeline'){
    card.append(el('strong','','一日のタイムスケジュール'));const start=+dateFromKey(key),end=midnightMs(key),length=end-start,t=el('div','friend-timeline-track','');let cursor=start;
    const part=(a,b,c)=>{if(b<=a)return;const x=el('div','','');x.style.flexBasis=(b-a)/length*100+'%';x.style.background=c;t.append(x);};
    for(const x of segments.sort((a,b)=>a.start-b.start)){part(cursor,x.start,'#475569');part(Math.max(cursor,x.start),x.end,color(x.id));cursor=Math.max(cursor,x.end);}part(cursor,end,'#475569');card.append(t);const axis=el('div','friend-timeline-axis','');for(const h of [0,6,12,18,24])axis.append(el('span','',String(h)));card.append(axis);const legend=el('div','friend-timeline-legend','');for(const id of new Set([...segments.map(x=>x.id),'記録なし・未経過'])){const item=el('span','',name(id)),dot=el('i','','');dot.style.background=id==='記録なし・未経過'?'#475569':color(id);item.prepend(dot);legend.append(item);}card.append(legend);return;
  }
  const ids=[...new Set([...data.activities.map(a=>a.id),...Object.keys(totals)])].filter(id=>id!=='堕落'),total=ids.reduce((n,id)=>n+(totals[id]||0),0);card.append(el('small','friend-detail-muted','合計非堕落時間'),el('strong','friend-detail-total',selected.length?localDuration(total):'記録なし'));
  if(!selected.length)return;
  const row=(label,n,max,c,fn)=>{const r=fn?button('',fn):el('div','','');r.className='friend-detail-drill';const labelEl=el('span','',label+(fn?' ›':''));labelEl.style.color=c;r.append(line(labelEl,el('span','',localDuration(n))),track(n,max,c));card.append(r);};
  if(localDetailCategory!==null){const id=localDetailCategory,subs=new Map();for(const x of segments.filter(x=>x.id===id)){const k=x.sub||'';subs.set(k,(subs.get(k)||0)+x.end-x.start);}const remainder=Math.max(0,(totals[id]||0)-[...subs.values()].reduce((a,b)=>a+b,0));if(remainder)subs.set('',(subs.get('')||0)+remainder);const back=button('‹ '+name(id)+'・戻る',()=>{localDetailCategory=null;renderActivityChart();});back.className='friend-detail-drill-back';card.append(back);const max=Math.max(0,...subs.values());for(const [k,n] of subs)row(k?(subName(id,k)||k):'小項目なし',n,max,color(id));if(!subs.size)card.append(el('small','friend-detail-muted','小項目の記録なし'));return;}
  const max=Math.max(0,...Object.values(totals));for(const id of ids)row(name(id),totals[id]||0,max,color(id),()=>{localDetailCategory=id;renderActivityChart();});row('堕落',totals['堕落']||0,max,color('堕落'));
}
function svgNode(tag,attributes={}){
  const el=document.createElementNS(NS,tag);
  Object.entries(attributes).forEach(([k,v])=>el.setAttribute(k,String(v)));
  return el;
}
function renderBankChart(){
  const root=$("bank-chart"),summary=$("bank-chart-summary");
  root.replaceChildren();summary.replaceChildren();
  const days=chartDays().slice(-30);
  if(!days.length){root.appendChild(graphText("p","chart-empty","銀行の記録はまだありません"));return;}
  const values=days.map(d=>d.balance/3600000);
  let lo=Math.min(0,...values),hi=Math.max(0,...values);
  if(hi-lo<1){lo-=.5;hi+=.5;}
  const width=340,height=215,left=39,right=10,top=15,bottom=36;
  const x=i=>left+(days.length===1?(width-left-right)/2:i/(days.length-1)*(width-left-right));
  const y=v=>top+(hi-v)/(hi-lo)*(height-top-bottom);
  const svg=svgNode("svg",{viewBox:`0 0 ${width} ${height}`,role:"img","aria-label":"直近30日の銀行残高の折れ線グラフ"});
  for(let i=0;i<=4;i++){
    const value=lo+(hi-lo)*i/4,yy=y(value);
    svg.appendChild(svgNode("line",{x1:left,y1:yy,x2:width-right,y2:yy,class:Math.abs(value)<.00001?"chart-zero":"chart-gridline"}));
    const tick=svgNode("text",{x:left-5,y:yy+3,"text-anchor":"end",class:"chart-axis"});tick.textContent=value.toFixed(1);svg.appendChild(tick);
  }
  if(lo<0&&hi>0)svg.appendChild(svgNode("line",{x1:left,y1:y(0),x2:width-right,y2:y(0),class:"chart-zero"}));
  const path=values.map((v,i)=>`${i===0?"M":"L"}${x(i).toFixed(2)} ${y(v).toFixed(2)}`).join(" ");
  svg.appendChild(svgNode("path",{d:path,class:"chart-line"}));
  values.forEach((v,i)=>{
    const circle=svgNode("circle",{cx:x(i),cy:y(v),r:days.length<=10?3.2:2.2,class:"chart-point"});
    const title=svgNode("title");title.textContent=`${days[i].key}: ${format(days[i].balance)}`;circle.appendChild(title);svg.appendChild(circle);
  });
  const labelIndices=[0,Math.floor((days.length-1)/2),days.length-1];
  [...new Set(labelIndices)].forEach(i=>{
    const tick=svgNode("text",{x:x(i),y:height-12,"text-anchor":i===0?"start":i===days.length-1?"end":"middle",class:"chart-axis"});
    tick.textContent=days[i].key.slice(5).replace("-","/");svg.appendChild(tick);
  });
  root.appendChild(svg);
  const last=days.at(-1).balance,first=days[0].balance;
  [["最新の銀行残高",format(last)],["表示期間の増減",format(last-first)],["記録日数",`${days.length}日`]].forEach(([k,v],i)=>{
    const row=document.createElement("div"),value=graphText("b",i<2&&v.startsWith("−")?"negative":"",v);
    row.append(graphText("span","",k),value);summary.appendChild(row);
  });
}


// ---- バックアップ・復元 ----
const BACKUP_FORMAT = "daraku-countdown-backup";
const BACKUP_VERSION = 1;
const backupMessage = message => { $("backup-message").textContent = message; };

$("export-backup").addEventListener("click", () => {
  try {
    synchronize();
    save();
    const backup = {format:BACKUP_FORMAT,version:BACKUP_VERSION,exportedAt:new Date().toISOString(),data};
    const blob = new Blob([JSON.stringify(backup,null,2)],{type:"application/json"});
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `daraku-backup-${dayKey(new Date())}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    backupMessage("バックアップの保存を開始しました。iPhoneでは『ファイル』アプリなどに保存してください。");
  } catch (error) {
    backupMessage("バックアップの作成に失敗しました。端末の空き容量などを確認してください。");
  }
});

// 不正なJSONや別アプリのファイルで既存データを消さないための検証。
function validateBackup(backup) {
  if (!backup || backup.format!==BACKUP_FORMAT || backup.version!==BACKUP_VERSION) throw Error("このアプリの対応バックアップではありません。");
  const restored=backup.data;
  if (!restored || typeof restored!=="object" || !Array.isArray(restored.days) || restored.days.length===0 || restored.days.length>20000) throw Error("日別データが正しくありません。");
  const settings=restored.settings;
  if (!settings || !Number.isInteger(settings.wakeMinutes) || settings.wakeMinutes<0 || settings.wakeMinutes>=1440 || !Number.isInteger(settings.goalMinutes) || settings.goalMinutes<0 || settings.goalMinutes>1440-settings.wakeMinutes) throw Error("設定データが正しくありません。");
  if (!Array.isArray(restored.activities) || restored.activities.length<1 || restored.activities.length>200 || !restored.activities.some(a=>a.id==="堕落")) throw Error("活動データが正しくありません。");
  const ids=new Set();
  for (const a of restored.activities) {
    if (!a || typeof a.id!=="string" || !a.id || a.id.length>100 || ids.has(a.id) || typeof a.name!=="string" || typeof a.icon!=="string" || typeof a.color!=="string" || typeof a.archived!=="boolean") throw Error("活動データが正しくありません。");
    ids.add(a.id);
  }
  let previous="";
  for (const day of restored.days) {
    if (!validDay(day) || day.key<=previous || !Number.isInteger(day.wakeMinutes) || day.wakeMinutes<0 || day.wakeMinutes>=1440 || !Number.isInteger(day.goalMinutes) || day.goalMinutes<0 || day.goalMinutes>1440-day.wakeMinutes || typeof day.closed!=="boolean" || !ids.has(day.activity) || day.activityStart<0 || day.manualWithdrawn<0 || !Object.prototype.hasOwnProperty.call(day.totals,"堕落")) throw Error("日別記録が正しくありません。");
    if (day.firstBudgetMinutes!==undefined && (!Number.isInteger(day.firstBudgetMinutes)||day.firstBudgetMinutes<0||day.firstBudgetMinutes>1440-day.wakeMinutes)) throw Error("初日の予算が正しくありません。");
    const date=dateFromKey(day.key);
    if (!Number.isFinite(date.getTime()) || dayKey(date)!==day.key || day.key>dayKey(new Date())) throw Error("日付データが正しくありません。");
    for (const [id,value] of Object.entries(day.totals)) if (!ids.has(id) || !Number.isFinite(value) || value<0) throw Error("活動時間が正しくありません。");
    for (const tx of day.transactions) if (!tx || typeof tx.label!=="string" || !Number.isFinite(tx.amount) || !Number.isFinite(tx.at)) throw Error("銀行取引データが正しくありません。");
    for (const seg of [...(day.segments||[]),...(day.sleepSegments||[])]) if(!ids.has(seg.id)||!Number.isFinite(seg.start)||!Number.isFinite(seg.end)||seg.end<=seg.start)throw Error("活動区間が正しくありません。");
    for(const tx of day.transactions) if(tx.label==="ランク凍結購入" && (tx.freezeDate!==nextDay(day.key)||!Number.isSafeInteger(tx.amount)||tx.amount>=0||!DarakuRank.ranks.some(r=>-tx.amount===r.freezeMinutes*60000))) throw Error("凍結購入データが正しくありません。");
    if(day.transactions.filter(t=>t.label==="ランク凍結購入").length>1)throw Error("凍結予約が重複しています。");
    if (day.closed && !Number.isFinite(day.closingBank)) throw Error("銀行残高が正しくありません。");
    previous=day.key;
  }
  if (restored.days.slice(0,-1).some(d=>!d.closed) || restored.days.at(-1).closed) throw Error("日付の状態が正しくありません。");
  if(restored.rankState!==undefined){const r=restored.rankState;const validDate=k=>typeof k==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(k)&&dayKey(dateFromKey(k))===k;if(!r||![r.rp,r.streak,r.peak].every(n=>Number.isSafeInteger(n)&&n>=0)||r.peak<r.rp||!validDate(r.startDate)||(r.lastDate!==null&&(!validDate(r.lastDate)||r.lastDate<r.startDate||r.lastDate>=restored.days.at(-1).key)))throw Error("ランク記録が正しくありません。");}
  return restored;
}

$("restore-backup").addEventListener("click", async () => {
  const file=$("import-backup").files?.[0];
  if (!file) { backupMessage("復元するJSONファイルを選択してください。");return; }
  if (file.size>20*1024*1024) { backupMessage("ファイルが大きすぎます（上限20MB）。");return; }
  let restored;
  try {
    restored=validateBackup(JSON.parse(await file.text()));
  } catch (error) {
    backupMessage(`復元できません：${error.message || "ファイルを確認してください。"}`);
    return;
  }
  if(!canEdit())return;
  const days=restored.days.length;
  if (!confirm(`バックアップ（${days}日分）から復元しますか？\n現在の活動記録・銀行残高・設定は上書きされます。\nまだバックアップしていない場合はキャンセルしてください。`)) return;
  try {
    // 保存に成功した場合だけメモリ上のデータも切り替える。
    localStorage.setItem(KEY,JSON.stringify(restored));
    data=restored;
    for(const d of data.days){d.segments??=[];d.sleepSegments??=[];d.sleepActive??=null;}
    synchronize();
    save();
    $("import-backup").value="";
    showPage("home");
    alert("復元が完了しました。活動記録・銀行残高・設定を読み込みました。");
  } catch (error) {
    backupMessage("復元に失敗しました。端末の保存容量を確認してください。");
  }
});


// PWA update prompt. All activity/bank records remain in localStorage.
if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    const notice = document.getElementById('update-notice');
    const nowButton = document.getElementById('update-now');
    const laterButton = document.getElementById('update-later');
    let waitingWorker = null;
    let dismissedWorker = null;
    let applyingUpdate = false;
    let hadController = Boolean(navigator.serviceWorker.controller);

    const offerUpdate = worker => {
      if (!worker || worker === dismissedWorker || applyingUpdate || !navigator.serviceWorker.controller) return;
      waitingWorker = worker;
      notice.hidden = false;
    };
    nowButton.addEventListener('click', () => {
      if (!waitingWorker) return;
      applyingUpdate = true;
      nowButton.disabled = true;
      nowButton.textContent = '更新中…';
      // Flush active timer data before reloading the page.
      try { synchronize(); save(); } catch (error) { console.warn('更新前の保存に失敗:', error); }
      waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    });
    laterButton.addEventListener('click', () => {
      dismissedWorker = waitingWorker;
      notice.hidden = true;
    });
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (applyingUpdate) window.location.reload();
    });

    try {
      const registration = await navigator.serviceWorker.register('./sw.js', {updateViaCache:'none'});
      const watchInstalling = worker => {
        if (!worker) return;
        worker.addEventListener('statechange', () => {
          if (worker.state === 'installed') offerUpdate(registration.waiting);
        });
      };
      offerUpdate(registration.waiting);
      watchInstalling(registration.installing);
      registration.addEventListener('updatefound', () => watchInstalling(registration.installing));
      // Check on opening, returning to app, and every 30 minutes while open.
      const check = () => { if (navigator.onLine) registration.update().catch(() => {}); };
      check();
      document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
      window.addEventListener('online', check);
      setInterval(check, 30 * 60 * 1000);
    } catch (error) {
      console.warn('オフライン機能の登録に失敗しました:', error);
    }
  });
}

// Stage 11C: explicit bridge; no automatic remote writes.
window.darakuCloudBridge = Object.freeze({
  snapshot(){ return structuredClone(data); },
  advance(){ if(canEdit()) synchronize(); },
  validate(backup){ return structuredClone(validateBackup(backup)); },
  fresh(config){ const now=Date.now(),key=dayKey(new Date(now)); const {wakeMinutes,goalMinutes,firstBudgetMinutes}=config; const wake=dateFromKey(key);wake.setHours(0,wakeMinutes,0,0); const max=Math.max(0,Math.floor((midnightMs(key)-Math.max(now,+wake))/60000)); if(now>+wake&&(!Number.isInteger(firstBudgetMinutes)||firstBudgetMinutes<0||firstBudgetMinutes>max))throw Error("初日の残り時間が変わりました。再設定してください。"); return {rankState:initialRankState(key),settings:{wakeMinutes,goalMinutes},activities:structuredClone(DEFAULT_ACTIVITIES),days:[{key,openingBank:0,activity:"堕落",activityStart:Math.max(now,+wake),wakeMinutes,goalMinutes,...(now>+wake&&Number.isInteger(firstBudgetMinutes)?{firstBudgetMinutes}:{}),totals:emptyTotals(),manualWithdrawn:0,transactions:[],closed:false,segments:[],sleepSegments:[],sleepActive:null}]}; },
  apply(backup){ const next=validateBackup(backup); const old=JSON.stringify(data); localStorage.setItem(KEY+"_before_cloud",old); localStorage.setItem(KEY,JSON.stringify(next)); data=structuredClone(next);  if($("settings-page").classList.contains("active")){const w=data.settings.wakeMinutes; $("wake-time").value=`${String(Math.floor(w/60)).padStart(2,"0")}:${String(w%60).padStart(2,"0")}`; $("goal-hours").value=Math.floor(data.settings.goalMinutes/60); $("goal-minutes").value=data.settings.goalMinutes%60; renderActivityEditor();} render(); }
});
