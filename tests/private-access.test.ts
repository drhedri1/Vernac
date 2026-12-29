import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from '../server/index.mjs';
const token='example-dev-token-not-a-real-key';
const privateToken='a'.repeat(64);
const pcm=Buffer.alloc(6400);for(let i=0;i<pcm.length;i+=2)pcm.writeInt16LE(i%4?1000:-1000,i);
const body=JSON.stringify({audio:pcm.toString('base64'),request:{purpose:'translate',direction:'en-es',consent:true}});
const provider={transcribe:async()=> 'Hello.',structured:async()=>({translated:'Hola.',candidate:null})};
async function withServer(options:Record<string,unknown>,check:(post:(key?:string)=>Promise<Response>)=>Promise<void>){
 const srv=createServer({token,provider,...options});await new Promise<void>(r=>srv.listen(0,'127.0.0.1',r));
 try{const {port}=srv.address() as {port:number};await check(key=>fetch('http://127.0.0.1:'+port+'/v1/audio',{method:'POST',headers:{'Content-Type':'application/json',...(key?{Authorization:'Bearer '+key}:{})},body}))}finally{await new Promise<void>(r=>srv.close(()=>r()))}
}
test('private build token authorizes audio but shares daily limits',async()=>withServer({privateToken,privateExpiresAt:Date.now()+60000,maxRequests:1},async post=>{assert.equal((await post()).status,401);assert.equal((await post('b'.repeat(64))).status,401);const result=await post(privateToken);assert.equal(result.status,200);assert.equal((await result.json()).translation.translated,'Hola.');assert.equal((await post(token)).status,429)}));
test('private access fails closed without a valid unexpired configuration',async()=>{for(const options of [{},{privateToken},{privateToken,privateExpiresAt:Date.now()-1000},{privateToken,privateExpiresAt:NaN},{privateToken:'short',privateExpiresAt:Date.now()+60000}]){await withServer(options,async post=>{assert.equal((await post(privateToken)).status,401);assert.equal((await post('short')).status,401);assert.equal((await post(token)).status,200)})}});
