import * as T from './vendor/three.module.min.js';

// Metre-scaled cast concrete. Small cavities affect the normal as well as colour;
// derivative filtering fades sub-pixel relief instead of sparkling in motion.
export function createConcreteFinish({color,normal,roughness}){
 const mat=new T.MeshStandardMaterial({color:0xffffff,map:color,normalMap:normal,
  normalScale:new T.Vector2(.48,.48),roughnessMap:roughness,roughness:.94,
  metalness:0,envMapIntensity:.18});
 mat.userData.tileSize=1.4;mat.userData.refinedWall=true;
 mat.onBeforeCompile=s=>{
  s.vertexShader='varying vec3 vFormNormal;\n'+s.vertexShader;
  s.vertexShader=s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n vFormNormal=normal;');
  s.fragmentShader=`varying vec3 vFormNormal;
   float castHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
   float castNoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(castHash(i),castHash(i+vec2(1.,0.)),f.x),mix(castHash(i+vec2(0.,1.)),castHash(i+1.),f.x),f.y);}
   // r: depression, g: cavity occlusion. Locations vary within each cell.
   vec2 castPores(vec2 p,vec2 footprint,float density){
    vec2 grid=p*density,cell=floor(grid),local=fract(grid);
    vec2 center=.08+.84*vec2(castHash(cell+17.2),castHash(cell+83.4));
    float radius=mix(.065,.22,castHash(cell+47.8));
    float aa=max(footprint.x,footprint.y)*density;
    float dist=length((local-center)*vec2(1.,.8+.4*castHash(cell+1.8)));
    float bowl=1.-smoothstep(radius*.20-max(aa,.001),radius+aa,dist);
    float visible=exp(-aa*aa*3.)*step(.52,castHash(cell+8.9));
    return vec2(bowl*bowl,bowl)*visible;
   }
   `+s.fragmentShader;
  s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`
   vec2 castP=vMapUv*1.4,castFW=max(fwidth(castP),vec2(.00015));
   float castAA=max(castFW.x,castFW.y);
   float castVertical=1.-smoothstep(.3,.7,abs(vFormNormal.y));
   vec2 castPitch=vec2(1.22,2.44),castCell=floor(castP/castPitch);
   // Thin, slightly worn formwork impressions rather than deep panel gaps.
   vec2 seamP=castP+vec2(castNoise(vec2(4.,castP.y*5.)),castNoise(vec2(castP.x*5.,7.)))*.0015;
   vec2 seamLocal=mod(seamP,castPitch),seamEdge=min(seamLocal,castPitch-seamLocal);
   vec2 seam=1.-smoothstep(vec2(.0008)-castFW,vec2(.0040)+castFW,seamEdge);
   float seamMark=max(seam.x,seam.y)*castVertical*(.55+.45*castNoise(castP*8.));
   vec2 tiePitch=vec2(.61,1.22),tieCell=floor(castP/tiePitch);
   vec2 tieOffset=(vec2(castHash(tieCell+1.3),castHash(tieCell+39.7))-.5)*.045;
   vec2 tie=mod(castP,tiePitch)-tiePitch*.5-tieOffset;
   float tieRadius=.024+.006*castHash(tieCell+12.);
   float tieDist=length(tie),tieVisible=castVertical*step(.24,castHash(tieCell+7.1))*exp(-pow(castAA/tieRadius,2.));
   float tieBowl=(1.-smoothstep(tieRadius*.35-castAA,tieRadius+castAA,tieDist))*tieVisible;
   float tieLip=(1.-smoothstep(tieRadius+castAA,tieRadius*1.22+castAA,tieDist))*tieVisible-tieBowl;
   vec2 pores=castPores(castP,castFW,42.),finePores=castPores(castP+3.17,castFW,173.);
   float formTint=(castHash(castCell)-.5)*.028;
   float castCloud=(castNoise(castP*.75)-.5)*.014+(castNoise(castP*4.7)-.5)*.024+(castNoise(castP*27.)-.5)*.040;
   vec3 rawGrain=texture2D(map,vMapUv).rgb,softGrain=texture2D(map,vMapUv,3.5).rgb;
   diffuseColor.rgb=vec3(.455,.448,.435)+(rawGrain-softGrain)*1.10+(softGrain-vec3(.25))*.26;
   diffuseColor.rgb*=1.+formTint+castCloud-seamMark*.23-tieBowl*.48-tieLip*.045-pores.y*.40-finePores.y*.19;
   float castHeight=-tieBowl*.008-seamMark*.0008-pores.x*.0013-finePores.x*.00028;
   #include <color_fragment>`);
  s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
   vec3 castDx=dFdx(-vViewPosition),castDy=dFdy(-vViewPosition);
   vec3 castRx=cross(castDy,normal),castRy=cross(normal,castDx);
   float castDet=dot(castDx,castRx);
   normal=normalize(max(abs(castDet),1e-12)*normal-sign(castDet)*(dFdx(castHeight)*castRx+dFdy(castHeight)*castRy));`);
  s.fragmentShader=s.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
   roughnessFactor=clamp(.87+texture2D(roughnessMap,vMapUv).g*.09+pores.y*.04,.86,.99);`);
 };
 mat.customProgramCacheKey=()=> 'cast-concrete-v28d';
 return mat;
}
