import React,{useEffect,useRef,useState} from 'react';
import IsbnPhoto from './IsbnPhoto.jsx';
import {findEditionCandidates} from './edition-catalog.js';

export default function EditionLookup({onUse}){
 const [open,setOpen]=useState(false),[title,setTitle]=useState(''),[author,setAuthor]=useState('');
 const [candidates,setCandidates]=useState([]),[message,setMessage]=useState(''),[busy,setBusy]=useState(false);
 const [transcript,setTranscript]=useState('');
 const lines=[...new Set(transcript.split(/\r?\n/).map(line=>line.trim()).filter(line=>line.length>=3))].slice(0,30);
 const request=useRef(null);
 useEffect(()=>()=>request.current?.abort(),[]);
 function reset(){
  request.current?.abort();request.current=null;setBusy(false);setCandidates([]);setMessage('');
 }
 async function search(event){
  event.preventDefault();reset();
  const controller=new AbortController();request.current=controller;
  setBusy(true);setMessage('Szukam wydań w katalogu…');
  try{
   const results=await findEditionCandidates({title,author},controller.signal);
   if(request.current!==controller)return;
   setCandidates(results);
   setMessage(results.length?'Porównaj rok i wydawcę ze stopką książki.':'Katalog nie zwrócił wydań. Możesz wpisać dane ręcznie.');
  }catch(error){
   if(request.current===controller)setMessage(error.name==='TimeoutError'?'Katalog nie odpowiedział na czas. Możesz wpisać dane ręcznie.':error.message);
  }finally{
   if(request.current===controller){request.current=null;setBusy(false);}
  }
 }
 return <details className="panel" onToggle={event=>{const expanded=event.currentTarget.open;setOpen(expanded);if(!expanded)reset();}}>
  <summary>Rozpoznaj wydanie bez ISBN</summary>
  {open&&<>
   <p className="fineprint">Odczytaj tekst na urządzeniu. Do wyszukania w Google Books aplikacja wyśle tylko wpisany tytuł i autora.</p>
   <IsbnPhoto edition onTranscript={setTranscript}/>
   <form onSubmit={search}>
    <label className="field"><span>Tytuł z książki</span><input required maxLength={150} value={title} onChange={event=>{reset();setTitle(event.target.value);}}/></label>
    <label className="field"><span>Autor · opcjonalnie</span><input maxLength={120} value={author} onChange={event=>{reset();setAuthor(event.target.value);}}/></label>
    {lines.length>0&&<div className="form-grid">
     <label className="field"><span>Użyj odczytanego wiersza jako tytułu</span><select value="" onChange={event=>{reset();setTitle(event.target.value.slice(0,150));}}>
      <option value="" disabled>Wybierz wiersz</option>{lines.map(line=><option key={line} value={line}>{line}</option>)}
     </select></label>
     <label className="field"><span>Użyj odczytanego wiersza jako autora</span><select value="" onChange={event=>{reset();setAuthor(event.target.value.slice(0,120));}}>
      <option value="" disabled>Wybierz wiersz</option>{lines.map(line=><option key={line} value={line}>{line}</option>)}
     </select></label>
    </div>}
    <button className="primary" disabled={busy||!title.trim()}>Szukaj wydań</button>
   </form>
   {message&&<p role="status">{message}</p>}
   {candidates.map(({id,...edition})=><div className="data-row" key={id}>
    <div><strong>{edition.title}</strong><div>{edition.author}</div><small>{edition.publisher||'Wydawca nieznany'} · {edition.year||'Rok nieznany'}</small></div>
    <button type="button" className="secondary" onClick={()=>onUse({...edition,isbn:''})}>Wybierz wydanie</button>
   </div>)}
   <button type="button" className="secondary" onClick={()=>onUse({title:title.trim(),author:author.trim(),isbn:''})}>Uzupełnij wydanie ręcznie</button>
  </>}
 </details>;
}
