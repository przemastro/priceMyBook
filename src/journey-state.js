export const journeyPages=['journey-pick','scan','recognized','edit','valuation','listing','journey-done'];
export function readJourney(storage,owner){
 try{const value=JSON.parse(storage.getItem('aestilibrum.journey.'+owner));if(value?.version!==1||!['valuation','selling','collect','scan'].includes(value.kind)||!journeyPages.includes(value.page)||!value.draft||typeof value.draft.id!=='string')return null;return value;}catch{return null;}
}
export function resumeJourney(saved,books){
 if(!saved)return null;
 const book=books.find(b=>b.id===saved.active&&!b.archived&&!b.sale);
 const missing=!books.some(b=>b.id===saved.active);
 if(saved.page==='valuation'&&saved.unsaved===true&&missing&&saved.active===saved.draft.id&&['valuation','selling'].includes(saved.kind))return saved;
 if(['valuation','listing','journey-done'].includes(saved.page)&&!book)return {...saved,page:'journey-pick',active:null};
 return saved;
}


const valuationTransitions={
 home:{start:'journey-pick'},
 'journey-pick':{scan:'scan',back:'home'},
 scan:{identify:'recognized',back:'journey-pick'},
 recognized:{confirm:'edit',back:'scan'},
 edit:{back:'recognized'},
 valuation:{back:'edit'},
 listing:{back:'edit'}
};

export function valuationStep(page,action){
 return Object.hasOwn(valuationTransitions,page)
  && Object.hasOwn(valuationTransitions[page],action)
  ?valuationTransitions[page][action]:null;
}
