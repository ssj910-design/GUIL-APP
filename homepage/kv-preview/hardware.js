import * as T from './vendor/three.module.min.js';

// Reprojected from both endpoints in the selected 1672×941 still at u=1.34.
// The old first fixture shared the same centre but extended beyond the frame;
// a visible intermediate fixture was also missing. Positions remain in 3D.
const previousShaftLights=[{y:24.82,z:.52},{y:20.33,z:.65},{y:12.70,z:.95},{y:5.10,z:.95}];
const shaftLightLayout=[
 {y:24.79,z:.506,length:.642,radius:.064},
 {y:20.29,z:.643,length:1.026,radius:.050},
 {y:15.86,z:.947,length:1.036,radius:.048},
 {y:12.70,z:.95,length:1.04,radius:.048},
 {y:5.10,z:.95,length:1.04,radius:.048}
];

// A separate service lane beside the luminaires. Keep pipes, saddles, mounting
// plates and their wall contact shading together instead of moving wires alone.
const serviceRiserLayout={centerZ:1.26,runsZ:[1.14,1.26,1.38],plateWidth:.44,anchorOffset:.18};
const previousServiceRiserLayout={centerZ:.28,runsZ:[.16,.28,.40],plateWidth:.62,anchorOffset:.25};

function serviceMountHeight(y,separate){
 if(!separate)return y;
 const lamp=shaftLightLayout.find(l=>Math.abs(y-l.y)<l.length/2+.18);
 return lamp?lamp.y+lamp.length/2+.28:y;
}

