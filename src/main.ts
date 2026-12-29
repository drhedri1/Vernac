/// <reference types="vite/client" />
import './style.css';
import {initial,localDate,priorDay,review,daily,prompt,expected,demoAttempt,stats,upsert,seeds,type State,type Bucket,type Phrase} from './domain.ts';
import {HttpSpeechService,type AudioRequest} from './services.ts';
import type {connectEven} from './even.ts';
const root=document.querySelector<HTMLElement>('#app')!;
const demo=new URLSearchParams(location.search).has('demo');
let state:State=initial(), host:Awaited<ReturnType<typeof connectEven>>|undefined;
let page='home',index=0,selection=0,revealed=false,notice='',capture=false, busy=false, checked=[false,false,false], direction:'en-es'|'es-en'='en-es', result='', input='';
// Private package credential only. Never configure this VITE variable on Render.
const privateToken=!demo&&import.meta.env.VITE_VERNAC_API_ORIGIN==='https://vernac-itb9.onrender.com'&&/^[a-f0-9]{64}$/.test(import.meta.env.VITE_VERNAC_PRIVATE_TEST_TOKEN??'')?import.meta.env.VITE_VERNAC_PRIVATE_TEST_TOKEN:'';
let token=privateToken,processing:AbortController|undefined;
const speech=new HttpSpeechService(import.meta.env.VITE_VERNAC_API_ORIGIN || location.origin,()=>token);
const date=()=>localDate();
const phrase=(id:string)=>state.phrases.find(p=>p.id===id)!;
const load=(raw:string|null|undefined)=>{if(raw){try{const s=JSON.parse(raw);if(s.version===1&&Array.isArray(s.phrases)&&Array.isArray(s.days)&&seeds.every(p=>s.phrases.some((q:Phrase)=>q.id===p.id)))state=s}catch{notice='Saved data could not be loaded.'}}};
let writes=Promise.resolve();
function save(){const data=JSON.stringify(state);writes=writes.catch(()=>{}).then(async()=>{if(host)await host.save(data);else if(demo)localStorage.setItem('vernac.v1',data)}).catch(()=>{notice='Could not save progress. Try again.';render()});return writes}
function go(p:string){processing?.abort();if(capture){host?.cancel();capture=false}page=p;selection=0;notice='';result='';input='';render()}
function startDaily(){index=0;revealed=false;const prev=priorDay(state,date());const today=state.days.find(d=>d.date===date());if(prev?.cards.length===3&&!today?.review){checked=[false,false,false];go('review')}else{daily(state,date());void save();go('daily')}}
function saveReview(){review(state,date(),checked);daily(state,date());void save();go('daily')}
function card(){return daily(state,date()).cards[index]}
function current(){return phrase(card().phraseId)}
function act(){if(busy)return;switch(page){case 'home': [startDaily,()=>go('translate'),()=>go('discover')][selection%3]();break;case 'review':if(selection===3)saveReview();else{checked[selection]=!checked[selection];render()}break;case 'daily':if(!revealed){revealed=true;render()}else if(card().attempt){next()}else{void audio()}break;case 'translate':case 'discover':void audio();break}}
function next(){if(index===2){go('home');return}index++;revealed=false;input='';notice='';render()}
function back(){if(busy){processing?.abort();host?.cancel();return}if(page==='home'){void host?.exit();return}go('home')}
function scroll(d:number){if(busy||capture)return;if(page==='translate'){direction=direction==='en-es'?'es-en':'en-es';render();return}if(page==='home')selection=(selection+d+3)%3;else if(page==='review')selection=(selection+d+4)%4;else return;render()}
async function audio(){
 if(demo){notice='Demo mode: use the text field or sample discovery below.';render();return}
 if(!host||busy)return;
 if(!token){notice='Enter development access token on phone.';render();return}
 busy=true;let pcm:Uint8Array|undefined;
 const currentPage=page,activeCard=page==='daily'?card():undefined,activePhrase=page==='daily'?current():undefined;
 try{
  if(!capture){await host.start();capture=true;notice='Listening. Tap to stop.'}
  else{
   pcm=await host.stop();capture=false;notice='Processing…';render();
   const controller=new AbortController();processing=controller;
   const request:AudioRequest={purpose:currentPage==='daily'?'practice':currentPage==='discover'?'discover':'translate',direction,consent:true,...(activeCard&&activePhrase?{phrase:activePhrase,mode:activeCard.mode}:{})};
   const output=await speech.process(pcm,request,controller.signal);
   if(controller.signal.aborted||page!==currentPage)return;
   if(activeCard&&output.attempt){activeCard.attempt=output.attempt;notice=output.attempt.feedback;await save()}
   if(output.translation){result=output.translation.original+'\n→ '+output.translation.translated;notice='Translation ready.';if(output.translation.candidate){upsert(state,{...output.translation.candidate,lastSeen:date()});await save()}}
   if(output.phrases){output.phrases.forEach(p=>upsert(state,{...p,lastSeen:date()}));notice=output.phrases.length+' useful phrases saved.';await save()}
  }
 }catch(e){capture=false;notice=processing?.signal.aborted?'Canceled; no result saved.':e instanceof Error?e.message:'Microphone or service unavailable.'}
 finally{pcm?.fill(0);processing=undefined;busy=false;render()}
}
function demoSubmit(){if(!input.trim())return;if(page==='daily'){card().attempt=demoAttempt(input,current(),card().mode);notice=card().attempt!.feedback;revealed=true;void save()}else if(page==='translate'){const key=input.trim().toLowerCase();const p=state.phrases.find(p=>(direction==='en-es'?p.en:p.es).toLowerCase()===key);result=p?(direction==='en-es'?p.es:p.en):'No sample match. Live translation is not configured.';if(p){upsert(state,{...p,source:'translation',lastSeen:date()});void save()}}render()}
function sampleDiscovery(){const p:Phrase={id:'sample-'+Date.now(),bucket:'work',en:'Let me know.',es:'Avísame.',source:'discovery',count:1,lastSeen:date()};upsert(state,p);void save();notice='Sample phrase saved for a future lesson (demo).';render()}
function text(){if(page==='home')return 'VERNAC  EN / ES\n\n'+['Daily 3','Translate','Discover'].map((x,i)=>(i===selection?'> ':'  ')+x).join('\n')+'\n\nSwipe / tap';
 if(page==='review'){const prev=priorDay(state,date())!;return "YESTERDAY IN REVIEW\nUsed or understood?\n"+prev.cards.map((c,i)=>(selection===i?'>':' ')+(checked[i]?'[x] ':'[ ] ')+phrase(c.phraseId).en).join('\n')+'\n'+(selection===3?'> ':'  ')+'Start today'}
 if(page==='daily'){const c=card(),p=current();return (index+1)+'/3  '+p.bucket.toUpperCase()+' / '+c.mode.toUpperCase()+'\n\n'+prompt(p,c.mode)+'\n'+(revealed?expected(p,c.mode):'Tap to reveal')+'\n\n'+(capture?'MIC ON - tap to stop':c.attempt?'Tap for next':revealed?'Tap to practice':'')+'\n'+(c.attempt?.kind==='assessed'?'Accuracy ~'+c.attempt.accuracy+'% | '+(c.attempt.complete?'Complete':'Incomplete')+'\n':'')+notice}
 return page.toUpperCase()+(page==='translate'?' '+(direction==='en-es'?'EN > ES':'ES > EN'):'')+'\n\n'+(capture?'MIC ON - tap to stop':page==='discover'?'Everyone consents to cloud audio? Tap to confirm.':'Tap to capture')+'\n'+result+'\n'+notice}
