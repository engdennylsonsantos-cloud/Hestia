import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { CaptureRequest } from '@hestia/action-api';
import { makeWall, ProjectStore, createEmptyProject, type Project, type Sheet } from '@hestia/model';
import { createCapturePort, ocultarAjudasDaCaptura3D, type CaptureCanvas } from './capture.ts';

const RETANGULO = [
  { x: 0, y: 0 },
  { x: 4, y: 0 },
  { x: 4, y: 3 },
  { x: 0, y: 3 },
];

function projetoComVistas(): Project {
  const s = new ProjectStore(createEmptyProject('pt'));
  RETANGULO.forEach((a, i) => {
    s.exec({ type: 'addWall', wall: makeWall({ id: `w_${i}`, typeId: 'wt_alv14', levelId: 'lv_0', a, b: RETANGULO[(i + 1) % RETANGULO.length]! }) });
  });
  s.exec({ type: 'addView', view: { id: 'sv_corte', name: 'Corte', kind: 'section', a: { x: 2, y: -1 }, b: { x: 2, y: 4 }, depth: 6 } });
  s.exec({ type: 'addView', view: { id: 'sv_elev', name: 'Elevação', kind: 'elevation', a: { x: -1, y: -1 }, b: { x: 5, y: -1 }, depth: 6 } });
  const sheet: Sheet = {
    id: 'sh_1',
    number: 'A-101',
    name: 'Prancha teste',
    size: 'A3',
    orientation: 'landscape',
    margin: 10,
    titleBlock: { project: 'Casa', client: '', author: '', date: '2026-12-14', revision: '0' },
    viewports: [
      { id: 'vp_pl', view: { kind: 'plan', levelId: 'lv_0' }, at: { x: 20, y: 20 }, size: { w: 180, h: 120 }, scale: 100 },
      { id: 'vp_ct', view: { kind: 'section', sectionId: 'sv_corte' }, at: { x: 210, y: 20 }, size: { w: 180, h: 120 }, scale: 100 },
      { id: 'vp_el', view: { kind: 'section', sectionId: 'sv_elev' }, at: { x: 20, y: 155 }, size: { w: 180, h: 100 }, scale: 100 },
    ],
  };
  s.exec({ type: 'addSheet', sheet });
  return s.project;
}

interface Op { nome: string; args: unknown[] }

function canvasDeTeste(): { canvas: CaptureCanvas; ops: Op[] } {
  const ops: Op[] = [];
  const registrar = (nome: string) => (...args: unknown[]): void => { ops.push({ nome, args }); };
  const ctx = {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 0,
    lineJoin: '',
    lineCap: '',
    globalAlpha: 1,
    font: '',
    textAlign: '',
    textBaseline: '',
    save: registrar('save'),
    restore: registrar('restore'),
    beginPath: registrar('beginPath'),
    closePath: registrar('closePath'),
    rect: registrar('rect'),
    clip: registrar('clip'),
    moveTo: registrar('moveTo'),
    lineTo: registrar('lineTo'),
    fill: registrar('fill'),
    stroke: registrar('stroke'),
    setLineDash: registrar('setLineDash'),
    setTransform: registrar('setTransform'),
    translate: registrar('translate'),
    rotate: registrar('rotate'),
    fillRect: registrar('fillRect'),
    fillText: registrar('fillText'),
  };
  const canvas: CaptureCanvas = {
    width: 0,
    height: 0,
    getContext: () => ctx as unknown as CanvasRenderingContext2D,
    toDataURL: () => 'data:image/png;base64,ZmFrZQ==',
  };
  return { canvas, ops };
}

const desenho = (ops: readonly Op[]): number =>
  ops.filter((o) => o.nome === 'moveTo' || o.nome === 'lineTo' || o.nome === 'fill' || o.nome === 'stroke' || o.nome === 'fillText').length;

async function capturar(p: Project, request: CaptureRequest) {
  const { canvas, ops } = canvasDeTeste();
  const r = await createCapturePort({ read: () => p, version: () => 1, createCanvas: () => canvas }).capture(request);
  return { r, ops, desenho: desenho(ops) };
}

describe('captura 2D: desenho real em cada tipo de vista', () => {
  it('planta, corte, elevação e prancha desenham geometria, não só o fundo', async () => {
    const p = projetoComVistas();
    const planta = await capturar(p, { kind: 'plan', levelId: 'lv_0', width: 800, height: 600 });
    expect(planta.r).toMatchObject({ kind: 'plan', width: 800, height: 600, base64: 'ZmFrZQ==' });
    expect(planta.desenho).toBeGreaterThan(0);
    expect(planta.ops.some((o) => o.nome === 'stroke' || o.nome === 'fill')).toBe(true);

    const corte = await capturar(p, { kind: 'section', sectionId: 'sv_corte', width: 800, height: 600 });
    expect(corte.r).toMatchObject({ kind: 'section', width: 800, height: 600, base64: 'ZmFrZQ==' });
    expect(corte.desenho).toBeGreaterThan(0);

    const elevacao = await capturar(p, { kind: 'section', sectionId: 'sv_elev', width: 800, height: 600 });
    expect(elevacao.r).toMatchObject({ kind: 'section', width: 800, height: 600, base64: 'ZmFrZQ==' });
    expect(elevacao.desenho).toBeGreaterThan(0);

    const prancha = await capturar(p, { kind: 'sheet', sheetId: 'sh_1', width: 900, height: 600 });
    expect(prancha.r).toMatchObject({ kind: 'sheet', width: 900, height: 600, base64: 'ZmFrZQ==' });
    expect(prancha.desenho).toBeGreaterThan(0);
    expect(prancha.ops.some((o) => o.nome === 'clip')).toBe(true);
  });
});

describe('captura 3D sem gizmos', () => {
  it('oculta eixos da origem, gizmo, prévias e camadas de edição, e restaura a cena depois', () => {
    const cena = new THREE.Scene();
    const modelo = new THREE.Object3D();
    const eixos = new THREE.Object3D();
    eixos.userData = { eixosOrigem: true };
    const eixo = new THREE.Object3D();
    eixo.userData = { eixoOrigem: 'x' };
    const gizmo = new THREE.Object3D();
    gizmo.userData = { gizmoComponente: true };
    const previa = new THREE.Object3D();
    previa.userData = { ghost: true };
    const camada = new THREE.Object3D();
    camada.userData = { naoCapturar: true };
    const jaOculta = new THREE.Object3D();
    jaOculta.userData = { ghost: true };
    jaOculta.visible = false;
    cena.add(modelo, eixos, eixo, gizmo, previa, camada, jaOculta);

    const restaurar = ocultarAjudasDaCaptura3D(cena);
    expect(modelo.visible).toBe(true);
    expect(eixos.visible).toBe(false);
    expect(eixo.visible).toBe(false);
    expect(gizmo.visible).toBe(false);
    expect(previa.visible).toBe(false);
    expect(camada.visible).toBe(false);
    expect(jaOculta.visible).toBe(false);

    restaurar();
    expect(modelo.visible).toBe(true);
    expect(eixos.visible).toBe(true);
    expect(eixo.visible).toBe(true);
    expect(gizmo.visible).toBe(true);
    expect(previa.visible).toBe(true);
    expect(camada.visible).toBe(true);
    expect(jaOculta.visible).toBe(false);
  });
});
