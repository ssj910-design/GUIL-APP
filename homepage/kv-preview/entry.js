import {autoplayAtTime} from './motion.js?v=20261210-v30a';

// Frames 81–219 use the existing camera. The last frame is also the
// reference pose for the interactive cabin, including the movable doors.
const START=2.7, STILL=7.3, END=7.46, LAST_FRAME=219-81;
const first=autoplayAtTime(START), last=autoplayAtTime(END);
const radians=Math.PI/360;
function phase(t,a,b){
  const f=Math.max(0,Math.min(1,(t-a)/(b-a)));
  return f*f*(3-2*f);
}
function timeAtScene(u){
  let lo=START,hi=END;
  for(let i=0;i<15;i++){
    const mid=(lo+hi)/2;
    if(autoplayAtTime(mid)<u)lo=mid;else hi=mid;
  }
  return (lo+hi)/2;
}

export function createEntry(host,wake){
  const windowLayer=document.createElement('div');
  windowLayer.className='shaft-window';
  const video=document.createElement('video');
  video.className='shaft-entry';
  video.muted=video.defaultMuted=video.playsInline=true;
  video.disablePictureInPicture=true;
  video.preload='auto';
  windowLayer.appendChild(video);
  host.appendChild(windowLayer);
  let ready=false,blocked=false,visible=false,skip=false,portrait;
  let aspect=1,mobile=false,presented=null,callback=0;
  const pause=()=>{if(!video.paused)video.pause();};
  function cancelFrame(){
    if(callback)video.cancelVideoFrameCallback(callback);
    callback=0;
    presented=null;
  }
  function hide(){
    pause();
    cancelFrame();
    if(visible)video.style.opacity='0';
    visible=false;
    return false;
  }
  video.addEventListener('loadeddata',()=>{ready=true;wake();});
  video.addEventListener('seeked',wake);
  video.addEventListener('error',()=>{ready=false;hide();wake();});

  function resize(w,h){
    if(!w||!h)return;
    aspect=w/h;
    mobile=w<700;
    const next=mobile&&aspect<.8;
    if(next===portrait)return;
    hide();
    portrait=next;
    ready=blocked=skip=false;
    video.src=new URL(portrait?'./assets/guil-shaft-entry-mobile-v36.mp4':'./assets/guil-shaft-entry-v36.mp4',import.meta.url).href;
  }

  // The final tilt is rendered with overscan. Crop by the actual lens
  // angle, rather than enlarging the floor indicator to fill a phone.
  function frame(u){
    const settle=phase(u,1.85,2.5);
    const endLens=ratio=>Math.atan(Math.tan(25*radians)*.72/.76*Math.max(1,1.02/ratio))/radians;
    const fov=(phone,ratio)=>(34+(phone?31:17)*phase(u,.5,1.45))*(1-settle)+endLens(ratio)*settle;
    const nativeFov=fov(portrait,portrait?390/844:16/9);
    const factor=Math.tan(nativeFov*radians)/Math.tan(fov(mobile,aspect)*radians);
    const extra=1+(portrait ? .15 : .38)*settle;
    const ratio=portrait?576/1056:16/9;
    const height=Math.max(1,aspect/ratio,factor*extra);
    video.style.height=height*100+'%';
    video.style.width=ratio*height/aspect*100+'%';
  }

  // Change the overscan crop with the decoded frame, not between two
  // video frames on a high-refresh display. Scrubbing uses the exact index.
  function watchFrames(){
    if(callback||!video.requestVideoFrameCallback)return;
    callback=video.requestVideoFrameCallback((_,metadata)=>{
      callback=0;
      presented=metadata.mediaTime;
      if(visible)frame(autoplayAtTime(START+presented));
      if(!video.paused)watchFrames();
    });
  }

  function update(u,autoSeconds,usingControls){
    if(u<=first||u>=last||usingControls){
      hide();
      if(u<=first){
        skip=false;
        if(ready&&!video.seeking&&video.currentTime>.01)video.currentTime=0;
      }
      return false;
    }
    const t=autoSeconds??timeAtScene(u);
    // Never cut to a newly loaded clip halfway through a pass.
    if(autoSeconds!=null&&!visible&&t>2.84&&!ready)skip=true;
    if(skip||!ready)return hide();
    const local=Math.min(t,STILL)-START;
    const playing=autoSeconds!=null&&!blocked&&t<STILL;
    if(!playing){pause();cancelFrame();}
    const frameNumber=Math.min(LAST_FRAME,Math.round(local*30));
    const expected=playing?local:(frameNumber+.1)/30;
    // Prefer the latest scrub target, even while the decoder is still
    // finishing a previous request. The seeked event schedules one redraw.
    const drift=Math.abs(video.currentTime-expected);
    if(!video.seeking&&drift>(playing ? .085 : .013))video.currentTime=expected;
    if(playing&&video.paused){
      video.play().catch(error=>{
        if(error.name!=='AbortError'){blocked=true;wake();}
      });
    }
    if(!visible&&(video.seeking||video.readyState<2))return false;
    if(playing)watchFrames();
    const mediaTime=playing?(presented??Math.floor(video.currentTime*30)/30):frameNumber/30;
    frame(autoplayAtTime(START+mediaTime));
    const opacity=phase(t,START,2.805)*(1-phase(t,STILL,END));
    video.style.opacity=String(opacity);
    visible=true;
    return opacity===1&&u>=1.026;
  }
  // Project the actual reveal, so its near jambs and slab always stay in
  // front while the viewer can already see the Blender shaft beyond them.
  function clip(corners){
    if(!visible)return;
    windowLayer.style.clipPath=corners?
      'polygon('+corners.map(([x,y])=>x+'% '+y+'%').join(',')+')':'none';
  }
  const useProjection=()=>!skip&&!video.error;
  return {resize,update,clip,pause,useProjection,dispose(){
    hide();video.removeAttribute('src');video.load();windowLayer.remove();
  }};
}
