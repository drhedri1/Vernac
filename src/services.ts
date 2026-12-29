import type {Attempt, Bucket, Mode, Phrase} from './domain.ts';
export type Purpose='practice'|'translate'|'discover';
export type AudioRequest={purpose:Purpose;direction:'en-es'|'es-en';consent:true;phrase?:Phrase;mode?:Mode;context?:Bucket};
export type AudioResult={translation?:{original:string;translated:string;candidate?:Phrase};attempt?:Attempt;phrases?:Phrase[]};
export interface SpeechService{process(audio:Uint8Array, request:AudioRequest, signal:AbortSignal):Promise<AudioResult>}
const t=(v:unknown,max=180):v is string=>typeof v==='string'&&v.length>0&&v.length<=max;
function phrase(x:unknown):x is Phrase {
 if(!x||typeof x!=='object')return false;
 const p=x as Phrase;
 return t(p.id,100)&&['work','leisure','family'].includes(p.bucket)&&t(p.en)&&t(p.es)&&(p.reply===undefined||t(p.reply))&&p.count===1&&['discovery','translation'].includes(p.source)&&typeof p.lastSeen==='string';
}
export function validateResult(x:unknown,purpose:Purpose):AudioResult{
 if(!x||typeof x!=='object')throw Error('Unexpected service response.');
 const r=x as AudioResult;
 if(purpose==='practice'){
  const a=r.attempt;
  if(a&&typeof a.complete==='boolean'&&a.pronunciation===null&&t(a.feedback,300)&&((a.kind==='assessed'&&typeof a.accuracy==='number'&&Number.isInteger(a.accuracy)&&a.accuracy>=0&&a.accuracy<=100)||(a.kind==='unscored'&&a.accuracy===null&&!a.complete)))return {attempt:a};
 }
 if(purpose==='translate'&&r.translation&&t(r.translation.original,4000)&&t(r.translation.translated,1400)&&(r.translation.candidate===undefined||phrase(r.translation.candidate)))return {translation:r.translation};
 if(purpose==='discover'&&Array.isArray(r.phrases)&&r.phrases.length<=6&&r.phrases.every(phrase))return {phrases:r.phrases};
 throw Error('Unexpected service response.');
}
export class HttpSpeechService implements SpeechService {
 private origin:string; private token:()=>string; constructor(origin:string,token:()=>string){this.origin=origin;this.token=token}
 async process(audio:Uint8Array,request:AudioRequest,signal:AbortSignal){
  let bytes='';for(let i=0;i<audio.length;i+=8192)bytes+=String.fromCharCode(...audio.subarray(i,i+8192));
  const response=await fetch(new URL('/v1/audio',this.origin),{method:'POST',credentials:'omit',headers:{Authorization:'Bearer '+this.token(),'Content-Type':'application/json'},body:JSON.stringify({audio:btoa(bytes),request}),signal});
  if(!response.ok){const errors:Record<number,string>={401:'Cloud access unavailable. Check your private test build or connection.',422:'No usable speech or invalid input. Try again.',429:'Usage limit reached. Try later.',503:'OpenAI unavailable. Try again.'};throw Error(errors[response.status]??'Speech service unavailable.')}
  return validateResult(await response.json(),request.purpose);
 }
}
export function joinAudio(chunks:Uint8Array[]){const out=new Uint8Array(chunks.reduce((sum,c)=>sum+c.length,0));let offset=0;for(const c of chunks){out.set(c,offset);offset+=c.length}return out}
