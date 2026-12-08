import React from 'react';
import {validIsbn} from './domain.js';
import {collectibleFeatures,documentedFeatures,editionIdentity} from './book-edition.js';

export function EditionDetails({book,onChange}){
 return <details className="panel">
  <summary>Wydanie i cechy egzemplarza</summary>
  <label className="field"><span>Numer wydania · opcjonalnie</span><input maxLength={50} value={book.editionNumber||''} onChange={event=>onChange('editionNumber',event.target.value)}/></label>
  {!validIsbn(book.isbn)&&<>
   <label className="defect-option"><input type="checkbox" checked={book.editionConfirmed===true&&!!editionIdentity(book)} disabled={!editionIdentity(book)} onChange={event=>onChange('editionConfirmed',event.target.checked)}/> Potwierdzam wydanie na podstawie danych z książki</label>
   {!editionIdentity(book)&&<p className="fineprint">Uzupełnij tytuł, wydawcę i czterocyfrowy rok wydania w danych książki.</p>}
  </>}
  <p className="fineprint">Wpisz, co widać na egzemplarzu lub w stopce. Podpis pozostaje niezweryfikowany.</p>
  {collectibleFeatures.map(([key,label])=><label className="field" key={key}>
   <span>{label}</span><input maxLength={400} value={book.copyFeatures?.[key]||''} placeholder="Opisz podstawę oznaczenia" onChange={event=>onChange('copyFeatures',{...book.copyFeatures,[key]:event.target.value})}/>
  </label>)}
 </details>;
}
export function RecordedFeatures({book}){
 const features=documentedFeatures(book);
 if(!features.length)return null;
 return <section className="panel"><h2>Cechy wydania i egzemplarza</h2>
  {features.map(({key,label,evidence})=><p key={key}><strong>{label}</strong> — {evidence}{key==='signature'?' (autentyczność niezweryfikowana)':''}</p>)}
 </section>;
}
