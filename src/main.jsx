import {speak} from './cedar-speech.js';
import TrashConfirmation from './TrashConfirmation.jsx';
import React,{useState,useEffect,useRef,useCallback} from 'react';
import {createRoot} from 'react-dom/client';
import BookPhotos from './BookPhotos.jsx';
import VoiceGuide from './VoiceGuide.jsx';
import ImportExport from './ImportExport.jsx';
import Valuation from './Valuation.jsx';
import AmazonSettings from './AmazonSettings.jsx';
import AiUsage from './AiUsage.jsx';
import Notifications from './Notifications.jsx';
import Invitations from './Invitations.jsx';
import AccessGate from './AccessGate.jsx';
import {accessStateForError} from './library-response.js';
import Assistant from './Assistant.jsx';
import SaleListing from './SaleListing.jsx';
import RefreshValuations from './RefreshValuations.jsx';
import InstallApp from './InstallApp.jsx';
import EditionLookup from './EditionLookup.jsx';
import {EditionDetails,RecordedFeatures} from './EditionDetails.jsx';
import {editionFields,editionIdentity} from './book-edition.js';
import IsbnPhoto from './IsbnPhoto.jsx';
import {applyReviewedCondition} from './condition-analysis.js';
import {useDraftSync} from './useDraftSync.js';
import ValuationHistory from './ValuationHistory.jsx';
import {recordValuation} from './valuation-history.js';
import {journeyPages,resumeJourney,valuationStep} from './journey-state.js';
import {JourneyStart,JourneyProgress,journeys,journeyStep} from './Journey.jsx';
import {bookValuation} from './book-valuation.js';
import BookMarket from './BookMarket.jsx';
import {BookValue,CollectionValue} from './ValuationSummary.jsx';
import {createBookValuation,collectionValuation} from './book-valuation.js';
import {valuationFingerprint} from './valuation.js';
import {migrateLocalPhotos} from './photos.js';
import {House,Library,ScanBarcode,Wallet,Sparkles,SunMoon,ArrowLeft,ArrowUpRight,Plus,Search,BookOpen,Check,Camera,X,Trash2,Undo2,Pencil,Download,UserRound,CloudOff,CheckCircle2,Megaphone} from 'lucide-react';
import {validIsbn,normalizeIsbn,isbn13,amount,summarize,defectsList,suggestedCondition,selectBooks} from './domain.js';
import {supabase,readLocal,writeLocal,lookupBook,loadCloud,saveCloud,migrateLocalToCloud,getLibrary,migrateLegacyAccount,createCloudCollection} from './data.js';