// Small, repeated fittings share geometry and draw calls. Dimensions are visual
// references for this KV, not a manufacturer-specific installation drawing.
function hardwareBatch(parent, precisionMetal=false) {
 const geometries=new Map(),batches=new Map(),pose=new T.Object3D();
 function geometry(key,make){if(!geometries.has(key))geometries.set(key,make());return geometries.get(key);}
 function put(g,mat,position,rotation=[0,0,0],scale=[1,1,1]){
  const key=`${g.uuid}:${mat.uuid}`;
  if(!batches.has(key))batches.set(key,{g,mat,matrices:[]});
  pose.position.set(...position);pose.rotation.set(...rotation);pose.scale.set(...scale);pose.updateMatrix();
  batches.get(key).matrices.push(pose.matrix.clone());
 }
 function plate(w,h,d,holes=[]){
  return geometry(`plate:${w}:${h}:${d}:${JSON.stringify(holes)}`,()=>{
   const s=new T.Shape(),x=-w/2,y=-h/2,r=Math.min(.012,w*.08,h*.08);
   s.moveTo(x+r,y);s.lineTo(x+w-r,y);s.quadraticCurveTo(x+w,y,x+w,y+r);
   s.lineTo(x+w,y+h-r);s.quadraticCurveTo(x+w,y+h,x+w-r,y+h);
   s.lineTo(x+r,y+h);s.quadraticCurveTo(x,y+h,x,y+h-r);
   s.lineTo(x,y+r);s.quadraticCurveTo(x,y,x+r,y);
   for(const [hx,hy,hr] of holes){const hole=new T.Path();hole.absellipse(hx,hy,hr,hr,0,Math.PI*2,true);s.holes.push(hole);}
   const bevel=Math.min(precisionMetal?.0035:.0015,d*(precisionMetal?.18:.14)),g=new T.ExtrudeGeometry(s,{depth:d-2*bevel,steps:1,curveSegments:4,bevelEnabled:true,bevelThickness:bevel,bevelSize:bevel,bevelSegments:precisionMetal?3:1});
   g.translate(0,0,-(d-2*bevel)/2);return g;
  });
 }
 function channel(length,width,height,thickness){
  return geometry(`channel:${length}:${width}:${height}:${thickness}`,()=>{
   const a=width/2,b=height/2,t=thickness,s=new T.Shape();
   [[-a,-b],[a,-b],[a,b],[a-t,b],[a-t,-b+t],[-a+t,-b+t],[-a+t,b],[-a,b]].forEach(([x,y],i)=>i?s.lineTo(x,y):s.moveTo(x,y));s.closePath();
   const g=new T.ExtrudeGeometry(s,{depth:length,steps:1,bevelEnabled:true,bevelSize:precisionMetal?.003:.0015,bevelThickness:precisionMetal?.003:.0015,bevelSegments:precisionMetal?3:1});g.translate(0,0,-length/2);return g;
  });
 }
 function box(size,mat,position,rotation=[0,0,0]){
  put(geometry('box',()=>new T.BoxGeometry(1,1,1)),mat,position,rotation,size);
 }
 function cylinder(radius,height,mat,position,rotation=[0,0,0],segments=12){
  put(geometry(`cylinder:${segments}`,()=>precisionMetal?new T.LatheGeometry([[0,-.5],[.86,-.5],[1,-.37],[1,.37],[.86,.5],[0,.5]].map(p=>new T.Vector2(...p)),Math.max(segments,12)):new T.CylinderGeometry(1,1,1,segments)),mat,position,rotation,[radius,height,radius]);
 }
 function bar(a,b,radius,mat){
  const start=new T.Vector3(...a),end=new T.Vector3(...b),direction=end.clone().sub(start);
  const euler=new T.Euler().setFromQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),direction.clone().normalize()));
  cylinder(radius,direction.length(),mat,start.add(end).multiplyScalar(.5).toArray(),[euler.x,euler.y,euler.z]);
 }
 function bolt(position,normal,mat,washerMat,radius=.025){
  const n=new T.Vector3(...normal).normalize(),base=new T.Vector3(...position);
  const e=new T.Euler().setFromQuaternion(new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),n)),rotation=[e.x,e.y,e.z];
  if(precisionMetal){
   // A closed, bevelled hex nut on a full circular washer. The former generic
   // rounded cylinders lost the head profile and looked like crescent cut-outs.
   const washer=geometry('reference-washer',()=>new T.LatheGeometry([[.50,-.5],[1.40,-.5],[1.50,-.27],[1.50,.27],[1.40,.5],[.50,.5],[.50,-.5]].map(p=>new T.Vector2(...p)),32));
   const head=geometry('reference-hex-head',()=>{
    const shape=new T.Shape();
    for(let i=0;i<6;i++){const a=i*Math.PI/3,xy=[Math.cos(a)*.90,Math.sin(a)*.90];i?shape.lineTo(...xy):shape.moveTo(...xy);}shape.closePath();
    const g=new T.ExtrudeGeometry(shape,{depth:.8,bevelEnabled:true,bevelSize:.085,bevelThickness:.1,bevelSegments:2,steps:1});
    g.translate(0,0,-.4);g.rotateX(-Math.PI/2);return g;
   });
   put(washer,washerMat,base.clone().addScaledVector(n,.004).toArray(),rotation,[radius,.008,radius]);
   put(head,mat,base.clone().addScaledVector(n,.023).toArray(),rotation,[radius,.028,radius]);
   cylinder(radius*.43,.010,mat,base.clone().addScaledVector(n,.040).toArray(),rotation,20);
   return;
  }
  cylinder(radius*1.5,.006,washerMat,base.clone().addScaledVector(n,.003).toArray(),rotation);
  cylinder(radius,.018,mat,base.clone().addScaledVector(n,.014).toArray(),rotation,6);
  cylinder(radius*.53,.008,mat,base.clone().addScaledVector(n,.026).toArray(),rotation,8);
 }
 function cable(points,radius,mat){
  const g=new T.TubeGeometry(new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)),false,'centripetal'),Math.max(16,points.length*5),radius,6,false);
  put(g,mat,[0,0,0]);
 }
 function flush(){
  for(const {g,mat,matrices} of batches.values()){
   const mesh=new T.InstancedMesh(g,mat,matrices.length);matrices.forEach((m,i)=>mesh.setMatrixAt(i,m));
   mesh.castShadow=mesh.receiveShadow=true;mesh.computeBoundingSphere();parent.add(mesh);
  }
 }
 return {put,plate,channel,box,cylinder,bar,bolt,cable,flush};
}

