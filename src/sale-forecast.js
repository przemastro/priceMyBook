export const FORECAST_VERSION='heuristic-0.1.0';
const round=n=>Math.round((n+Number.EPSILON)*100)/100;
function quantile(sorted,q){const p=(sorted.length-1)*q,l=Math.floor(p);return sorted[l]+(sorted[Math.ceil(p)]-sorted[l])*(p-l);}
export function saleForecast({prices,recommended,confidence='Niska',indicative=false,kind='asking'}={}){
 const sorted=(prices??[]).filter(Number.isFinite).filter(v=>v>0).sort((a,b)=>a-b);
 if(!Number.isFinite(recommended)||recommended<=0||!sorted.length)return null;
 const moderate=confidence==='Umiarkowana'&&!indicative;
 const price=indicative?{fast:recommended*.85,balanced:recommended,patient:recommended*1.15}:{fast:quantile(sorted,.2),balanced:recommended,patient:quantile(sorted,.8)};
 const bands=indicative?{
  fast:{probability:[45,70],days:[21,60]},balanced:{probability:[25,55],days:[45,120]},patient:{probability:[10,35],days:[90,240]}
 }:moderate?{
  fast:{probability:[70,85],days:[7,21]},balanced:{probability:[55,70],days:[21,60]},patient:{probability:[30,45],days:[60,120]}
 }:{
  fast:{probability:[60,80],days:[14,45]},balanced:{probability:[40,65],days:[30,90]},patient:{probability:[20,40],days:[75,180]}
 };
 const make=(key,label,description)=>({key,label,description,price:round(price[key]),probability:{low:bands[key].probability[0],high:bands[key].probability[1]},saleDays:{low:bands[key].days[0],high:bands[key].days[1]}});
 const strategies=[make('fast','Sprzedaj szybciej','Cena poniżej środka rynku.'),make('balanced','Cena optymalna','Najlepszy kompromis ceny i czasu.'),make('patient','Maksymalizuj cenę','Wyższa cena, dłuższe oczekiwanie.')];
 return {version:FORECAST_VERSION,calibrated:false,basis:kind==='sold'?'transakcje własne':'ceny ofertowe',recommendedStrategy:'balanced',strategies,probability:strategies[1].probability,saleDays:strategies[1].saleDays,disclaimer:'Zakresy są heurystyką opartą na cenach i jakości próby. Brak historii wyświetleń i zakończonych sprzedaży, więc nie są statystyczną prognozą ani gwarancją.'};
}
