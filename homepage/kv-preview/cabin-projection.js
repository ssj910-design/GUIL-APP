import * as T from './vendor/three.module.min.js';

// The two moving door leaves, jambs, ceiling, walls and floor use the same
// Blender camera as frame 219. Extra image area covers portrait & wide screens.
// Dimensions here are Blender metres, with +Y towards the car entrance.
export function createCabinProjection(parent, cabin, map, display){
  const sx=.76,sy=.72, eye=1.368, distance=1.368;
  const focal=941/(2*Math.tan(25*Math.PI/180));
  const x=u=>(u-836)*sx*3.85/focal;
  const z=v=>eye+sy*3.85*(470.5-v)/focal;
  const photoFocal=1040/(2*Math.tan(25*Math.PI/180)*sy/sx);
  const group=new T.Group();
  group.rotation.copy(cabin.rotation);
  group.scale.copy(cabin.scale);
  group.visible=false;
  group.name='Blender cabin';
  parent.add(group);
  const material=new T.ShaderMaterial({
    side:T.DoubleSide,toneMapped:false,
    uniforms:{
      plate:{value:map},
      uvScale:{value:new T.Vector2(photoFocal/map.image.width,photoFocal/map.image.height)}
    },
    vertexShader:`
      attribute vec3 reference;
      varying vec3 ray;
      void main(){
        ray=reference;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform sampler2D plate;
      uniform vec2 uvScale;
      varying vec3 ray;
      void main(){
        gl_FragColor=texture2D(plate,vec2(.5)+uvScale*ray.xy/max(ray.z,.001));
        #include <colorspace_fragment>
      }`
  });
  function quad(points){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(points.flatMap(([a,b,c])=>[-a/sx,c/sy,b/sx]),3));
    g.setAttribute('reference',new T.Float32BufferAttribute(points.flatMap(([a,b,c])=>[a,c-eye,b+distance]),3));
    g.setIndex([0,1,2,0,2,3]);
    const mesh=new T.Mesh(g,material);
    group.add(mesh);
    return mesh;
  }
  const half=1.344, rear=-1.6, front=1.556, face=front-.042;
  const floor=z(896),top=z(49)+.026,low=z(879),high=z(148);
  const left=x(563),right=x(1102),mid=x(833.5);
  for(const h of [floor,top])quad([[-half,rear,h],[half,rear,h],[half,front,h],[-half,front,h]]);
  for(const a of [-half,half])quad([[a,rear,floor],[a,front,floor],[a,front,top],[a,rear,top]]);
  function panel(a,b,c,d,y=face){return quad([[a,y,c],[b,y,c],[b,y,d],[a,y,d]]);}
  panel(-half,left,floor,top);
  panel(right,half,floor,top);
  panel(left,right,high,top);
  panel(left,right,floor,low);
  // Give the door recess physical depth as the lens goes through the frame.
  for(const a of [left,right])quad([[a,face,low],[a,front,low],[a,front,high],[a,face,high]]);
  for(const c of [high,low])quad([[left,face,c],[right,face,c],[right,front,c],[left,front,c]]);
  const l=panel(left-.002,mid,low-.002,high+.002,front);
  const r=panel(mid,right+.002,low-.002,high+.002,front);
  const readout=new T.Mesh(new T.PlaneGeometry((x(902)-x(767))/sx,(z(58)-z(113))/sy),display.material);
  readout.position.set(-x(834.5)/sx,z(85.5)/sy,(front-.060)/sx);
  readout.rotation.y=Math.PI;
  group.add(readout);
  return {
    update(active,door,floorNumber){
      group.visible=active;
      cabin.visible=!active;
      if(!active)return;
      group.position.copy(cabin.position);
      l.position.x=(mid-left+.008)*door/sx;
      r.position.x=-(right-mid+.008)*door/sx;
      readout.visible=floorNumber!==7;
    }
  };
}
