import {getFunctions,httpsCallable} from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-functions.js';
import {auth,db,firebaseApp} from './firebase-prod.js';
import {onAuthStateChanged,signInWithEmailAndPassword,createUserWithEmailAndPassword,signOut,EmailAuthProvider,reauthenticateWithCredential} from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js';
import {doc,getDocFromServer,runTransaction} from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js';
const $=id=>document.getElementById(id), bridge=()=>window.darakuCloudBridge;
const canon=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const DEVICE='daraku_sync_device_v2', JOURNAL='daraku_sync_journal_v2';
const device=localStorage.getItem(DEVICE)||crypto.randomUUID();localStorage.setItem(DEVICE,device);
let deleting=false;
let user=null,base=null,busy=false,conflict=false,epoch=0,ready=false,timer=null;
const status=t=>$('cloud-status').textContent=t;
const result=t=>$('cloud-result').textContent=t;
const ref=()=>doc(db,'darakuSyncV1',user.uid);
const snapshot=()=>bridge().snapshot();
const dirty=()=>!!base&&canon(snapshot())!==base.hash;
const pack=(data,owner)=>({format:'daraku-countdown-backup',version:1,exportedAt:new Date().toISOString(),data,operationDevice:owner});
function gate(v){window.darakuCanEdit=!!v;}
function rankSyncStatus(){
 const el=$('cloud-rank-status');if(!el)return;
 if(!user||!base){el.textContent='ランク同期：接続確認待ち';return;}
 const remote=window.darakuConfirmedData?.rankState;
 const local=snapshot().rankState;
 const describe=r=>r?`${r.rp} RP / 連続 ${r.streak}日 / 最高 ${r.peak} RP / 最終精算 ${r.lastDate||'未精算'}`:'未初期化';
 el.textContent=`クラウド確認済み（rev ${base.revision}）：${describe(remote)}\n端末：${describe(local)}${conflict?' / 競合':dirty()?' / 未同期あり':''}`;
}
function ui(){ $('cloud-delete').disabled=!user||busy||deleting||!navigator.onLine; $('cloud-pull').hidden=!conflict;$('cloud-push').hidden=!conflict;$('cloud-init').hidden=!!window.darakuCanEdit; $('cloud-refresh').disabled=!user||busy;$('cloud-init').disabled=!user||busy||!ready||conflict||window.darakuCanEdit||!navigator.onLine;$('cloud-pull').disabled=!user||busy||!conflict||!navigator.onLine;$('cloud-push').disabled=!user;$('cloud-logout').disabled=!user||busy||dirty();$('cloud-register').disabled=!!user||busy; rankSyncStatus(); }
function remember(d){window.darakuConfirmedData=structuredClone(d.backup.data);base={uid:user.uid,revision:d.revision,hash:canon(d.backup.data),owner:d.backup.operationDevice||null};localStorage.setItem(JOURNAL,JSON.stringify(base));}
function read(s){if(!s.exists())throw Error('クラウド初期記録がありません');const d=s.data();if(d.ownerUid!==user.uid||d.format!=='daraku-sync-v1'||!Number.isSafeInteger(d.revision)||d.revision<1)throw Error('クラウド形式不正');bridge().validate(d.backup);return d;}
function adopt(d){gate(false);bridge().apply(d.backup);remember(d);conflict=false;gate(base.owner===device);if(window.darakuCanEdit)bridge().advance();}
function matches(d,b){return d.revision===b.revision&&canon(d.backup.data)===b.hash&&(d.backup.operationDevice||null)===b.owner;}
function fail(t){conflict=true;gate(false);status('競合：操作停止');result(t+'。未同期記録をJSON保存してから解消してください。');}
function schedule(){clearTimeout(timer);timer=setTimeout(()=>sync(),300);}
// 初期記録がないアカウントだけ、クラウド作成前に設定を入力する。
function onboarding(){
 const dialog=$('onboarding'),form=$('onboarding-form');
 return new Promise(resolve=>{
  const duration=n=>`${Math.floor(n/60)}時間${n%60}分`;
  const readForm=()=>{
   const now=new Date(),end=new Date(now);end.setHours(24,0,0,0);
   const [h,m]=$('ob-wake').value.split(':').map(Number),wakeMinutes=h*60+m;
   const goalMinutes=Number($('ob-gh').value)*60+Number($('ob-gm').value);
   const enteredBudget=Number($('ob-fh').value)*60+Number($('ob-fm').value);
   const wake=new Date(now);wake.setHours(h,m,0,0);
   const special=+now>+wake; $('ob-special').hidden=!special; for(const id of ['ob-fh','ob-fm'])$(id).disabled=!special; const firstBudgetMinutes=special?enteredBudget:undefined;
   const limit=Math.max(0,Math.floor((+end-Math.max(+now,+wake))/60000));
   $('ob-normal').textContent=Number.isFinite(wakeMinutes)&&goalMinutes<=1440-wakeMinutes?duration(1440-wakeMinutes-goalMinutes):'設定を確認';
   $('ob-clock').textContent=`現在 ${now.toLocaleTimeString('ja-JP',{hour:'2-digit',minute:'2-digit'})} ／ 0:00まで約${duration(Math.floor((end-now)/60000))}`;
   $('ob-limit').textContent=`設定上限：${duration(limit)}`+(+now<+wake?'（起床までは通常の睡眠モード）':'');
   return {wakeMinutes,goalMinutes,firstBudgetMinutes,limit};
  };
  const update=()=>readForm();
  const cancel=e=>e.preventDefault();
  const clock=setInterval(update,1000);
  form.addEventListener('input',update);dialog.addEventListener('cancel',cancel);
  form.onsubmit=e=>{
   e.preventDefault();if(!form.reportValidity())return;
   const c=readForm();
   if(!Number.isInteger(c.wakeMinutes)||c.goalMinutes>1440-c.wakeMinutes){$('ob-error').textContent='非堕落目標は起床から0:00までの時間以内にしてください。';return;}
   if(c.firstBudgetMinutes!==undefined&&c.firstBudgetMinutes>c.limit){$('ob-error').textContent='今日の堕落時間を設定上限以内にしてください。';return;}
   clearInterval(clock);form.removeEventListener('input',update);dialog.removeEventListener('cancel',cancel);form.onsubmit=null;dialog.close();resolve(c);
  };
  $('ob-error').textContent='';update();dialog.showModal();
 });
}
async function sync(mode='normal'){
 if(!user||busy||deleting||!bridge())return;busy=true;ui();const e=epoch,r=ref(),uid=user.uid;const current=()=>{if(e!==epoch||user?.uid!==uid)throw Error('認証変更');};
 try{
  const remote=await getDocFromServer(r);current();
  if(!remote.exists()){
   if(base||conflict){fail('クラウド初期記録がありません');return;}
   gate(false);
   const config=await onboarding();current();
   const backup=pack(bridge().fresh(config),device);bridge().validate(backup);
   await runTransaction(db,async tx=>{const existing=await tx.get(r);current();if(!existing.exists())tx.set(r,{ownerUid:uid,format:'daraku-sync-v1',revision:1,backup,createdAt:new Date().toISOString()});});
   current();const initial=read(await getDocFromServer(r));current();adopt(initial);ready=true;status((window.darakuCanEdit?'操作端末':'閲覧端末')+' / 同期済み');result('初期記録を確認しました');return;
  }
  const d=read(remote);ready=true;
  if(mode==='discard'){adopt(d);result('クラウド記録を適用しました');}
  else if(conflict){return;}
  else if(mode==='take'){
   if(dirty())throw Error('未同期記録があります');gate(false);
   const backup=pack(d.backup.data,device);
   await runTransaction(db,async tx=>{const x=read(await tx.get(r));current();if(x.revision!==d.revision||canon(x.backup)!==canon(d.backup))throw Error('操作端末切替競合');tx.update(r,{revision:d.revision+1,backup});});current();adopt({...d,revision:d.revision+1,backup});result('操作端末に設定しました');
  }else if(base&&dirty()){
   if(base.owner!==device){fail('別端末の記録とローカル記録が異なります');return;}
   if(!matches(d,base)){
    if(d.backup.operationDevice===device&&canon(d.backup.data)===canon(snapshot())){remember(d);gate(true);}
    else {fail('クラウドが先に更新されました');return;}
   }else{
    const backup=pack(snapshot(),device),expected={...base};bridge().validate(backup);
    if(new TextEncoder().encode(JSON.stringify(backup)).length>700000)throw Error('記録容量上限に近づきました');
    await runTransaction(db,async tx=>{const x=read(await tx.get(r));current();if(!matches(x,expected))throw Error('保存競合');tx.update(r,{revision:expected.revision+1,backup});});current();remember({...d,revision:expected.revision+1,backup});gate(true);
   }
  }else if(!base||!matches(d,base)){adopt(d);}
  else {window.darakuConfirmedData=structuredClone(d.backup.data);gate(base.owner===device);}
  status((window.darakuCanEdit?'操作端末':'閲覧端末')+(dirty()?' / 未同期あり':' / 同期済み'));
 }catch(err){if(e!==epoch)return;const code=err.code||'';if(/競合|容量|形式|初期記録|未同期/.test(err.message)||code==='permission-denied'){fail(err.message);}else{gate(!conflict&&base?.uid===uid&&base?.owner===device);status(window.darakuCanEdit?'オフライン・端末に保存中':'接続待ち・閲覧のみ');result(code||err.message);}}
 finally{busy=false;ui();}
}
if(firebaseApp.options.projectId!=='daraku-app')throw Error('本番接続先ではありません');
$('cloud-register').onclick=async()=>{const f=$('cloud-login');if(!f.reportValidity())return;const email=$('cloud-email').value.trim(),password=$('cloud-password').value;if(password.length<6){result('パスワードは6文字以上にしてください');return;}if(!confirm('新規アカウントを作成しますか？ 新しい記録で開始します。'))return;try{await createUserWithEmailAndPassword(auth,email,password);}catch(err){result(err.code||err.message);}finally{$('cloud-password').value='';}};
$('cloud-login').onsubmit=async e=>{e.preventDefault();try{await signInWithEmailAndPassword(auth,$('cloud-email').value.trim(),$('cloud-password').value);}catch(err){result(err.code||err.message);}finally{$('cloud-password').value='';}};
onAuthStateChanged(auth,u=>{epoch++;gate(false);window.darakuConfirmedData=null;user=u;base=null;ready=false;conflict=false;$('cloud-login').hidden=!!u;if(u){try{const j=JSON.parse(localStorage.getItem(JOURNAL));if(j?.uid===u.uid)base=j;else if(j&&canon(snapshot())!==j.hash){fail('別アカウントの未同期記録があります');}}catch{} if(!conflict)status('接続確認中');sync();}else status('未ログイン・操作停止');ui();});
$('cloud-refresh').onclick=()=>sync();
$('cloud-init').onclick=()=>{if(confirm('この端末を操作端末にしますか？ 前の端末の未同期記録がある場合は先に同期してください。'))sync('take');};
$('cloud-pull').onclick=()=>{if(confirm('未同期記録は上書きされます。JSON保存済みですか？'))sync('discard');};
$('cloud-push').onclick=()=>{const blob=new Blob([JSON.stringify(pack(snapshot(),device),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='daraku-unsynced-'+Date.now()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);};
$('cloud-logout').onclick=async()=>{if(dirty())return;gate(false);await signOut(auth);};
window.addEventListener('daraku-local-save',()=>{if(window.darakuCanEdit){ui();schedule();}});
window.addEventListener('storage',e=>{if(e.key===JOURNAL||e.key==='daraku_app_bank_v1'){gate(false);conflict=true;status('別タブの変更を検知・操作停止');result('他のタブを閉じ、必要ならJSON保存後にクラウドを採用してください。');ui();}});
window.addEventListener('online',()=>sync());document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync();});setInterval(()=>sync(),5000);ui();

$('cloud-delete').onclick=async()=>{
 if(!user||busy||deleting||!navigator.onLine)return;
 const u=user;
 if(!confirm('すべてのクラウド記録とフレンド情報を永久に削除します。続けますか？'))return;
 const password=prompt('本人確認のためパスワードを入力してください');if(password===null)return;
 if(!confirm('本当に削除しますか？ 元に戻せません。'))return;
 deleting=true;gate(false);window.darakuDeleting=true;ui();
 try{
  await reauthenticateWithCredential(u,EmailAuthProvider.credential(u.email,password));
  await u.getIdToken(true);
  const call=httpsCallable(getFunctions(firebaseApp,'asia-northeast1'),'deleteDarakuAccount',{timeout:310000});
  const response=await call();if(!response.data?.deleted)throw Error('削除結果を確認できません');
  for(const k of ['daraku_app_bank_v1','daraku_app_bank_v1_before_cloud','daraku_timer_v3',JOURNAL])localStorage.removeItem(k);
  await signOut(auth);location.reload();
 }catch(e){result('削除未確認：'+(e.code||e.message)+'。通信を確認し、同じアカウントで再試行してください。');}
 finally{deleting=false;window.darakuDeleting=false;ui();}
};
