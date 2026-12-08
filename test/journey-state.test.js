import test from 'node:test';
import assert from 'node:assert/strict';
import {readJourney,resumeJourney,valuationStep} from '../src/journey-state.js';
const value={version:1,kind:'selling',page:'listing',active:'b',draft:{id:'b',title:'Solaris'}};
test('journey resumes the exact step only for an available unsold book',()=>{
 assert.equal(resumeJourney(value,[{id:'b'}]).page,'listing');
 for(const books of [[],[{id:'b',archived:true}],[{id:'b',sale:{price:20}}]])assert.equal(resumeJourney(value,books).page,'journey-pick');
 assert.equal(resumeJourney({...value,page:'edit',active:null},[]).draft.title,'Solaris');
});
test('journey storage isolates owners and ignores corrupt or unknown states',()=>{
 const storage={getItem:key=>key.endsWith('.alice')?JSON.stringify(value):null};
 assert.equal(readJourney(storage,'alice').kind,'selling');assert.equal(readJourney(storage,'bob'),null);
 for(const raw of ['bad',JSON.stringify({...value,page:'delete'}),JSON.stringify({...value,version:9})])assert.equal(readJourney({getItem:()=>raw},'alice'),null);
});

test('new scan journey resumes recognition and unsaved valuation without creating a book',()=>{
 const draft={id:'new-book',title:'Solaris',condition:'Dobry'};
 const saved={version:1,kind:'scan',page:'recognized',active:null,draft,unsaved:true};
 assert.equal(readJourney({getItem:()=>JSON.stringify(saved)},'local').page,'recognized');
 const valuation={...saved,kind:'valuation',page:'valuation',active:draft.id};
 assert.deepEqual(resumeJourney(valuation,[]),valuation);
 assert.equal(resumeJourney({...valuation,unsaved:false},[]).page,'journey-pick');
 assert.equal(resumeJourney(valuation,[{id:draft.id,archived:true}]).page,'journey-pick');
 assert.equal(resumeJourney(valuation,[{id:draft.id,sale:{price:20}}]).page,'journey-pick');
 assert.equal(resumeJourney({...valuation,page:'listing'},[]).page,'journey-pick');
});


test('valuation identification shares the same permitted steps before and after resuming',()=>{
 const page=valuationStep(valuationStep('home','start'),'scan');
 assert.equal(page,'scan');
 assert.equal(valuationStep(page,'confirm'),null);
 const draft={id:'new-book',title:'Solaris',isbn:'9780140328721'};
 const saved={version:1,kind:'valuation',page:valuationStep(page,'identify'),active:null,draft,unsaved:true};
 const resumed=resumeJourney(readJourney({getItem:()=>JSON.stringify(saved)},'alice'),[]);
 assert.deepEqual(resumed.draft,draft);
 assert.equal(valuationStep(resumed.page,'confirm'),'edit');
 assert.equal(valuationStep(resumed.page,'back'),'scan');
 assert.equal(valuationStep('edit','identify'),null);
});
