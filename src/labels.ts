/** Étiquettes : du texte dessiné sur une texture, toujours face au regard, de taille constante à l'œil. */
import * as THREE from 'three';

const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
export interface Theme { bg: string; ink: string; soft: string; line: string; accent: string }
/** Couleurs de ZeroNeurone (src/index.css) : papier crème ou brun sombre, accent terre cuite */
export const DARK: Theme = { bg: '#1a1816', ink: '#f5f2ef', soft: '#b8b0a4', line: '#4a4540', accent: '#e8907a' };
export const LIGHT: Theme = { bg: '#faf8f5', ink: '#3d3833', soft: '#6b6560', line: '#d4cec4', accent: '#e07a5f' };

/** Comme ZeroNeurone : sur fond sombre, les couleurs très claires sont assombries, sauf le blanc choisi. Moins fort que dans ZN, car une forme éclairée a déjà un côté sombre */
export function onTheme(hex: string, theme: Theme): string {
  if (theme !== DARK || !/^#[0-9a-f]{6}$/i.test(hex) || /^#ffffff$/i.test(hex)) return hex;
  const v = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)), light = (v[0] * 299 + v[1] * 587 + v[2] * 114) / 1000;
  const k = light > 230 ? 115 / light : light > 200 ? 0.62 : 1;
  return '#' + v.map((c) => Math.round(c * k).toString(16).padStart(2, '0')).join('');
}

export function clip(text: string, max: number) { const t = [...text]; return t.length > max ? t.slice(0, max - 1).join('') + '…' : text; }

export class LabelSprite {
  sprite: THREE.Sprite;
  private key = '';
  aspect = 1;
  private canvas = document.createElement('canvas');
  private tex: THREE.CanvasTexture;
  constructor() {
    this.tex = this.newTexture();
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.sprite.renderOrder = 10;
    this.sprite.visible = false;
  }
  private newTexture() { const t = new THREE.CanvasTexture(this.canvas); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; return t; }
  set(text: string, theme: Theme, strong: boolean, color = theme.ink) {
    const key = `${text}|${theme.bg}|${strong}|${color}`;
    if (key === this.key) return;
    this.key = key;
    const c = this.canvas, g = c.getContext('2d')!, font = `${strong ? 600 : 400} 36px ${FONT}`;
    g.font = font;
    const w = Math.ceil(g.measureText(text).width) + 28;
    c.width = w; c.height = 52;
    g.font = font; g.textBaseline = 'middle';
    g.globalAlpha = 0.8; g.fillStyle = theme.bg; g.beginPath(); g.roundRect(0, 0, w, 52, [6, 8, 5, 9]); g.fill();
    g.globalAlpha = 1; g.fillStyle = color; g.fillText(text, 14, 27);
    this.aspect = w / 52;
    // La taille change avec le texte : la texture est recréée
    this.tex.dispose(); this.tex = this.newTexture();
    this.sprite.material.map = this.tex;
  }
  dispose() { this.tex.dispose(); this.sprite.material.dispose(); this.sprite.removeFromParent(); }
}

/** Panneau de texte pour le casque, où le HTML de la page n'est pas visible */
export class Board {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private canvas = document.createElement('canvas');
  private tex: THREE.CanvasTexture;
  constructor(public w: number, public h: number, private px = 1000) {
    this.canvas.width = Math.round(w * px); this.canvas.height = Math.round(h * px);
    this.tex = new THREE.CanvasTexture(this.canvas); this.tex.colorSpace = THREE.SRGBColorSpace;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, fog: false, toneMapped: false }));
    this.mesh.renderOrder = 20;
  }
  draw(fn: (g: CanvasRenderingContext2D, w: number, h: number) => void) {
    const g = this.canvas.getContext('2d')!; g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, this.canvas.width, this.canvas.height); g.textBaseline = 'middle';
    fn(g, this.canvas.width, this.canvas.height); this.tex.needsUpdate = true;
  }
  over(fn: (g: CanvasRenderingContext2D, w: number, h: number) => void) { fn(this.canvas.getContext('2d')!, this.canvas.width, this.canvas.height); this.tex.needsUpdate = true; }
  static font(size: number, bold = false) { return `${bold ? 600 : 400} ${size}px ${FONT}`; }
  dispose() { this.tex.dispose(); this.mesh.geometry.dispose(); this.mesh.material.dispose(); this.mesh.removeFromParent(); }
  get scale() { return this.px; }
}