function el(tag:string,txt?:string){const e=document.createElement(tag);if(txt!==undefined)e.textContent=txt;return e}
function btn(parent:HTMLElement,label:string,fn:()=>void,secondary=false){const b=document.createElement('button');b.textContent=label;b.onclick=fn;b.disabled=busy;if(secondary)b.className='secondary';parent.append(b)}
let renderQueue=Promise.resolve();
function render(){const hud=text();root.replaceChildren();const header=el('header');header.append(el('h1','VERNAC'),el('small',demo?'Demo • no microphone':privateToken?'Even Hub • Private testing':'Even Hub • OpenAI development'));root.append(header,el('pre',hud));const pane=el('section');root.append(pane);
 if(page==='home'){if(!demo&&!privateToken){const label=el('label','Development access token (not your OpenAI key)');const field=document.createElement('input');field.type='password';field.autocomplete='off';field.value=token;field.oninput=()=>{token=field.value};label.append(field);pane.append(label);}if(!demo)pane.append(el('p','Speech is sent to OpenAI only during deliberate sessions.'));btn(pane,'Daily 3',startDaily);btn(pane,'Translate',()=>go('translate'));btn(pane,'Discover',()=>go('discover'));const s=stats(state);pane.append(el('p','Accuracy: '+(s.accuracy===null?'Not measured':s.accuracy+'%')+' | Completion: '+s.completed+'/'+s.assigned+' | Application: '+s.applied));btn(pane,'Delete local progress',()=>{if(confirm('Delete phrases and progress?')){state=initial();void save();render()}},true)}
 if(page==='review'){pane.append(el('h2','Yesterday in review'),el('p','Check phrases you used or understood in conversation.'));priorDay(state,date())!.cards.forEach((c,i)=>{const l=el('label'),box=document.createElement('input');box.type='checkbox';box.checked=checked[i];box.onchange=()=>{checked[i]=box.checked;render()};l.append(box,document.createTextNode(phrase(c.phraseId).es+' — '+phrase(c.phraseId).en));pane.append(l)});btn(pane,"Start today's lesson",saveReview)}
 if(page==='daily'){if(!revealed)btn(pane,'Reveal',()=>{revealed=true;render()});else if(card().attempt){btn(pane,'Next',next);if(!demo){btn(pane,'Retry practice',()=>{delete card().attempt;void save();render()},true)}}else{if(demo)textInput(pane,'Type spoken answer (demo)',demoSubmit);else btn(pane,capture?'Stop practice':'Start practice',()=>void audio());btn(pane,'Review without score',()=>{if(capture){host?.cancel();capture=false}card().attempt={complete:false,accuracy:null,pronunciation:null,kind:'unscored',feedback:'Reviewed without assessment'};void save();render()},true)}}
 if(page==='translate'){btn(pane,direction==='en-es'?'English → Spanish':'Spanish → English',()=>{if(!capture){direction=direction==='en-es'?'es-en':'en-es';render()}},true);if(demo)textInput(pane,'Enter an exact sample phrase',demoSubmit);else btn(pane,capture?'Stop':'Start translation',()=>void audio())}
 if(page==='discover'){pane.append(el('p','Only start with permission from everyone present for cloud processing. Avoid confidential conversations. No speaker identification; Vernac does not store audio.'));if(demo)btn(pane,'Add sample phrase',sampleDiscovery);else btn(pane,capture?'Stop listening':'I have permission — start',()=>void audio())}
 if(page!=='home'){if(busy){const cancel=el('button','Cancel') as HTMLButtonElement;cancel.onclick=()=>{processing?.abort();host?.cancel()};pane.append(cancel)}else btn(pane,'Home',back,true);}if(notice)pane.append(el('p',notice));
 if(host){renderQueue=renderQueue.catch(()=>{}).then(()=>host!.render(hud)).catch(()=>{console.warn('Display update failed')})}
}
function textInput(p:HTMLElement,placeholder:string,submit:()=>void){const field=document.createElement('input');field.placeholder=placeholder;field.value=input;field.oninput=()=>{input=field.value};p.append(field);btn(p,'Submit',submit)}
if(demo){load(localStorage.getItem('vernac.v1'));render()}else {root.append(el('p','Connecting to Even Hub…'),el('p','For browser-only preview, open ?demo=1.'));import('./even.ts').then(m=>m.connectEven(text(),act,back,scroll,()=>{processing?.abort();capture=false;notice='Capture interrupted; audio discarded.';render()})).then(async h=>{host=h;load(await h.load());render()}).catch(()=>{root.append(el('p','Unable to connect to Even Hub. Open ?demo=1 for the browser preview.'))})}

document.addEventListener('visibilitychange',()=>{if(document.hidden)processing?.abort()});
window.addEventListener('pagehide',()=>processing?.abort());
