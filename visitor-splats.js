import * as THREE from 'three';

// The source geometry is shared. Each clone gets its own uniforms and follows
// its own Head bone. The opaque skin supplies depth, shadows and the far LOD.
const splats = new WeakMap();

export async function prepareSplats({scene,parser}){
  const field=parser.json.extras?.shikuGaussians;
  if(!field)return;
  const {count,bufferView}=field;
  const bytes=await parser.getDependency('bufferView',bufferView);
  if(field.version!==1||!Number.isInteger(count)||count<=0||count>500000||bytes.byteLength!==18*count)return;
  const geometry=new THREE.InstancedBufferGeometry();
  geometry.setIndex([0,1,2,2,1,3]);
  geometry.setAttribute('position',new THREE.Float32BufferAttribute([-1,-1,0, 1,-1,0, -1,1,0, 1,1,0],3));
  let offset=0;
  function bind(name,Type,size,normalized=false){
    const data=new Type(bytes,offset,count*size);
    geometry.setAttribute(name,new THREE.InstancedBufferAttribute(data,size,normalized));
    offset+=data.byteLength;
  }
  bind('center',Int16Array,3);
  bind('axis',Int8Array,3,true);
  bind('shape',Uint8Array,2);
  bind('closure',Int8Array,3);
  bind('pigment',Uint8Array,4,true);
  geometry.instanceCount=count;
  geometry.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,.09,0),.195);
  splats.set(scene,geometry);
}

export function disposeSplats(source){
  splats.get(source)?.dispose();
  splats.delete(source);
}

const vertexShader=`
attribute vec3 center, axis, closure;
attribute vec2 shape;
attribute vec4 pigment;
uniform float blink, roomLight, viewportHeight;
varying vec2 ellipse;
varying vec4 ink;
#include <fog_pars_vertex>
void main(){
  vec3 p=center*.00001+closure*(blink*.0001);
  vec4 mvPosition=modelViewMatrix*vec4(p,1.);
  vec3 ray=normalize(-mvPosition.xyz);
  vec3 n=normalize(mat3(modelViewMatrix)*axis);
  float radius=shape.x*.00001;
  float ratio=shape.y<3. ? .38 : shape.y/32.;
  float visible=ratio>1. ? 1. : smoothstep(-.22,.12,dot(ray,n));
  if(shape.y<3.)visible*=1.-smoothstep(.02,.58,blink);
  visible*=1.-smoothstep(4.0,6.0,-mvPosition.z);
  if(visible<=0.||mvPosition.z>=0.){
    gl_Position=vec4(2.,2.,2.,1.);
    return;
  }
  // Perspective Jacobian of (x/-z, y/-z). Project the oriented 3D
  // covariance r²(I + (ratio² - 1) n nᵀ) into a screen-space ellipse.
  vec2 slope=mvPosition.xy / -mvPosition.z;
  vec2 q=n.xy+slope*n.z;
  float d=ratio*ratio-1.;
  float pixel=-mvPosition.z*2./(projectionMatrix[1][1]*viewportHeight*radius);
  float v=.108*pixel*pixel;
  vec2 diagonal=vec2(1.+v)+slope*slope+d*q*q;
  float a=sqrt(max(diagonal.x,.00001));
  float b=(slope.x*slope.y+d*q.x*q.y)/a;
  float c=sqrt(max(diagonal.y-b*b,.00001));
  visible*=sqrt(max(.0,(diagonal.x-v)*(diagonal.y-v)-a*a*b*b))/(a*c);
  ellipse=position.xy*2.7;
  vec2 xy=radius*mat2(a,b,0.,c)*ellipse;
  // A shallow offset seats the field on its deforming depth surface.
  mvPosition.z+=min(radius*.72,.00046);
  gl_Position=projectionMatrix*mvPosition;
  gl_Position.xy+=vec2(projectionMatrix[0][0],projectionMatrix[1][1])*xy;
  ink=vec4(mix(pow((pigment.rgb+.055)/1.055,vec3(2.4)),pigment.rgb/12.92,lessThan(pigment.rgb,vec3(.04045)))*roomLight,pigment.a*visible);
  #include <fog_vertex>
}`;
const fragmentShader=`
varying vec2 ellipse;
varying vec4 ink;
#include <fog_pars_fragment>
void main(){
  float r=dot(ellipse,ellipse);
  if(r>7.29)discard;
  gl_FragColor=vec4(ink.rgb,ink.a*exp(-.5*r));
  #include <colorspace_fragment>
  #include <fog_fragment>
}`;

export function bindSplats(source,figure){
  const geometry=splats.get(source);
  if(!geometry)return;
  const head=figure.getObjectByName('Head'),face=figure.getObjectByName('Portrait');
  if(!head||!face)return;
  const material=new THREE.ShaderMaterial({
    uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),viewportHeight:{value:720},blink:{value:0},roomLight:{value:1}},
    vertexShader,fragmentShader,fog:true,transparent:true,depthWrite:false,toneMapped:false
  });
  const dots=new THREE.Mesh(geometry,material);
  dots.name='ShiKu · Gaussian portrait';
  const viewport=new THREE.Vector4();
  dots.onBeforeRender=(renderer,scene)=>{
    material.uniforms.viewportHeight.value=renderer?.getCurrentViewport?.(viewport).w||720;
    material.uniforms.blink.value=face.morphTargetInfluences[face.morphTargetDictionary.Blink];
    material.uniforms.roomLight.value=scene.fog ? .78 : 1;
  };
  head.add(dots);
  return ()=>{dots.removeFromParent();material.dispose();};
}
