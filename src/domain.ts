export const buckets = ['work','leisure','family'] as const;
export type Bucket = typeof buckets[number];
export type Mode = 'speak'|'understand'|'respond';
export type Phrase = {id:string; bucket:Bucket; en:string; es:string; reply?:string; count:number; source:'seed'|'discovery'|'translation'; lastSeen:string};
export type Attempt = {complete:boolean; accuracy:number|null; pronunciation:number|null; kind:'demo'|'assessed'|'unscored'; feedback:string};
export type Card = {phraseId:string; mode:Mode; attempt?:Attempt};
export type Day = {date:string; cards:Card[]; review?:{priorDate:string; applied:boolean[]}; };
export type State = {version:1; phrases:Phrase[]; days:Day[]};
export const seeds:Phrase[] = [
{id:'w1',bucket:'work',en:"I'll follow up tomorrow.",es:'Me pondré en contacto contigo mañana.',count:0,source:'seed',lastSeen:''},
{id:'l1',bucket:'leisure',en:'What would you like to drink?',es:'¿Qué desea tomar?',reply:'Quisiera agua, por favor.',count:0,source:'seed',lastSeen:''},
{id:'f1',bucket:'family',en:'How was your day?',es:'¿Cómo te fue hoy?',reply:'Me fue bien, gracias.',count:0,source:'seed',lastSeen:''},
{id:'w2',bucket:'work',en:'Do you have any questions?',es:'¿Tienes alguna pregunta?',reply:'Sí, tengo una pregunta.',count:0,source:'seed',lastSeen:''},
{id:'l2',bucket:'leisure',en:'How much does this cost?',es:'¿Cuánto cuesta esto?',count:0,source:'seed',lastSeen:''},
{id:'f2',bucket:'family',en:'What would you like to eat?',es:'¿Qué quieres comer?',reply:'Quiero comer arroz.',count:0,source:'seed',lastSeen:''}];
export const initial = ():State => ({version:1,phrases:structuredClone(seeds),days:[]});
export function localDate(d=new Date()):string {return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')}
export function addDays(date:string,n:number){const d=new Date(date+'T12:00:00Z'); d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
export function priorDay(s:State,date:string){return s.days.find(d=>d.date===addDays(date,-1))}
export function review(s:State,date:string,applied:boolean[]){
 const previous=priorDay(s,date); if(!previous||applied.length!==3||applied.some(x=>typeof x!=='boolean'))throw Error('Invalid review');
 // Save review before generating cards; create a shell on first entry.
 let day=s.days.find(d=>d.date===date); if(!day){day={date,cards:[]};s.days.push(day)}
 day.review={priorDate:previous.date,applied:[...applied]};
}
function rank(s:State,p:Phrase,date:string){
 const seen=s.days.filter(d=>d.date<date&&d.cards.some(c=>c.phraseId===p.id)).sort((a,b)=>b.date.localeCompare(a.date));
 const last=seen[0]; if(!last)return (p.source==='seed'?50:110)+Math.min(p.count,10)*3;
 const index=last.cards.findIndex(c=>c.phraseId===p.id);
 const a=last.cards[index].attempt;
 const applied=s.days.find(d=>d.review?.priorDate===last.date)?.review?.applied[index]===true;
 const good=a?.kind==='assessed'&&a.complete&&(a.accuracy??0)>=80;
 const interval=good?(applied?7:3):1;
 const due=addDays(last.date,interval)<=date;
 return (due?100:0)+Math.min(p.count,10)*2;
}
export function daily(s:State,date:string):Day {
 let d=s.days.find(x=>x.date===date);if(d?.cards.length===3)return d;
 if(!d){d={date,cards:[]};s.days.push(d)}
 const rotation=s.days.filter(x=>x.date<date&&x.cards.length===3).length%3;
 d.cards=buckets.map((b,i)=>{
 const candidates=s.phrases.filter(p=>p.bucket===b).sort((a,z)=>rank(s,z,date)-rank(s,a,date)||a.id.localeCompare(z.id));
 const p=candidates[0];if(!p)throw Error('No phrase in '+b);
 let mode:Mode=(['speak','understand','respond'] as const)[(i+rotation)%3];if(mode==='respond'&&!p.reply)mode='speak';
 return {phraseId:p.id,mode};
 });return d;
}
export const norm=(s:string)=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}\s]/gu,'').trim().replace(/\s+/g,' ');
export function upsert(s:State,p:Phrase){const found=s.phrases.find(x=>x.bucket===p.bucket&&norm(x.en)===norm(p.en));if(found){found.count++;found.lastSeen=p.lastSeen;return} s.phrases.push({...p,count:1})}
export function expected(p:Phrase,m:Mode){return m==='understand'?p.en:m==='respond'?(p.reply??p.es):p.es}
export function prompt(p:Phrase,m:Mode){return m==='speak'?p.en:p.es}
export function demoAttempt(input:string,p:Phrase,m:Mode):Attempt{
 const match=norm(input)===norm(expected(p,m));
 return {complete:true,accuracy:null,pronunciation:null,kind:'demo',feedback:match?'Example matched (demo only).':'Compare with the example (demo only).'};
}
export function stats(s:State){const cards=s.days.flatMap(d=>d.cards);const scored=cards.filter(c=>c.attempt?.kind==='assessed'&&c.attempt.accuracy!==null);return {completed:cards.filter(c=>c.attempt?.complete).length,assigned:cards.length,accuracy:scored.length?Math.round(scored.reduce((a,c)=>a+c.attempt!.accuracy!,0)/scored.length):null,applied:s.days.reduce((n,d)=>n+(d.review?.applied.filter(Boolean).length??0),0)}}
