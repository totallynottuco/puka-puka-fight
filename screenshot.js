(() => {
  const dialog=el('scanDialog'), canvas=el('scanImage'), file=el('scanFile');
  const message=el('scanMessage'), results=el('scanResults'), capture=el('captureGame');
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  let request=0, stopCapture=null;

  function clearPreview(){
    canvas.hidden=true;
    canvas.width=canvas.height=1;
    el('scanPrompt').hidden=false;
    results.replaceChildren();
    message.textContent='';
  }
  function open(){
    if(dialog.open)return;
    clearPreview();
    dialog.showModal();
  }
  function begin(text){
    open();
    stopCapture?.();
    clearPreview();
    message.textContent=text;
    return ++request;
  }
  const currentRequest=id=>dialog.open && id===request;
  function load(item){
    dialog.close();
    stageUI.loadScan(item);
  }
  function analyze(source,width,height,id){
    if(!currentRequest(id))return;
    if(width<240 || height<150)throw Error('The image is too small to read. Try a larger screenshot of the whole board.');
    const scale=Math.min(800/width,800/height);
    canvas.width=Math.round(width*scale);
    canvas.height=Math.round(height*scale);
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(source,0,0,canvas.width,canvas.height);
    canvas.hidden=false;
    el('scanPrompt').hidden=true;
    const cells=BoardVision.read(ctx.getImageData(0,0,canvas.width,canvas.height));
    const matches=BoardVision.match(cells,stageUI.scanItems);
    if(!matches.length){
      message.textContent=cells.length?'No catalog opening matched confidently. Try a clear frame before either player moves.':
        'Couldn’t find the full board. Capture just the game window with every platform visible.';
      return;
    }
    const inProgress=history.length>1 || customSetup;
    if(matches[0].clear && !inProgress){load(matches[0].item);return;}
    const reason=matches[0].clear?'Found '+matches[0].item.title+'.':
      matches.length>1?'Several layouts fit the visible squares. Compare the boards and reserves.':
      'Possible match. Check the board and reserves.';
    message.textContent=reason+' '+(inProgress?'Choose a layout to replace the current game.':'Choose a layout to load.');
    results.replaceChildren(...matches.map(({item})=>stageUI.scanChoice(item,()=>load(item))));
  }
  async function readFile(blob,id=begin('Reading screenshot…')){
    if(!currentRequest(id))return;
    const url=URL.createObjectURL(blob), image=new Image();
    try{
      image.src=url;
      await image.decode();
      analyze(image,image.naturalWidth,image.naturalHeight,id);
    }catch(error){
      if(currentRequest(id))message.textContent=error.name==='EncodingError'?'Couldn’t read the image. Try a PNG or JPEG screenshot.':error.message;
    }finally{URL.revokeObjectURL(url);}
  }
  for(const button of document.querySelectorAll('[data-scan]'))button.onclick=open;
  dialog.addEventListener('close',()=>{
    if(dialog.open)return;
    request++;stopCapture?.();clearPreview();
  });
  document.addEventListener('paste',event=>{
    if(document.querySelector('dialog[open]:not(#picker):not(#scanDialog)'))return;
    const image=[...event.clipboardData.items].find(i=>i.kind==='file' && i.type.startsWith('image/'))?.getAsFile();
    if(image){event.preventDefault();readFile(image);}
  });
  el('pasteImage').onclick=async()=>{
    const id=begin('Reading clipboard…');
    try{
      if(!navigator.clipboard?.read)throw Error();
      const items=await navigator.clipboard.read();
      for(const item of items){
        const type=item.types.find(t=>t.startsWith('image/'));
        if(type){await readFile(await item.getType(type),id);return;}
      }
      if(currentRequest(id))message.textContent='No image on the clipboard. Copy a screenshot and paste it here.';
    }catch{
      if(currentRequest(id))message.textContent='Press Ctrl+V here to paste, or choose an image file.';
    }
  };
  el('chooseImage').onclick=()=>file.click();
  file.onchange=()=>{const image=file.files[0];file.value='';if(image)readFile(image);};
  const area=el('scanArea');
  area.ondragover=event=>{event.preventDefault();area.classList.add('dragging');};
  area.ondragleave=()=>area.classList.remove('dragging');
  area.ondrop=event=>{
    event.preventDefault();area.classList.remove('dragging');
    const image=[...event.dataTransfer.files].find(f=>f.type.startsWith('image/'));
    if(image)readFile(image);
    else begin('Choose a PNG or JPEG screenshot.');
  };
  capture.hidden=!navigator.mediaDevices?.getDisplayMedia;
  capture.onclick=async()=>{
    const id=begin('Select the Hololive Dreams window in the sharing dialog.');
    let stream,video,timer,cancelFrame;
    const stop=()=>{
      cancelFrame?.();
      clearTimeout(timer);
      stream?.getTracks().forEach(track=>track.stop());
      if(video)video.srcObject=null;
    };
    stopCapture=stop;
    try{
      stream=await navigator.mediaDevices.getDisplayMedia({video:{displaySurface:'window'},audio:false});
      if(!currentRequest(id))return;
      video=document.createElement('video');video.muted=true;video.playsInline=true;
      video.srcObject=stream;
      await new Promise((resolve,reject)=>{
        cancelFrame=()=>reject(Error('Capture closed.'));
        timer=setTimeout(()=>reject(Error('No game frame arrived. Try a screenshot instead.')),5000);
        if(video.requestVideoFrameCallback)video.requestVideoFrameCallback(resolve);
        else video.onloadeddata=resolve;
        video.play().catch(reject);
      });
      analyze(video,video.videoWidth,video.videoHeight,id);
    }catch(error){
      if(currentRequest(id))message.textContent=error.name==='NotAllowedError'?'Capture canceled or unavailable. You can still paste a screenshot.':
        'Couldn’t capture the window. Bring the game into view or paste a screenshot.';
    }finally{
      cancelFrame=null;
      stop();
      if(stopCapture===stop)stopCapture=null;
    }
  };
})();
