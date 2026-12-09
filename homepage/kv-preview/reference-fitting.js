import * as T from './vendor/three.module.min.js';

// Visual dimensions from the approved unit, not manufacturing drawings.
export const FITTING_SAMPLE={side:1,index:10,y:27.65,z:3.75,railLow:26.55,railHigh:28.20,railInset:.26};
 function roundedShape(w,h,r=.014){const s=new T.Shape(),x=-w/2,q=-h/2;s.moveTo(x+r,q);s.lineTo(x+w-r,q);s.quadraticCurveTo(x+w,q,x+w,q+r);s.lineTo(x+w,q+h-r);s.quadraticCurveTo(x+w,q+h,x+w-r,q+h);s.lineTo(x+r,q+h);s.quadraticCurveTo(x,q+h,x,q+h-r);s.lineTo(x,q+r);s.quadraticCurveTo(x,q,x+r,q);return s;}
 function plate(w,h,t,holes=[],bevel=.002){const s=roundedShape(w,h);for(const [x,y,r]of holes){const hole=new T.Path();hole.absellipse(x,y,r,r,0,Math.PI*2,true);s.holes.push(hole);}const g=new T.ExtrudeGeometry(s,{depth:t-2*bevel,steps:1,bevelEnabled:true,bevelSize:bevel,bevelThickness:bevel,bevelSegments:3,curveSegments:8});g.translate(0,0,-t/2+bevel);return g;}

// Pure geometry factory used by both the isolated study and the repeated shaft.
export function createFittingUnit({zinc,boltMetal,recess},sample=FITTING_SAMPLE){
 const {y,z,railInset=0}=sample,root=new T.Group();root.name='reference-fitting-unit';
 function mesh(g,m,p=[0,0,0],r=[0,0,0]){const o=new T.Mesh(g,m);o.position.set(...p);o.rotation.set(...r);o.castShadow=o.receiveShadow=true;o.layers.set(1);root.add(o);return o;}
 function block(w,h,t,m,p,r=[0,0,0]){return mesh(plate(w,h,t,[],Math.min(.003,t*.2)),m,p,r);}
 function washer(radius,thickness,m,p,normal){const points=[[radius*.43,-thickness/2],[radius*.92,-thickness/2],[radius,-thickness*.24],[radius,thickness*.24],[radius*.92,thickness/2],[radius*.43,thickness/2],[radius*.43,-thickness/2]].map(a=>new T.Vector2(...a));const o=mesh(new T.LatheGeometry(points,48),m,p);o.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),new T.Vector3(...normal));return o;}
 function bolt(p,n,r=.034){
  const normal=new T.Vector3(...n),v=new T.Vector3(...p),offset=d=>v.clone().addScaledVector(normal,d).toArray();
  // Dark seating annulus remains barely visible below the machined washer.
  washer(r*1.55,.0025,recess,offset(.0015),n);washer(r*1.50,.008,zinc,offset(.006),n);
  const shape=new T.Shape();for(let i=0;i<6;i++){const a=i*Math.PI/3+.18;i?shape.lineTo(Math.cos(a)*r,Math.sin(a)*r):shape.moveTo(Math.cos(a)*r,Math.sin(a)*r);}shape.closePath();
  const g=new T.ExtrudeGeometry(shape,{depth:.027,bevelEnabled:true,bevelSize:.0035,bevelThickness:.003,bevelSegments:3,steps:1});g.translate(0,0,-.0135);g.rotateX(-Math.PI/2);
  const head=mesh(g,boltMetal,offset(.025));head.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),normal);
  const tip=mesh(new T.CylinderGeometry(r*.48,r*.48,.010,32),boltMetal,offset(.044));tip.quaternion.copy(head.quaternion);
  // A shallow thread crest avoids a featureless cylindrical pin in close view.
  for(const d of [.042,.046]){const ring=mesh(new T.TorusGeometry(r*.485,.0008,5,24),zinc,offset(d));ring.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),normal);}
 }
 // Two-anchor wall plate and a folded channel projecting towards the guide rail.
 mesh(plate(.94,.255,.020,[[-.34,0,.025],[.34,0,.025]]),zinc,[3.044,y,z],[0,Math.PI/2,0]);
 for(const dz of [-.34,.34])bolt([3.032,y,z+dz],[-1,0,0],.0355);
 // Shorten the clear stand-off, not the whole model. Thickness, anchors and bolt
 // diameters stay unchanged, and the rear edge stays against the wall plate.
 const armLength=.61-railInset,armCenter=2.735+railInset/2;
 const shelfShape=roundedShape(armLength,.61,.014),opening=roundedShape(.40-railInset,.37,.022);shelfShape.holes.push(new T.Path(opening.getPoints(12).reverse()));
 const shelf=new T.ExtrudeGeometry(shelfShape,{depth:.016,bevelEnabled:true,bevelSize:.003,bevelThickness:.003,bevelSegments:3});shelf.translate(0,0,-.008);mesh(shelf,zinc,[armCenter,y-.065,z],[-Math.PI/2,0,0]);
 for(const dz of [-.294,.294])block(armLength,.115,.018,zinc,[armCenter,y-.112,z+dz]);
 for(const dz of [-.255,.255]){
  const s=new T.Shape();s.moveTo(0,0);s.lineTo(-(.51-railInset),0);s.lineTo(0,-.15);s.closePath();const g=new T.ExtrudeGeometry(s,{depth:.012,bevelEnabled:true,bevelSize:.002,bevelThickness:.002,bevelSegments:2});mesh(g,zinc,[3.025,y-.079,z+dz]);
 }
 // Broad saddle with two bent toes. Its hollow centre stays visible under the rail.
 block(.105,.65,.027,zinc,[2.40+railInset,y-.032,z],[-Math.PI/2,0,0]);
 for(const dz of [-.23,.23]){
  block(.18,.145,.025,boltMetal,[2.43+railInset,y-.004,z+dz],[-Math.PI/2,0,0]);
  block(.043,.045,.145,zinc,[2.355+railInset,y-.015,z+dz]);
  bolt([2.45+railInset,y+.011,z+dz],[0,1,0],.034);
 }
 return root;
}