// Fixed contact occlusion supplements the broad shaft shadow map without new
// lights, shadow passes or translucent decals. Use the same floor heights as
// the fittings, so the soft shadows remain attached during camera movement.
export function createShaftWallMaterial(concrete,side,levels,sample=null,shadowTexture=null,refinedLighting=true,separateServices=true){
 const mat=concrete.clone(),finish=concrete.onBeforeCompile,refined=!!concrete.userData.refinedWall;
 const lighting=refined&&refinedLighting;
 const lamps=lighting?shaftLightLayout:previousShaftLights;
 const service=separateServices?serviceRiserLayout:previousServiceRiserLayout;
 const matchingSide=sample&&(sample.unified||side===sample.side);
 const armRatio=1-(matchingSide?sample.railInset||0:0)/.65;
 const anchors=levels.slice(0,-1).map((y,i)=>matchingSide&&i===sample.index?sample.y:y+.35);
 const serviceAnchors=levels.slice(0,-1).map(y=>serviceMountHeight(y+.35,separateServices));
 mat.onBeforeCompile=shader=>{
  finish(shader);
  shader.uniforms.uAnchorHeights={value:anchors};
  shader.uniforms.uServiceHeights={value:serviceAnchors};
  if(shadowTexture)shader.uniforms.uFittingShadow={value:shadowTexture};
  shader.fragmentShader=`${shadowTexture?'uniform sampler2D uFittingShadow;':''}
   uniform float uAnchorHeights[${anchors.length}];
   uniform float uServiceHeights[${serviceAnchors.length}];
   float fittingDistance(vec2 p,vec2 halfSize){vec2 q=abs(p)-halfSize;return length(max(q,0.0))+min(max(q.x,q.y),0.0);}
   float fittingFalloff(float distance,float spread,float aa){return 1.0-smoothstep(-aa,spread+aa,distance);}
   `+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <aomap_fragment>',`
   #include <aomap_fragment>
   // metre-scaled UVs on the two inner wall faces: horizontal = z, vertical = y.
   vec2 contactWall=vMapUv*1.4;
   float anchorDy=100.0;
   for(int i=0;i<${anchors.length};i++){
    float dy=contactWall.y-uAnchorHeights[i];
    if(abs(dy)<abs(anchorDy))anchorDy=dy;
   }
   float contactAA=max(max(fwidth(contactWall.x),fwidth(contactWall.y))*.65,.001);
   float referenceZone=${sample?.unified?'1.0':matchingSide?`1.0-step(.65,abs(contactWall.y-${sample.y.toFixed(5)}))`:'0.0'};
   float plateDistance=fittingDistance(vec2(contactWall.x-mix(3.7,3.75,referenceZone),anchorDy),vec2(mix(.43,.47,referenceZone),.13));
   float plateContact=.34*fittingFalloff(plateDistance,.022,contactAA)+.18*fittingFalloff(plateDistance,.095,contactAA);
   // The open arm sits off the wall: a softer, slightly lower shadow, not a black outline.
   float armDistance=fittingDistance(vec2(contactWall.x-3.74,anchorDy+${(.13*armRatio).toFixed(5)}),vec2(.18,.075));
   float armShade=.24*fittingFalloff(armDistance,${(.25*armRatio).toFixed(5)},contactAA);
   ${shadowTexture?`vec2 shadowUv=vec2((contactWall.x-3.75)*${side<0?'-1.0':'1.0'},anchorDy)/vec2(1.6,1.3)+.5;
    float shadowBounds=step(0.,shadowUv.x)*step(shadowUv.x,1.)*step(0.,shadowUv.y)*step(shadowUv.y,1.);
    float geometryShade=(texture2D(uFittingShadow,shadowUv+vec2(-.006,-.006)).a+texture2D(uFittingShadow,shadowUv+vec2(.006,-.006)).a+texture2D(uFittingShadow,shadowUv+vec2(-.006,.006)).a+texture2D(uFittingShadow,shadowUv+vec2(.006,.006)).a)*.25;
    armShade=geometryShade*${lighting?'.39':'.30'}*shadowBounds;`:''}
   float railShade=${lighting?'.44*exp(-pow((contactWall.x-4.48)/.46,2.0))+.17*exp(-pow((contactWall.x-3.98)/.28,2.0))+.06*exp(-pow((contactWall.x-3.74)/.12,2.0))':refined?'.30*exp(-pow((contactWall.x-4.03)/.31,2.0))+.05*exp(-pow((contactWall.x-3.74)/.12,2.0))':`.055*exp(-pow((contactWall.x-3.74)/${(.29*armRatio).toFixed(5)},2.0))`};
   float cornerShade=${lighting?'.19*(exp(-max(contactWall.x+.40,0.)/.44)+exp(-max(7.88-contactWall.x,0.)/.44))':refined?'.15*(exp(-max(contactWall.x+.40,0.)/.38)+exp(-max(7.88-contactWall.x,0.)/.38))':'0.0'};
   float serviceDy=anchorDy;
   ${side<0&&separateServices?`serviceDy=100.;
    for(int i=0;i<${serviceAnchors.length};i++){
     float dy=contactWall.y-uServiceHeights[i];
     if(abs(dy)<abs(serviceDy))serviceDy=dy;
    }`:''}
   float serviceCenter=${side<0?service.centerZ.toFixed(3):'1.0'};
   float serviceDistance=fittingDistance(vec2(contactWall.x-serviceCenter,serviceDy),vec2(${side<0?`${(service.plateWidth/2).toFixed(3)},.05`:'.24,.06'}));
   float serviceShade=.25*fittingFalloff(serviceDistance,.055,contactAA);
   float inward=step(.5,vFormNormal.x*${(-side).toFixed(1)});
   float wallOcclusion=clamp(max(plateContact,serviceShade)+armShade+railShade+cornerShade,0.0,.72)*inward;
   reflectedLight.indirectDiffuse*=1.0-wallOcclusion;
   reflectedLight.indirectSpecular*=1.0-wallOcclusion*.65;
   reflectedLight.directDiffuse*=1.0-wallOcclusion*${lighting?'.90':refined?'.75':'.30'};
   ${refined?`// Soft wall bounce follows the existing tube fixtures, without changing metal lighting.
    float wallPool=0.;
    ${lamps.map(({y,z})=>`wallPool=max(wallPool,exp(-dot((contactWall-vec2(${z.toFixed(3)},${y.toFixed(3)}))/vec2(1.3,2.2),(contactWall-vec2(${z.toFixed(3)},${y.toFixed(3)}))/vec2(1.3,2.2))));`).join('\n')}
    wallPool*=${side<0?'1.0':'.32'};
    // A local pool and a soft near-fixture falloff, not a uniformly bright wall.
    reflectedLight.indirectDiffuse*=${lighting?'.80+.64*wallPool':'.85+.12*wallPool'};
    reflectedLight.directDiffuse*=${lighting?'.82+.90*wallPool':'.88+.20*wallPool'};`:''}
   `);
 };
 mat.customProgramCacheKey=()=>`shaft-contact-v30-${separateServices?1:0}-${lighting?1:0}-${refined?1:0}-${side}-${anchors.length}-${sample?1:0}-${sample?.unified?1:0}-${armRatio}-${shadowTexture?1:0}`;
 return mat;
}

export function addShaftHardware(shaft,landingDoors,levels,m,sample=null,separateServices=true){
 const service=separateServices?serviceRiserLayout:previousServiceRiserLayout;
 const h=hardwareBatch(shaft,true),doors=hardwareBatch(landingDoors,true);
 const anchorPlate=h.plate(.86,.26,.020,[[-.33,0,.023],[.33,0,.023]]);
 const arm=h.channel(.65,.30,.15,.014),compactArm=sample?.railInset?h.channel(.65-sample.railInset,.30,.15,.014):arm,clip=h.plate(.18,.10,.018);
 const servicePlate=h.plate(service.plateWidth,.10,.012),trayPlate=h.plate(.48,.12,.012);
 for(let f=0;f<levels.length-1;f++){
  const y=levels[f]+.35;
  for(const sign of [-1,1]){
   if(sample?.unified||(sample&&sign===sample.side&&f===sample.index))continue;
   const inset=sample&&sign===sample.side?sample.railInset||0:0;
   // Anchored wall plate → open folded arm → thin rail clips; no solid blocks.
   h.put(anchorPlate,m.zinc,[sign*3.045,y,3.7],[0,Math.PI/2,0]);
   for(const z of [3.37,4.03])h.bolt([sign*3.025,y,z],[-sign,0,0],m.bolt,m.washer,.034);
   h.put(inset?compactArm:arm,m.zinc,[sign*(2.70+inset/2),y-.055,3.7],[0,Math.PI/2,0]);
   h.box([.38,.012,.42],m.zinc,[sign*(2.38+inset),y+.016,3.7]);
   for(const z of [3.48,3.92]){
    h.put(clip,m.bolt,[sign*(2.35+inset),y+.036,z],[-Math.PI/2,0,0]);
    h.box([.025,.032,.07],m.bolt,[sign*(2.29+inset),y+.047,z]);
    h.bolt([sign*(2.40+inset),y+.049,z],[0,1,0],m.bolt,m.washer,.030);
   }
  }
  const serviceY=serviceMountHeight(y,separateServices);
  h.put(servicePlate,m.zinc,[-3.045,serviceY,service.centerZ],[0,Math.PI/2,0]);
  for(const z of [service.centerZ-service.anchorOffset,service.centerZ+service.anchorOffset])h.bolt([-3.03,serviceY,z],[1,0,0],m.bolt,m.washer,.018);
  for(const z of service.runsZ){
   h.box([.036,.016,.065],m.zinc,[-3.01,serviceY,z]);
   h.cylinder(.022,.032,m.zinc,[-2.99,serviceY,z]);
  }
  h.put(trayPlate,m.zinc,[3.045,y,1],[0,Math.PI/2,0]);
  for(const z of [.83,1.17])h.bolt([3.03,y,z],[-1,0,0],m.bolt,m.washer,.018);
  // Shallow stiffening ribs on the back of each landing door.
  const height=Math.min(2.45,levels[f+1]-levels[f]-.24);
  for(const x of [-.87,0,.87])doors.put(doors.channel(height-.16,.075,.045,.009),m.zinc,[x,levels[f]+.12+height/2,-.232],[Math.PI/2,0,0]);
 }
 // Service risers lie against the wall, held by the small saddles above.
 for(const z of service.runsZ)h.cylinder(.015,36.8,m.cable,[-2.99,18.4,z]);
 // Open ladder tray: thin folded edges, rungs, then three retained cable runs.
 for(const z of [.78,1.22]){
  h.box([.13,36.8,.012],m.zinc,[2.975,18.4,z]);
  h.box([.018,36.8,.035],m.zinc,[2.90,18.4,z]);
 }
 for(let y=.5;y<36.8;y+=.62)h.box([.018,.023,.44],m.zinc,[2.985,y,1]);
 for(const z of [.88,1,1.12])h.cylinder(.014,36.8,m.cable,[2.947,18.4,z]);
 h.flush();doors.flush();
}

export function addShaftLights(shaft,m,refinedLighting=true){
 const h=hardwareBatch(shaft,true);
 const diffuser=new T.MeshStandardMaterial({color:0xf2f1e8,emissive:0xfffcf2,emissiveIntensity:3.0,roughness:.55,metalness:0});
 const cap=new T.MeshStandardMaterial({color:0x5e6466,roughness:.6,metalness:.55});
 const tube=new T.CylinderGeometry(1,1,1,24);
 for(const {y,z,length=1.14,radius=.046} of refinedLighting?shaftLightLayout:previousShaftLights){
  // All parts follow the measured diffuser length, including the mounting feet.
  for(const dy of refinedLighting?[-length*.38,length*.38]:[-.44,.44]){
   h.box([.055,.12,.15],m.zinc,[-3.025,y+dy,z]);
   h.box([.12,.035,.11],m.zinc,[-2.94,y+dy,z]);
  }
  h.box([.055,length+.18,.18],m.zinc,[-2.925,y,z]);
  if(refinedLighting)h.put(tube,diffuser,[-2.85,y,z],[0,0,0],[radius,length,radius]);
  else h.cylinder(.046,1.14,diffuser,[-2.85,y,z],[0,0,0],24);
  for(const dy of [-length/2-.04,length/2+.04])h.cylinder(radius+.012,.085,cap,[-2.85,y+dy,z],[0,0,0],24);
 }
 if(!refinedLighting)tube.dispose();
 h.flush();
}

export function addRoofHardware(roof,m){
 const h=hardwareBatch(roof),frame=h.channel(3.75,.30,.40,.025),cross=h.channel(3.72,.28,.42,.025);
 // Open channels make the depth and folded plate edges visible from above.
 for(const x of [-1.58,1.58])h.put(frame,m.frame,[x,3.92,0]);
 for(const z of [-.88,.88]){
  h.put(cross,m.frame,[0,4.13,z],[0,Math.PI/2,0]);
  for(const x of [-1.58,1.58]){
   h.put(h.plate(.38,.36,.028),m.zinc,[x,4.356,z],[-Math.PI/2,0,0]);
   for(const dx of [-.10,.10])for(const dz of [-.095,.095])h.bolt([x+dx,4.371,z+dz],[0,1,0],m.bolt,m.washer,.026);
  }
 }
 // Raised enclosure: short feet, a thick body and a separate overhanging lid.
 for(const dx of [-.23,.23])for(const dz of [-.27,.27])h.box([.10,.07,.10],m.frame,[-1.05+dx,3.735,-1.42+dz]);
 const control=h.plate(.64,.74,.44),lid=h.plate(.68,.78,.024);
 h.put(control,m.frame,[-1.05,3.99,-1.42],[-Math.PI/2,0,0]);
 h.put(lid,m.zinc,[-1.05,4.222,-1.42],[-Math.PI/2,0,0]);
 for(const dx of [-.265,.265])for(const dz of [-.315,.315])h.bolt([-1.05+dx,4.236,-1.42+dz],[0,1,0],m.bolt,m.washer,.012);
 h.cylinder(.075,.014,m.yellow,[-1.17,4.247,-1.5]);
 h.cylinder(.041,.032,m.cable,[-1.17,4.268,-1.5]);
 h.cylinder(.058,.037,m.red,[-1.17,4.299,-1.5]);
 for(const z of [-1.29,-1.12]){h.cylinder(.036,.012,m.bolt,[-.96,4.248,z]);h.cylinder(.027,.018,m.cable,[-.96,4.262,z]);}
 h.put(h.plate(.21,.08,.003),m.label,[-1.07,4.246,-1.70],[-Math.PI/2,0,0]);
 for(const x of [-1.19,-.94])h.cylinder(.03,.07,m.cable,[x,3.99,-1.02],[Math.PI/2,0,0]);
 // Compact door operator, motor and belt above the doorway; no free-floating parts.
 h.put(h.channel(3.48,.27,.22,.020),m.zinc,[0,3.94,1.82],[0,Math.PI/2,0]);
 h.cylinder(.18,.48,m.frame,[-1.16,4.22,1.82],[0,0,Math.PI/2],20);
 for(const x of [-1.34,-1.27,-1.20,-1.13,-1.06])h.cylinder(.185,.020,m.zinc,[x,4.22,1.82],[0,0,Math.PI/2],16);
 for(const x of [-.88,1.30]){
  h.cylinder(.13,.066,m.bolt,[x,4.22,1.82],[Math.PI/2,0,0],24);
  h.cylinder(.05,.082,m.cable,[x,4.22,1.82],[Math.PI/2,0,0]);
 }
 h.cable([[-.88,4.35,1.82],[.25,4.35,1.82],[1.30,4.35,1.82],[1.4,4.22,1.82],[1.30,4.09,1.82],[.25,4.09,1.82],[-.88,4.09,1.82],[-.98,4.22,1.82],[-.88,4.35,1.82]],.014,m.cable);
 // Routed cable loops rest on the deck and turn around the structural members.
 h.cable([[-1.19,3.99,-.99],[-1.22,3.77,-.78],[-1.26,3.77,-.48],[-1.30,3.77,.35],[-1.27,3.77,1.30],[-1.16,3.88,1.62]],.021,m.cable);
 h.cable([[-.94,3.99,-.99],[-.87,3.77,-.75],[-.72,3.77,-.42],[.25,3.77,-.34],[.8,3.77,-.46],[1.24,3.77,-.44],[1.30,3.77,.25],[1.27,3.89,.73]],.018,m.cable);
 h.cable([[-1.36,3.99,-1.32],[-1.48,3.76,-1.24],[-1.70,3.76,-1.13],[-1.73,3.86,-.9]],.009,m.yellow);
 for(const z of [-.5,.1,.6,1.2])h.put(h.plate(.12,.05,.009),m.zinc,[-1.29,3.797,z],[-Math.PI/2,0,0]);
 // Tubular perimeter guard, with base shoes instead of rectangular sticks.
 for(const x of [-1.98,1.98]){
  for(const z of [-1.7,1.7]){
   h.put(h.plate(.17,.16,.016),m.zinc,[x,3.72,z],[-Math.PI/2,0,0]);
   h.bar([x,3.73,z],[x,4.38,z],.024,m.zinc);
  }
  h.bar([x,4.38,-1.7],[x,4.38,1.7],.024,m.zinc);
  h.bar([x,4.04,-1.7],[x,4.04,1.7],.018,m.zinc);
 }
 h.flush();
}