const money=n=>n===null?'Niepełne dane':new Intl.NumberFormat('pl-PL',{style:'currency',currency:'PLN'}).format(n);
const today=()=>{const d=new Date();return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');};
const uuid=()=>{if(globalThis.crypto?.randomUUID)return crypto.randomUUID();const b=crypto.getRandomValues(new Uint8Array(16));b[6]=(b[6]&15)|64;b[8]=(b[8]&63)|128;return [...b].map((v,i)=>([4,6,8,10].includes(i)?'-':'')+v.toString(16).padStart(2,'0')).join('');};
const blank=()=>({id:uuid(),isbn:'',title:'',author:'',publisher:'',year:'',condition:'Dobry',notes:'',collection:'Moja biblioteka',purchasePrice:'',purchaseCost:0,purchaseDate:'',defects:{},source:'Ręcznie',createdAt:new Date().toISOString()});
function IconButton({icon:Icon,label,...props}){return <button className="icon-button" aria-label={label} {...props}><Icon size={20}/></button>;}
function Cover({book}){return <div className="book-cover" aria-hidden="true"><BookOpen size={24}/><span>{book.title}</span></div>;}
function Field({label,id,children,...props}){return <label className="field" htmlFor={id}><span>{label}</span>{children||<input id={id} name={id} {...props} onInput={props.type==='date'?props.onChange:undefined}/>}</label>;}
function Choices({label,value,options,onChange}){return <fieldset className="choice-field"><legend>{label}</legend><div className="choice-grid">{options.map(option=><button key={option} type="button" className={value===option?'choice active':'choice'} aria-pressed={value===option} onClick={()=>onChange(option)}>{value===option&&<Check size={16}/>}<span>{option}</span></button>)}</div></fieldset>;}
function BookDataDetails({initialOpen,children}){
 const [open,setOpen]=useState(initialOpen);
 return <details className="panel" open={open} onToggle={e=>setOpen(e.currentTarget.open)}><summary>Popraw dane książki</summary>{children}</details>;
}
function App(){
 const [page,setPage]=useState('home'),[books,setBooks]=useState([]),[draft,setDraft]=useState(blank),[active,setActive]=useState(null),[error,setError]=useState(''),[toast,setToast]=useState(''),[busy,setBusy]=useState(false),[user,setUser]=useState(null),[loaded,setLoaded]=useState(false),[theme,setTheme]=useState(()=>{const saved=localStorage.getItem('aestilibrum.theme');return ['light','dark','lumina'].includes(saved)?saved:'light';});
 const [statusFilter,setStatusFilter]=useState('all'),[sort,setSort]=useState('newest'),[query,setQuery]=useState(''),[filter,setFilter]=useState('Wszystkie'),[isbn,setIsbn]=useState(''),[lookupStatus,setLookupStatus]=useState(''),[camera,setCamera]=useState(false),[authError,setAuthError]=useState(''),[month,setMonth]=useState('all');
 const [collectionTools,setCollectionTools]=useState(false);
 const [collectionPosition,setCollectionPosition]=useState({key:null,index:0});
 const collectionStrip=useRef(null);
 const [customCollections,setCustomCollections]=useState([]),[newCollection,setNewCollection]=useState('');
 const [pendingArchive,setPendingArchive]=useState(null);
 const voiceArchive=useRef(null);
 const [accessState,setAccessState]=useState('loading');
 useEffect(()=>{setPendingArchive(null);voiceArchive.current=null;},[user?.id]);
 const [journey,setJourney]=useState(null);
 const [aiFlow,setAiFlow]=useState(false);
 const voiceValuation=useRef(null);
 async function announce(message,signal=new AbortController().signal){
  window.dispatchEvent(new CustomEvent('aestilibrum:guided-audio',{detail:{id:signal,active:true}}));
  try{await speak(message,signal);}
  finally{window.dispatchEvent(new CustomEvent('aestilibrum:guided-audio',{detail:{id:signal,active:false}}));}
 }
 function startAi(){
  setAiFlow(true);setJourney('valuation');openNewBook('scan');setCamera(true);
  void announce('Pokaż aparatowi kod kreskowy ISBN.');
 }
 useEffect(()=>{
  if(!aiFlow||page!=='valuation'||!voiceValuation.current)return;
  const controller=new AbortController();
  void voiceValuation.current.prices(controller.signal).then(message=>{
   if(!controller.signal.aborted){setToast(message);void announce(message,controller.signal);}
  }).catch(problem=>{
   if(!controller.signal.aborted){setError(problem.message);void announce(problem.message,controller.signal);}
  });
  return ()=>controller.abort();
 },[aiFlow,page]);
 const voiceCondition=useRef(null);
 const draftSync=useDraftSync(user?.id,!journey||!journeyPages.includes(page)),savedJourney=draftSync.saved;
 const journeyOwner=useRef(null);
 useEffect(()=>{if(!loaded)return;const owner=user?.id||'local';if(journeyOwner.current===owner)return;journeyOwner.current=owner;setJourney(null);if(localStorage.getItem('aestilibrum.legacy-return')==='yes'){localStorage.removeItem('aestilibrum.legacy-return');setPage('account');}else setPage('home');setAiFlow(false);},[loaded,user]);
 useEffect(()=>{if(!loaded||journeyOwner.current!==user?.id||!journey||!journeyPages.includes(page))return;const value={version:1,kind:journey,page,active,draft,isbn,unsaved:!books.some(b=>b.id===active),savedAt:new Date().toISOString()};draftSync.update(value);},[journey,page,active,draft,isbn,loaded,user,books,draftSync.update]);
 async function finishJourney(){if(!await draftSync.finish())return;setJourney(null);go('home');}
 function continueJourney(useVoice=false){
  const value=resumeJourney(savedJourney,books);if(!value)return false;
  setAiFlow(useVoice===true&&value.kind==='valuation');
  setJourney(value.kind);setDraft(value.draft);setActive(value.active);setIsbn(value.isbn||'');
  setLookupStatus('');go(value.page);
  if(useVoice===true&&value.kind==='valuation'&&value.page==='scan')setCamera(true);
  return true;
 }
 function journeyBack(){
  if(page==='journey-done'){setJourney(null);setAiFlow(false);return go('detail');}
  if(journey==='valuation'){
   const target=valuationStep(page,'back');
   if(!target)return;
   if((page==='valuation'||page==='listing')&&selected)setDraft({...selected,purchasePrice:selected.purchasePrice??''});
   if(target==='home')setAiFlow(false);return go(target);
  }
  if(page==='scan')return go(journey==='scan'?'home':'journey-pick');
  if(page==='recognized')return go('scan');
  if(page==='edit')return go('recognized');
  if(page==='valuation'||page==='listing'){if(selected)setDraft({...selected,purchasePrice:selected.purchasePrice??''});return go('edit');}
  go('journey-pick');
 }
 function startJourney(kind){
  setAiFlow(false);
  if(kind==='valuation'&&savedJourney?.kind==='valuation'&&continueJourney())return 'resumed';
  setJourney(kind);go(kind==='valuation'?valuationStep('home','start'):'journey-pick');return 'started';
 }
 function journeyBook(book){setActive(book.id);setDraft({...book,purchasePrice:book.purchasePrice??''});setLookupStatus('');go('edit');}
 const booksRef=useRef(books);
 useEffect(()=>{booksRef.current=books;},[books]);
 const storageUnsafe=useRef(false),authIdentity=useRef(undefined);
 const [legacySession,setLegacySession]=useState(null),[legacyBusy,setLegacyBusy]=useState(false),[marketBusy,setMarketBusy]=useState(false),[localToMove,setLocalToMove]=useState([]),[migrating,setMigrating]=useState(false);
 const lookupRef=useRef(null),lastPage=useRef('home');
 const collectionKey=JSON.stringify([query,filter,statusFilter,sort]);
 useEffect(()=>{
  if(page!=='collection')return;
  const strip=collectionStrip.current;
  const chosen=strip?.querySelector('[aria-pressed="true"]');
  if(chosen)strip.scrollLeft=Math.max(0,chosen.offsetLeft-strip.offsetLeft-(strip.clientWidth-chosen.offsetWidth)/2);
 },[page,filter]);
 const live=books.filter(b=>!b.archived),selected=(journey&&page==='valuation'&&active===draft.id?draft:books.find(b=>b.id===active))||(journey&&active===draft.id?draft:null),collections=[...new Set(['Moja biblioteka','Na sprzedaż',...customCollections,...books.map(b=>b.collection).filter(Boolean)])],stats=summarize(books,month),portfolio=collectionValuation(books);
 useEffect(()=>{document.documentElement.dataset.theme=theme;localStorage.setItem('aestilibrum.theme',theme);document.querySelector('meta[name="theme-color"]')?.setAttribute('content',theme==='light'?'#0167ae':theme==='dark'?'#101e2e':'#091629');},[theme]);
 useEffect(()=>{
  let alive=true;
  (async()=>{try{
   const data=await getLibrary();if(!alive)return;
   authIdentity.current=data.user.id;setUser(data.user);setBooks(data.books);setCustomCollections(data.collections??[]);setAccessState('ready');setLoaded(true);
   try{const local=readLocal();setLocalToMove(localStorage.getItem('aestilibrum.migrated.'+data.user.id)==='yes'?[]:local);}catch{setAuthError('Nie udało się odczytać lokalnej kopii. Nie została zmieniona.');}
  }catch(e){if(alive){setAccessState(accessStateForError(e));setError(e.message);}}})();
  return()=>{alive=false;};
 },[]);
 useEffect(()=>{
  if(!supabase)return;let alive=true;
  supabase.auth.getSession().then(({data})=>{if(alive)setLegacySession(data.session);}).catch(()=>{});
  const {data}=supabase.auth.onAuthStateChange((_event,session)=>{if(alive)setLegacySession(session);});
  return()=>{alive=false;data.subscription.unsubscribe();};
 },[]);
 async function moveLegacyLibrary(){
  if(!legacySession||legacyBusy)return;setLegacyBusy(true);setAuthError('');
  try{const result=await migrateLegacyAccount(legacySession.access_token);const data=await loadCloud();booksRef.current=data;setBooks(data);localStorage.setItem('aestilibrum.legacy-migrated.'+user.id,'yes');setToast('Przeniesiono '+result.added+' książek i '+result.photos+' zdjęć. Dotychczasowe dane pozostały bez zmian.');}
  catch(e){setAuthError(e.message);}finally{setLegacyBusy(false);}
 }
 useEffect(()=>()=>lookupRef.current?.abort(),[]);
 useEffect(()=>{if(toast){const timer=setTimeout(()=>setToast(''),5500);return()=>clearTimeout(timer);}},[toast]);
 function cancelLookup(){
  const controller=lookupRef.current;
  lookupRef.current=null;
  controller?.abort();
 }
 function changeLookupIsbn(value){
  if(lookupRef.current){cancelLookup();setBusy(false);}
  setLookupStatus('');setError('');setIsbn(value);
 }
 function go(p){voiceArchive.current=null;cancelLookup();setBusy(false);setMarketBusy(false);setCamera(false);setError('');setPage(p);window.scrollTo({top:0});}
 function openNewBook(target){
  setActive(null);setDraft(blank());setIsbn('');setLookupStatus('');go(target);
 }
 function newBook(){
  const target=journey==='valuation'?valuationStep(page,'scan'):'scan';
  if(target)openNewBook(target);
 }
 function scanBook(){setAiFlow(false);setJourney('scan');openNewBook('scan');}
 function prepareValuation(){
  const target=valuationStep(page,'confirm');if(!target)return;
  if(journey==='scan')setJourney('valuation');
  setActive(draft.id);go(target);
 }
 async function saveRecognized(){setBusy(true);setError('');try{const book={...draft,title:draft.title.trim()||'Do uzupełnienia · '+(draft.isbn||'książka'),needsMetadata:!draft.title.trim(),purchasePrice:amount(draft.purchasePrice),purchaseCost:amount(draft.purchaseCost??0)};await persist(book);setDraft(book);setActive(book.id);setJourney('collect');go('journey-done');}catch(e){setError('Nie udało się zapisać książki. '+e.message);}finally{setBusy(false);}}
 async function persist(book,{recordHistory=true}={}){
  if(!loaded)throw new Error('Poczekaj na wczytanie księgozbioru.');
  if(!user&&storageUnsafe.current)throw new Error('Zapis jest zablokowany, aby nie nadpisać nieodczytanych danych.');
  const currentBooks=booksRef.current;
  if(recordHistory)book=recordValuation(book,currentBooks.find(b=>b.id===book.id),currentBooks);
  const next=currentBooks.some(b=>b.id===book.id)?currentBooks.map(b=>b.id===book.id?book:b):[book,...currentBooks];
  const identity=authIdentity.current;if(user)await saveCloud(book,user.id);else writeLocal(next);
  if(identity!==authIdentity.current)throw new Error('Konto zmieniło się podczas zapisu. Odśwież księgozbiór.');
  booksRef.current=next;setBooks(next);window.dispatchEvent(new Event('aestilibrum:notifications'));
 }
 async function moveLocalLibrary(){
  if(!user||!localToMove.length)return;setMigrating(true);setAuthError('');
  try{await migrateLocalToCloud(localToMove,user.id);await migrateLocalPhotos(user.id,localToMove.map(book=>book.id));const data=await loadCloud(user.id);localStorage.setItem('aestilibrum.migrated.'+user.id,'yes');booksRef.current=data;setBooks(data);setLocalToMove([]);setToast('Książki i zdjęcia zostały skopiowane na konto. Lokalna kopia pozostała bez zmian.');}
  catch(e){setAuthError('Przenoszenie nie zostało dokończone. Lokalna kopia jest bezpieczna. '+e.message);}finally{setMigrating(false);}
 }
 function applyEdition(data,status){
  const target=aiFlow&&page==='scan'&&data.title?'edit':journey==='valuation'?valuationStep(page,'identify'):journey?'recognized':'edit';
  if(!target)return false;
  const next={...blank(),...data};setDraft(next);if(target==='edit'&&aiFlow)setActive(next.id);setLookupStatus(status);go(target);return true;
 }
 async function findBook(value){
  const normalized=normalizeIsbn(value);changeLookupIsbn(normalized);
  if(!validIsbn(normalized)){
   const message='Sprawdź ISBN: potrzebny jest poprawny numer 10- lub 13-cyfrowy.';
   setError(message);return message;
  }
  const controller=new AbortController();lookupRef.current=controller;
  const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(145000)]);
  const isbn=isbn13(normalized);
  setBusy(true);setLookupStatus('Szukam konkretnego wydania…');
  try{
   const data=await lookupBook(normalized,signal);
   if(lookupRef.current!==controller)return 'Wyszukiwanie ISBN zostało zastąpione.';
   applyEdition({...data,isbn},'Dane pobrane z '+data.source+'. Sprawdź zgodność wydania.');
   return 'Sprawdź dane wydania. Jeśli się zgadzają, powiedz: dalej.';
  }catch(error){
   if(lookupRef.current!==controller)return 'Wyszukiwanie ISBN zostało zastąpione.';
   applyEdition({isbn},(signal.aborted?'Katalog nie odpowiedział na czas.':error.message)
    +' Możesz wpisać tytuł lub zapisać książkę do uzupełnienia.');
   return 'Nie udało się pobrać danych wydania. Możesz uzupełnić je na ekranie.';
  }finally{
   if(lookupRef.current===controller){lookupRef.current=null;setBusy(false);}
  }
 }
 async function saveBook(e,bookDraft=draft){
  e?.preventDefault();if(marketBusy){setError('Poczekaj na ceny lub wybierz „Pomiń pobieranie cen”.');return;}const price=amount(bookDraft.purchasePrice),purchaseCost=amount(bookDraft.purchaseCost??0);
  if(Number.isNaN(price)||purchaseCost===null||!Number.isFinite(purchaseCost)){setError('Cena zakupu musi być liczbą nieujemną.');return;}
  if(bookDraft.isbn&&!validIsbn(bookDraft.isbn)){setError('Popraw ISBN lub pozostaw pole puste.');return;}
  if(!bookDraft.title.trim()&&!journey){setError('Podaj tytuł książki.');return;}
  setBusy(true);setError('');
  try{const book={...bookDraft,title:bookDraft.title.trim()||'Do uzupełnienia · '+(bookDraft.isbn||'książka'),needsMetadata:!bookDraft.title.trim(),isbn:bookDraft.isbn?isbn13(bookDraft.isbn):'',purchasePrice:price,purchaseCost,collection:bookDraft.collection.trim()||'Moja biblioteka'};if(book.valuation)book.valuation=createBookValuation(book,book.valuation.offers,book.valuation.kind);if(journey==='valuation'||journey==='selling'){setDraft(book);setActive(book.id);go('valuation');return true;}await persist(book);setActive(book.id);setPage(journey==='collect'?'journey-done':journey==='selling'&&bookValuation(book)?.hasValue?'listing':journey?'valuation':'detail');setToast(user?'Książka zapisana na koncie.':'Książka zapisana na tym urządzeniu.');}
  catch(e){setError('Zapis nie powiódł się. '+e.message);}finally{setBusy(false);}
 }
 async function archive(book,archived){setBusy(true);try{await persist({...book,archived});setPage('collection');if(!archived)setFilter('Wszystkie');setToast(archived?'Przeniesiono do kosza. Możesz przywrócić w księgozbiorze.':'Książka przywrócona.');return true;}catch(e){setError('Nie udało się zapisać zmiany: '+e.message);return false;}finally{setBusy(false);}}
 function exportBooks(){const blob=new Blob([JSON.stringify({exportedAt:new Date().toISOString(),books},null,2)],{type:'application/json'});const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='aestilibrum-ksiegozbior.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),500);}
 async function importBooks(incoming){
  if(!loaded||!user)throw new Error('Poczekaj na wczytanie konta.');
  const ids=new Set(books.map(b=>b.id)),added=incoming.filter(b=>{if(ids.has(b.id))return false;ids.add(b.id);return true;});
  await migrateLocalToCloud(added,user.id);const next=await loadCloud();booksRef.current=next;setBooks(next);window.dispatchEvent(new Event('aestilibrum:notifications'));return added.length;
 }
 function editField(key,value){
  setDraft(current=>{
   const next={...current,[key]:value};
   const changedIsbn=key==='isbn'&&isbn13(current.isbn)!==isbn13(value);
   const changedEdition=editionFields.includes(key)&&current[key]!==value;
   if(changedIsbn||changedEdition)next.editionConfirmed=false;
   if(changedIsbn||(changedEdition&&!validIsbn(current.isbn)&&editionIdentity(next)!==editionIdentity(current))||(key==='editionConfirmed'&&!value&&!validIsbn(current.isbn)))delete next.valuation;
   return next;
  });
 }
 const keepDraftComparisons=useCallback((id,edition,{condition,kind,offers})=>{
  setDraft(current=>{
   if(current.id!==id||current.isbn!==edition)return current;
   const book={...current,condition};
   return {...book,valuation:createBookValuation(book,offers,kind)};
  });
 },[]);
 async function saveWithoutValuation(book){
  const previous=booksRef.current.find(item=>item.id===book.id);
  const valuation=previous&&previous.isbn===book.isbn?previous.valuation:undefined;
  await persist({...book,valuation},{recordHistory:false});
  go('journey-done');
 }
 function assistantNavigate(action){
  if(action==='open_collection')return go('collection');
  if(!selected){setToast('Najpierw otwórz książkę.');return go('collection');}
  if(action==='open_edit'){setDraft({...selected,purchasePrice:selected.purchasePrice??''});setLookupStatus('');return go('edit');}
  if(action==='open_valuation')return go('valuation');
  if(action==='open_sale')return go('sale');
  if(action==='open_listing')return go('listing');
  if(action==='open_photos')return go('detail');
 }
 const inVoiceJourney = journey === 'valuation' && journeyPages.includes(page);
 const quickNext = !busy && !marketBusy && (
  (page === 'recognized' && (inVoiceJourney || journey === 'scan'))
  || (page === 'edit' && inVoiceJourney && !aiFlow)
 );
 const canScan = page === 'home' || (inVoiceJourney && ['journey-pick','scan'].includes(page));
 function voiceHelp() {
  if (!inVoiceJourney) return page==='home'&&savedJourney?'Powiedz: wznów wycenę, pokaż księgozbiór albo podaj finanse.':'Powiedz: pokaż księgozbiór, podaj finanse albo rozpocznij wycenę.';
  if (page === 'journey-pick') return 'Powiedz: uruchom skaner, albo wybierz książkę ze zbiorów.';
  if (page === 'scan') return 'Zeskanuj kod, podaj ISBN głosem albo wybierz na ekranie rozpoznawanie wydania bez ISBN.';
  if (page === 'recognized') return (draft.title ? 'Rozpoznane wydanie: ' + draft.title + '. ' : 'Sprawdź dane wydania. ') + 'Jeśli dane się zgadzają, powiedz: dalej.';
  if (page === 'edit') return (voiceCondition.current?.help()||'Oceń stan książki na ekranie.')
   +' Gdy skończysz, powiedz: dalej.';
  if (page === 'valuation') return 'Powiedz: pobierz ceny, podaj wynik albo zapisz wycenę.';
  if (['detail','journey-done'].includes(page)) return 'Powiedz: podaj wynik, żeby usłyszeć zapisaną wycenę.';
  return 'Powiedz: rozpocznij wycenę, żeby przejść do wyceny książki.';
 }
 async function addCollection(value){
  const name=value.trim();
  if(!name||name.length>80||['wszystkie','kosz'].includes(name.toLocaleLowerCase('pl')))throw new Error('Podaj nazwę księgozbioru od 1 do 80 znaków.');
  const existing=collections.find(item=>item.toLocaleLowerCase('pl')===name.toLocaleLowerCase('pl'));
  if(existing)return existing;
  const result=await createCloudCollection(name);
  setCustomCollections(items=>[...new Set([...items,result.collection])]);
  return result.collection;
 }
 async function voiceCommand({action, isbn: spokenIsbn,condition,title,period,collection}, signal) {
  const pending=voiceArchive.current;
  voiceArchive.current=null;
  const currentBooks=booksRef.current.filter(book=>!book.archived);
  const normalized=value=>value.trim().toLocaleLowerCase('pl');
  function voiceNavigate(target) {
   setAiFlow(false);
   setJourney(null);
   go(target);
  }
  const destination=collection&&collections.find(item=>normalized(item)===normalized(collection));
  if(action==='create_collection'){
   if(!collection)return 'Podaj nazwę księgozbioru.';
   const name=await addCollection(collection);
   setQuery('');setStatusFilter('all');setFilter(name);voiceNavigate('collection');
   return 'Księgozbiór jest dostępny: '+name+'.';
  }
  if(action==='move_book'){
   if(!destination)return 'Podaj nazwę istniejącego księgozbioru.';
   const matches=title?currentBooks.filter(book=>normalized(book.title)===normalized(title)):currentBooks.filter(book=>book.id===active&&page==='detail');
   if(matches.length!==1)return 'Otwórz właściwy egzemplarz lub podaj jego pełny tytuł.';
   await persist({...matches[0],collection:destination},{recordHistory:false});
   setQuery('');setStatusFilter('all');setFilter(destination);voiceNavigate('collection');
   return 'Książka jest w księgozbiorze '+destination+'.';
  }
  if(action==='collection'){
   if(collection&&!destination)return 'Nie ma księgozbioru o tej nazwie.';
   setFilter(destination||'Wszystkie');setStatusFilter('all');setQuery(title || '');
   voiceNavigate('collection');
   const matches=currentBooks.filter(book=>(!destination||book.collection===destination)&&(!title||normalized(book.title).includes(normalized(title))));
   if(!matches.length)return title?'Brak pasujących książek.':'Twój księgozbiór jest pusty.';
   const names=matches.slice(0,5).map(book=>book.title.slice(0,70)).join(', ');
   return `Liczba książek: ${matches.length}. ${matches.length>5?'Pierwsze tytuły: ':''}${names}.`;
  }
  if(action==='finance'){
   const chosen=period==='current_month'?today().slice(0,7):/^\d{4}-(0[1-9]|1[0-2])$/.test(period)?period:'all';
   const report=summarize(booksRef.current,chosen);
   setMonth(chosen);
   voiceNavigate('finance');
   return `${chosen==='all'?'Łącznie':chosen}: sprzedane egzemplarze: ${report.sold}. Przychód: ${money(report.revenue)}. Wynik przed podatkiem: ${money(report.profit)}.`;
  }
  if(action==='cancel_archive')return pending?'Anulowano przeniesienie do kosza.':'Nie ma operacji do anulowania.';
  if(action==='confirm_archive'){
   if(!pending||pending.signal!==signal||signal.aborted||Date.now()>pending.expires)return 'Wskaż ponownie książkę do przeniesienia do kosza.';
   const book=currentBooks.find(item=>item.id===pending.id);
   if(!book||book.title!==pending.title)return 'Książka uległa zmianie. Wskaż ją ponownie.';
   if(busy)return 'Trwa zapisywanie innej zmiany. Spróbuj ponownie.';
   setAiFlow(false);setJourney(null);
   return await archive(book,true)?'Przeniesiono do kosza: '+book.title+'.':'Nie udało się przenieść książki do kosza.';
  }
  if(['archive_book','prepare_listing','publish_listing'].includes(action)){
   const matches=title?currentBooks.filter(book=>normalized(book.title)===normalized(title)):currentBooks.filter(book=>book.id===active&&['detail','listing','sale'].includes(page));
   if(!matches.length)return 'Podaj pełny tytuł książki z księgozbioru.';
   if(matches.length>1)return 'Kilka egzemplarzy ma ten tytuł. Otwórz właściwy egzemplarz i powiedz „tę książkę”.';
   const book=matches[0];
   if(action==='archive_book'){
    voiceArchive.current={id:book.id,title:book.title,signal,expires:Date.now()+45_000};
    return 'Czy przenieść do kosza książkę „'+book.title.slice(0,180)+'”? Powiedz tak albo anuluj.';
   }
   setActive(book.id);
   voiceNavigate('listing');
   return action==='publish_listing'
    ?'Karta ogłoszenia jest otwarta. Publikacja wymaga przejścia do serwisu sprzedaży.'
    :'Karta ogłoszenia jest otwarta dla książki „'+book.title.slice(0,180)+'”.';
  }
  if (action === 'help') return voiceHelp();
  if (action === 'resume' && page === 'home' && !busy) {
   const value=resumeJourney(savedJourney,books);
   if(!value||!continueJourney(true))return 'Nie ma szkicu do wznowienia.';
   const step=journeyStep(value.kind,value.page);
   const prompt=value.kind==='valuation'&&value.page==='scan'?' Pokaż kod kreskowy ISBN.':'';
   return 'Wracamy do kroku '+(step+1)+': '+journeys[value.kind].steps[step]+'.'+prompt;
  }
  if (action === 'start' && (!inVoiceJourney || page==='valuation') && !busy && !marketBusy) {
   startAi();
   return 'Rozpoczynam wycenę.';
  }
  if (action === 'scan' && canScan && !busy) {
   if (page !== 'scan') {
    setJourney('valuation');
    if(page==='home')openNewBook('scan');
    else newBook();
   }
   setCamera(true);
   return 'Otwieram skaner. Skieruj aparat na kod kreskowy książki.';
  }
  if (action === 'find_isbn' && inVoiceJourney && page === 'scan' && !busy) {
   if (!validIsbn(spokenIsbn)) return 'Nie rozpoznałem poprawnego ISBN. Możesz powtórzyć cyfry albo użyć skanera.';
   setCamera(false);
   return findBook(spokenIsbn);
  }
  if (inVoiceJourney && page === 'edit' && voiceCondition.current) {
   if (action === 'analyze_photos') return voiceCondition.current.analyze(signal);
   if (aiFlow&&action==='repeat_photos') return voiceCondition.current.repeat();
   if (aiFlow&&['next','confirm_condition'].includes(action)) return voiceCondition.current.confirm(condition);
   if (action === 'condition_result') return voiceCondition.current.describe();
  }
  if (action === 'next' && page === 'recognized' && (inVoiceJourney || journey === 'scan') && !busy) {
   prepareValuation();
   return 'Sprawdź stan egzemplarza i w razie potrzeby zrób zdjęcia. Kiedy skończysz, powiedz: dalej.';
  }
  if (action === 'next' && page === 'edit' && inVoiceJourney && !busy) {
   const moved = await saveBook();
   return moved ? 'Jesteś na ekranie wyceny. Powiedz: pobierz ceny.' : 'Sprawdź komunikat w formularzu książki.';
  }
  if (action === 'back') {
   if(journey&&journeyPages.includes(page)){journeyBack();return 'Wracam do poprzedniego kroku.';}
   if(page==='home')return 'Jesteś na ekranie startowym.';
   go(backPage);
   return 'Wracam do poprzedniego ekranu.';
  }
  if (page === 'valuation' && voiceValuation.current) {
   if (action === 'prices') return voiceValuation.current.prices(signal);
   if (action === 'save') return collection&&!destination?'Podaj nazwę istniejącego księgozbioru.':voiceValuation.current.save(destination||undefined);
   if (action === 'result') return voiceValuation.current.describe();
  }
  if (action === 'open_book' && page === 'journey-done' && selected) {
   setJourney(null);
   go('detail');
   return 'Książka jest otwarta. Wycenę znajdziesz w sekcji Porównanie cen.';
  }
  if (action === 'result' && selected && ['journey-done','detail'].includes(page)) {
   const result = bookValuation(selected);
   return result?.hasValue ? 'Zapisana wycena to ' + money(result.recommended) + '.' : 'Ta książka nie ma zapisanej kwoty wyceny.';
  }
  return voiceHelp();
 }
 const backPage=page==='detail'?'collection':['edit','valuation','listing','sale'].includes(page)?'detail':page==='amazon-settings'?'account':'home';
 const activeSection=journey&&journeyPages.includes(page)?(journey==='scan'?'scan':'home'):
  ['detail','edit','valuation','listing','sale'].includes(page)?'collection':page==='amazon-settings'?'account':page;
 if(!loaded)return <AccessGate state={accessState} message={error} onRetry={()=>window.location.reload()}/>;
 const nav=[['home',House,'Start'],['collection',Library,'Zbiory'],['scan',ScanBarcode,'Skanuj'],['finance',Wallet,'Finanse'],['account',UserRound,'Konto']];
 const themeModes=['light','dark','lumina'],themeLabels={light:'Jasny',dark:'Dark mode',lumina:'Lumina'},nextTheme=themeModes[(themeModes.indexOf(theme)+1)%themeModes.length];
 return <div className="app-shell">{pendingArchive&&<TrashConfirmation book={pendingArchive} busy={busy} onCancel={()=>setPendingArchive(null)} onConfirm={async()=>{const current=booksRef.current.find(b=>b.id===pendingArchive.id);if(current&&!current.archived)await archive(current,true);setPendingArchive(null);}}/>}<header className="hero"><div className="shelf" aria-hidden="true">{[1,2,3,4,5,6].map(n=><span key={n}/>)}</div><div className="assistant-controls"><VoiceGuide onCommand={voiceCommand} quickNext={quickNext} startLabel="Rozpocznij rozmowę"/></div><div className="hero-actions"><Notifications owner={user?.id} onAccount={()=>go('account')} onOpenBook={id=>{if(books.some(book=>book.id===id)){setActive(id);setJourney(null);go('detail');}else{go('collection');setToast('Książka nie jest już dostępna w tym księgozbiorze.');}}}/><InstallApp header/><IconButton icon={theme==='lumina'?Sparkles:SunMoon} label={`Motyw: ${themeLabels[theme]}. Zmień na ${themeLabels[nextTheme]}`} title={`Motyw: ${themeLabels[theme]}`} onClick={()=>setTheme(t=>themeModes[(themeModes.indexOf(t)+1)%themeModes.length])}/></div><span id="voice-photo-consent" className="fineprint">Podczas głosowej wyceny ujęcia książki trafiają do OpenAI w celu oceny stanu.</span></header>
 <main>{!(journey&&journeyPages.includes(page))&&page!=='home'&&<div className="screen-location"><button className="text-button" onClick={()=>go(backPage)}>← Wstecz</button><span>{({collection:'Zbiory',detail:'Zbiory / Książka',edit:'Zbiory / Edycja',valuation:'Zbiory / Wycena',listing:'Zbiory / Ogłoszenie',sale:'Zbiory / Sprzedaż',finance:'Finanse',account:'Konto','amazon-settings':'Konto / Amazon',help:'Pomoc'})[page]}</span></div>}{draftSync.status&&<section className="fineprint" aria-live="polite"><p>{draftSync.status}</p>{draftSync.problem&&<><button className="text-button" onClick={draftSync.retry}>Ponów synchronizację</button><button className="text-button" onClick={async()=>{if(window.confirm('Zastąpić szkic na koncie Twoją lokalną wersją?'))await draftSync.keepLocal();}}>Zachowaj mój szkic na koncie</button><button className="text-button" onClick={async()=>{if(window.confirm('Wczytać szkic z konta zamiast lokalnych zmian?')){setJourney(null);go('home');await draftSync.reload();}}}>Wczytaj szkic z konta</button></>}</section>}{journey&&journeyPages.includes(page)&&<JourneyProgress kind={journey} page={page} onBack={journeyBack} onPause={()=>go('home')}/>}<div className="storage-status">{user?<CheckCircle2 size={14}/>:<CloudOff size={14}/>}<span>{user?'Księgozbiór na koncie ChatGPT':'Łączenie z kontem ChatGPT'}</span></div>
 {error&&<div className="alert" role="alert">{error}<button onClick={()=>setError('')} aria-label="Zamknij komunikat"><X size={16}/></button></div>}
 {toast&&<div className="toast" role="status"><Check size={16}/>{toast}</div>}
 {!loaded?<><p role="status">Wczytuję księgozbiór konta ChatGPT…</p>{error&&<button className="secondary" onClick={()=>window.location.reload()}>Spróbuj ponownie</button>}</>:<>
 {page==='home'&&<>
  {savedJourney&&<section className="panel resume-journey">
   <h2>Wznów rozpoczętą ścieżkę</h2>
   <p>{savedJourney.draft.title||journeys[savedJourney.kind].title} · {journeys[savedJourney.kind].steps[journeyStep(savedJourney.kind,savedJourney.page)]}</p>
   <button className="primary" onClick={()=>continueJourney()}>Wznów</button>
   <button className="text-button" onClick={finishJourney}>Zakończ ścieżkę</button>
  </section>}
  <details className="panel"><summary>Tryb standardowy</summary><JourneyStart onStart={startJourney}/></details>
 </>}
 {page==='journey-pick'&&<><button className="back" onClick={()=>{setJourney(null);go('home');}}>Wróć do Startu</button><h1>Od której książki zaczynamy?</h1><button className="primary" onClick={newBook}><ScanBarcode/>Zeskanuj nową książkę</button><h2>Lub wybierz ze zbiorów</h2>{live.filter(b=>!b.sale).map(b=><BookRow key={b.id} book={b} onClick={()=>journeyBook(b)}/>)}{!live.filter(b=>!b.sale).length&&<p className="notice">Zacznij od zeskanowania pierwszej książki.</p>}</>}
 {page==='journey-done'&&selected&&<><span className="eyebrow">Gotowe</span><h1>{journey==='collect'?'Książka jest w zbiorach.':selected.valuation?'Wycena zapisana.':'Książka zapisana bez wyceny.'}</h1><BookValue book={selected}/><button className="primary" onClick={()=>{setJourney(null);go('detail');}}>Otwórz książkę</button><button className="secondary" onClick={()=>{setJourney('selling');go(bookValuation(selected)?.hasValue?'listing':'valuation');}}>Przejdź do sprzedaży</button><button className="secondary" onClick={()=>{finishJourney();}}>Zakończ i wróć na Start</button></>}
 {page==='scan'&&<><span className="eyebrow">Nowy egzemplarz</span><h1>Rozpoznaj książkę.</h1><p className="lede">Zeskanuj kod kreskowy, odczytaj numer ISBN ze zdjęcia albo wpisz go ręcznie.</p>{camera?<Scanner onFound={value=>{setCamera(false);findBook(value);}} onError={setError} onClose={()=>setCamera(false)}/>:<button className="camera-box" onClick={()=>{setError('');setCamera(true);}}><ScanBarcode size={54}/><span>Uruchom skaner aparatu</span><small>Wymaga zgody na użycie kamery</small></button>}<details className="panel" open={aiFlow?undefined:true}><summary>Inny sposób rozpoznania</summary><IsbnPhoto onUse={findBook}/><EditionLookup onUse={data=>{setIsbn('');applyEdition(data,'Porównaj dane z książką. Potwierdź wydanie po uzupełnieniu danych.');}}/><form onSubmit={e=>{e.preventDefault();findBook(isbn);}}><Field id="isbn" label="Numer ISBN" value={isbn} onChange={e=>changeLookupIsbn(e.target.value)} placeholder="np. 9780140328721" autoComplete="off" inputMode="text"/><button className="primary" disabled={busy||!isbn.trim()}><Search size={19}/>{busy?'Szukam książki…':'Pobierz dane książki'}</button></form>{lookupStatus&&<p className="fineprint" role="status">{lookupStatus}</p>}<button className="secondary" onClick={()=>applyEdition({isbn:validIsbn(isbn)?isbn13(isbn):''},'Wpisz znane dane. ISBN jest opcjonalny przy zapisie do zbiorów.')}>Wpiszę dane ręcznie</button><p className="fineprint">Katalogi: Open Library i Google Books, następnie połączony Amazon.pl. Amazon korzysta z limitu RapidAPI: maksymalnie 2 nowe zapytania o dane wydania; zapisane odpowiedzi są wykorzystywane ponownie.</p></details></>}
 {page==='recognized'&&<><button className="back" onClick={journeyBack}><ArrowLeft size={17}/>Wróć do ISBN</button><span className="eyebrow">Rozpoznanie książki</span><h1>{draft.title?'Czy to Twoja książka?':'Nie znaleźliśmy danych.'}</h1>{lookupStatus&&<p className="notice" role="status">{lookupStatus}</p>}<section className="panel"><p>ISBN: <strong>{draft.isbn||'Nie podano'}</strong></p><Field id="recognized-title" label="Tytuł" value={draft.title} placeholder="Możesz uzupełnić później" onChange={e=>editField('title',e.target.value)}/><Field id="recognized-author" label="Autor · opcjonalnie" value={draft.author} onChange={e=>editField('author',e.target.value)}/>{draft.publisher&&<p>{draft.publisher} {draft.year}</p>}</section><div className="journey-actions">{journey!=='collect'&&<button className="primary" disabled={busy} onClick={prepareValuation}>{journey==='scan'?'Wyceń książkę':'Dalej: stan i wycena'}</button>}<button className={journey==='collect'?'primary':'secondary'} disabled={busy} onClick={saveRecognized}>{busy?'Zapisuję…':draft.title?'Zapisz w zbiorach bez wyceny':'Zapisz do uzupełnienia'}</button></div><p className="fineprint">{journey==='collect'?'Zapis nie wymaga wyceny.':'Wycena nie wymaga wcześniejszego zapisu książki. Brak danych rynkowych może uniemożliwić wycenę.'}</p></>}
 {page==='edit'&&aiFlow&&<><h1>Oceń stan książki</h1><p className="lede">{draft.title}</p><BookPhotos key={draft.id} aiFlow bookId={draft.id} owner={user?.id||'local'} book={draft} voiceRef={voiceCondition} onApply={(next,revision)=>{
 const reviewed=applyReviewedCondition(draft,next,revision);
 if(reviewed===draft)throw new Error('Dane książki zmieniły się. Powtórz ocenę.');
 return saveBook(null,reviewed).then(moved=>{if(!moved)throw new Error('Nie udało się przejść do wyceny. Sprawdź dane książki.');});
 }}/><button type="button" className="secondary" onClick={()=>setAiFlow(false)}>Przejdź do trybu standardowego</button></>}
 {page==='edit'&&!aiFlow&&<><button className="back" onClick={()=>journey?journeyBack():go(active===draft.id?'detail':'scan')}><ArrowLeft size={17}/>Wróć</button><span className="eyebrow">Nowy egzemplarz</span><h1>{books.some(b=>b.id===draft.id)?'Edytuj książkę':journey?'Oceń stan książki.':'Sprawdź i kliknij.'}</h1>{lookupStatus&&<div className="notice">{lookupStatus}</div>}<form onSubmit={saveBook}><section className="book-confirm"><Cover book={draft}/><div><strong>{draft.title||'Brak tytułu'}</strong><p>{draft.author||'Autor nieznany'}{draft.year?' · '+draft.year:''}</p><small>{draft.isbn||'Bez ISBN'}</small></div></section><BookDataDetails key={draft.id} initialOpen={!journey&&!draft.title}><Field id="title" label="Tytuł" value={draft.title} required={!journey} maxLength={300} onChange={e=>editField('title',e.target.value)}/><Field id="author" label="Autor" value={draft.author} maxLength={300} onChange={e=>editField('author',e.target.value)}/><Field id="book-isbn" label="ISBN" value={draft.isbn} onChange={e=>editField('isbn',e.target.value)}/><div className="form-grid"><Field id="publisher" label="Wydawnictwo" value={draft.publisher} onChange={e=>editField('publisher',e.target.value)}/><Field id="year" label="Rok wydania" value={draft.year} onChange={e=>editField('year',e.target.value)}/></div></BookDataDetails><EditionDetails book={draft} onChange={editField}/><Choices label="Gdzie ją dodać?" value={draft.collection} options={[...new Set([...collections,draft.collection].filter(Boolean))]} onChange={value=>editField('collection',value)}/><BookPhotos key={(user?.id||'local')+draft.id} bookId={draft.id} owner={user?.id||'local'} book={draft} voiceRef={voiceCondition} onApply={(next,revision)=>setDraft(current=>applyReviewedCondition(current,next,revision))}/><Choices label="Stan książki" value={draft.condition} options={['Jak nowy','Bardzo dobry','Dobry','Przeciętny','Słaby']} onChange={value=>editField('condition',value)}/><details className="panel"><summary>Zaznacz wady ręcznie · opcjonalnie</summary><div className="defect-grid">{defectsList.map(([key,label])=><label className="defect-option" key={key}><input type="checkbox" checked={!!draft.defects?.[key]} onChange={e=>editField('defects',{...draft.defects,[key]:e.target.checked})}/><span>{label}</span></label>)}</div><button type="button" className="secondary" onClick={()=>editField('condition',suggestedCondition(draft.defects))}>Ustaw sugerowany stan: {suggestedCondition(draft.defects)}</button></details>{!journey&&<BookMarket key={draft.id} book={draft} auto={false} onBusy={setMarketBusy} onOffers={(rows,isbn)=>setDraft(current=>{if(!validIsbn(current.isbn)||isbn13(current.isbn)!==isbn)return current;const retained=(current.valuation?.offers??[]).filter(o=>o.provider!=='amazon');return {...current,valuation:createBookValuation(current,[...retained,...rows])};})}/>}{!journey&&<details className="panel"><summary>Cena zakupu i notatki · opcjonalnie</summary><Field id="notes" label="Notatki"><textarea id="notes" rows={3} value={draft.notes} maxLength={3000} onChange={e=>editField('notes',e.target.value)}/></Field><div className="form-grid"><Field id="purchase-price" label="Cena zakupu (zł)" type="number" min="0" step="0.01" value={draft.purchasePrice??''} onChange={e=>editField('purchasePrice',e.target.value)} placeholder="Nieznana"/><Field id="purchase-date" label="Data zakupu" type="date" value={draft.purchaseDate} max={today()} onChange={e=>editField('purchaseDate',e.target.value)}/></div><Field id="purchase-cost" label="Dodatkowe koszty (zł)" type="number" min="0" step="0.01" value={draft.purchaseCost??0} onChange={e=>editField('purchaseCost',e.target.value)}/></details>}<button className="success" disabled={busy||marketBusy}><Check/>{busy?'Zapisuję…':marketBusy?'Czekam na ceny…':journey==='valuation'||journey==='selling'?'Dalej: pobierz ceny i wyceń':'Zapisz książkę'}</button></form></>}
 {page==='collection'&&<section className="compact-screen">
  <div className="compact-heading"><h1>Księgozbiory</h1><IconButton icon={Plus} label="Dodaj książkę" onClick={scanBook}/></div>
  <div className="collection-strip" ref={collectionStrip} role="group" aria-label="Wybierz księgozbiór">
   {['Wszystkie',...collections.filter(name=>!['Wszystkie','Kosz'].includes(name)),'Kosz'].map(name=><button key={name} type="button" aria-pressed={filter===name} onClick={()=>{setFilter(name);setQuery('');setStatusFilter('all');}}>{name}</button>)}
  </div>
  <div className="collection-search"><input type="search" aria-label="Szukaj w księgozbiorze" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Tytuł, autor lub ISBN"/><button className="secondary" aria-expanded={collectionTools} aria-controls="collection-tools" onClick={()=>setCollectionTools(open=>!open)}>Opcje</button></div>
  <div id="collection-tools" hidden={!collectionTools}>
   <div className="panel"><div className="form-grid"><Field id="status-filter" label="Status"><select id="status-filter" value={statusFilter} onChange={e=>setStatusFilter(e.target.value)}><option value="all">Wszystkie</option><option value="held">W zbiorach</option><option value="sold">Sprzedane</option></select></Field><Field id="sort" label="Sortowanie"><select id="sort" value={sort} onChange={e=>setSort(e.target.value)}><option value="newest">Ostatnio dodane</option><option value="title">Tytuł A–Z</option><option value="author">Autor A–Z</option><option value="price">Cena zakupu malejąco</option></select></Field></div><details><summary>Utwórz księgozbiór</summary><form onSubmit={async e=>{e.preventDefault();setBusy(true);setError('');try{const name=await addCollection(newCollection);setNewCollection('');setQuery('');setStatusFilter('all');setFilter(name);setToast('Księgozbiór jest dostępny: '+name);}catch(error){setError(error.message);}finally{setBusy(false);}}}><Field id="new-collection" label="Nazwa księgozbioru" value={newCollection} onChange={e=>setNewCollection(e.target.value)} maxLength={80} required/><button className="primary" disabled={busy}>Utwórz</button></form></details></div>
   <details className="panel"><summary>Wartość i odświeżanie wycen</summary><CollectionValue summary={portfolio}/><RefreshValuations books={books} onSave={persist}/></details>
   <details className="panel"><summary>Import i eksport</summary><ImportExport books={books} onImport={importBooks} canImport={!!user&&loaded}/></details>
  </div>
  <BookPages page={collectionPosition.key===collectionKey?collectionPosition.index:0} onPage={index=>setCollectionPosition({key:collectionKey,index})} books={selectBooks(books,{query,collection:filter,status:statusFilter,sort})} empty={books.length?'Brak pasujących książek.':'Księgozbiór jest pusty.'} renderBook={b=><div className="collection-book-row" key={b.id}><BookRow book={b} onClick={()=>{setActive(b.id);setJourney(null);go('detail');}}/><button type="button" className="text-button" disabled={busy} aria-label={(b.archived?'Przywróć książkę: ':'Przenieś do kosza: ')+b.title} onClick={()=>b.archived?archive(b,false):setPendingArchive(b)}>{b.archived?<Undo2 size={16}/>:<Trash2 size={16}/>} {b.archived?'Przywróć':'Do kosza'}</button></div>}/>
 </section>}
 {page==='detail'&&selected&&<><button className="back" onClick={()=>go('collection')}><ArrowLeft size={17}/>Księgozbiór</button><div className="detail-book"><Cover book={selected}/><span className="eyebrow">{selected.collection}</span><h1>{selected.title}</h1><p>{selected.author||'Autor nieuzupełniony'}</p></div><div className="panel"><div className="data-row"><span>Stan</span><strong>{selected.condition}</strong></div><div className="data-row"><span>ISBN</span><strong>{selected.isbn||'Brak'}</strong></div><div className="data-row"><span>Wydanie</span><strong>{[selected.publisher,selected.year].filter(Boolean).join(', ')||'Brak danych'}</strong></div><div className="data-row"><span>Cena zakupu</span><strong>{selected.purchasePrice===null?'Nieznana':money(selected.purchasePrice)}</strong></div><Data label="Koszty zakupu" value={money(selected.purchaseCost??0)}/>{defectsList.filter(([key])=>selected.defects?.[key]).length>0&&<p className="fineprint">Wady: {defectsList.filter(([key])=>selected.defects?.[key]).map(([,label])=>label).join(', ')}</p>}{selected.notes&&<p className="notes">{selected.notes}</p>}<span className="fineprint">Dane: {selected.source}</span></div>{selected.sale&&<div className="panel"><span className="badge green">Sprzedana · {selected.sale.date}</span><h2>{money(selected.sale.price)}</h2><p>Wynik: {selected.purchasePrice===null?'Niepełne dane':money(selected.sale.price-selected.purchasePrice-(selected.purchaseCost??0)-selected.sale.cost)}</p></div>}{selected.archived?<button className="success" disabled={busy} onClick={()=>archive(selected,false)}>Przywróć z kosza</button>:<><button className="secondary" onClick={()=>{setDraft({...selected,purchasePrice:selected.purchasePrice??''});setLookupStatus('');go('edit');}}><Pencil size={18}/>Edytuj dane</button><button className="success" onClick={()=>go('sale')}>{selected.sale?'Popraw dane sprzedaży':'Oznacz jako sprzedaną'}</button><button className="danger-quiet" disabled={busy} onClick={()=>setPendingArchive(selected)}><Trash2 size={17}/>Przenieś do kosza</button></>}<BookPhotos key={(user?.id||'local')+selected.id} bookId={selected.id} owner={user?.id||'local'} book={selected} onApply={async next=>{if(next.valuation)next.valuation=createBookValuation(next,next.valuation.offers,next.valuation.kind);await persist(next);}} onManual={()=>{setDraft({...selected,purchasePrice:selected.purchasePrice??''});setLookupStatus('');go('edit');}}/><section className="panel"><span className="eyebrow">Porównanie cen</span><h2>Sprawdź potencjalną cenę.</h2><BookValue book={selected}/><p>Pobierz oferty Amazon.pl lub dodaj własne porównania. Silnik uwzględni stan i pokaże uzasadnienie.</p>{selected.valuation&&<p className="fineprint">Masz zapisane porównania. {selected.valuation.fingerprint!==valuationFingerprint(selected)?'Dane książki zmieniły się — wynik zostanie przeliczony.':'Wynik przeliczamy przy otwarciu, uwzględniając wiek ofert.'}</p>}<button className="primary" onClick={()=>go('valuation')}>Porównaj ceny tej książki</button><p className="fineprint">Pobieranie cen Amazon.pl jest dostępne w porównaniu. Ocenę stanu ze zdjęć znajdziesz powyżej.</p></section></>}
 {page==='detail'&&selected&&!selected.sale&&!selected.archived&&<section className="listing-entry panel"><Megaphone className="blue"/><span className="eyebrow">Sprzedaż</span><h2>Przygotuj kompletne ogłoszenie</h2><p>Tytuł, cena, opis i Twoje zdjęcia — gotowe do skopiowania lub udostępnienia.</p><button className="primary" onClick={()=>go('listing')}><Megaphone size={18}/>Przygotuj ogłoszenie</button></section>}
 {page==='detail'&&selected&&<><RecordedFeatures book={selected}/><ValuationHistory book={selected}/></>}
 {page==='valuation'&&selected&&<Valuation key={selected.id+(user?.id||'local')} book={selected} collections={collections} voiceRef={voiceValuation} onDraftChange={journey?keepDraftComparisons:undefined} onBack={()=>journey?journeyBack():go('detail')} onSaveWithoutValuation={journey?()=>saveWithoutValuation(selected):undefined} onSave={async (valuation,changes)=>{await persist({...selected,...changes,valuation});if(journey)go(journey==='selling'?'listing':'journey-done');}}/>}
 {page==='listing'&&journey&&<button className="secondary" onClick={finishJourney}>Zakończ przygotowanie ogłoszenia</button>}
 {page==='listing'&&selected&&<SaleListing key={selected.id+(user?.id||'local')} book={selected} owner={user?.id||'local'} onBack={()=>journey?journeyBack():go('detail')} onValuation={()=>go('valuation')} onPhotos={()=>go('detail')}/>}
 {page==='sale'&&selected&&<SaleForm book={selected} voiceRef={voiceValuation} onBack={()=>journey?journeyBack():go('detail')} onSave={async sale=>{setBusy(true);try{await persist({...selected,sale});setPage('detail');setToast('Sprzedaż zapisana. Finanse są zaktualizowane.');}catch(e){setError('Nie udało się zapisać sprzedaży: '+e.message);}finally{setBusy(false);}}} busy={busy}/>}
 {page==='finance'&&<section className="compact-screen">
  <div className="compact-heading finance-heading"><h1>Finanse</h1><Field id="month" label="Okres"><select id="month" value={month} onChange={e=>setMonth(e.target.value)}><option value="all">Łącznie</option>{[...new Set([today().slice(0,7),...books.flatMap(b=>[b.purchaseDate?.slice(0,7),b.sale?.date?.slice(0,7)]).filter(Boolean)])].sort().reverse().map(m=><option key={m} value={m}>{m}</option>)}</select></Field></div>
  <FinanceCards labels={['Sprzedaż','Przepływ','Wartość','Historia']}>
   <div><div className="panel"><span>Wynik sprzedaży · przed podatkiem</span><div className={'big-number '+(stats.profit<0?'red':'green')}>{money(stats.profit)}</div><Data label="Przychód ze sprzedaży" value={money(stats.revenue)}/><Data label="Zakup i dostawa sprzedanych książek" value={stats.profit===null?'Brak części danych':money(stats.buy)}/><Data label="Koszty sprzedaży" value={money(stats.fees)}/><Data label="Sprzedane egzemplarze" value={stats.sold}/></div></div>
   <div><div className="panel"><h2>Przepływ pieniędzy</h2><Data label="Wpływy" value={money(stats.revenue)}/><Data label="Wydatki w okresie" value={stats.balance===null?'Niepełne dane':money(stats.spending)}/><Data label="Bilans" value={money(stats.balance)} tone={stats.balance<0?'red':'green'}/><p className="fineprint">Wydatki obejmują ceny zakupu, przypisane koszty zakupu i koszty sprzedaży, także dla książek przeniesionych do kosza. {stats.unknownDate?'Uzupełnij daty zakupów, aby policzyć bilans.':''}</p></div></div>
   <div><CollectionValue summary={portfolio}/><div className="panel"><Data label="Koszt książek nadal w zbiorach" value={money(stats.heldCost)}/><p className="fineprint">Stan obecny. Koszt zakupu jest oddzielony od szacowanej wartości książek.</p></div></div>
   <div><ValuationHistory books={books}/></div>
  </FinanceCards>
 </section>}
 {page==='amazon-settings'&&<AmazonSettings onBack={()=>go('account')}/>} 
 {page==='assistant'&&<Assistant book={selected} books={books} currentPage={lastPage.current} onBack={()=>go(lastPage.current)} onNavigate={assistantNavigate}/>} 
 {page==='account'&&<><AiUsage/><Invitations/></>}
 {page==='account'&&<><span className="eyebrow">Twoje konto</span><h1>Twój księgozbiór.</h1><section className="panel"><h2>Konto ChatGPT</h2><p>{user?.email}</p><div className="notice">Książki i zdjęcia zapisują się na tym koncie i są dostępne na innych urządzeniach. Nie potrzebujesz osobnego logowania Google.</div><a className="secondary" href="/signout-with-chatgpt?return_to=%2F" target="_top">Wyloguj z ChatGPT</a></section>
 {localToMove.length>0&&<section className="panel"><h2>Książki zapisane na tym urządzeniu</h2><p>Masz {localToMove.length} lokalnych książek. Skopiuj je na konto ChatGPT razem ze zdjęciami. Lokalna kopia pozostanie bez zmian.</p><button className="primary" disabled={migrating} onClick={moveLocalLibrary}>{migrating?'Przenoszę…':'Przenieś na konto ChatGPT'}</button></section>}
 {supabase&&<details className="panel"><summary>Przenieś dane z dotychczasowego konta Google</summary><p>Jednorazowe przeniesienie książek i zdjęć ze starego konta na konto ChatGPT. Oba konta muszą mieć ten sam adres e-mail. Istniejące książki na koncie ChatGPT pozostaną bez zmian.</p>{legacySession?<><p className="fineprint">Dotychczasowe konto: {legacySession.user.email}</p><button className="primary" disabled={legacyBusy} onClick={moveLegacyLibrary}>{legacyBusy?'Kopiuję książki i zdjęcia…':'Skopiuj dane na konto ChatGPT'}</button>{legacySession.user.email?.toLowerCase()!==user?.email?.toLowerCase()&&<button className="secondary" disabled={legacyBusy} onClick={async()=>{await supabase.auth.signOut({scope:'local'});setLegacySession(null);}}>Wybierz inne konto Google</button>}</>:<button className="secondary" onClick={async()=>{setAuthError('');try{localStorage.setItem('aestilibrum.legacy-return','yes');const {error}=await supabase.auth.signInWithOAuth({provider:'google',options:{redirectTo:window.location.origin+'/'}});if(error)throw error;}catch(e){setAuthError(e.message);}}}>Otwórz stare konto Google do przeniesienia</button>}</details>}
 {authError&&<p className="alert" role="alert">{authError}</p>}
 <section className="panel"><span className="eyebrow">Integracje</span><h2>Amazon przez RapidAPI</h2><p>Dodaj klucz, sprawdź limit i przetestuj oferty dla ISBN.</p><button className="primary" onClick={()=>go('amazon-settings')}>Skonfiguruj Amazon</button></section>
 <button className="secondary" onClick={exportBooks}><Download size={18}/>Pobierz kopię danych</button><section className="panel"><span className="eyebrow">Ustawienia</span><h2>O aplikacji</h2><div className="data-row"><span>Wersja aplikacji</span><strong>1.7.1</strong></div></section><InstallApp/></>}
 {page==='help'&&<><span className="eyebrow">Pomoc</span><h1>Przejdźmy przez<br/>kolejny krok.</h1><div className="panel"><h2>Jak dodać książkę?</h2><p>Naciśnij środkowy przycisk „Skanuj”. Odczytaj kod aparatem albo wpisz ISBN. Sprawdź pobrane dane i zapisz egzemplarz.</p><button className="primary" onClick={scanBook}>Dodaj książkę</button></div><div className="panel"><h2>Gdzie są moje książki?</h2><p>W zakładce „Zbiory”. Obecnie {user?'na Twoim koncie.':'pojawią się po wczytaniu konta ChatGPT.'}</p></div><div className="panel"><h2>Co już działa?</h2><p>Dodawanie, edycja, wyszukiwanie, kosz, zapis sprzedaży i finanse. Działają też filtry, sortowanie, zdjęcia, import i eksport JSON/CSV oraz wycena na podstawie ofert Amazon.pl. Asystent AI podpowie kolejny krok, wyjaśni wycenę, pomoże ustalić cenę i przygotuje opis sprzedaży. Analiza zdjęć i asystent korzystają ze wspólnego limitu wywołań na Twoim koncie. Pozostałą liczbę sprawdzisz w zakładce Konto.</p></div><button className="secondary" onClick={()=>go(lastPage.current)}>Wróć do poprzedniego kroku</button></>}
 </>}
 </main><nav className="bottom-nav" aria-label="Menu główne">{nav.map(([p,Icon,label])=><button key={p} className={(p==='scan'?'scan-main ':'')+(activeSection===p?'active':'')} aria-current={activeSection===p?'page':undefined} onClick={()=>{if(p==='scan')scanBook();else{setAiFlow(false);setJourney(null);go(p);}}}><Icon size={p==='scan'?25:21}/><span>{label}</span></button>)}</nav></div>;
}
function BookPages({books,empty,renderBook,page,onPage}){
 const size=4,count=Math.ceil(books.length/size),index=Math.min(page,Math.max(0,count-1));
 if(!books.length)return <p className="panel" role="status">{empty}</p>;
 return <>
  {books.slice(index*size,(index+1)*size).map(renderBook)}
  <div className="book-pages" aria-label="Strony książek">
   {count>1&&<button className="text-button" disabled={index===0} onClick={()=>onPage(index-1)}>← Poprzednie</button>}
   <span role="status">{index*size+1}–{Math.min((index+1)*size,books.length)} z {books.length}</span>
   {count>1&&<button className="text-button" disabled={index+1===count} onClick={()=>onPage(index+1)}>Następne →</button>}
  </div>
 </>;
}

