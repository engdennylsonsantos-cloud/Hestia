import * as THREE from 'three';

/*
 * Linhas dos planos de referência no visualizador 3D da família (F4).
 */

export interface Plano3D {
  id: string;
  eixo: 'x' | 'y' | 'z';
  posM: number;
}

export class PlanosNaCena {
  readonly grupo = new THREE.Group();
  private readonly material = new THREE.LineBasicMaterial({ color: 0x228b22, transparent: true, opacity: 0.7 });
  private geometrias: THREE.BufferGeometry[] = [];

  definir(planos: readonly Plano3D[], visivel: boolean, alcance = 0.6): void {
    this.limpar();
    this.grupo.visible = visivel && planos.length > 0;
    if (!visivel || planos.length === 0) return;
    const h = Math.max(0.3, alcance);
    for (const p of planos) {
      const pts: number[] = [];
      const q = p.posM;
      if (p.eixo === 'x') {
        pts.push(q, -h, -h, q, h, -h, q, h, -h, q, h, h, q, h, h, q, -h, h, q, -h, h, q, -h, -h);
      } else if (p.eixo === 'y') {
        pts.push(-h, q, -h, h, q, -h, h, q, -h, h, q, h, h, q, h, -h, q, h, -h, q, h, -h, q, -h);
      } else {
        pts.push(-h, -h, q, h, -h, q, h, -h, q, h, h, q, h, h, q, -h, h, q, -h, h, q, -h, -h, q);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
      const lines = new THREE.LineSegments(geo, this.material);
      lines.name = `plano:${p.id}`;
      this.grupo.add(lines);
      this.geometrias.push(geo);
    }
  }

  limpar(): void {
    for (const g of this.geometrias) g.dispose();
    this.geometrias = [];
    this.grupo.clear();
  }

  destruir(): void {
    this.limpar();
    this.material.dispose();
  }
}
