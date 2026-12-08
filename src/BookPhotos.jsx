import React,{useEffect,useRef,useState} from 'react';
import {Camera,ImagePlus,Undo2,Trash2,CheckCircle2} from 'lucide-react';
import ConditionAnalysis from './ConditionAnalysis.jsx';
import {requiredPhotoSlots} from './condition-analysis.js';
import {photoSlots,preparePhoto,readPhotos,storePhoto} from './photos.js';
const supportedPhotoTypes = 'image/jpeg,image/png,image/webp,image/avif';

function PhotoTile({label, photo, saving, disabled, onFile, onToggle}) {
 const blob = photo?.removed ? undefined : photo?.blob;
 const [preview, setPreview] = useState(null);
 const url = preview?.blob === blob ? preview?.url : null;
 useEffect(() => {
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  setPreview({blob, url});
  return () => URL.revokeObjectURL(url);
 }, [blob]);

 function readFile(event) {
  const input = event.currentTarget;
  const file = input.files?.[0];
  input.value = '';
  if (file) onFile(file);
 }

 return <div className="photo-slot">
  <label className="photo-capture">
   <span className="photo-label">{label}</span>
   {url ? <img src={url} alt={label}/> : <span className="photo-placeholder">
    <Camera size={28} aria-hidden="true"/>
    {photo?.removed && <span>Zdjęcie ukryte</span>}
   </span>}
   <span className="photo-capture-action">{saving ? 'Zapisuję…' : url ? 'Zrób nowe zdjęcie' : 'Zrób zdjęcie'}</span>
   <input type="file" accept="image/*" capture="environment" disabled={disabled}
    aria-label={'Zrób zdjęcie: ' + label} onChange={readFile}/>
  </label>
  <label className="photo-upload">
   <ImagePlus size={16} aria-hidden="true"/>
   <span>Wybierz z galerii</span>
   <input type="file" accept={supportedPhotoTypes} disabled={disabled}
    aria-label={'Wybierz zdjęcie z galerii: ' + label} onChange={readFile}/>
  </label>
  {url && <a className="photo-preview-link" href={url} target="_blank" rel="noreferrer"
   aria-label={'Powiększ zdjęcie: ' + label}>Powiększ</a>}
  {photo && <button type="button" className={'photo-remove ' + (photo.removed ? 'restore' : '')}
   disabled={disabled} onClick={onToggle}>
   {photo.removed ? <Undo2 size={14}/> : <Trash2 size={14}/>} {photo.removed ? 'Przywróć' : 'Ukryj'}
  </button>}
 </div>;
}

export default function BookPhotos({bookId,owner='local',book,onApply,onManual,voiceRef,aiFlow=false}){
 const [guided,setGuided]=useState(aiFlow);
 const [photos,setPhotos]=useState([]),[busy,setBusy]=useState(''),[error,setError]=useState(''),[message,setMessage]=useState(''),[loaded,setLoaded]=useState(false);const alive=useRef(true);
 useEffect(()=>{alive.current=true;readPhotos(owner,bookId).then(data=>{if(alive.current){setPhotos(data);setLoaded(true);}}).catch(e=>{if(alive.current)setError(e.message);});return()=>{alive.current=false;};},[owner,bookId]);
 async function change(slot,file){
  if(!file)return;setBusy(slot);setError('');setMessage('');
  try{const prepared=await preparePhoto(file);const record={...prepared,id:[owner,bookId,slot].join(':'),scope:owner,bookId,slot,removed:false,savedAt:new Date().toISOString()};const result=await storePhoto(record);if(alive.current){setPhotos(old=>[...old.filter(p=>p.slot!==slot),record]);setMessage(owner==='local'?'Zdjęcie zapisane na tym urządzeniu.':result.synced?'Zdjęcie zsynchronizowane.':'Zdjęcie zapisane. Synchronizacja dokończy się po zapisaniu książki.');}}
  catch(e){if(alive.current)setError(e.message);}finally{if(alive.current)setBusy('');}
 }
 async function toggle(record){setBusy(record.slot);setError('');try{const next={...record,removed:!record.removed,savedAt:new Date().toISOString()};const result=await storePhoto(next,{upload:false});if(alive.current){setPhotos(old=>old.map(p=>p.slot===next.slot?next:p));setMessage((next.removed?'Zdjęcie ukryte. Możesz je przywrócić.':'Zdjęcie przywrócone.')+(owner!=='local'&&!result.synced?' Synchronizacja spróbuje ponownie później.':''));}}catch(e){if(alive.current)setError(e.message);}finally{if(alive.current)setBusy('');}}
 const count=photos.filter(p=>!p.removed).length;
 const tile = ([slot, label]) => {
  const photo = photos.find(item => item.slot === slot);
  return <PhotoTile key={slot} label={label} photo={photo} saving={busy === slot}
   disabled={!!busy || !loaded} onFile={file => change(slot, file)} onToggle={() => toggle(photo)}/>;
 };
 const requiredSlots=photoSlots.filter(([slot])=>requiredPhotoSlots.includes(slot)),optionalSlots=photoSlots.filter(([slot])=>!requiredPhotoSlots.includes(slot));
 return <section className="photo-section" aria-label="Zdjęcia egzemplarza">{!aiFlow&&<div className="photo-mode" role="group" aria-label="Tryb oceny stanu">
  <button type="button" className={!guided?'primary':'secondary'} aria-pressed={!guided} disabled={!!busy} onClick={()=>setGuided(false)}>Dodaj zdjęcia</button>
  <button type="button" className={guided?'primary':'secondary'} aria-pressed={guided} disabled={!!busy} onClick={()=>setGuided(true)}>Oględziny z asystentem</button>
 </div>}{!guided&&<><div className="section-head"><h2>Dodaj 3 zdjęcia</h2><span className="badge">{count}/{photoSlots.length}</span></div><p className="fineprint">Okładka, grzbiet i kartki wystarczą do analizy.</p>{error&&<div className="alert" role="alert">{error}</div>}{message&&<p className="photo-message" role="status"><CheckCircle2 size={15}/>{message}</p>}{!loaded&&!error?<p role="status">Wczytuję zdjęcia…</p>:<><div className="photo-grid">{requiredSlots.map(tile)}</div><details className="panel photo-optional"><summary>Dodatkowe zdjęcia · opcjonalnie</summary><div className="photo-grid">{optionalSlots.map(tile)}</div></details></>}</>}<ConditionAnalysis aiFlow={aiFlow} guided={guided} photos={photos} loaded={guided||loaded} book={book} onApply={onApply} onManual={onManual} photoBusy={!!busy} voiceRef={voiceRef}/></section>;
}
