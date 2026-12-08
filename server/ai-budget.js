import {isAppOwner} from './app-access.js';
import {quotaNotifications} from './notification-events.js';
export const AI_MODEL='gpt-4.1-mini';
export const AI_MONTHLY_LIMIT_MICRO_USD=5_000_000;
export const AI_REQUEST_RESERVATION_MICRO_USD=50_000;
export const AI_DAILY_LIMIT=20;
export const AI_USER_MONTHLY_LIMIT=100;

const meterKey=(kind,owner,period)=>`ai:${kind}:${owner}:${period}`;
const value=async(db,key)=>Number((await db.prepare('SELECT used FROM amazon_usage WHERE meter_key=?').bind(key).first())?.used||0);
const legacyGlobal=async(db,kind,month)=>Number((await db.prepare('SELECT COALESCE(SUM(used),0) AS total FROM amazon_usage WHERE substr(meter_key,1,?)=? AND substr(meter_key,-7)=?').bind(('ai:'+kind+':').length,'ai:'+kind+':',month).first())?.total||0);
const periods=now=>{const date=new Date(now),day=date.toISOString().slice(0,10),month=day.slice(0,7);return {day,month,dailyResetsAt:new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth(),date.getUTCDate()+1)).toISOString(),monthlyResetsAt:new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,1)).toISOString()};};
export const isAiBudgetAdmin=isAppOwner;
export function aiViewerMessage(message,request,env){
 if(isAiBudgetAdmin(request,env))return message;
 return /USD|środk|budżet|wydatk|saldo|klucz.*OpenAI|OpenAI.*klucz/i.test(message)?'Funkcje AI są chwilowo niedostępne. Spróbuj później.':message;
}
export function responseCostMicroUsd(usage={}){
 const input=Math.max(0,Number(usage.input_tokens)||0),cached=Math.min(input,Math.max(0,Number(usage.input_tokens_details?.cached_tokens)||0)),output=Math.max(0,Number(usage.output_tokens)||0);
 return Math.ceil((input-cached)*.4+cached*.1+output*1.6);
}
export async function aiUsageStatus(db,owner,now){
 const {day,month,dailyResetsAt,monthlyResetsAt}=periods(now),prefix=`ai:daily:${owner}:`;
 const [global,own,oldCost,oldDaily,oldMonthly,input,cached,output,analyses,assistantQuestions]=await Promise.all([
  db.prepare('SELECT COALESCE(SUM(cost),0) AS cost,COALESCE(SUM(CASE WHEN feature=\'voice_live\' THEN cost END),0) AS voice_cost,COALESCE(SUM(CASE WHEN feature=\'condition\' THEN cost END),0) AS photo_cost,COALESCE(SUM(CASE WHEN feature=\'assistant\' THEN cost END),0) AS assistant_cost,COALESCE(SUM(input_tokens),0) AS input,COALESCE(SUM(cached_tokens),0) AS cached,COALESCE(SUM(output_tokens),0) AS output,COALESCE(SUM(CASE WHEN feature=\'condition\' AND completed=1 THEN 1 ELSE 0 END),0) AS analyses,COALESCE(SUM(CASE WHEN feature=\'assistant\' AND completed=1 THEN 1 ELSE 0 END),0) AS questions FROM ai_requests WHERE month=?').bind(month).first(),
  db.prepare('SELECT COUNT(*) AS monthly,COALESCE(SUM(CASE WHEN day=? THEN 1 ELSE 0 END),0) AS daily FROM ai_requests WHERE owner=? AND month=?').bind(day,owner,month).first(),
  legacyGlobal(db,'cost',month),value(db,meterKey('daily',owner,day)),
  db.prepare('SELECT COALESCE(SUM(used),0) AS total FROM amazon_usage WHERE substr(meter_key,1,?)=? AND substr(meter_key,-10,7)=?').bind(prefix.length,prefix,month).first(),
  legacyGlobal(db,'input',month),legacyGlobal(db,'cached',month),legacyGlobal(db,'output',month),legacyGlobal(db,'condition',month),legacyGlobal(db,'assistant',month)
 ]);
 const cost=oldCost+global.cost,dailyUsed=oldDaily+own.daily,monthlyUsed=Number(oldMonthly?.total||0)+own.monthly;
 return {model:AI_MODEL,limitUsd:5,usedUsd:cost/1e6,costsUsd:{voice:global.voice_cost/1e6,photos:global.photo_cost/1e6,assistant:global.assistant_cost/1e6,other:(cost-global.voice_cost-global.photo_cost-global.assistant_cost)/1e6},remainingUsd:Math.max(0,AI_MONTHLY_LIMIT_MICRO_USD-cost)/1e6,inputTokens:input+global.input,cachedInputTokens:cached+global.cached,outputTokens:output+global.output,analyses:analyses+global.analyses,assistantQuestions:assistantQuestions+global.questions,dailyUsed,dailyLimit:AI_DAILY_LIMIT,dailyRemaining:Math.max(0,AI_DAILY_LIMIT-dailyUsed),monthlyUsed,monthlyLimit:AI_USER_MONTHLY_LIMIT,monthlyRemaining:Math.max(0,AI_USER_MONTHLY_LIMIT-monthlyUsed),dailyResetsAt,monthlyResetsAt,resetsAt:monthlyResetsAt,available:dailyUsed<AI_DAILY_LIMIT&&monthlyUsed<AI_USER_MONTHLY_LIMIT&&cost<=AI_MONTHLY_LIMIT_MICRO_USD-AI_REQUEST_RESERVATION_MICRO_USD};
}
export async function aiUsageForViewer(db,request,env,now){
 const status=await aiUsageStatus(db,request.headers.get('oai-authenticated-user-id'),now),canViewCosts=isAiBudgetAdmin(request,env);
 if(canViewCosts)return {...status,canViewCosts:true};
 const {dailyUsed,dailyLimit,dailyRemaining,monthlyUsed,monthlyLimit,monthlyRemaining,dailyResetsAt,monthlyResetsAt,available}=status;
 return {canViewCosts:false,dailyUsed,dailyLimit,dailyRemaining,monthlyUsed,monthlyLimit,monthlyRemaining,dailyResetsAt,monthlyResetsAt,available};
}
export async function safeAiUsageForViewer(request,env,now){
 if(!env.DB||!request.headers.get('oai-authenticated-user-id'))return null;
 try{return await aiUsageForViewer(env.DB,request,env,now);}catch{return null;}
}
export async function reserveAiRequest(db,owner,now,feature='assistant',reservationCost=AI_REQUEST_RESERVATION_MICRO_USD){
 const {day,month}=periods(now),prefix=`ai:daily:${owner}:`,id=crypto.randomUUID();
 // One SQLite statement makes all three limits atomic across users and features.
 // Old meters remain read-only and contribute to this month's totals.
 const inserted=await db.prepare(`INSERT INTO ai_requests(id,owner,month,day,cost,feature)
 SELECT ?,?,?,?,?,? WHERE
 (SELECT COALESCE(SUM(cost),0) FROM ai_requests WHERE month=?) +
 (SELECT COALESCE(SUM(used),0) FROM amazon_usage WHERE substr(meter_key,1,8)='ai:cost:' AND substr(meter_key,-7)=?) <= ? AND
 (SELECT COUNT(*) FROM ai_requests WHERE owner=? AND day=?) + COALESCE((SELECT used FROM amazon_usage WHERE meter_key=?),0) < ? AND
 (SELECT COUNT(*) FROM ai_requests WHERE owner=? AND month=?) +
 (SELECT COALESCE(SUM(used),0) FROM amazon_usage WHERE substr(meter_key,1,?)=? AND substr(meter_key,-10,7)=?) < ? RETURNING id`).bind(id,owner,month,day,reservationCost,feature,month,month,AI_MONTHLY_LIMIT_MICRO_USD-reservationCost,owner,day,meterKey('daily',owner,day),AI_DAILY_LIMIT,owner,month,prefix.length,prefix,month,AI_USER_MONTHLY_LIMIT).first();
 if(!inserted){
  const status=await aiUsageStatus(db,owner,now);
  const message=status.dailyRemaining===0?`Dzienny limit ${AI_DAILY_LIMIT} wywołań AI został wykorzystany.`:status.monthlyRemaining===0?`Miesięczny limit ${AI_USER_MONTHLY_LIMIT} wywołań AI został wykorzystany.`:'Globalny budżet AI 5 USD jest wykorzystany lub zarezerwowany. Nowe wywołania są wstrzymane.';
  throw Object.assign(new Error(message),{status:429});
 }
 try{await quotaNotifications(db,owner,await aiUsageStatus(db,owner,now),now);}catch{console.error('notification_quota_failed');}
 return {id,month};
}
export async function finalizeAiRequest(db,owner,reservation,feature,usage={},additionalCost=0){
 const cost=responseCostMicroUsd(usage)+additionalCost;
 await db.prepare('UPDATE ai_requests SET cost=?,input_tokens=?,cached_tokens=?,output_tokens=?,completed=1 WHERE id=? AND owner=? AND feature=? AND completed=0 RETURNING id').bind(cost,Number(usage.input_tokens)||0,Number(usage.input_tokens_details?.cached_tokens)||0,Number(usage.output_tokens)||0,reservation.id,owner,feature).first();
 return cost;
}
