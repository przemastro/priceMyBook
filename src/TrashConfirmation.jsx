import React,{useEffect,useRef} from 'react';
export default function TrashConfirmation({book,busy,onCancel,onConfirm}){
 const dialog=useRef(null),cancel=useRef(null);
 useEffect(()=>{dialog.current.showModal();cancel.current?.focus();},[]);
 return <dialog ref={dialog} className="trash-confirmation" aria-labelledby="trash-title" aria-describedby="trash-description" onCancel={e=>{e.preventDefault();if(!busy)onCancel();}}>
  <h2 id="trash-title">Przenieść książkę do kosza?</h2>
  <p className="trash-book-title">{book.title}</p>
  <p id="trash-description">Książka zniknie z aktywnego księgozbioru. Możesz ją później przywrócić, wybierając „Otwórz kosz” w Zbiorach.</p>
  <button ref={cancel} type="button" className="secondary" disabled={busy} onClick={onCancel}>Anuluj</button>
  <button type="button" className="primary" disabled={busy} onClick={onConfirm}>{busy?'Przenoszę…':'Przenieś do kosza'}</button>
 </dialog>;
}
