/** Halos des objets allumés : des disques lumineux tournés vers l'œil, dessinés en une fois */
import * as THREE from 'three';

const REACH = 2.5;
export class Glow {
  readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private power: THREE.InstancedBufferAttribute;
  private m = new THREE.Matrix4();
  constructor(max: number) {
    const g = new THREE.PlaneGeometry(2, 2); this.power = new THREE.InstancedBufferAttribute(new Float32Array(max), 1); g.setAttribute('power', this.power);
    this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, toneMapped: false,
      uniforms: { color: { value: new THREE.Color() }, near: { value: 1e4 }, far: { value: 2e4 }, over: { value: 0 } },
      vertexShader: `attribute float power; uniform float near, far, over; varying vec2 q; varying float a;
        void main() {
          mat4 mv = modelViewMatrix * instanceMatrix; vec4 p = mv * vec4(0., 0., 0., 1.); float r = length(mv[0].xyz);
          a = power * (1. - smoothstep(near, far, -p.z)); q = position.xy * ${REACH.toFixed(1)};
          p.xy += q * r; p.z -= r * .5 * (1. - over); gl_Position = projectionMatrix * p;
        }`,
      // Posé sur la carte, le halo passe devant tout : il laisse alors un trou pour l'objet
      fragmentShader: `uniform vec3 color; uniform float over; varying vec2 q; varying float a;
        void main() {
          float d = length(q), k = 1. - clamp((d - 1.) / ${(REACH - 1).toFixed(1)}, 0., 1.);
          gl_FragColor = vec4(color, a * .85 * k * k * mix(1., smoothstep(.95, 1.1, d), over)); if (gl_FragColor.a < .004) discard;
          #include <colorspace_fragment>
        }`,
    }), max);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.renderOrder = 3;
  }
  start() { this.mesh.count = 0; }
  add(x: number, y: number, z: number, r: number, power: number) { const k = this.mesh.count; if (!(r > 0) || k >= this.power.count) return; this.mesh.setMatrixAt(k, this.m.makeScale(r, r, r).setPosition(x, y, z)); this.power.setX(k, power); this.mesh.count++; }
  end(over: boolean) { this.mesh.instanceMatrix.needsUpdate = this.power.needsUpdate = true; this.mesh.visible = this.mesh.count > 0; const m = this.mesh.material; m.uniforms.over.value = +over; m.depthTest = !over; }
  look(color: THREE.Color, fog: THREE.Fog) { const u = this.mesh.material.uniforms; u.color.value.copy(color); u.near.value = fog.near; u.far.value = fog.far; }
}
