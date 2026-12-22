import {autoplayAtTime} from './motion.js?v=20261210-v30a';

// Both Blender renders start at frame 102 of the same 30 fps camera path.
// Manual navigation uses the inverse of the original eased camera track.
const start=3.4, settled=7.3, end=7.54;
const first=autoplayAtTime(start), last=autoplayAtTime(end);
function timeAtScene(u){
  let lo=start,hi=end;
  for(let i=0;i<14;i++){
    const mid=(lo+hi)/2;
    if(autoplayAtTime(mid)<u)lo=mid;else hi=mid;
  }
  return (lo+hi)/2;
}
function fade(t){
  t=Math.min(1,Math.max(0,t));
  return t*t*(3-2*t);
}

export function createEntry(host,wake){
  const video=document.createElement('video');
  video.className='shaft-entry';
  video.muted=video.defaultMuted=video.playsInline=true;
  video.disablePictureInPicture=true;
  video.preload='auto';
  video.setAttribute('aria-hidden','true');
  host.appendChild(video);
  let source='',ready=false,blocked=false,visible=false;
  const pause=()=>{if(!video.paused)video.pause();};
  function hide(){
    pause();
    if(visible)video.style.opacity='0';
    visible=false;
    return false;
  }
  video.addEventListener('loadeddata',()=>{ready=true;wake();});
  video.addEventListener('seeked',wake);
  video.addEventListener('error',()=>{ready=false;hide();wake();});

  function resize(w,h){
    if(!w||!h)return;
    const next=w<700&&w/h<.8?'portrait':'landscape';
    if(next===source)return;
    hide();
    source=next;
    ready=blocked=false;
    video.src=new URL('./assets/guil-shaft-entry'+(next==='portrait'?'-mobile':'')+'-v35.mp4',import.meta.url).href;
  }

  function update(u,autoSeconds,usingControls){
    if(!ready||u<=first||u>=last||usingControls){
      hide();
      if(ready&&u<=first&&!video.seeking&&video.currentTime>.01)video.currentTime=0;
      return false;
    }
    const t=autoSeconds??timeAtScene(u);
    const local=Math.min(t,settled)-start;
    const playing=autoSeconds!=null&&!blocked&&t<settled;
    if(!playing)pause();
    // Never queue seeks behind a slow decoder. A seeked event requests the
    // newest position even if the user has stopped midway through a drag.
    const expected=playing?local:(Math.round(local*30)+.1)/30;
    const drift=Math.abs(video.currentTime-expected);
    if(!video.seeking&&drift>(playing ? .09 : .013))video.currentTime=expected;
    if(playing&&video.paused){
      video.play().catch(error=>{
        if(error.name!=='AbortError'){blocked=true;wake();}
      });
    }
    if(!visible&&(video.seeking||video.readyState<2))return false;
    if(drift>.3)return hide();
    // Follow the downward tilt into the shaft, then reveal the interactive
    // interior from the top once stationary. Keep a single set of digits.
    const edge=118*(1-fade(local/.18)+fade((t-settled)/(end-settled)));
    video.style.maskImage=edge>0?
      `linear-gradient(transparent ${edge-18}%,black ${edge}%)`:'none';
    video.style.opacity='1';
    visible=true;
    return edge===0;
  }
  return {resize,update,pause,dispose(){
    hide();video.removeAttribute('src');video.load();video.remove();
  }};
}
