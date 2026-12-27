/** Beaucoup d'objets d'un coup : chacun est une vignette tournée vers l'œil, ombrée comme un volume. Un seul appel de dessin, deux triangles par objet */
import * as THREE from 'three';
import type { Shape } from './model';

const FORM: Record<Shape, number> = { circle: 0, square: 1, diamond: 2, rectangle: 3, hexagon: 4 };
/** Ramène un point devant tout le reste sans changer son ordre avec les autres points ramenés */
export const FRONT = 'gl_Position.z = (gl_Position.z + gl_Position.w) * .02 - gl_Position.w;';
export class Dots {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private at: THREE.InstancedBufferAttribute; private size: THREE.InstancedBufferAttribute; private tint: THREE.InstancedBufferAttribute;
  constructor(n: number, shapes: Shape[] | null) {
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 2); g.index = q.index; g.setAttribute('position', q.attributes.position); g.instanceCount = n;
    const add = (name: string, a: Float32Array, k: number) => { const b = new THREE.InstancedBufferAttribute(a, k); g.setAttribute(name, b); return b; };
    this.at = add('at', new Float32Array(n * 3), 3); this.size = add('size', new Float32Array(n), 1); this.tint = add('tint', new Float32Array(n * 4), 4);
    add('form', Float32Array.from({ length: n }, (_, i) => (shapes ? FORM[shapes[i]] : 0)), 1);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      toneMapped: false, uniforms: { near: { value: 1e4 }, far: { value: 2e4 }, haze: { value: new THREE.Color() }, ink: { value: new THREE.Color() } },
      vertexShader: `attribute vec3 at; attribute float size, form; attribute vec4 tint; varying vec2 q; varying vec4 c; varying float f, d;
        void main() {
          vec4 p = modelViewMatrix * vec4(at, 1.); float r = abs(size) * length(modelViewMatrix[0].xyz); f = form; c = tint; q = position.xy * (form > 2.5 && form < 3.5 ? 1.3 : 1.12);
          p.xy += q * r; p.z += r * .9; d = -p.z; gl_Position = size != 0. ? projectionMatrix * p : vec4(2., 2., 2., 1.); if (size < 0.) { ${FRONT} }
        }`,
      // Distance au bord de la forme : elle donne le contour, le biseau et l'arrondi
      fragmentShader: `uniform float near, far; uniform vec3 haze, ink; varying vec2 q; varying vec4 c; varying float f, d;
        float box(vec2 p, vec2 b, float r) { vec2 e = abs(p) - b + r; return length(max(e, 0.)) + min(max(e.x, e.y), 0.) - r; }
        void main() {
          float s; vec3 n;
          if (f < .5) { s = length(q) - 1.; n = vec3(q, sqrt(max(0., 1. - dot(q, q)))); }
          else {
            if (f < 1.5) s = box(q, vec2(.88), .22); else if (f < 2.5) s = box(mat2(.7071, .7071, -.7071, .7071) * q, vec2(.78), .2);
            else if (f < 3.5) s = box(q, vec2(1.2, .72), .2); else { vec2 e = abs(q); s = max(e.y, e.x * .866 + e.y * .5) - .95; }
            float k = smoothstep(-.3, 0., s); n = normalize(vec3(q * k * .9, 1.));
          }
          if (s > 0.) discard;
          float w = max(fwidth(s), .001), l = .74 + .34 * max(0., dot(n, normalize(vec3(-.35, .75, .55)))) + .12 * pow(max(0., dot(n, normalize(vec3(-.25, .55, .8)))), 24.);
          vec3 o = mix(c.rgb * l, mix(c.rgb, ink, .6), c.a > .5 ? 0. : smoothstep(-.16 - w, -.16 + w, s));
          if (c.a > .5) o = mix(c.rgb * l, vec3(.94, .6, .02), smoothstep(-.2 - w, -.2 + w, s));
          gl_FragColor = vec4(mix(o, haze, smoothstep(near, far, d)), 1.);
          #include <colorspace_fragment>
        }`,
    }));
    this.mesh.frustumCulled = false;
  }
  /** Rayon négatif : l'objet se dessine devant la foule */
  put(p: Float32Array, r: (i: number) => number) { (this.at.array as Float32Array).set(p); const s = this.size.array as Float32Array; for (let i = 0; i < s.length; i++) s[i] = r(i); this.at.needsUpdate = this.size.needsUpdate = true; }
  /** `ring` : cerclé d'ambre, pour un objet allumé */
  paint(i: number, c: THREE.Color, ring = false) { this.tint.setXYZW(i, c.r, c.g, c.b, +ring); }
  painted() { this.tint.needsUpdate = true; }
  look(fog: THREE.Fog, ink: THREE.Color) { const u = this.mesh.material.uniforms; u.near.value = fog.near; u.far.value = fog.far; u.haze.value.copy(fog.color); u.ink.value.copy(ink); }
}
