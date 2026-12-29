import http from 'node:http';
import {timingSafeEqual} from 'node:crypto';
import {readFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {fileURLToPath} from 'node:url';
import {ApiError,openAI} from './openai.mjs';
import {validateRequest,processAudio} from './learning.mjs';
const dist=fileURLToPath(new URL('../dist/',import.meta.url));
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.png':'image/png','.svg':'image/svg+xml'};
const send=(res,status,data)=>{if(!res.destroyed&&!res.writableEnded){res.writeHead(status,{'content-type':'application/json','cache-control':'no-store','x-content-type-options':'nosniff'});res.end(JSON.stringify(data))}};
const authorized=(actual,token)=>{if(!token||typeof actual!=='string')return false;const a=Buffer.from(actual),b=Buffer.from('Bearer '+token);return a.length===b.length&&timingSafeEqual(a,b)};
async function readJson(req){let size=0;const chunks=[];try{for await(const c of req){size+=c.length;if(size>1300000)throw new ApiError(413,'Request too large.');chunks.push(c)}const raw=Buffer.concat(chunks);try{return JSON.parse(raw.toString('utf8'))}catch{throw new ApiError(422,'Invalid JSON.')}finally{raw.fill(0)}}finally{chunks.forEach(c=>c.fill(0))}}
export function createServer({token,privateToken,privateExpiresAt,provider,maxRequests=100,maxAudioSeconds=600,origin,betaCors=false}){
 let day='',requests=0,seconds=0,inFlight=false;
 return http.createServer(async(req,res)=>{
  let pcm;const abort=new AbortController();res.on('close',()=>{if(!res.writableEnded)abort.abort()});
  try{
   const url=new URL(req.url,'http://localhost');
   if(url.pathname==='/v1/audio'){
    // Installed WebViews may use different origins. Explicitly opt in for the single-user beta.
    // Never treat CORS as authentication: every POST still requires the private bearer token.
    if(betaCors){
     res.setHeader('Access-Control-Allow-Origin','*');
     res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
     res.setHeader('Access-Control-Allow-Headers','Authorization, Content-Type');
     res.setHeader('Access-Control-Max-Age','600');
     if(req.method==='OPTIONS'){res.writeHead(204);res.end();return}
    }
    if(req.method!=='POST')throw new ApiError(405,'POST required.');
    if(!betaCors&&req.headers.origin&&req.headers.origin!==(origin??'http://'+req.headers.host))throw new ApiError(403,'Origin denied.');
    const privateAllowed=typeof privateToken==='string'&&/^[a-f0-9]{64}$/.test(privateToken)&&privateToken!==token&&Number.isFinite(privateExpiresAt)&&Date.now()<privateExpiresAt&&authorized(req.headers.authorization,privateToken);
    if(!authorized(req.headers.authorization,token)&&!privateAllowed)throw new ApiError(401,'Cloud access not authorized.');
    if(!req.headers['content-type']?.startsWith('application/json'))throw new ApiError(415,'JSON required.');
    const body=await readJson(req);validateRequest(body.request);
    if(typeof body.audio!=='string'||body.audio.length>1280000||body.audio.length%4!==0||!/^[A-Za-z0-9+/]*={0,2}$/.test(body.audio))throw new ApiError(422,'Invalid audio.');
    pcm=Buffer.from(body.audio,'base64');body.audio='';
    if(pcm.length<3200||pcm.length>960000||pcm.length%2)throw new ApiError(422,'Invalid audio length.');
    const today=new Date().toISOString().slice(0,10);if(today!==day){day=today;requests=0;seconds=0}
    const duration=pcm.length/32000;
    if(inFlight||requests>=maxRequests||seconds+duration>maxAudioSeconds)throw new ApiError(429,'Development usage limit reached. Try later.');
    inFlight=true;requests++;seconds+=duration;
    try{const result=await processAudio(provider,pcm,body.request,abort.signal);send(res,200,result)}finally{inFlight=false}
    return
   }
   if(req.method!=='GET')throw new ApiError(405,'GET required.');
   if(url.pathname==='/health'){send(res,200,{ok:true});return}
   const path=resolve(dist,url.pathname==='/'?'index.html':'.'+decodeURIComponent(url.pathname));
   if(!path.startsWith(resolve(dist)+sep))throw new ApiError(404,'Not found.');
   const data=await readFile(path).catch(()=>{throw new ApiError(404,'Not found. Build the app first.')});
   res.writeHead(200,{'content-type':mime[extname(path)]??'application/octet-stream','x-content-type-options':'nosniff','referrer-policy':'no-referrer','cache-control':'no-store'});res.end(data)
  }catch(e){send(res,e instanceof ApiError?e.status:500,{error:e instanceof ApiError?e.message:'Unexpected service error.'})}finally{pcm?.fill(0)}
 })
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const token=process.env.VERNAC_DEV_TOKEN,key=process.env.OPENAI_API_KEY;
 if(!token||token.length<24||!key){console.error('Set OPENAI_API_KEY and VERNAC_DEV_TOKEN (24+ random characters) in server environment.');process.exit(1)}
 const positive=(v,d)=>{const n=Number(v??d);if(!Number.isInteger(n)||n<=0)throw Error('Invalid limit');return n};
 const host=process.env.HOST??'127.0.0.1',port=positive(process.env.PORT,5173);
 createServer({token,privateToken:process.env.VERNAC_PRIVATE_TEST_TOKEN,privateExpiresAt:Date.parse(process.env.VERNAC_PRIVATE_TEST_EXPIRES_AT??''),provider:openAI({key,model:process.env.OPENAI_TEXT_MODEL,transcribeModel:process.env.OPENAI_TRANSCRIBE_MODEL}),maxRequests:positive(process.env.MAX_DAILY_REQUESTS,100),maxAudioSeconds:positive(process.env.MAX_DAILY_AUDIO_SECONDS,600),origin:process.env.PUBLIC_ORIGIN,betaCors:process.env.VERNAC_BETA_CORS==='true'}).listen(port,host,()=>console.log('Vernac listening on '+host+':'+port))
}
