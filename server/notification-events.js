// Events are server-owned; visitors cannot submit messages or target another user.
export async function notify(db,owner,{key,kind,title,body,bookId=null},now=Date.now()){
 try{
  await db.prepare('INSERT INTO notifications(owner,event_key,title,body,book_id,kind,created_at) VALUES (?,?,?,?,?,?,?) ON CONFLICT(owner,event_key) DO NOTHING RETURNING event_key').bind(owner,key,title,body,bookId,kind,new Date(now).toISOString()).first();
 }catch{console.error('notification_write_failed');}
}
export async function quotaNotifications(db,owner,status,now){
 const day=new Date(now).toISOString().slice(0,10),month=day.slice(0,7);
 if(status.dailyRemaining<=5)await notify(db,owner,{key:'quota:day:'+day,kind:'quota',title:'Kończy się dzienny limit AI',body:'Pozostało najwyżej 5 wywołań AI do końca bieżącego okresu dziennego. Aktualny licznik znajdziesz w zakładce Konto.'},now);
 if(status.monthlyRemaining<=10)await notify(db,owner,{key:'quota:month:'+month,kind:'quota',title:'Kończy się miesięczny limit AI',body:'Pozostało najwyżej 10 wywołań AI w bieżącym miesiącu. Aktualny licznik znajdziesz w zakładce Konto.'},now);
}
