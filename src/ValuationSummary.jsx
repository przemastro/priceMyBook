import React from 'react';
import {bookValuation} from './book-valuation.js';
import SaleForecast from './SaleForecast.jsx';
const money=n=>new Intl.NumberFormat('pl-PL',{style:'currency',currency:'PLN'}).format(n);
export function BookValue({book,compact=false}){
 const result=bookValuation(book);
 if(compact)return <small className="book-value">{result?.hasValue?`${result.status==='indicative'?'Szacunek':'Wycena'}: ${money(result.recommended)} · dane ${new Date(result.observedAt).toLocaleDateString('pl-PL')}`:book.valuation?'Wycena wymaga uzupełnienia lub odświeżenia':'Bez wyceny'}</small>;
 if(!result)return <p className="fineprint">Ten egzemplarz nie ma jeszcze zapisanej wyceny ofertowej.</p>;
 return <div className="saved-valuation"><span className="eyebrow">Pełna wycena</span>{result.hasValue?<><div className="big-number">{money(result.recommended)}</div><p className="fineprint">{result.status==='indicative'?'Szacunek orientacyjny':'Rekomendowana cena'} · stan: {book.condition} · pewność danych: {result.confidence.toLowerCase()}</p><SaleForecast forecast={result.forecast} compact/><p className="fineprint">Dane ofert z {new Date(result.observedAt).toLocaleDateString('pl-PL')}. Źródła: {[...new Set(result.accepted.map(o=>o.provider==='amazon'?'Amazon.pl':o.source))].join(', ')}.</p></>:<p className="fineprint">{result.message} Odśwież ceny lub uzupełnij porównania.</p>}{result.savedAt&&<p className="fineprint">Zapis wyceny: {new Date(result.savedAt).toLocaleString('pl-PL')}</p>}</div>;
}
export function CollectionValue({summary}){
 return <section className="panel collection-value"><span className="eyebrow">Wartość księgozbioru · szacunek</span><div className="big-number">{summary.valued?money(summary.total):'Brak wycen'}</div><p>Wyceniono <strong>{summary.valued} z {summary.held}</strong> niesprzedanych egzemplarzy.</p><p className="fineprint">{summary.missing?`${summary.missing} bez aktualnej wyceny — nie wliczamy ich do sumy. `:''}{summary.indicative?`${summary.indicative} wycen orientacyjnych. `:''}Suma cen porównawczych nie jest przychodem ani gwarancją sprzedaży. Sprzedane książki i kosz są pomijane.</p></section>;
}
