import React,{useRef,useState,useEffect} from 'react';
import {createWorker} from 'tesseract.js';
import {isbnCandidates} from './isbn-ocr.js';
import {validIsbn} from './domain.js';

export default function IsbnPhoto({onUse,edition=false,onTranscript}){
 const [transcript,setTranscript]=useState('');
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[values,setValues]=useState([]),[value,setValue]=useState('');
 const job=useRef(0),worker=useRef(null);
 useEffect(()=>()=>{job.current++;worker.current?.terminate();},[]);
 function cancel(){job.current++;worker.current?.terminate();worker.current=null;setBusy(false);setMessage('Odczyt anulowany. Możesz wybrać inne zdjęcie.');}
 async function read(file){
  if(!file)return;
  const id=++job.current;setBusy(true);setMessage('Przygotowuję zdjęcie…');setValues([]);setValue('');setTranscript('');onTranscript?.('');
  let bitmap,engine,timer,active=true;
  try{
   if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>15*1024*1024)throw new Error('Wybierz JPG, PNG lub WebP do 15 MB.');
   bitmap=await createImageBitmap(file);
   if(bitmap.width*bitmap.height>60000000)throw new Error('Zdjęcie jest za duże. Zmniejsz rozdzielczość.');
   const scale=Math.min(1,2400/Math.max(bitmap.width,bitmap.height)),canvas=document.createElement('canvas');
   canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));
   const context=canvas.getContext('2d');context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close();bitmap=null;
   const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>{worker.current?.terminate();reject(new Error('Odczyt trwał zbyt długo. Spróbuj z bliższym, ostrym zdjęciem.'));},60000);});
   const recognition=(async()=>{
    engine=await createWorker('eng',1,{workerPath:'/ocr/worker.min.js',corePath:'/ocr/core',langPath:'/ocr/lang',workerBlobURL:false,logger:event=>{if(job.current===id)setMessage(event.status==='recognizing text'?'Odczytuję tekst… '+Math.round(event.progress*100)+'%':'Ładuję rozpoznawanie tekstu…');}});
    if(!active||job.current!==id){await engine.terminate();return null;}worker.current=engine;
    await engine.setParameters({tessedit_pageseg_mode:edition?'3':'11'});
    const result=await engine.recognize(canvas);return edition?result.data.text.trim().slice(0,3500):isbnCandidates(result.data.text);
   })();
   const candidates=await Promise.race([recognition,timeout]);
   if(job.current!==id||candidates===null)return;
   if(edition){
    setTranscript(candidates);onTranscript?.(candidates);setMessage(candidates?'Sprawdź odczyt z fotografii.':'Nie odczytano tekstu. Zrób inne zdjęcie lub wpisz dane ręcznie.');return;
   }
   setValues(candidates);setValue(candidates[0]||'');setMessage(candidates.length?'Sprawdź numer przed pobraniem danych.':'Nie odczytano poprawnego ISBN. Zrób bliższe zdjęcie numeru albo wpisz go poniżej.');
  }catch(error){if(job.current===id)setMessage(error.message||'Nie udało się odczytać numeru. Spróbuj ponownie.');}
  finally{active=false;clearTimeout(timer);bitmap?.close();await engine?.terminate();if(job.current===id){worker.current=null;setBusy(false);}}
 }
 if(edition)return <div>
  <label className="field"><span>Zrób zdjęcie strony tytułowej lub stopki</span><input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" disabled={busy} onChange={e=>{read(e.target.files?.[0]);e.target.value='';}}/></label>
  <label className="field"><span>Wybierz zdjęcie strony z galerii</span><input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={e=>{read(e.target.files?.[0]);e.target.value='';}}/></label>
  {busy&&<button className="secondary" type="button" onClick={cancel}>Anuluj odczyt</button>}
  {message&&<p role="status">{message}</p>}
  {transcript&&<label className="field"><span>Tekst odczytany ze zdjęcia</span><textarea rows={5} readOnly value={transcript}/></label>}
 </div>;
 return <section className="panel"><h2>Odczytaj sam numer ISBN</h2><p>Zrób ostre zdjęcie samego napisu ISBN z cyframi, bez pozostałego tekstu. Możesz też wybrać zdjęcie z galerii.</p><p className="fineprint">Zdjęcie jest odczytywane na urządzeniu i nie jest wysyłane do analizy AI.</p><label className="field"><span>Zrób zdjęcie numeru ISBN</span><input type="file" accept="image/jpeg,image/png,image/webp" capture="environment" aria-label="Zdjęcie numeru ISBN" disabled={busy} onChange={e=>{read(e.target.files?.[0]);e.target.value='';}}/></label><label className="field"><span>Lub wybierz zdjęcie z galerii</span><input type="file" accept="image/jpeg,image/png,image/webp" aria-label="Zdjęcie ISBN z galerii" disabled={busy} onChange={e=>{read(e.target.files?.[0]);e.target.value='';}}/></label>{busy&&<button className="secondary" type="button" onClick={cancel}>Anuluj odczyt</button>}<p role="status">{message}</p>{values.length>1&&<fieldset><legend>Wybierz numer wydania</legend>{values.map(candidate=><button type="button" className="secondary" key={candidate} onClick={()=>setValue(candidate)}>{candidate}</button>)}</fieldset>}{!busy&&message&&<><label className="field"><span>Odczytany ISBN · możesz poprawić</span><input value={value} onChange={e=>setValue(e.target.value)} inputMode="text"/></label><button type="button" className="primary" disabled={!validIsbn(value)} onClick={()=>onUse(value)}>Użyj ISBN i pobierz dane</button></>}</section>;
}
