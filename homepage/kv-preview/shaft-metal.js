import * as T from './vendor/three.module.min.js';

// A shaft-only reflection environment. The cabin and roof retain their approved
// lighting. Broad neutral bounce keeps both guide rails silver at grazing angles.
export function createShaftMetalFinish(renderer, colorMap, roughnessMap, zincMap) {
 const room=new T.Scene();room.background=new T.Color(.43,.44,.44);
 const shell=new T.Mesh(new T.BoxGeometry(12,40,12),new T.MeshBasicMaterial({color:new T.Color(.14,.15,.15),side:T.BackSide}));room.add(shell);
 const c=document.createElement('canvas');c.width=128;c.height=32;
 const ctx=c.getContext('2d'),pixels=ctx.createImageData(128,32);
 for(let y=0;y<32;y++)for(let x=0;x<128;x++){
  const alpha=Math.pow(Math.sin(Math.PI*(x+.5)/128),1.5)*Math.pow(Math.sin(Math.PI*(y+.5)/32),.45);
  pixels.data.set([255,255,255,Math.round(255*alpha)],(y*128+x)*4);
 }
 ctx.putImageData(pixels,0,0);const softbox=new T.CanvasTexture(c);softbox.colorSpace=T.SRGBColorSpace;
 for(const [x,z,rotation,width,power] of [[-5.8,0,Math.PI/2,1.8,2.8],[5.8,0,-Math.PI/2,2.4,2.3],[0,-5.8,0,1.8,1.8],[0,5.8,Math.PI,2.4,.8]]){
  const light=new T.Mesh(new T.PlaneGeometry(width,32),new T.MeshBasicMaterial({map:softbox,color:new T.Color(power,power*.99,power*.97),transparent:true,depthWrite:false,side:T.DoubleSide}));
  light.position.set(x,0,z);light.rotation.y=rotation;room.add(light);
 }
 const generator=new T.PMREMGenerator(renderer),environment=generator.fromScene(room,.025);generator.dispose();
 room.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();}});softbox.dispose();

 function finish(kind){
  const rail=kind==='rail',bolt=kind==='bolt',panel=kind==='panel';
  const mat=new T.MeshStandardMaterial({color:0xffffff,metalness:rail?.95:.88,roughness:rail?.38:bolt?.32:.49,envMap:environment.texture,envMapIntensity:rail?1.0:1.1});
  mat.onBeforeCompile=shader=>{
   shader.uniforms.uSteelColor={value:colorMap};shader.uniforms.uSteelRoughness={value:roughnessMap};shader.uniforms.uZincColor={value:zincMap};
   shader.vertexShader='varying vec3 vMetalPosition; varying vec3 vMetalNormal;\n'+shader.vertexShader;
   shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
    vMetalPosition=position;vMetalNormal=normal;
    #ifdef USE_INSTANCING
     vMetalPosition=(instanceMatrix*vec4(position,1.0)).xyz;
     vMetalNormal=normalize(mat3(instanceMatrix)*normal);
    #endif
    vMetalPosition=(modelMatrix*vec4(vMetalPosition,1.0)).xyz;
    vMetalNormal=normalize(mat3(modelMatrix)*vMetalNormal);`);
   shader.fragmentShader=`varying vec3 vMetalPosition;varying vec3 vMetalNormal;
    uniform sampler2D uSteelColor;uniform sampler2D uSteelRoughness;uniform sampler2D uZincColor;
    float steelHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float steelNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);return mix(mix(steelHash(i),steelHash(i+vec2(1,0)),f.x),mix(steelHash(i+vec2(0,1)),steelHash(i+vec2(1,1)),f.x),f.y);}
    `+shader.fragmentShader;
   shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
    vec3 metalAxes=abs(vMetalNormal);vec2 metalUv;
    if(metalAxes.x>metalAxes.y&&metalAxes.x>metalAxes.z)metalUv=vMetalPosition.zy;
    else if(metalAxes.y>metalAxes.z)metalUv=vMetalPosition.xz;
    else metalUv=vMetalPosition.xy;
    // Horizontal grain in the source follows the long, vertical guide rail.
    metalUv=${rail?'metalUv.yx*vec2(1.4,2.8)':'metalUv*2.4'};
    float grain=dot(texture2D(uSteelColor,metalUv).rgb,vec3(.3333));
    float zinc=dot(texture2D(uZincColor,metalUv*.47).rgb,vec3(.3333));
    float broad=steelNoise(metalUv*vec2(1.8,9.0));
    float hairline=steelNoise(metalUv*vec2(2.0,430.0));
    float metalTone=${rail?'.46+(grain-.24)*1.55+(broad-.5)*.12+(hairline-.5)*.07':bolt?'.57+(grain-.24)*.55':panel?'.30+(zinc-.25)*1.10+(grain-.24)*.45':'.36+(zinc-.25)*.85+(grain-.24)*.40'};
    diffuseColor.rgb=vec3(clamp(metalTone,.22,.78))*vec3(.98,.995,1.0);
    #include <color_fragment>`);
   shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
    float steelRough=texture2D(uSteelRoughness,metalUv).g;
    roughnessFactor=clamp(${rail?'.30+steelRough*.16+(broad-.5)*.07':bolt?'.28+steelRough*.09':'.41+steelRough*.18'},.27,.65);`);
   shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
    float metalHeight=(grain*.7+hairline*.3)*${rail?'.00030':'.00045'};
    vec3 dpdx=dFdx(-vViewPosition),dpdy=dFdy(-vViewPosition);
    vec3 rx=cross(dpdy,normal),ry=cross(normal,dpdx);
    float det=dot(dpdx,rx);
    vec3 grad=sign(det)*(dFdx(metalHeight)*rx+dFdy(metalHeight)*ry);
    normal=normalize(max(abs(det),1e-12)*normal-grad);`);
   shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
    // Retain restrained, camera-dependent satin highlights; prevent a whole
    // flat rail face from reading as black paint or a clipped white light strip.
    outgoingLight=diffuseColor.rgb*.08+outgoingLight/(vec3(1.0)+outgoingLight*.36)*.92;
    #include <opaque_fragment>`);
  };
  mat.customProgramCacheKey=()=>`shaft-metal-v23b-${kind}`;return mat;
 }
 return {rail:finish('rail'),zinc:finish('zinc'),bolt:finish('bolt'),panel:finish('panel'),environment};
}
