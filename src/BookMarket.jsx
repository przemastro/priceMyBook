import React,{useEffect,useRef,useState} from 'react';
import {validIsbn,isbn13} from './domain.js';
import {valueWithAmazon} from './amazon-valuation.js';
import {loadAmazonMarket} from './market-workflow.js';
import SaleForecast from './SaleForecast.jsx';
const money=n=>new Intl.NumberFormat('pl-PL',{style:'currency',currency:'PLN'}).format(n);
export default function BookMarket({book,auto=false,onOffers,onBusy}){
 const [busy,setBusy]=useState(false),[phase,setPhase]=useState(''),[error,setError]=useState(''),[candidates,setCandidates]=useState([]);
 const callbacks=useRef({onOffers,onBusy});callbacks.current={onOffers,onBusy};
 const controller=useRef(null),request=useRef(0);
 const isbn=validIsbn(book.isbn)?isbn13(book.isbn):'';
 const offers=book.valuation?.kind==='asking'?book.valuation.offers:[];
 const result=offers?.length?valueWithAmazon(book,offers):null;
 const hasOffers=offers?.some(o=>validIsbn(o.isbn)&&isbn13(o.isbn)===isbn);
 function cancel(){request.current++;controller.current?.abort();setBusy(false);setPhase('Pobieranie pominięte. Możesz zapisać książkę.');callbacks.current.onBusy?.(false);}
 async function load(asin){
  controller.current?.abort();const abort=new AbortController();controller.current=abort;const version=++request.current;
  setBusy(true);callbacks.current.onBusy?.(true);setError('');setPhase('');
  try{const rows=await loadAmazonMarket(isbn,{signal:abort.signal,asin,onPhase:message=>{if(request.current===version)setPhase(message);},onCandidates:rows=>{if(request.current===version)setCandidates(rows);}});
   if(request.current!==version)return;callbacks.current.onOffers(rows,isbn);setCandidates([]);setPhase(rows.length?'Ceny pobrane. Zmiana stanu przelicza wynik bez kolejnych zapytań.':'Amazon nie zwrócił ofert. Możesz zapisać książkę bez wyceny.');
  }catch(e){if(version===request.current&&!abort.signal.aborted){setError(e.message);setPhase('');}}
  finally{if(version===request.current){setBusy(false);callbacks.current.onBusy?.(false);}}
 }
 useEffect(()=>{
  setError('');setPhase('');setCandidates([]);setBusy(false);
  const shouldLoad=auto&&isbn&&!hasOffers;
  if(shouldLoad){setBusy(true);callbacks.current.onBusy?.(true);}
  const timer=shouldLoad?setTimeout(()=>load(),600):null;
  return()=>{clearTimeout(timer);request.current++;controller.current?.abort();callbacks.current.onBusy?.(false);};
 },[book.id,isbn]);
 return <section className="panel book-market" aria-label="Wycena egzemplarza"><span className="eyebrow">Krok 3 · wycena</span><h2>Sprawdź wartość książki.</h2>
 {result?.recommended!=null?<div className="market-summary" aria-live="polite"><span>{result.status==='indicative'?'Orientacyjna cena':'Cena porównawcza'}</span><strong>{money(result.recommended)}</strong><small>Stan: {book.condition} · pewność: {result.confidence.toLowerCase()}</small><p className="fineprint">Na podstawie {result.accepted.length} ofert. Kwota dotyczy samej książki, bez dostawy.</p></div>:<p className="fineprint">{result?.message||(!isbn?'Podaj ISBN, aby pobrać ceny.':auto?'Po ISBN pobierzemy ceny i przeliczymy je dla wybranego stanu.':'Pobierz ceny lub zachowaj zapisane porównania.')}</p>}
 <SaleForecast forecast={result?.forecast}/>
 {result?.warnings?.length>0&&<details><summary>Źródła i założenia wyceny</summary>{result.warnings.map(w=><p className="fineprint" key={w}>{w}</p>)}{result.accepted.map(o=><div className="data-row" key={o.id}><span>{o.source} · {o.condition}<small className="fineprint">{new Date(o.observedAt).toLocaleDateString('pl-PL')}</small></span><strong>{money(o.price)}</strong></div>)}</details>}
 {phase&&<p className="fineprint" role="status">{phase}</p>}{error&&<p className="alert" role="alert">{error}</p>}
 {busy?<button type="button" className="secondary" onClick={cancel}>Pomiń pobieranie cen</button>:<button type="button" className="secondary" disabled={!isbn} onClick={()=>load()}>{hasOffers?'Odśwież ceny Amazon.pl':'Pobierz wycenę z Amazon.pl'}</button>}
 {!busy&&candidates.length>0&&<details><summary>Wybierz inne znalezione wydanie</summary>{candidates.map(p=><div className="amazon-candidate" key={p.asin}><strong>{p.title}</strong><button type="button" className="secondary" onClick={()=>load(p.asin)}>Sprawdź ISBN tego produktu</button></div>)}</details>}
 <p className="fineprint">Do 3 zapytań RapidAPI na pobranie, wyniki w pamięci przez 6 godzin. Bez automatycznych ponowień. Wycenę i źródła zapiszesz razem z egzemplarzem.</p>
 </section>;
}
