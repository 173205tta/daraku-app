import {auth,db,firebaseApp} from './firebase-prod.js';
import {onAuthStateChanged,signInWithEmailAndPassword,signOut} from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-auth.js';
import {doc,getDocFromServer,runTransaction} from 'https://www.gstatic.com/firebasejs/12.6.0/firebase-firestore.js';
const $=id=>document.getElementById(id), bridge=()=>window.darakuCloudBridge;
const canon=x=>JSON.stringify(x,(_,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v);
const DEVICE='daraku_sync_device_v2', JOURNAL='daraku_sync_journal_v2';
const device=localStorage.getItem(DEVICE)||crypto.randomUUID();localStorage.setItem(DEVICE,device);
let user=null,base=null,busy=false,conflict=false,epoch=0,ready=false,timer=null;
const status=t=>$('cloud-status').textContent=t;
const result=t=>$('cloud-result').textContent=t;
const ref=()=>doc(db,'darakuSyncV1',user.uid);
const snapshot=()=>bridge().snapshot();
const dirty=()=>!!base&&canon(snapshot())!==base.hash;
const pack=(data,owner)=>({format:'daraku-countdown-backup',version:1,exportedAt:new Date().toISOString(),data,operationDevice:owner});
function gate(v){window.darakuCanEdit=!!v;}
function ui(){ $('cloud-refresh').disabled=!user||busy;$('cloud-init').disabled=!user||busy||!ready||conflict||window.darakuCanEdit||!navigator.onLine;$('cloud-pull').disabled=!user||busy||!conflict||!navigator.onLine;$('cloud-push').disabled=!user;$('cloud-logout').disabled=!user||busy||dirty(); }
function remember(d){base={uid:user.uid,revision:d.revision,hash:canon(d.backup.data),owner:d.backup.operationDevice||null};localStorage.setItem(JOURNAL,JSON.stringify(base));}
function read(s){if(!s.exists())throw Error('クラウド初期記録がありません');const d=s.data();if(d.ownerUid!==user.uid||d.format!=='daraku-sync-v1'||!Number.isSafeInteger(d.revision)||d.revision<1)throw Error('クラウド形式不正');bridge().validate(d.backup);return d;}
function adopt(d){gate(false);bridge().apply(d.backup);remember(d);conflict=false;gate(base.owner===device);}
function matches(d,b){return d.revision===b.revision&&canon(d.backup.data)===b.hash&&(d.backup.operationDevice||null)===b.owner;}
function fail(t){conflict=true;gate(false);status('競合：操作停止');result(t+'。未同期記録をJSON保存してから解消してください。');}
function schedule(){clearTimeout(timer);timer=setTimeout(()=>sync(),300);}
async function sync(mode='normal'){
 if(!user||busy||!bridge())return;busy=true;ui();const e=epoch,r=ref(),uid=user.uid;const current=()=>{if(e!==epoch||user?.uid!==uid)throw Error('認証変更');};
 try{
  const d=read(await getDocFromServer(r));current();ready=true;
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
  else gate(base.owner===device);
  status((window.darakuCanEdit?'操作端末':'閲覧端末')+' / revision: '+base.revision+(dirty()?' / 未同期あり':' / 同期済み'));
 }catch(err){if(e!==epoch)return;const code=err.code||'';if(/競合|容量|形式|初期記録|未同期/.test(err.message)||code==='permission-denied'){fail(err.message);}else{gate(!conflict&&base?.uid===uid&&base?.owner===device);status(window.darakuCanEdit?'オフライン・端末に保存中':'接続待ち・閲覧のみ');result(code||err.message);}}
 finally{busy=false;ui();}
}
if(firebaseApp.options.projectId!=='daraku-app')throw Error('本番接続先ではありません');
$('cloud-login').onsubmit=async e=>{e.preventDefault();try{await signInWithEmailAndPassword(auth,$('cloud-email').value.trim(),$('cloud-password').value);}catch(err){result(err.code||err.message);}finally{$('cloud-password').value='';}};
onAuthStateChanged(auth,u=>{epoch++;gate(false);user=u;base=null;ready=false;conflict=false;$('cloud-login').hidden=!!u;if(u){try{const j=JSON.parse(localStorage.getItem(JOURNAL));if(j?.uid===u.uid)base=j;else if(j&&canon(snapshot())!==j.hash){fail('別アカウントの未同期記録があります');}}catch{} status('接続確認中');sync();}else status('未ログイン・操作停止');ui();});
$('cloud-refresh').onclick=()=>sync();
$('cloud-init').onclick=()=>{if(confirm('この端末を操作端末にしますか？ 前の端末の未同期記録がある場合は先に同期してください。'))sync('take');};
$('cloud-pull').onclick=()=>{if(confirm('未同期記録は上書きされます。JSON保存済みですか？'))sync('discard');};
$('cloud-push').onclick=()=>{const blob=new Blob([JSON.stringify(pack(snapshot(),device),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='daraku-unsynced-'+Date.now()+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);};
$('cloud-logout').onclick=async()=>{if(dirty())return;gate(false);await signOut(auth);};
window.addEventListener('daraku-local-save',()=>{if(window.darakuCanEdit){ui();schedule();}});
window.addEventListener('storage',e=>{if(e.key===JOURNAL||e.key==='daraku_app_bank_v1'){gate(false);conflict=true;status('別タブの変更を検知・操作停止');result('他のタブを閉じ、必要ならJSON保存後にクラウドを採用してください。');ui();}});
window.addEventListener('online',()=>sync());document.addEventListener('visibilitychange',()=>{if(!document.hidden)sync();});setInterval(()=>sync(),5000);ui();
