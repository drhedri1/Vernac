import test from 'node:test';
import assert from 'node:assert/strict';
import {wav,openAI} from '../server/openai.mjs';
import {processAudio} from '../server/learning.mjs';
import {createServer} from '../server/index.mjs';
import {validateResult} from '../src/services.ts';
import {initial,daily,review,upsert} from '../src/domain.ts';
const pcm=Buffer.alloc(6400);for(let i=0;i<pcm.length;i+=2)pcm.writeInt16LE(i%4?1000:-1000,i);
const signal=new AbortController().signal;
const token='example-dev-token-not-a-real-key';
const base={direction:'en-es',consent:true};
const candidate={bucket:'work',en:'Let me know.',es:'Avísame.',reply:null};
const provider={transcribe:async()=> 'Let me know.',structured:async(purpose:string)=>purpose==='translate'?{translated:'Avísame.',candidate}:purpose==='discover'?{phrases:[candidate,{...candidate,en:'my password is secret'}]}:{complete:false,accuracy:72,heard_answer:true}};
test('WAV header matches Even SDK signed mono 16kHz PCM',()=>{const w=wav(pcm);assert.equal(w.toString('ascii',0,4),'RIFF');assert.equal(w.readUInt32LE(24),16000);assert.equal(w.readUInt16LE(22),1);assert.equal(w.readUInt16LE(34),16);assert.deepEqual(w.subarray(44),pcm)});
test('translation returns a validated reusable candidate',async()=>{const r=validateResult(await processAudio(provider,pcm,{...base,purpose:'translate'},signal),'translate');assert.equal(r.translation?.translated,'Avísame.');assert.equal(r.translation?.candidate?.bucket,'work')});
test('discovery filters sensitive candidates and adapts next deck',async()=>{const r=validateResult(await processAudio(provider,pcm,{...base,purpose:'discover'},signal),'discover');assert.equal(r.phrases?.length,1);const s=initial();daily(s,'2026-12-17');review(s,'2026-12-18',[false,false,false]);upsert(s,{...r.phrases![0],lastSeen:'2026-12-18'});assert.equal(daily(s,'2026-12-18').cards.length,3);assert.equal(s.phrases.some(p=>p.en==='Let me know.'),true);assert.equal(s.phrases.find(p=>p.id===daily(s,'2026-12-18').cards[0].phraseId)?.en,'Let me know.')});
test('practice completion distinct from accuracy and pronunciation unmeasured',async()=>{const r=validateResult(await processAudio(provider,pcm,{...base,purpose:'practice',mode:'speak',phrase:{en:'Let me know.',es:'Avísame.'}},signal),'practice');assert.equal(r.attempt?.complete,false);assert.equal(r.attempt?.accuracy,72);assert.equal(r.attempt?.pronunciation,null)});
test('silence and missing consent never call provider',async()=>{let calls=0;const spy={...provider,transcribe:async()=>{calls++;return 'x'}};await assert.rejects(processAudio(spy,Buffer.alloc(6400),{...base,purpose:'discover'},signal));await assert.rejects(processAudio(spy,pcm,{...base,consent:false,purpose:'discover'},signal));assert.equal(calls,0)});
test('provider failure never creates fake score',async()=>{await assert.rejects(processAudio({...provider,structured:async()=>({complete:true,accuracy:200,heard_answer:true})},pcm,{...base,purpose:'practice',mode:'speak',phrase:{en:'English',es:'Español'}},signal));assert.throws(()=>validateResult({attempt:{complete:true,accuracy:1000}},'practice'))});
test('OpenAI request shape: WAV file, no diarization, store false, structured output',async()=>{const calls:any[]=[];const fake=async(url:string,init:any)=>{calls.push([url,init]);return new Response(JSON.stringify(calls.length===1?{text:'Hello'}:{status:'completed',output:[{content:[{type:'output_text',text:'{"translated":"Hola","candidate":null}'}]}]}),{status:200})};const p=openAI({key:'not-real',fetcher:fake});assert.equal(await p.transcribe(pcm,signal),'Hello');await p.structured('translate','instructions',{transcript:'Hello'},signal);assert.equal(calls[0][1].body.get('model'),'gpt-transcribe');assert.equal(calls[0][1].body.get('file').type,'audio/wav');const b=JSON.parse(calls[1][1].body);assert.equal(b.store,false);assert.equal(b.text.format.type,'json_schema');assert.equal(b.text.format.strict,true)});
test('HTTP route protects API key, validates input, limits daily use',async()=>{const srv=createServer({token,provider,maxRequests:1});await new Promise<void>(r=>srv.listen(0,'127.0.0.1',r));try{const addr=srv.address() as {port:number};const url='http://127.0.0.1:'+addr.port+'/v1/audio';const body=JSON.stringify({audio:pcm.toString('base64'),request:{...base,purpose:'translate'}});const post=(auth?:string,origin?:string)=>fetch(url,{method:'POST',headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+auth}:{}),...(origin?{Origin:origin}:{})},body});assert.equal((await post()).status,401);assert.equal((await post(token,'https://bad.example')).status,403);const good=await post(token);assert.equal(good.status,200);assert.equal((await good.json()).translation.translated,'Avísame.');assert.equal((await post(token)).status,429)}finally{await new Promise<void>(r=>srv.close(()=>r()))}});


test('Beta CORS preflight works, but requests still require a token',async()=>{
 let calls=0;const srv=createServer({token,provider:{...provider,transcribe:async()=>{calls++;return 'Let me know.'}},betaCors:true});
 await new Promise<void>(r=>srv.listen(0,'127.0.0.1',r));
 try{
  const addr=srv.address() as {port:number};const url='http://127.0.0.1:'+addr.port+'/v1/audio';
  const preflight=await fetch(url,{method:'OPTIONS',headers:{Origin:'null','Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'authorization,content-type'}});
  assert.equal(preflight.status,204);assert.equal(preflight.headers.get('Access-Control-Allow-Origin'),'*');
  assert.match(preflight.headers.get('Access-Control-Allow-Headers')??'',/Authorization/i);
  const body=JSON.stringify({audio:pcm.toString('base64'),request:{...base,purpose:'translate'}});
  const unauth=await fetch(url,{method:'POST',headers:{Origin:'null','Content-Type':'application/json'},body});
  assert.equal(unauth.status,401);assert.equal(calls,0);assert.equal(unauth.headers.get('Access-Control-Allow-Origin'),'*');
  const good=await fetch(url,{method:'POST',headers:{Origin:'null','Content-Type':'application/json',Authorization:'Bearer '+token},body});
  assert.equal(good.status,200);assert.equal(good.headers.get('Access-Control-Allow-Origin'),'*');assert.equal(calls,1);
  assert.equal((await good.json()).translation.translated,'Avísame.');
 }finally{await new Promise<void>(r=>srv.close(()=>r()))}
});
