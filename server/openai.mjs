const api='https://api.openai.com/v1';
export class ApiError extends Error {constructor(status,message){super(message);this.status=status}}
export function wav(pcm){
 if(!Buffer.isBuffer(pcm)||pcm.length<3200||pcm.length>960000||pcm.length%2)throw new ApiError(422,'Invalid audio.');
 const out=Buffer.alloc(44+pcm.length);out.write('RIFF');out.writeUInt32LE(out.length-8,4);out.write('WAVEfmt ',8);out.writeUInt32LE(16,16);out.writeUInt16LE(1,20);out.writeUInt16LE(1,22);out.writeUInt32LE(16000,24);out.writeUInt32LE(32000,28);out.writeUInt16LE(2,32);out.writeUInt16LE(16,34);out.write('data',36);out.writeUInt32LE(pcm.length,40);pcm.copy(out,44);return out
}
export function hasSignal(pcm){let sum=0;for(let i=0;i<pcm.length;i+=2){const x=pcm.readInt16LE(i);sum+=x*x}return Math.sqrt(sum/(pcm.length/2))>=40}
const str={type:'string'}, bucket={type:'string',enum:['work','leisure','family']};
const object=(properties)=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false});
const candidate=object({bucket,en:str,es:str,reply:{type:['string','null']}});
export const schemas={
 translate:object({translated:str,candidate:{anyOf:[candidate,{type:'null'}]}}),
 discover:object({phrases:{type:'array',items:candidate}}),
 practice:object({complete:{type:'boolean'},accuracy:{type:'integer'},heard_answer:{type:'boolean'}})
};
export function openAI({key,model='gpt-6-luna',transcribeModel='gpt-transcribe',fetcher=fetch}){
 async function call(path,body,signal,json=false){
  if(!key)throw new ApiError(503,'OpenAI is not configured.');
  let response;
  try{response=await fetcher(api+path,{method:'POST',headers:{Authorization:'Bearer '+key,...(json?{'Content-Type':'application/json'}:{})},body:json?JSON.stringify(body):body,signal:AbortSignal.any([signal,AbortSignal.timeout(40000)])})}catch{throw new ApiError(503,'OpenAI request interrupted or unavailable.')}
  if(!response.ok)throw new ApiError(response.status===429?429:503,'OpenAI service unavailable.');
  try{return await response.json()}catch{throw new ApiError(503,'Invalid OpenAI response.')}
 }
 return {
  async transcribe(pcm,signal){
   const file=wav(pcm);
   try{const body=new FormData();body.append('file',new Blob([file],{type:'audio/wav'}),'speech.wav');body.append('model',transcribeModel);
   const r=await call('/audio/transcriptions',body,signal);if(typeof r.text!=='string')throw new ApiError(503,'Invalid transcription.');return r.text.trim().slice(0,4000)}finally{file.fill(0)}
  },
  async structured(purpose,instructions,data,signal){
   const r=await call('/responses',{model,store:false,instructions,input:JSON.stringify(data),max_output_tokens:3000,text:{format:{type:'json_schema',name:'vernac_'+purpose,strict:true,schema:schemas[purpose]}}},signal,true);
   if(r.status!=='completed')throw new ApiError(503,'Incomplete AI response.');
   const output=r.output?.flatMap(x=>x.content??[]).find(x=>x.type==='output_text')?.text;
   try{return JSON.parse(output)}catch{throw new ApiError(503,'Invalid AI response.')}
  }
 }
}
