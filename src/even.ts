import {waitForEvenAppBridge,TextContainerProperty,TextContainerUpgrade,CreateStartUpPageContainer,OsEventTypeList,AudioInputSource} from '@evenrealities/even_hub_sdk';
import {joinAudio} from './services.ts';
export async function connectEven(initialText:string,onTap:()=>void,onBack:()=>void,onScroll:(delta:number)=>void,onInterrupted:()=>void){
 const bridge=await waitForEvenAppBridge();
 const result=await bridge.createStartUpPageContainer(new CreateStartUpPageContainer({containerTotalNum:1,textObject:[new TextContainerProperty({xPosition:0,yPosition:0,width:576,height:288,paddingLength:8,containerID:1,containerName:'main',content:initialText,isEventCapture:1})]}));
 if(result!==0)throw Error('Display create failed: '+result);
 let active=false, chunks:Uint8Array[]=[],size=0,timer:ReturnType<typeof setTimeout>|undefined, startPending=false, generation=0;
 const stop = async () => {
    generation++;
    active = false;
    clearTimeout(timer);
  
    const data = joinAudio(chunks);
  
    for (const chunk of chunks) chunk.fill(0);
    chunks = [];
    size = 0;
  
    try {
      let ok = await bridge.audioControl(
        false,
        AudioInputSource.Glasses
      );
  
      if (!ok) {
        await new Promise(resolve =>
          setTimeout(resolve, 300)
        );
  
        ok = await bridge.audioControl(
          false,
          AudioInputSource.Glasses
        );
      }
  
      console.info("Microphone stop:", ok);
      console.info("Captured audio bytes:", data.length);
  
      if (!ok) {
        throw Error(
          "Microphone stop failed. Restart simulator."
        );
      }
  
      return data;
    } catch (e) {
      data.fill(0);
      throw e;
    }
  };
 function cancel() { void stop().then(data => data.fill(0)).catch(() => { }); onInterrupted(); }
 bridge.onEvenHubEvent(event=>{
  const audio=event.audioEvent;if(audio){if(active){const pcm=audio.audioPcm;if(size+pcm.length<=960000){chunks.push(new Uint8Array(pcm));size+=pcm.length}else cancel()}return}
  const sys=event.sysEvent;if(sys){switch(sys.eventType??OsEventTypeList.CLICK_EVENT){case OsEventTypeList.CLICK_EVENT:onTap();break;case OsEventTypeList.DOUBLE_CLICK_EVENT:onBack();break;case OsEventTypeList.FOREGROUND_ENTER_EVENT:if(active||startPending)cancel();break;case OsEventTypeList.FOREGROUND_EXIT_EVENT:case OsEventTypeList.ABNORMAL_EXIT_EVENT:case OsEventTypeList.SYSTEM_EXIT_EVENT:if(active||startPending)cancel();else onInterrupted();break;default:break}}
  const e=event.textEvent;if(e?.eventType===OsEventTypeList.SCROLL_TOP_EVENT)onScroll(-1);if(e?.eventType===OsEventTypeList.SCROLL_BOTTOM_EVENT)onScroll(1);
 });
 document.addEventListener('visibilitychange',()=>{if(document.hidden&&(active||startPending))cancel()});
 window.addEventListener('pagehide',()=>{if(active||startPending)cancel()});
 return {
  render:async(content:string)=>{if(!await bridge.textContainerUpgrade(new TextContainerUpgrade({containerID:1,containerName:'main',content})))throw Error('Display update failed')},
  load:()=>bridge.getLocalStorage('vernac.v1'),save:(value:string)=>bridge.setLocalStorage('vernac.v1',value),
  exit:()=>bridge.shutDownPageContainer(1),
  start:async()=>{if(active||startPending||document.hidden)throw Error('Capture unavailable');chunks=[];size=0;startPending=true;const ticket=++generation;try{const ok=await bridge.audioControl(true,AudioInputSource.Glasses);if(!ok||document.hidden||ticket!==generation){await bridge.audioControl(false);throw Error('Mic not available')}active=true;timer=setTimeout(cancel,30000)}finally{startPending=false}},
  stop,cancel
 };
}