function FinanceCards({labels,children}){
 const track=useRef(null);
 const [current,setCurrent]=useState(0);
 function show(index){
  const element=track.current;
  const behavior=window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth';
  element.scrollTo({left:index*element.clientWidth,behavior});
 }
 return <>
  <div className="finance-tabs" role="group" aria-label="Widoki finansów">
   {labels.map((label,index)=><button type="button" key={label} aria-pressed={current===index} onClick={()=>show(index)}>{label}</button>)}
  </div>
  <p className="finance-position" role="status">{labels[current]} · {current+1} z {labels.length}</p>
  <div className="finance-track" ref={track} onScroll={event=>{
   const {scrollLeft,clientWidth}=event.currentTarget;
   if(clientWidth)setCurrent(Math.max(0,Math.min(labels.length-1,Math.round(scrollLeft/clientWidth))));
  }}>{children.map((child,index)=><section key={labels[index]} className="finance-slide" aria-label={labels[index]}>{child}</section>)}</div>
 </>;
}

function Data({label,value,tone=''}){return <div className="data-row"><span>{label}</span><strong className={tone}>{value}</strong></div>;}
function BookRow({book,onClick}){return <button className="book-row" onClick={onClick}><Cover book={book}/><span className="book-info"><strong>{book.title}</strong><span>{book.author||'Autor nieuzupełniony'}</span><small>{book.collection} · {book.sale?'Sprzedana':book.condition}{book.archived?' · Kosz':''}</small><BookValue book={book} compact/></span><ArrowUpRight size={17}/></button>;}
function SaleForm({book,onBack,onSave,busy}){
 const [price,setPrice]=useState(book.sale?.price??''),[cost,setCost]=useState(book.sale?.cost??0),[date,setDate]=useState(book.sale?.date??today()),[error,setError]=useState('');
 const p=amount(price),c=amount(cost),profit=book.purchasePrice===null||p===null||!Number.isFinite(p)||!Number.isFinite(c)?null:p-book.purchasePrice-(book.purchaseCost??0)-c;
 return <><button className="back" onClick={onBack}><ArrowLeft size={17}/>Wróć</button><h1>Zapisz sprzedaż.</h1><p>{book.title}</p><form onSubmit={e=>{e.preventDefault();if(p===null||!Number.isFinite(p)||c===null||!Number.isFinite(c)||!date){setError('Uzupełnij poprawne kwoty i datę.');return;}onSave({price:p,cost:c,date});}}><Field id="sale-price" label="Otrzymana cena sprzedaży (zł) *" type="number" min="0" step="0.01" value={price} required onChange={e=>setPrice(e.target.value)}/><Field id="sale-cost" label="Twoje koszty sprzedaży (zł) *" type="number" min="0" step="0.01" value={cost} required onChange={e=>setCost(e.target.value)}/><p className="fineprint">Prowizja, opakowanie i wysyłka opłacona przez Ciebie. Nie doliczaj drugi raz kosztów pokrytych przez kupującego.</p><Field id="sale-date" label="Data sprzedaży *" type="date" value={date} max={today()} required onChange={e=>setDate(e.target.value)}/><div className="panel"><span>Wynik tej sprzedaży · przed podatkiem</span><div className={'big-number '+(profit<0?'red':'green')}>{money(profit)}</div>{book.purchasePrice===null&&<p className="fineprint">Uzupełnij cenę zakupu w danych książki.</p>}</div>{error&&<p className="alert" role="alert">{error}</p>}<button className="success" disabled={busy}>{busy?'Zapisuję…':'Zapisz sprzedaż'}</button></form></>;
}
function Scanner({onFound,onError,onClose}){
 const video=useRef(null);const [status,setStatus]=useState('Uruchamiam aparat…');
 useEffect(()=>{let stopped=false,stream=null,timer=null;
  (async()=>{try{
   if(!window.isSecureContext||!navigator.mediaDevices?.getUserMedia)throw new Error('Aparat wymaga bezpiecznego połączenia HTTPS. Możesz wpisać ISBN ręcznie.');
   if(!('BarcodeDetector' in window))throw new Error('Ta przeglądarka nie obsługuje jeszcze skanera. Wpisz ISBN ręcznie lub otwórz aplikację w Chrome na Androidzie.');
   const formats=await window.BarcodeDetector.getSupportedFormats();if(!formats.includes('ean_13'))throw new Error('Brak obsługi kodów książek w tej przeglądarce. Wpisz ISBN ręcznie.');
   stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
   if(stopped){stream.getTracks().forEach(t=>t.stop());return;}
   video.current.srcObject=stream;await video.current.play();setStatus('Skieruj aparat na kod ISBN.');
   const detector=new window.BarcodeDetector({formats:['ean_13']});
   const tick=async()=>{if(stopped)return;try{const results=await detector.detect(video.current);const match=results.find(r=>validIsbn(r.rawValue));if(match){onFound(match.rawValue);return;}}catch{setStatus('Nie udało się odczytać kodu. Popraw ostrość lub wpisz ISBN ręcznie.');}if(!stopped)timer=setTimeout(tick,350);};tick();
  }catch(e){if(!stopped){onError(e.name==='NotAllowedError'?'Brak zgody na aparat. Możesz wpisać ISBN ręcznie.':e.message);onClose();}}})();
  return()=>{stopped=true;clearTimeout(timer);stream?.getTracks().forEach(t=>t.stop());};
 },[]);
 return <div className="scanner"><video ref={video} playsInline muted autoPlay aria-label="Podgląd aparatu"/><div className="scanner-target" aria-hidden="true"/><p role="status">{status}</p><button className="secondary" onClick={onClose}>Zamknij aparat</button></div>;
}
createRoot(document.getElementById('root')).render(<App/>);
if('serviceWorker' in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('/sw-runtime.js').catch(()=>{}));
