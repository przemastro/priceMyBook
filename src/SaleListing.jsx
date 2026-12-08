import React,{useEffect,useState} from 'react';
import {ArrowLeft,Check,Clipboard,Image as ImageIcon,Megaphone,Share2,Sparkles} from 'lucide-react';
import {bookValuation} from './book-valuation.js';
import {photoSlots,readPhotos} from './photos.js';
import {listingDescription,listingPrices,listingTitle} from './sale-listing.js';

const money=value=>new Intl.NumberFormat('pl-PL',{style:'currency',currency:'PLN'}).format(value);

function Photo({photo,label}){
 const [url]=useState(()=>photo?.blob?URL.createObjectURL(photo.blob):'');
 useEffect(()=>()=>{if(url)URL.revokeObjectURL(url);},[url]);
 return <div className="listing-photo">{url?<img src={url} alt={label}/>:<ImageIcon size={24}/>}<small>{label}</small></div>;
}

export default function SaleListing({book,owner='local',onBack,onValuation,onPhotos}){
 const valuation=bookValuation(book),prices=listingPrices(valuation);
 const defaultPrice=prices.find(item=>item.key==='balanced')?.price??valuation?.recommended??null;
 const storageKey='aestilibrum.listing.'+owner+'.'+book.id;
 const [saved]=useState(()=>{try{return JSON.parse(localStorage.getItem(storageKey))||{};}catch{return {};}});
 const [title,setTitle]=useState(saved.title??listingTitle(book)),[customDescription,setCustomDescription]=useState(saved.description??null),[saveStatus,setSaveStatus]=useState('');
 const [price,setPrice]=useState(saved.price??defaultPrice),[photos,setPhotos]=useState([]),[loaded,setLoaded]=useState(false),[error,setError]=useState(''),[copied,setCopied]=useState('');
 useEffect(()=>{let alive=true;readPhotos(owner,book.id).then(rows=>{if(alive){setPhotos(rows.filter(row=>!row.removed&&row.blob));setLoaded(true);}}).catch(e=>{if(alive){setError(e.message);setLoaded(true);}});return()=>{alive=false;};},[owner,book.id]);
 const description=customDescription??listingDescription(book,null,{photoCount:photos.length}).replace(/\nCena do ustalenia\.$/,'');
 const allText=[title,Number.isFinite(price)?'Cena: '+money(price):'Cena do ustalenia',description].join('\n\n');
 useEffect(()=>{try{localStorage.setItem(storageKey,JSON.stringify({title,description:customDescription,price,savedAt:new Date().toISOString()}));setSaveStatus('Szkic zapisany na tym urządzeniu');}catch{setSaveStatus('Nie udało się zapisać szkicu');}},[storageKey,title,customDescription,price]);
 function downloadPhoto(photo){const url=URL.createObjectURL(photo.blob),link=document.createElement('a');link.href=url;link.download='aestilibrum-'+photo.slot+'.jpg';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
 const photoRows=photoSlots.map(([slot,label])=>({slot,label,photo:photos.find(item=>item.slot===slot)})).filter(item=>item.photo);
 const checklist=[['Tytuł',!!title.trim()],['Cena',Number.isFinite(price)],['Stan',!!book.condition],['ISBN',!!book.isbn],['Zdjęcia',photos.length>0]];
 async function copy(value,kind){try{await navigator.clipboard.writeText(value);setCopied(kind);setTimeout(()=>setCopied(''),1800);}catch{setError('Nie udało się skopiować. Zaznacz tekst ręcznie.');}}
 async function share(){
  const files=photos.map((photo,index)=>new File([photo.blob],`aestilibrum-${book.id}-${photo.slot||index}.jpg`,{type:photo.blob.type||'image/jpeg'}));
  try{
   if(navigator.share){const data={title,text:allText};if(files.length&&navigator.canShare?.({...data,files}))data.files=files;await navigator.share(data);return;}
   await copy(allText,'all');
  }catch(e){if(e.name!=='AbortError')setError('Udostępnianie nie powiodło się. Możesz skopiować całość.');}
 }
 return <><button className="back" onClick={onBack}><ArrowLeft size={17}/>Wróć do książki</button><span className="eyebrow listing-eyebrow"><Megaphone size={15}/> Karta ogłoszenia</span><h1>Gotowe do<br/>wystawienia.</h1><p className="lede">Wybierz cenę i skopiuj komplet. Niczego nie publikujemy automatycznie.</p>
 <section className="listing-readiness panel"><div className="section-head"><h2>Gotowość ogłoszenia</h2><span className="badge">{checklist.filter(([,ok])=>ok).length}/{checklist.length}</span></div><div className="listing-checks">{checklist.map(([label,ok])=><span className={ok?'ready':''} key={label}><Check size={14}/>{label}</span>)}</div></section>
 <section className="panel"><span className="eyebrow">1 · Cena</span><h2>Wybierz wariant jednym kliknięciem</h2>{prices.length?<div className="listing-prices">{prices.map(item=><button type="button" className={price===item.price?'active':''} key={item.key} onClick={()=>setPrice(item.price)}><small>{item.label}</small><strong>{money(item.price)}</strong>{item.probability&&<span>Szansa {item.probability.low}–{item.probability.high}%</span>}</button>)}</div>:<><div className="notice">Brakuje aktualnej wyceny, dlatego nie podajemy ceny zmyślonej.</div><button className="primary" onClick={onValuation}>Zrób wycenę</button></>}<details><summary>Ustaw własną cenę</summary><label className="field"><span>Twoja cena (zł)</span><input type="number" min="0" step="0.01" value={price??''} onChange={e=>{const v=e.target.value;setPrice(v===''?null:Math.max(0,Number(v)));}}/></label></details></section>
 <section className="listing-card"><span className="eyebrow">2 · Treść</span><label className="field"><span>Tytuł ogłoszenia</span><input maxLength={150} value={title} onChange={e=>setTitle(e.target.value)}/></label>{Number.isFinite(price)&&<div className="listing-main-price">{money(price)}</div>}<div className="listing-copy-row"><button className="secondary" onClick={()=>copy(title,'title')}><Clipboard size={16}/>{copied==='title'?'Skopiowano':'Kopiuj tytuł'}</button><button className="secondary" onClick={()=>copy(description,'description')}><Clipboard size={16}/>{copied==='description'?'Skopiowano':'Kopiuj opis'}</button></div><label className="field"><span>Opis ogłoszenia</span><textarea rows={10} maxLength={9000} value={description} onChange={e=>setCustomDescription(e.target.value)} aria-label="Opis ogłoszenia"/></label><button className="text-button" onClick={()=>{setTitle(listingTitle(book));setCustomDescription(null);}}>Przywróć tekst z danych książki</button><p className="fineprint" role="status">{saveStatus}</p></section>
 <section className="panel"><div className="section-head"><div><span className="eyebrow">3 · Zdjęcia</span><h2>Zdjęcia egzemplarza</h2></div><span className="badge">{loaded?photos.length:'…'}/5</span></div>{error&&<p className="alert" role="alert">{error}</p>}{loaded&&photoRows.length?<div className="listing-gallery">{photoRows.map(item=><div key={item.slot}><Photo photo={item.photo} label={item.label}/><button className="secondary" onClick={()=>downloadPhoto(item.photo)}>Pobierz JPG</button></div>)}</div>:loaded?<><div className="notice">Dodaj przynajmniej zdjęcie okładki. Najlepiej także grzbiet i kartki.</div><button className="secondary" onClick={onPhotos}>Dodaj zdjęcia</button></>:<p role="status">Wczytuję zdjęcia…</p>}</section>
 <section className="listing-actions"><button className="primary" onClick={()=>copy(allText,'all')}><Clipboard size={18}/>{copied==='all'?'Całość skopiowana':'Kopiuj całe ogłoszenie'}</button><button className="success" onClick={share}><Share2 size={18}/>Udostępnij tekst{photos.length?' i zdjęcia':''}</button></section><p className="fineprint"><Sparkles size={13}/> Sprawdź dane przed publikacją. Aestilibrum nie wystawia ogłoszenia ani nie wysyła zdjęć bez Twojego działania.</p></>;
}

