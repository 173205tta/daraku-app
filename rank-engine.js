/* Stage 1: pure rank calculations; no storage or app side effects. */
(function(root){
'use strict';
const names=['ROOKIE','BRONZE','SILVER','GOLD','EMERALD','DIAMOND','MASTER','ELYSIUM'];
const labels=['ルーキー','ブロンズ','シルバー','ゴールド','エメラルド','ダイヤモンド','マスター','エリュシオン'];
const goals=[30,90,180,240,300,360,480,600];
const freeze=[30,60,90,120,150,180,240,300];
const thresholds=[[0,100,200],[300,400,500],[600,700,800],[900,1000,1100],[1300,1500,1700],[2000,2300,2600],[3000,3500,4000],[5000]];
const costs=[[0,5,10],[15,18,20],[25,30,35],[40,50,60],[80,95,110],[130,150,170],[180,240,300],[350]];
const ranks=Object.freeze(thresholds.flatMap((row,t)=>row.map((minRP,d)=>Object.freeze({name:names[t],label:labels[t]+(t===7?'':['Ⅲ','Ⅱ','Ⅰ'][d]),tier:t,division:t===7?null:3-d,minRP,cost:costs[t][d],goalMinutes:goals[t],freezeMinutes:freeze[t]}))));
function integer(n,label){if(!Number.isSafeInteger(n)||n<0)throw new RangeError(label);return n;}
function rankFor(rp){integer(rp,'RP');return ranks.findLast(r=>rp>=r.minRP);}
function earnedRP(ms){integer(ms,'nonDecadentMs');const hour=3600000;let left=ms,weighted=0;for(const [length,rate] of [[3,10],[2,25],[3,40],[4,50],[Infinity,70]]){const part=Math.min(left,length*hour);weighted+=part*rate;left-=part;if(!left)break;}return Math.floor(weighted/hour);}
function streakBonus(days){integer(days,'streak');return days>=60?50:days>=30?40:days>=15?30:days>=8?20:days>=2?10:0;}
function settleDay({rp,streak=0,nonDecadentMs,frozen=false}){const before=rankFor(rp);integer(streak,'streak');integer(nonDecadentMs,'nonDecadentMs');if(typeof frozen!=='boolean')throw new TypeError('frozen');const achieved=nonDecadentMs>=before.goalMinutes*60000;const nextStreak=frozen?streak:achieved?streak+1:0;const earned=frozen?0:earnedRP(nonDecadentMs);const bonus=frozen?0:streakBonus(nextStreak);const cost=frozen?0:before.cost;const rawDelta=earned+bonus-cost;const nextRP=Math.max(0,rp+rawDelta);return {before,after:rankFor(nextRP),rp:nextRP,streak:nextStreak,achieved,earned,bonus,cost,rawDelta,delta:nextRP-rp,frozen};}
function settleRecord(state,key,ms,frozen=false){
 if(key<state.startDate || (state.lastDate && key<=state.lastDate))return state;
 const x=settleDay({rp:state.rp,streak:state.streak,nonDecadentMs:ms,frozen});
 return {...state,rp:x.rp,streak:x.streak,peak:Math.max(state.peak,x.rp),lastDate:key,lastResult:{date:key,earned:x.earned,bonus:x.bonus,cost:x.cost,delta:x.delta,frozen}};
}
// Hidden rank eligibility is separate from RP and never changes settlement amounts.
function hiddenActive(state,key){return state.rp>=5000 && typeof state.hiddenUntil==='string' && key<state.hiddenUntil && key>=state.hiddenSince;}
function updateHidden(state,key,ms,allowUnlock=true){
 const active=hiddenActive(state,key);
 if(allowUnlock && state.rp>=5000 && ms>16*3600000 && state.hiddenSince!==key){
  const d=new Date(key+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+7);
  return {...state,hiddenSince:key,hiddenUntil:d.toISOString().slice(0,10)};
 }
 if(!active && (state.hiddenUntil!=null || state.hiddenSince!=null))return {...state,hiddenSince:null,hiddenUntil:null};
 return state;
}
const api=Object.freeze({ranks,rankFor,earnedRP,streakBonus,settleDay,settleRecord,hiddenActive,updateHidden});if(typeof module==='object'&&module.exports)module.exports=api;else root.DarakuRank=api;
})(globalThis);