// Bake the approved unit once per material. Positive-determinant rotations place
// it on the opposite wall; negative-scale instances would invert culling/normals.
export function repeatFittingUnit(unit,levels,sample=FITTING_SAMPLE){
 const root=new T.Group(),byMaterial=new Map();root.name='unified-shaft-fittings';
 unit.updateMatrixWorld(true);
 unit.traverse(o=>{if(!o.isMesh)return;
  const copy=o.geometry.clone().applyMatrix4(o.matrixWorld),g=copy.index?copy.toNonIndexed():copy;
  if(g!==copy)copy.dispose();
  if(!byMaterial.has(o.material))byMaterial.set(o.material,[]);byMaterial.get(o.material).push(g);
 });
 const heights=levels.slice(0,-1).map((v,i)=>i===sample.index?sample.y:v+.35);
 for(const [mat,parts]of byMaterial){
  const g=new T.BufferGeometry();
  for(const name of ['position','normal','uv']){
   const size=parts[0].getAttribute(name).itemSize,arrays=parts.map(p=>p.getAttribute(name).array),data=new Float32Array(arrays.reduce((n,a)=>n+a.length,0));
   let offset=0;for(const a of arrays){data.set(a,offset);offset+=a.length;}g.setAttribute(name,new T.BufferAttribute(data,size));
  }
  parts.forEach(p=>p.dispose());g.computeBoundingBox();g.computeBoundingSphere();
  for(const side of [-1,1]){
   const instances=new T.InstancedMesh(g,mat,heights.length);instances.name=`rail-fittings-${side<0?'left':'right'}`;instances.layers.set(side<0?2:1);
   heights.forEach((height,i)=>{
    const rotation=new T.Matrix4().makeRotationY(side<0?Math.PI:0);
    rotation.setPosition(0,height-sample.y,side<0?2*sample.z:0);instances.setMatrixAt(i,rotation);
   });
   instances.castShadow=false;instances.receiveShadow=true;instances.computeBoundingSphere();root.add(instances);
  }
 }
 unit.traverse(o=>{if(o.isMesh)o.geometry.dispose();});
 root.userData.fittingCount=heights.length*2;return root;
}

// Bake the real approved geometry onto a transparent wall catcher once. The
// same soft cast/contact shadow is used at every wall anchor. Repeating lights
// in the main scene would cast overlapping shadows across the opposite wall.
function bakeFittingShadow(renderer,unit,sample){
 const scene=new T.Scene(),casters=unit.clone(true),depthOnly=new T.MeshBasicMaterial({colorWrite:false,depthWrite:false});
 casters.position.set(0,-sample.y,-sample.z);casters.traverse(o=>{if(o.isMesh){o.material=depthOnly;o.layers.set(0);o.castShadow=true;o.receiveShadow=false;}});scene.add(casters);
 const catcherMaterial=new T.ShadowMaterial({opacity:1,toneMapped:false}),catcher=new T.Mesh(new T.PlaneGeometry(1.6,1.3),catcherMaterial);
 catcher.rotation.y=-Math.PI/2;catcher.position.x=3.06;catcher.receiveShadow=true;scene.add(catcher);
 const light=new T.DirectionalLight(0xffffff,1);light.position.set(-2,.75,-.3);light.target.position.set(3.06,-.05,0);light.castShadow=true;
 light.shadow.mapSize.set(1024,1024);Object.assign(light.shadow.camera,{left:-1.1,right:1.1,top:1.1,bottom:-1.1,near:.1,far:12});light.shadow.bias=-.00002;light.shadow.normalBias=.001;scene.add(light,light.target);
 const camera=new T.OrthographicCamera(-.8,.8,.65,-.65,.1,12);camera.position.set(-3,0,0);camera.lookAt(3.06,0,0);
 const target=new T.WebGLRenderTarget(512,512),previous=renderer.getRenderTarget(),clear=renderer.getClearColor(new T.Color()),alpha=renderer.getClearAlpha();
 renderer.setRenderTarget(target);renderer.setClearColor(0x000000,0);renderer.clear();renderer.render(scene,camera);renderer.setRenderTarget(previous);renderer.setClearColor(clear,alpha);
 light.shadow.map?.dispose();catcher.geometry.dispose();catcherMaterial.dispose();depthOnly.dispose();
 return target;
}

