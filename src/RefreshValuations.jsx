import React,{useEffect,useRef,useState} from 'react';
import {validIsbn} from './domain.js';
import {bookValuation,createBookValuation} from './book-valuation.js';
import {loadAmazonMarket} from './market-workflow.js';
export default function RefreshValuations({books,onSave}){
 const eligible=books.filter(b=>!b.sale&&!b.archived&&validIsbn(b.isbn));
 const [chosen,setChosen]=useState(()=>eligible.filter(b=>!bookValuation(b)?.hasValue).map(b=>b.id)),[busy,setBusy]=useState(false),[rows,setRows]=useState([]),[phase,setPhase]=useState('');
 const stop=useRef(false),alive=useRef(true),controller=useRef(null);
 useEffect(()=>{alive.current=true;return()=>{alive.current=false;stop.current=true;controller.current?.abort();};},[]);
 async function run(){
  const queue=eligible.filter(b=>chosen.includes(b.id));if(!queue.length)return;
  stop.current=false;setBusy(true);setRows([]);
  for(const book of queue){
   if(stop.current)break;
   const c=new AbortController();controller.current=c;
   try{
    const offers=await loadAmazonMarket(book.isbn,{signal:c.signal,onPhase:value=>{if(alive.current)setPhase(book.title+' · '+value);}});
    if(!offers.length)throw new Error('Brak ofert. Poprzednia wycena została zachowana.');
    const valuation=createBookValuation(book,[...(book.valuation?.offers||[]).filter(o=>o.provider!=='amazon'),...offers]);
    if(!bookValuation({...book,valuation})?.hasValue)throw new Error('Brak podstaw do nowej wyceny. Poprzednia została zachowana.');
    if(!alive.current)break;
    await onSave({...book,valuation});
    if(alive.current)setRows(old=>[...old,{id:book.id,title:book.title,ok:true,message:'Wycena i historia zapisane'}]);
   }catch(e){
    if(!alive.current)break;
    setRows(old=>[...old,{id:book.id,title:book.title,ok:false,message:e.message}]);
    // Stop on any failure so provider outages or quota errors cannot consume the rest of the queue.
    stop.current=true;
   }
  }
  if(alive.current){setBusy(false);setPhase(stop.current?'Zatrzymano. Zapisane wyniki pozostają w zbiorze.':'Odświeżanie zakończone.');}
 }
 return <section className="panel"><span className="eyebrow">Aktualizacja cen</span><h2>Odśwież wyceny zbioru</h2><p>Wybierz egzemplarze. Sprawdzamy je kolejno, a każda poprawna wycena zapisuje się od razu.</p><div className="listing-copy-row"><button className="secondary" disabled={busy} onClick={()=>setChosen(eligible.filter(b=>!bookValuation(b)?.hasValue).map(b=>b.id))}>Bez aktualnej wyceny</button><button className="secondary" disabled={busy} onClick={()=>setChosen(eligible.map(b=>b.id))}>Wybierz wszystkie</button></div><details><summary>Wybrane książki ({chosen.filter(id=>eligible.some(b=>b.id===id)).length}/{eligible.length})</summary>{eligible.map(book=><label className="defect-option" key={book.id}><input type="checkbox" disabled={busy} checked={chosen.includes(book.id)} onChange={e=>setChosen(old=>e.target.checked?[...old,book.id]:old.filter(id=>id!==book.id))}/><span>{book.title}</span></label>)}</details><p className="fineprint">Do {eligible.filter(b=>chosen.includes(b.id)).length*3} zapytań do dostawcy. Trafienia w pamięci podręcznej nie zużywają limitu. Obowiązują istniejące limity integracji. Pomijamy książki sprzedane, kosz i brak poprawnego ISBN.</p>{busy?<><progress max={Math.max(1,chosen.length)} value={rows.length} style={{width:'100%'}} aria-label="Postęp aktualizacji"/><button className="secondary" onClick={()=>{stop.current=true;setPhase('Kończę bieżącą książkę…');}}>Zatrzymaj po tej książce</button></>:<button className="primary" disabled={!eligible.some(b=>chosen.includes(b.id))} onClick={run}>Odśwież wybrane wyceny</button>}{phase&&<p role="status">{phase}</p>}{rows.map(row=><div className="data-row" key={row.id}><span>{row.title}<br/>{row.message}</span><strong className={row.ok?'green':'red'}>{row.ok?'✓':'!'}</strong></div>)}<p className="fineprint">Błąd zatrzymuje kolejkę. Nie ponawiamy zapytań automatycznie.</p></section>;
}
