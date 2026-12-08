import {useState,useRef,useEffect,useCallback} from 'react';
import {libraryRequest} from './data.js';
import {readJourney} from './journey-state.js';
const endpoint='/api/library/draft';
export function useDraftSync(owner,inactive){
 const [saved,setSaved]=useState(null),[status,setStatus]=useState(''),[problem,setProblem]=useState(false);
 const context=useRef(null),inactiveRef=useRef(inactive);inactiveRef.current=inactive;
 const flush=useCallback(async()=>{
  const ctx=context.current;if(!ctx?.ready||ctx.running||!ctx.pending||ctx.blocked)return false;
  clearTimeout(ctx.timer);ctx.running=true;setStatus('Zapisuję szkic na koncie…');
  try{
   while(ctx.pending&&context.current===ctx){
    const sent=ctx.pending;const result=await libraryRequest(endpoint,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({draft:sent.draft,expectedRevision:ctx.revision})});
    if(context.current!==ctx)return false;ctx.revision=result.revision;localStorage.setItem(ctx.key+'.revision',String(ctx.revision));
    if(ctx.pending===sent){ctx.pending=null;localStorage.removeItem(ctx.pendingKey);}else localStorage.setItem(ctx.pendingKey,JSON.stringify({revision:ctx.revision}));
   }
   setProblem(false);setStatus('Szkic zapisany na koncie.');return true;
  }catch(error){if(context.current===ctx){ctx.blocked=true;setProblem(true);setStatus(error.message+' Kopia na tym urządzeniu pozostaje zachowana.');}return false;}
  finally{ctx.running=false;}
 },[]);
 const refresh=useCallback(async(force=false)=>{
  const ctx=context.current;if(!ctx||ctx.running)return;
  try{
   const result=await libraryRequest(endpoint);if(context.current!==ctx)return;
   if(ctx.pending&&!force){
    if(ctx.revision!==result.revision){ctx.blocked=true;setProblem(true);setStatus('Szkic na koncie ma inną wersję. Zachowano lokalne zmiany.');return;}
    ctx.ready=true;ctx.blocked=false;await flush();return;
   }
   ctx.revision=result.revision;ctx.ready=true;ctx.blocked=false;ctx.pending=null;localStorage.removeItem(ctx.pendingKey);localStorage.setItem(ctx.key+'.revision',String(ctx.revision));
   if(result.draft)localStorage.setItem(ctx.key,JSON.stringify(result.draft));else localStorage.removeItem(ctx.key);
   setSaved(result.draft);setProblem(false);setStatus(result.draft?'Szkic wczytany z konta.':'');
  }catch(error){if(context.current===ctx){setProblem(true);setStatus('Szkic pozostaje na urządzeniu. '+error.message);}}
 },[flush]);
 useEffect(()=>{
  if(!owner)return;const key='aestilibrum.journey.'+owner,pendingKey=key+'.pending';
  const ctx={key,pendingKey,revision:0,ready:false,running:false,blocked:false,pending:null,timer:null};context.current=ctx;
  const local=readJourney(localStorage,owner);setSaved(local);
  try{const meta=JSON.parse(localStorage.getItem(pendingKey));if(meta&&Number.isSafeInteger(meta.revision)){ctx.revision=meta.revision;ctx.pending={draft:local};}}catch{}
  // Preserve an existing device-only journey when the cloud slot is empty.
  (async()=>{try{
   const result=await libraryRequest(endpoint);if(context.current!==ctx)return;
   if(ctx.pending){ctx.ready=true;if(ctx.revision!==result.revision){ctx.blocked=true;setProblem(true);setStatus('Szkic na koncie zmienił się. Lokalna kopia czeka na decyzję.');}else await flush();}
   else{ctx.revision=result.revision;ctx.ready=true;const previouslySynced=localStorage.getItem(key+'.revision')!==null;localStorage.setItem(key+'.revision',String(ctx.revision));if(!result.draft&&local&&!previouslySynced&&result.revision===0){ctx.pending={draft:local};localStorage.setItem(pendingKey,JSON.stringify({revision:ctx.revision}));await flush();}else{setSaved(result.draft);if(result.draft)localStorage.setItem(key,JSON.stringify(result.draft));else localStorage.removeItem(key);setStatus(result.draft?'Szkic wczytany z konta.':'');}}
  }catch(error){if(context.current===ctx){setProblem(true);setStatus('Nie udało się pobrać szkicu. '+error.message);}}})();
  const focus=()=>{if(inactiveRef.current)refresh();},visibility=()=>{if(document.visibilityState==='hidden')flush();};window.addEventListener('focus',focus);window.addEventListener('online',focus);document.addEventListener('visibilitychange',visibility);
  return()=>{clearTimeout(ctx.timer);window.removeEventListener('focus',focus);window.removeEventListener('online',focus);document.removeEventListener('visibilitychange',visibility);if(context.current===ctx)context.current=null;};
 },[owner,flush,refresh]);
 const update=useCallback(value=>{
  const ctx=context.current;if(!ctx)return;
  try{
   if(value)localStorage.setItem(ctx.key,JSON.stringify(value));else localStorage.removeItem(ctx.key);
   localStorage.setItem(ctx.pendingKey,JSON.stringify({revision:ctx.revision}));ctx.pending={draft:value};setSaved(value);
   clearTimeout(ctx.timer);ctx.timer=setTimeout(flush,650);if(!ctx.blocked)setStatus('Szkic czeka na synchronizację…');
  }catch{setProblem(true);setStatus('Brak miejsca na lokalną kopię szkicu. Nie zamykaj aplikacji.');}
 },[flush]);
 async function finish(){
  const ctx=context.current;if(!ctx?.ready||ctx.running||ctx.blocked){setProblem(true);setStatus('Poczekaj na zapis lub rozwiąż konflikt szkicu przed zakończeniem.');return false;}
  update(null);return flush();
 }
 async function keepLocal(){
  const ctx=context.current;if(!ctx||ctx.running)return;
  try{
   const result=await libraryRequest(endpoint);if(context.current!==ctx)return;
   ctx.revision=result.revision;ctx.ready=true;ctx.blocked=false;
   if(!ctx.pending)ctx.pending={draft:readJourney(localStorage,owner)};
   localStorage.setItem(ctx.pendingKey,JSON.stringify({revision:ctx.revision}));await flush();
  }catch(error){if(context.current===ctx){setProblem(true);setStatus(error.message);}}
 }
 return {saved,status,problem,update,finish,keepLocal,reload:()=>refresh(true),retry:()=>refresh(false)};
}
