import {confirmedEditionKey} from './book-edition.js';
import {saveComparison} from './comparison-edit.js';
import React,{useEffect,useImperativeHandle,useRef,useState} from 'react';
import {ArrowLeft,Plus,Trash2,Save,Pencil,FlaskConical} from 'lucide-react';
import {CONDITION_FACTORS,demoBook,demoOffers} from './valuation.js';
import AmazonLookup from './AmazonLookup.jsx';
import {loadAmazonMarket} from './market-workflow.js';
import {valueWithAmazon} from './amazon-valuation.js';
import {createBookValuation} from './book-valuation.js';
import {amount,validIsbn,isbn13} from './domain.js';
import SaleForecast from './SaleForecast.jsx';
const money=n=>new Intl.NumberFormat('pl-PL',{style:'currency',currency:'PLN'}).format(n);
const date=()=>new Date().toISOString().slice(0,10);
const fresh=()=>({source:'',price:'',condition:'',isbn:'',observedAt:date(),url:'',editionEvidence:''});
export default function Valuation({book,onBack,onSave,onSaveWithoutValuation,initialOffers,voiceRef,onDraftChange,collections}){
 const isDemo=!book;
 const [condition,setCondition]=useState(book?.condition||'Dobry'),[kind,setKind]=useState(['asking','sold'].includes(book?.valuation?.kind)?book.valuation.kind:'asking'),[offers,setOffers]=useState(initialOffers??(Array.isArray(book?.valuation?.offers)?book.valuation.offers:[])),[entry,setEntry]=useState(()=>({...fresh(),isbn:book?.isbn||''})),[error,setError]=useState(''),[saved,setSaved]=useState(false),[busy,setBusy]=useState(false);
 const [editingId,setEditingId]=useState(null),[formOpen,setFormOpen]=useState(false);const formRef=useRef(null);
 const comparisonConditions=['Nowa',...Object.keys(CONDITION_FACTORS)];
 function editComparison(o){setEditingId(o.id);setKind(o.kind);setEntry({source:o.source,price:o.price,condition:o.condition,isbn:o.isbn||'',editionEvidence:o.editionEvidence||'',observedAt:o.observedAt.slice(0,10),url:o.url||''});setFormOpen(true);setError('');requestAnimationFrame(()=>formRef.current?.scrollIntoView({behavior:'smooth',block:'start'}));}
 const target={...(isDemo?demoBook:book),condition};
 const hasIsbn=validIsbn(target.isbn),editionKey=confirmedEditionKey(target);
 const asOf=new Date().toISOString(),input=isDemo?demoOffers(asOf):offers;
 const result=valueWithAmazon(target,input,{asOf,kind:isDemo?'asking':kind,demo:isDemo});
 const [voicePricing, setVoicePricing] = useState(false);
 const [manualPricing, setManualPricing] = useState(false);
 const voiceMarket = useRef(null);
 const voiceInputs = useRef(null);
 const draftInputs = useRef({condition,kind,offers});
 const pendingSave = useRef(null), saving = useRef(false);
 voiceInputs.current = {target, offers, kind};
 useEffect(() => () => voiceMarket.current?.abort(), []);
 useEffect(()=>{
  const previous=draftInputs.current;
  if(previous.condition===condition&&previous.kind===kind&&previous.offers===offers)return;
  draftInputs.current={condition,kind,offers};
  onDraftChange?.(book.id,book.isbn,{condition,kind,offers});
 },[book?.id,book?.isbn,condition,kind,offers,onDraftChange]);
 function receiveOffers(rows) {
  setOffers(old => [...old.filter(item => item.provider !== 'amazon'), ...rows]);
  setSaved(false);
  setError(rows.length ? '' : 'Amazon nie zwrócił ofert. Możesz dodać porównania ręcznie.');
 }
 async function saveBookOnly(){
  if(saving.current)return;
  saving.current=true;setBusy(true);setError('');
  try{await onSaveWithoutValuation();}
  catch(error){setError('Nie udało się zapisać książki. '+error.message);}
  finally{saving.current=false;setBusy(false);}
 }
 function describe(value) {
  if (value.recommended == null) return value.message || 'Nie ma jeszcze podstaw do wyceny.';
  const label = value.status === 'indicative' ? 'Cena orientacyjna' : 'Rekomendowana cena';
  const sources=[...new Set(value.accepted.map(offer=>offer.source))].slice(0,3);
  return label+' to '+money(value.recommended)+'. Przedział od '+money(value.range.low)
   +' do '+money(value.range.high)+'. Pewność: '+value.confidence.toLowerCase()
   +'. Porównania: '+value.accepted.length+'. Źródła: '+sources.join(', ')+'.';
 }
 const [destination,setDestination]=useState(book.collection||'Moja biblioteka');
 async function saveResult(collection=destination) {
  if(saving.current)return false;
  saving.current=true;
  setBusy(true);
  setError('');
  try {
   const previous=pendingSave.current;
   if(!previous||previous.condition!==condition||previous.kind!==kind||previous.offers!==offers){
    pendingSave.current={condition,kind,offers,valuation:createBookValuation(target,offers,kind,asOf)};
   }
   await onSave(pendingSave.current.valuation,{condition,collection});
   pendingSave.current=null;setSaved(true);return true;
  } catch (problem) {
   setError('Nie udało się zapisać porównania. ' + problem.message);
   throw problem;
  } finally {
   saving.current=false;setBusy(false);
  }
 }
 useImperativeHandle(voiceRef, () => ({
  describe: () => describe(result),
  async prices(signal) {
   if (saving.current || busy || manualPricing || voiceMarket.current) return 'Poczekaj, aż zakończy się bieżąca operacja.';
   if (!hasIsbn) return 'Amazon wymaga ISBN. Dla tego wydania możesz dodać porównania ręcznie na ekranie.';
   if (kind !== 'asking') return 'Wybierz Ceny wystawienia w polu Podstawa porównania, żeby pobrać oferty Amazon.';
   const controller = new AbortController();
   voiceMarket.current = controller;
   setVoicePricing(true);
   setError('');
   try {
    const rows = await loadAmazonMarket(target.isbn, {signal: AbortSignal.any([signal, controller.signal])});
    if(controller.signal.aborted||signal.aborted)return 'Pobieranie cen zostało przerwane.';
    receiveOffers(rows);
    if (!rows.length) return 'Amazon nie zwrócił ofert tego wydania.';
    const current = voiceInputs.current;
    const comparisons = [...current.offers.filter(item => item.provider !== 'amazon'), ...rows];
    return describe(valueWithAmazon(current.target, comparisons, {kind: current.kind}));
   } finally {
    voiceMarket.current = null;
    if (!controller.signal.aborted) setVoicePricing(false);
   }
  },
  async save(collection) {
   if (saving.current || busy || manualPricing || voiceMarket.current) return 'Poczekaj, aż zakończy się bieżąca operacja.';
   if (result.recommended == null) return 'Brakuje kwoty do zapisania. Najpierw pobierz porównywalne oferty.';
   if(!await saveResult(collection))return 'Zapis już trwa.';
   return 'Wycena zapisana. Znajdziesz ją w szczegółach książki w Księgozbiorze.';
  }
 }));
 const change=(key,value)=>{setEntry(e=>({...e,[key]:value}));setSaved(false);};
 function add(e){e.preventDefault();const price=amount(entry.price);if(!price||!Number.isFinite(price)||!entry.source.trim()||!(hasIsbn?validIsbn(entry.isbn):editionKey&&entry.editionEvidence.trim())||!entry.observedAt||!comparisonConditions.includes(entry.condition)){setError('Podaj źródło, dodatnią cenę, stan, datę i dane potwierdzające wydanie.');return;}if(entry.url){try{if(!['https:','http:'].includes(new URL(entry.url).protocol))throw new Error();}catch{setError('Link musi zaczynać się od https:// lub http://.');return;}}
  const next={...entry,price,isbn:hasIsbn?isbn13(entry.isbn):'',editionKey:hasIsbn?'':editionKey,editionEvidence:hasIsbn?'':entry.editionEvidence.trim(),source:entry.source.trim(),id:crypto.randomUUID?.()||'manual-'+Date.now()+'-'+Math.random().toString(36).slice(2),currency:'PLN',kind,bundle:false,observedAt:entry.observedAt+'T12:00:00.000Z'};
  setOffers(old=>saveComparison(old,next,editingId));setEditingId(null);setEntry(e=>({...fresh(),isbn:e.isbn}));setError('');setSaved(false);
 }
 return <><button className="back" onClick={onBack}><ArrowLeft size={17}/>Wróć</button><span className="eyebrow">{isDemo?'Laboratorium wyceny · dane fikcyjne':'Porównanie cen książki'}</span><h1>{isDemo?'Sprawdź, jak liczymy.':'Ile może być warta?'}</h1><p className="lede">{target.title}</p>
 {!isDemo&&kind==='asking'&&!initialOffers&&hasIsbn&&<AmazonLookup isbn={target.isbn} disabled={voicePricing || busy} onBusy={setManualPricing} onOffers={receiveOffers}/>}
 <div className="valuation-banner" role="note"><FlaskConical size={22}/><div><strong>{isDemo?'DEMO — to nie jest wycena Twojej książki':'Wycena z porównań cenowych'}</strong><p>{isDemo?'Fikcyjna próba pokazuje działanie algorytmu. Nie pobieramy jeszcze aktualnych ofert.':(hasIsbn?'Pobierz oferty Amazon.pl albo dodaj własne porównania.':'Dodaj porównania na podstawie danych potwierdzonego wydania.')+' Uwzględniamy stan Twojego egzemplarza. Ceny wystawienia nie są cenami zakończonych transakcji.'}</p></div></div>
 {isDemo?<label className="field"><span>Stan przykładowej książki</span><select value={condition} onChange={e=>setCondition(e.target.value)}>{Object.keys(CONDITION_FACTORS).map(c=><option key={c}>{c}</option>)}</select></label>:<div className="panel"><div className="data-row"><span>ISBN egzemplarza</span><strong>{target.isbn||(editionKey?'Brak · wydanie potwierdzone ręcznie':'Brak · potwierdź wydanie w danych książki')}</strong></div><label className="field"><span>Stan egzemplarza</span><select value={condition} onChange={e=>{setCondition(e.target.value);setSaved(false);}}>{Object.keys(CONDITION_FACTORS).map(c=><option key={c}>{c}</option>)}</select></label><p className="fineprint">Zmiana stanu przelicza wycenę od razu, bez pobierania cen ponownie. Zapisz, aby zachować nowy stan i wynik.</p><label className="field"><span>Podstawa porównania</span><select value={kind} disabled={voicePricing || manualPricing} onChange={e=>{setKind(e.target.value);setSaved(false);}}><option value="asking">Ceny wystawienia</option><option value="sold">Zrealizowane transakcje · dane własne</option></select></label><p className="fineprint">Oferty i transakcje są liczone oddzielnie. Zmiana trybu nie usuwa wpisanych pozycji.</p></div>}
 {['ready','indicative'].includes(result.status)?<><section className="valuation-result"><span className="eyebrow">{result.status==='indicative'?'Orientacyjna cena · niska pewność':isDemo?'Wynik demonstracyjny':kind==='asking'?'Rekomendowana cena wystawienia':'Rekomendowana cena na podstawie transakcji'}</span><div className="big-number">{result.status==='indicative'?'≈ '+new Intl.NumberFormat('pl-PL',{style:'currency',currency:'PLN',maximumFractionDigits:0}).format(result.recommended):money(result.recommended)}</div><p>Przedział porównania: <strong>{money(result.range.low)}–{money(result.range.high)}</strong></p><div className="valuation-meta"><span>{result.accepted.length} porównań</span><span>{result.sourceCount} źródła</span><span>Pewność danych: {result.confidence.toLowerCase()}</span></div><p className="fineprint">Cena optymalna jest środkiem dopasowanych cen. Nie obejmuje dostawy, prowizji ani podatków.</p></section><SaleForecast forecast={result.forecast}/></>:<div className="notice" role="status"><strong>{result.status==='manual-review'?'Potrzebna indywidualna ocena':'Brak podstaw do wyceny'}</strong><p>{result.message}</p><span>Zakwalifikowane pozycje: {result.accepted.length}</span></div>}

 {!isDemo&&<details className="panel" ref={formRef} open={formOpen} onToggle={e=>setFormOpen(e.currentTarget.open)}><summary>{editingId?'Edytuj porównanie':'Dodaj własne porównania · gdy brakuje danych'}</summary><p className="fineprint">Jedna pozycja = jedna oferta tego wydania. Wybierz rzeczywisty stan: „Nowa” oznacza egzemplarz nowy, a „Jak nowy” — używany. Podaj cenę samej książki, bez wysyłki. Dane wydania i stan muszą dotyczyć porównywanej oferty.</p><form onSubmit={add}><label className="field"><span>Źródło / sprzedawca *</span><input required maxLength={120} value={entry.source} onChange={e=>change('source',e.target.value)} placeholder="np. antykwariat lub nazwa serwisu"/></label>{hasIsbn?<label className="field"><span>ISBN porównywanej książki *</span><input required value={entry.isbn} onChange={e=>change('isbn',e.target.value)}/></label>:<label className="field"><span>Jak sprawdzono zgodność wydania? *</span><input required maxLength={400} placeholder="Np. zdjęcie stopki z tym samym wydawcą i rokiem" value={entry.editionEvidence} onChange={e=>change('editionEvidence',e.target.value)}/></label>}<div className="form-grid"><label className="field"><span>Cena książki (zł) *</span><input type="number" min="0.01" step="0.01" required value={entry.price} onChange={e=>change('price',e.target.value)}/></label><label className="field"><span>Stan w porównaniu *</span><select required value={entry.condition} onChange={e=>change('condition',e.target.value)}><option value="">Wybierz stan oferty</option>{comparisonConditions.map(c=><option key={c}>{c}</option>)}</select></label></div><label className="field"><span>{kind==='asking'?'Data sprawdzenia oferty *':'Data transakcji *'}</span><input type="date" required max={date()} value={entry.observedAt} onChange={e=>change('observedAt',e.target.value)}/></label><label className="field"><span>Link do pozycji · opcjonalnie</span><input type="url" maxLength={2000} value={entry.url} onChange={e=>change('url',e.target.value)} placeholder="https://…"/></label><button className="secondary" type="submit" disabled={!hasIsbn&&!editionKey}><Plus size={18}/>{editingId?'Zastosuj zmiany porównania':'Dodaj porównanie'}</button>{editingId&&<button type="button" className="text-button" onClick={()=>{setEditingId(null);setEntry({...fresh(),isbn:target.isbn||''});}}>Anuluj edycję</button>}</form></details>}
 <details className="panel"><summary>Jak obliczamy wynik?</summary><ol className="valuation-steps"><li>To samo wydanie potwierdzone przez ISBN lub dane wydawnicze, tylko PLN i pojedyncze egzemplarze. Nowe książki służą wyłącznie jako orientacyjne odniesienie.</li><li>Pozycje do 90 dni; duplikaty i drugi rodzaj ceny są pomijane.</li><li>Cena × współczynnik stanu Twojej książki ÷ współczynnik stanu porównania.</li><li>Przy co najmniej 5 pozycjach odrzucamy ceny skrajne regułą MAD.</li><li>Minimum 3 używane egzemplarze po filtracji dla pełnego porównania. Przy mniejszej próbie Amazon lub wyłącznie nowych egzemplarzach pokazujemy wynik orientacyjny. Jeśli są tylko nowe książki, stosujemy roboczy upust 30% i korektę stanu.</li></ol><details><summary>Robocze współczynniki stanu</summary><div>{Object.entries(CONDITION_FACTORS).map(([c,f])=><div className="data-row" key={c}><span>{c}</span><strong>{f.toLocaleString('pl-PL')}</strong></div>)}</div><p className="fineprint">Przyjęte założenia prototypu. Nie są potwierdzone danymi rynkowymi.</p></details>{result.warnings.map(w=><p className="fineprint" key={w}>{w}</p>)}<p className="fineprint">Silnik {result.engineVersion} · stan danych na {new Date(result.asOf).toLocaleString('pl-PL')}</p></details>
 <section className="panel"><h2>Użyte porównania ({result.accepted.length})</h2>{!result.accepted.length&&<p className="fineprint">Nie ma jeszcze porównywalnych pozycji.</p>}{result.accepted.map(o=><div className="comparison-row" key={o.id}><div><strong>{o.source}</strong><small>{o.condition} · {o.kind==='asking'?'oferta':'transakcja'} · {new Date(o.observedAt).toLocaleDateString('pl-PL')}</small>{o.editionEvidence&&<small>{o.editionEvidence}</small>}{(o.url||o.productUrl)&&<a href={o.url||o.productUrl} target="_blank" rel="noopener noreferrer" className="fineprint">Otwórz źródło</a>}</div><div><strong>{money(o.adjustedPrice)}</strong><small>przed korektą: {money(o.price)}</small></div></div>)}</section>
 {result.rejected.length>0&&<details className="panel"><summary>Pominięte pozycje ({result.rejected.length})</summary>{result.rejected.map((o,i)=><div className="comparison-row" key={i}><div><strong>{o.source||'Brak źródła'}</strong><small>{o.reason}</small></div><span>{o.price===null?'—':money(o.price)}</span></div>)}</details>}
 {!isDemo&&offers.length>0&&<section className="panel"><h2>Twoje porównania ({offers.length})</h2><p className="fineprint">Po edycji lub usunięciu pozycji wybierz „Zapisz porównania i wynik”.</p>{offers.map(o=><div className="comparison-row" key={o.id}><div><strong>{o.source}</strong><small>{money(o.price)} · {o.kind==='asking'?'oferta':'transakcja'}</small></div><div>{o.provider!=='amazon'&&<button type="button" className="secondary" onClick={()=>editComparison(o)}><Pencil size={16}/>Edytuj</button>}<button type="button" className="icon-button" aria-label={'Usuń porównanie: '+o.source} onClick={()=>{setOffers(old=>old.filter(p=>p.id!==o.id));if(editingId===o.id){setEditingId(null);setEntry({...fresh(),isbn:target.isbn||''});}setSaved(false);}}><Trash2 size={17}/></button></div></div>)}</section>}
 {error&&<p className="alert" role="alert">{error}</p>}
 {!isDemo&&onSaveWithoutValuation&&<button className="secondary" disabled={busy} onClick={saveBookOnly}>Zapisz książkę bez wyceny</button>}
 {!isDemo&&onSave&&<>{collections&&<label className="field"><span>Zapisz w księgozbiorze</span><select value={destination} onChange={e=>setDestination(e.target.value)}>{[...new Set([destination,...collections])].map(name=><option key={name}>{name}</option>)}</select></label>}<button className="primary" disabled={busy || voicePricing || manualPricing} onClick={()=>void saveResult().catch(()=>{})}><Save size={18}/>{busy?'Zapisuję…':'Zapisz porównania i wynik'}</button>{saved&&<p className="notice" role="status">Porównania zapisane. Wynik jest oddzielony od przychodów i zysku.</p>}</>}
 {isDemo&&<p className="notice">Demo nie zmienia księgozbioru ani finansów. Własne porównania dodasz w szczegółach zapisanej książki.</p>}
 </>;
}
