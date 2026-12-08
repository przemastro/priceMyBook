import React from 'react';
const money=n=>new Intl.NumberFormat('pl-PL',{style:'currency',currency:'PLN'}).format(n);
const range=value=>`${value.low}–${value.high}`;
export default function SaleForecast({forecast,compact=false}){
 if(!forecast)return null;
 const strategies=compact?forecast.strategies.filter(s=>s.key===forecast.recommendedStrategy):forecast.strategies;
 return <section className={compact?'sale-forecast compact':'sale-forecast'} aria-label="Warianty cen"><div className="forecast-head"><div><span className="eyebrow">Warianty cen</span>{!compact&&<h2>Wybierz strategię ceny.</h2>}</div><span className="badge">heurystyka</span></div><div className="forecast-grid">{strategies.map(s=><div className={'forecast-card '+(s.key===forecast.recommendedStrategy?'recommended':'')} key={s.key}>{s.key===forecast.recommendedStrategy&&<span className="forecast-pick">Rekomendowana</span>}<strong>{s.label}</strong><div className="forecast-price">{money(s.price)}</div><p>{s.description}</p>{forecast.calibrated&&<div className="forecast-facts"><span>Szansa sprzedaży <strong>{range(s.probability)}%</strong></span><span>Szacowany czas <strong>{range(s.saleDays)} dni</strong></span></div>}</div>)}</div><p className="fineprint">{forecast.calibrated?forecast.disclaimer:'Brak danych pozwalających oszacować czas i szansę sprzedaży.'}</p></section>;
}
