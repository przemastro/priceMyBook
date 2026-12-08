import React,{useEffect,useImperativeHandle,useLayoutEffect,useRef,useState} from 'react';
import {AlertTriangle,CheckCircle2,Sparkles} from 'lucide-react';
import {conditions,photoRevision,applyAssessment,conditionInputRevision,requiredPhotoSlots} from './condition-analysis.js';
import {defectsList} from './domain.js';
import GuidedCondition from './GuidedCondition.jsx';
import {UsageSummary} from './AiUsage.jsx';

const fileData=blob=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Nie udało się odczytać zdjęcia.'));reader.readAsDataURL(blob);});
const slotLabels={front:'Okładka',back:'Tył książki',pages:'Wnętrze i kartki',spine:'Grzbiet',defect:'Uszkodzenia'};
const findingStates=[['present','Wada jest'],['absent','Brak śladów'],['not_visible','Nie oceniam']];

export default function ConditionAnalysis({photos,loaded,book,onApply,onManual,photoBusy,voiceRef,guided=false,aiFlow=false}){
 const [ready,setReady]=useState(null),[usage,setUsage]=useState(null),[consent,setConsent]=useState(aiFlow),[busy,setBusy]=useState(false),[error,setError]=useState(''),[result,setResult]=useState(null),[choice,setChoice]=useState('Dobry'),[message,setMessage]=useState('');
 const [guidedActive,setGuidedActive]=useState(false);
 const guidedControls=useRef(null);
 const control=useRef(null),revision=photoRevision(photos),bookRevision=conditionInputRevision(book);
 const scope=JSON.stringify([guided?null:revision,bookRevision,guided]);
 const previousScope=useRef(scope);
 useEffect(()=>{const c=new AbortController();fetch('/api/condition',{signal:c.signal}).then(async r=>{const d=await r.json();if(!r.ok)throw new Error(d.message);setReady(d.configured);setUsage(d.usage);}).catch(e=>{if(!c.signal.aborted){setReady(false);setError(e.message);}});return()=>c.abort();},[]);
 useLayoutEffect(()=>{
  setBusy(false);setGuidedActive(false);setResult(null);setMessage('');setError('');
  if(previousScope.current!==scope){previousScope.current=scope;setConsent(aiFlow);}
  return ()=>{control.current?.abort();control.current=null;};
 },[scope]);

 const visible=photos.filter(p=>!p.removed);
 const missing=requiredPhotoSlots.filter(slot=>!visible.some(photo=>photo.slot===slot));
 const stored=book.conditionAssessment;
 const blocked=busy||photoBusy?'Poczekaj, aż zakończy się bieżąca operacja.'
  :!loaded?'Poczekaj na wczytanie zdjęć.'
  :ready===null?'Sprawdzam dostępność analizy.'
  :!ready?'Analiza zdjęć jest niedostępna. Możesz ocenić stan ręcznie.'
  :usage?.available===false?'Limit analizy zdjęć jest wyczerpany. Możesz ocenić stan ręcznie.'
  :!guided&&missing.length?'Dodaj brakujące zdjęcia: '+missing.map(slot=>slotLabels[slot]).join(', ')+'. Możesz też ocenić stan ręcznie.'
  :!consent?'Potwierdź na ekranie zgodę na wysłanie zdjęć.':null;

 function describe(assessment){
  if(!assessment)return 'Brak wyniku analizy. '+(blocked||'Powiedz: przeanalizuj zdjęcia.');
  if(assessment.condition){
   const defects=assessment.findings.filter(f=>f.status==='present').map(f=>defectsList.find(([key])=>key===f.key)?.[1]).filter(Boolean);
   const unassessed=assessment.findings.filter(f=>f.status==='not_visible').map(f=>defectsList.find(([key])=>key===f.key)?.[1]).filter(Boolean);
   return 'Sugerowany stan: '+assessment.condition.toLowerCase()+'. '+(defects.length?'Widoczne wady: '+defects.join(', ')+'. ':'W pokazanych miejscach nie zauważyłem wad. ')+(unassessed.length?'Nie udało się ocenić: '+unassessed.join(', ')+'. ':'')+(aiFlow?'Powiedz: zatwierdź stan, albo podaj właściwy stan książki.':'Potwierdź lub popraw ocenę na ekranie.');
  }
  const retakes=assessment.photoChecks.filter(check=>check.status==='retake').map(check=>slotLabels[check.slot]);
  return retakes.length?'Powtórz wskazane zdjęcia: '+retakes.join(', ')+'.':'Zdjęcia nie wystarczą do oceny. Możesz ocenić stan ręcznie.';
 }

 async function analyze(voiceSignal, captures){
  const outcome=(text,retakes=[])=>captures?{text,retakes}:text;
  if(guided&&!captures)return 'Wybierz „Uruchom aparat” na ekranie, żeby rozpocząć oględziny.';
  if(blocked||control.current)return outcome(blocked||'Analiza już trwa.');
  const evidence=captures||visible;
  const controller=new AbortController();control.current=controller;
  const signal=voiceSignal?AbortSignal.any([controller.signal,voiceSignal]):controller.signal;
  setBusy(true);setError('');setResult(null);setMessage('');
  try{
   const images=await Promise.all(evidence.map(async p=>({slot:p.slot,data:await fileData(p.blob)})));
   signal.throwIfAborted();
   const response=await fetch('/api/condition',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({consent,photos:images}),signal});
   const data=await response.json();
   signal.throwIfAborted();
   if(control.current!==controller)return outcome('Pominięto wynik nieaktualnej analizy.');
   window.dispatchEvent(new Event('aestilibrum:notifications'));
   if(data.usage)setUsage(data.usage);
   if(!response.ok)throw new Error(data.message||'Analiza nie powiodła się.');
   setResult({...data,photoRevision:photoRevision(evidence)});setChoice(data.assessment.condition||'Dobry');
   const retakes=data.assessment.photoChecks.filter(check=>check.status==='retake'&&requiredPhotoSlots.includes(check.slot)).map(check=>check.slot);
   const text=captures&&retakes.length?data.assessment.photoChecks.filter(check=>retakes.includes(check.slot)).map(check=>slotLabels[check.slot]+': '+(check.issue||'Pokaż jeszcze raz.')).join(' '):describe(data.assessment);
   return outcome(text,retakes);
  }catch(error){
   if(signal.aborted||control.current!==controller)return outcome('Analiza została przerwana. Zachowano bieżącą ocenę stanu.');
   setError(error.message);return outcome(error.message+' Możesz ocenić stan ręcznie.');
  }finally{
   if(control.current===controller){control.current=null;setBusy(false);}
  }
 }

 useImperativeHandle(voiceRef,()=>({
  analyze,
  repeat:()=>guidedControls.current?.repeat()?'Powtarzam wskazane ujęcia.':'Nie ma ujęć do powtórzenia.',
  confirm: async condition=>{
   if(busy||!result?.assessment.sufficient||!result.assessment.condition)return 'Poczekaj na ocenę stanu albo powtórz wskazane ujęcia.';
   if(condition&&!conditions.includes(condition))return 'Podaj stan: jak nowy, bardzo dobry, dobry, przeciętny albo słaby.';
   if(!await apply(condition||choice))return 'Sprawdź komunikat przy ocenie stanu.';
   return 'Przechodzę do wyceny.';
  },
  describe:()=>describe(result?.assessment),
  help:()=>result?describe(result.assessment):blocked||(guided?'Wybierz „Uruchom aparat”, żeby rozpocząć oględziny.':'Powiedz: przeanalizuj zdjęcia. Możesz też ocenić stan ręcznie.')
 }));

 function changeFinding(key,status){
  setResult(current=>({...current,assessment:{...current.assessment,findings:current.assessment.findings.map(f=>f.key===key?{...f,status,manuallyAdjusted:true}:f)}}));
 }

 async function apply(finalChoice=choice){
  setBusy(true);setError('');
  try{
   const reviewed={...result.assessment,reviewedByUser:true};
   const next=applyAssessment(book,reviewed,result.photoRevision);next.condition=next.defects.missing?'Słaby':finalChoice;
   next.conditionAssessment={...next.conditionAssessment,model:result.model,analyzedAt:result.analyzedAt,...(guided?{source:'guided'}:{}),appliedCondition:next.condition,manuallyAdjusted:next.condition!==result.assessment.condition||reviewed.findings.some(f=>f.manuallyAdjusted)};
   await onApply(next,bookRevision);setMessage('Ocena i wybrane wady zostały zastosowane. Wycena uwzględni nowy stan.');return true;
  }catch(e){setError(e.message);}finally{setBusy(false);}
 }

 return <div className="photo-ai"><span className="eyebrow"><Sparkles size={16}/> Ocena stanu AI</span><h3>Przyjrzyjmy się Twojej książce.</h3>{!guided&&<p>Dodaj okładkę, grzbiet i wnętrze. AI sprawdzi zdjęcia, zaproponuje stan, a Ty poprawisz wynik kliknięciami.</p>}
 {ready===null?<p role="status">Sprawdzam dostępność analizy…</p>:ready===false?<div className="notice"><strong>{error?'Analiza AI niedostępna':'Usługa AI czeka na podłączenie'}</strong><br/>Możesz już przygotować zdjęcia i ocenić stan ręcznie.</div>:<><UsageSummary usage={usage} compact/>{!aiFlow&&<label className="defect-option"><input type="checkbox" checked={consent} disabled={busy||guidedActive} onChange={e=>setConsent(e.target.checked)}/><span>Wyślij {guided?'ujęcia z oględzin':'dodane, nieukryte zdjęcia'} do OpenAI w celu oceny stanu książki.</span></label>}{guided?<GuidedCondition controls={guidedControls} autoStart={aiFlow} key={scope} blocked={blocked} busy={busy} onActive={setGuidedActive} onAnalyze={(captures,signal)=>analyze(signal,captures)} onRestart={()=>{setResult(null);setError('');setMessage('');}}/>:<><button type="button" className="primary" disabled={!!blocked} onClick={()=>analyze()}><Sparkles size={18}/>{busy?'Analizuję…':'Przeanalizuj zdjęcia'}</button>{missing.length>0&&<p className="fineprint">Wymagane ujęcia: okładka, grzbiet oraz wnętrze i kartki.</p>}{busy&&control.current&&<button type="button" className="secondary" onClick={()=>control.current?.abort()}>Anuluj</button>}</>}</>}
 {error&&<p className="alert" role="alert">{error}</p>}{message&&<p className="notice" role="status">{message}</p>}
 {result&&<div className="condition-result">
  <h3>{result.assessment.condition?'Propozycja: '+result.assessment.condition:'Powtórz wskazane zdjęcia'}</h3><p>{result.assessment.summary}</p>
  <div className="photo-checks" aria-label="Jakość zdjęć">{result.assessment.photoChecks.map(check=><div className={'photo-check '+check.status} key={check.slot}>{check.status==='usable'?<CheckCircle2 size={18}/>:<AlertTriangle size={18}/>}<span><strong>{slotLabels[check.slot]}</strong><small>{check.status==='usable'?'Zdjęcie wystarczające':check.issue}</small></span></div>)}</div>
  <p className="fineprint">Czytelność obserwacji: {{low:'niska',medium:'średnia',high:'wysoka'}[result.assessment.confidence]}.</p>
  <h3>Sprawdź wykryte wady</h3><p className="fineprint">Kliknij, jeśli AI się pomyliło. Zastosujemy dokładnie zatwierdzone oznaczenia.</p>
  <div className="finding-list">{result.assessment.findings.map(f=>{const label=defectsList.find(([key])=>key===f.key)?.[1];return <fieldset className="finding-card" key={f.key}><legend>{label}</legend><div className="finding-choices">{findingStates.map(([status,text])=><button key={status} type="button" className={f.status===status?'finding-choice active':'finding-choice'} aria-pressed={f.status===status} disabled={busy} onClick={()=>changeFinding(f.key,status)}>{text}</button>)}</div><p className="fineprint">{f.evidence}</p></fieldset>;})}</div>
  {result.assessment.limitations.length>0&&<details><summary>Ograniczenia analizy</summary>{result.assessment.limitations.map((item,index)=><p className="fineprint" key={index}>{item}</p>)}</details>}
  {result.assessment.isBook&&result.assessment.sufficient&&result.assessment.condition&&<><fieldset className="choice-field"><legend>Wybierz końcowy stan</legend><div className="choice-grid">{conditions.map(v=><button key={v} type="button" className={choice===v?'choice active':'choice'} aria-pressed={choice===v} disabled={busy} onClick={()=>setChoice(v)}>{v}</button>)}</div></fieldset><button type="button" className="success" disabled={busy||photoBusy} onClick={()=>apply()}>Zastosuj ocenę i wady</button></>}
 </div>}
 {stored&&<p className="fineprint">Ostatnio zastosowano ocenę AI: {stored.appliedCondition} ({new Date(stored.appliedAt).toLocaleDateString('pl-PL')}). {stored.source!=='guided'&&stored.photoRevision!==revision?'Zdjęcia zmieniły się od analizy. ':''}{book.condition!==stored.appliedCondition?'Stan został później poprawiony ręcznie.':''}</p>}
 <p className="fineprint">Zdjęcia nie potwierdzą kompletności książki, zapachu ani niewidocznych wad. Wycena pozostaje szacunkiem.</p>{onManual&&<button type="button" className="secondary" disabled={busy} onClick={onManual}>Oceń lub popraw stan ręcznie</button>}</div>;
}
