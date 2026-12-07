/* Vosk browser speech recognition; 0–100 Mandarin numeric vocabulary. */
window.LocalNumberASR=(()=>{
  let model=null,modelPromise=null,stream=null,source=null,processor=null,silent=null,recognizer=null,active=false,session=0,scriptPromise=null;
  const digits='零一二三四五六七八九';
  const vocabulary=Array.from({length:101},(_,n)=>n<10?digits[n]:n<20?'十'+(n%10?digits[n%10]:''):n<100?digits[Math.floor(n/10)]+'十'+(n%10?digits[n%10]:''):'一百');
  vocabulary.push('两','[unk]');
  function loadScript(){if(window.Vosk)return Promise.resolve();if(scriptPromise)return scriptPromise;scriptPromise=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='asr/vosk.js';script.onload=()=>window.Vosk?resolve():reject(Error('识别组件无法加载'));script.onerror=()=>reject(Error('识别组件下载失败'));document.head.append(script)}).catch(e=>{scriptPromise=null;throw e});return scriptPromise}
  async function loadModel(progress){
    if(model)return model;if(modelPromise)return modelPromise;
    modelPromise=(async()=>{
      await loadScript();let cache=null;try{if(window.caches)cache=await caches.open('kousuan-asr-v1')}catch{}
      const loaded=[0,0,0],total=43891958;let lastUpdate=0;
      function report(force=false){const now=Date.now();if(!force&&now-lastUpdate<300)return;lastUpdate=now;const mb=loaded.reduce((a,b)=>a+b,0)/1048576;progress?.(`正在加载本机数字识别：${mb.toFixed(1)} / ${(total/1048576).toFixed(0)} MB`)}
      async function getPart(n){
        const path=`asr/model-${n}.part`;let cached=null;try{cached=await cache?.match(path)}catch{}
        if(cached){const blob=await cached.blob();loaded[n]=blob.size;report(true);return blob}
        let error;for(let attempt=0;attempt<2;attempt++){
          const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),180000);
          try{loaded[n]=0;const response=await fetch(path,{signal:controller.signal});if(!response.ok)throw Error(`模型资源不可用（${response.status}）`);let blob;
            if(response.body?.getReader){const reader=response.body.getReader(),pieces=[];while(true){const x=await reader.read();if(x.done)break;pieces.push(x.value);loaded[n]+=x.value.byteLength;report()}blob=new Blob(pieces)}else{blob=await response.blob();loaded[n]=blob.size}report(true);if(cache){try{await cache.put(path,new Response(blob))}catch{}}return blob;
          }catch(e){error=e;loaded[n]=0;report(true)}finally{clearTimeout(timeout)}
        }throw Error('模型下载失败，请检查网络后重试，或选择手动答题。'+(error?.message?`（${error.message}）`:''));
      }
      const blobs=await Promise.all([0,1,2].map(getPart));progress?.('模型已加载，正在启动本机识别…');
      const url=URL.createObjectURL(new Blob(blobs,{type:'application/gzip'}));try{model=await window.Vosk.createModel(url,-1);return model}finally{URL.revokeObjectURL(url)}
    })().catch(e=>{modelPromise=null;throw e});return modelPromise
  }
  function stopListening(){session++;active=false;if(recognizer){try{recognizer.remove()}catch{}recognizer=null}}
  function releaseOwned(owned){if(stream===owned)release();else owned?.getTracks().forEach(track=>track.stop())}
  function release(){stopListening();try{processor?.disconnect();source?.disconnect();silent?.disconnect()}catch{}if(processor)processor.onaudioprocess=null;stream?.getTracks().forEach(track=>track.stop());stream=null;source=null;processor=null;silent=null}
  async function prepare(ctx,progress,isCurrent){release();if(!navigator.mediaDevices?.getUserMedia)throw Error('浏览器不支持麦克风');const incoming=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,channelCount:1},video:false});if(!isCurrent()){incoming.getTracks().forEach(t=>t.stop());return false}stream=incoming;try{await loadModel(progress);if(!isCurrent()){releaseOwned(incoming);return false}if(!ctx||!ctx.createScriptProcessor)throw Error('浏览器不支持本机音频处理');await ctx.resume();if(!isCurrent()){releaseOwned(incoming);return false}source=ctx.createMediaStreamSource(incoming);processor=ctx.createScriptProcessor(4096,1,1);silent=ctx.createGain();silent.gain.value=0;source.connect(processor);processor.connect(silent);silent.connect(ctx.destination);processor.onaudioprocess=e=>{if(active&&recognizer){try{recognizer.acceptWaveform(e.inputBuffer)}catch{}}};return true}catch(e){releaseOwned(incoming);throw e}}
  function listen(ctx,onResult){if(!model||!stream||!processor)throw Error('本机识别尚未准备好');stopListening();const id=session;const r=new model.KaldiRecognizer(ctx.sampleRate,JSON.stringify(vocabulary));recognizer=r;active=true;r.on('result',msg=>{if(id!==session||!active)return;const text=String(msg?.result?.text||'').replace(/\s+/g,'').trim();if(text)onResult(text)});}
  return {prepare,listen,stopListening,release,isReady:()=>!!model&&!!stream&&!!processor};
})();