export function createReferenceFitting(renderer,shaft,{steelColor,steelRough,zincColor},sample=FITTING_SAMPLE,levels=[]){
 const {y,z,railInset=0}=sample,root=new T.Group();root.name=sample.unified?'reference-fittings-all':'reference-fitting-single-set';shaft.add(root);
 const resources=[];
 const room=new T.Scene();room.background=new T.Color(.11,.115,.12);
 const shell=new T.Mesh(new T.BoxGeometry(14,14,14),new T.MeshBasicMaterial({color:new T.Color(.12,.125,.13),side:T.BackSide}));room.add(shell);
 const pixels=new Uint8Array(64*64*4);for(let yy=0;yy<64;yy++)for(let xx=0;xx<64;xx++){const a=Math.pow(Math.sin(Math.PI*(xx+.5)/64)*Math.sin(Math.PI*(yy+.5)/64),.35);pixels.set([255,255,255,Math.round(255*a)],(yy*64+xx)*4);}const soft=new T.DataTexture(pixels,64,64);soft.needsUpdate=true;
 const lightPatch=(w,h,p,r,power)=>{const m=new T.Mesh(new T.PlaneGeometry(w,h),new T.MeshBasicMaterial({map:soft,color:new T.Color(power,power*.99,power*.975),side:T.DoubleSide,transparent:true,depthWrite:false}));m.position.set(...p);m.rotation.set(...r);room.add(m);};
 lightPatch(5,5,[-5.8,2,0],[0,Math.PI/2,0],1.5);
 if(sample.unified)lightPatch(5,5,[5.8,2,0],[0,-Math.PI/2,0],1.5);
 lightPatch(2.8,6,[0,5.9,-1],[-Math.PI/2,0,0],1.8);
 lightPatch(.65,6,[1.6,0,-5.9],[0,0,0],1.5);
 if(sample.unified){
  lightPatch(.65,6,[-1.6,0,-5.9],[0,0,0],1.5);
  lightPatch(4,8,[0,0,5.9],[0,Math.PI,0],1.2);
 }
 lightPatch(5,3,[0,-5.9,0],[Math.PI/2,0,0],.28);
 room.rotation.y=-31*Math.PI/180;
 const pmrem=new T.PMREMGenerator(renderer),environment=pmrem.fromScene(room,.025);pmrem.dispose();
 room.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.dispose();}});soft.dispose();
 function metal(kind){
  const rail=kind==='rail',bolt=kind==='bolt';
  const mat=new T.MeshPhysicalMaterial({color:0xffffff,anisotropy:rail?.55:.15,anisotropyRotation:Math.PI/2,metalness:.98,roughness:rail?.29:bolt?.25:.37,envMap:environment.texture,envMapIntensity:.42});
  mat.onBeforeCompile=s=>{
   s.uniforms.uSpecimenSteel={value:steelColor};s.uniforms.uSpecimenRough={value:steelRough};s.uniforms.uSpecimenZinc={value:zincColor};
   s.vertexShader='varying vec3 vSpecimenP;varying vec3 vSpecimenN;\n'+s.vertexShader;
   s.vertexShader=s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
    vSpecimenP=position;vSpecimenN=normal;
    #ifdef USE_INSTANCING
     vSpecimenP=(instanceMatrix*vec4(vSpecimenP,1.)).xyz;
     vSpecimenN=normalize(mat3(instanceMatrix)*vSpecimenN);
    #endif
    vSpecimenP=(modelMatrix*vec4(vSpecimenP,1.)).xyz;vSpecimenN=normalize(mat3(modelMatrix)*vSpecimenN);`);
   s.fragmentShader='varying vec3 vSpecimenP;varying vec3 vSpecimenN;uniform sampler2D uSpecimenSteel;uniform sampler2D uSpecimenRough;uniform sampler2D uSpecimenZinc;\n'+s.fragmentShader;
   s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
    vec3 a=abs(vSpecimenN);vec2 uv=a.x>a.y&&a.x>a.z?vSpecimenP.zy:a.y>a.z?vSpecimenP.xz:vSpecimenP.xy;
    uv=${rail?'uv.yx*vec2(1.1,4.5)':'uv*2.0'};
    float grain=texture2D(uSpecimenSteel,uv).r;
    float zinc=texture2D(uSpecimenZinc,uv*.5).r;
    float tone=${rail?'.32+(grain-.24)*1.55':bolt?'.48+(grain-.24)*.35':'.35+(zinc-.25)*.50'};
    diffuseColor.rgb=vec3(clamp(tone,.18,.62))*vec3(.985,.995,1.0);`);
   s.fragmentShader=s.fragmentShader.replace('#include <opaque_fragment>',`outgoingLight*=clamp(.88+(grain-.24)*1.25,.65,1.08);
#include <opaque_fragment>`);
   s.fragmentShader=s.fragmentShader.replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
    float height=(grain-.24)*${rail?'.0011':'.00020'};vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);vec3 rx=cross(dy,normal),ry=cross(normal,dx);float det=dot(dx,rx);normal=normalize(max(abs(det),1e-12)*normal-sign(det)*(dFdx(height)*rx+dFdy(height)*ry));`);
   s.fragmentShader=s.fragmentShader.replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
    roughnessFactor=clamp(${rail?'.31':bolt?'.22':'.32'}+texture2D(uSpecimenRough,uv).g*${rail?'.14':'.10'},.20,.48);`);
  };
  mat.customProgramCacheKey=()=>`reference-fitting-v27-${kind}`;resources.push(mat);return mat;
 }
 const zinc=metal('zinc'),machined=metal('rail'),boltMetal=metal('bolt');
 const recess=new T.MeshStandardMaterial({color:0x36424a,roughness:.62,metalness:.85,envMap:environment.texture,envMapIntensity:.3});resources.push(recess);

 const unit=createFittingUnit({zinc,boltMetal,recess},sample);
 const bakedShadow=sample.unified?bakeFittingShadow(renderer,unit,sample):null;
 root.add(sample.unified?repeatFittingUnit(unit,levels,sample):unit);
 // Continuous rails eliminate the old material boundary around the sample.
 function rail(w,d,x,m,low,high,side){
  const g=new T.ExtrudeGeometry(roundedShape(w,d,.005),{depth:high-low,bevelEnabled:false,curveSegments:6,steps:1});g.rotateX(Math.PI/2);
  const o=new T.Mesh(g,m);o.position.set(side*x,high,3.7);o.castShadow=!sample.unified;o.receiveShadow=true;o.layers.set(side<0?2:1);root.add(o);
 }
 for(const side of(sample.unified?[-1,1]:[1])){
  const low=sample.unified?0:sample.railLow,high=sample.unified?37:sample.railHigh;
  rail(.065,.30,2.43+railInset,zinc,low,high,side);rail(.24,.10,2.30+railInset,machined,low,high,side);
 }
 const lamps=[];
 if(sample.unified){
  // Shared fill only; each bracket's soft geometry shadow is already baked.
  for(const side of [-1,1]){
   const lamp=new T.DirectionalLight(0xfffcf5,.62);lamp.position.set(-side*25,22.5,-.3);lamp.target.position.set(side*3.05,18.5,3.75);
   shaft.add(lamp,lamp.target);lamps.push(lamp);
  }
 }else{
 for(const [dy,dz]of [[-.14,-.14],[.14,-.06],[0,.16]]){
  const lamp=new T.SpotLight(0xfffcf5,1.8,4.5,.38,.8,2);lamp.position.set(.5,y+.9+dy,z-.30+dz);lamp.target.position.set(3.05,y-.04,z);
  lamp.castShadow=true;lamp.shadow.mapSize.set(512,512);lamp.shadow.camera.near=.3;lamp.shadow.camera.far=4.5;lamp.shadow.camera.layers.set(1);lamp.shadow.bias=-.00003;lamp.shadow.normalBias=.0015;
  lamp.shadow.autoUpdate=false;lamp.shadow.needsUpdate=true;shaft.add(lamp,lamp.target);lamps.push(lamp);
 }
 }
 return {root,environment,shadowTexture:bakedShadow?.texture,materials:{zinc,machined,bolt:boltMetal},dispose(){environment.dispose();bakedShadow?.dispose();lamps.forEach(l=>l.shadow.map?.dispose());resources.forEach(m=>m.dispose());}};
}
