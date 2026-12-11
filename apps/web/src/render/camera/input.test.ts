/**
 * Entrada da view Render (F1.12; `UI §6.3/§6.4`): posse do teclado, foco em campo de texto e
 * `W` sem criar parede/atalho do editor.
 */

import { describe, expect, it } from 'vitest';
import type { SceneCamera, SceneEntity } from '@hestia/plugin-api';
import { EntradaCamera, emCampoEditavel, TECLAS_FERRAMENTA, type AcoesEntradaCamera, type EventoTecla } from './input.ts';
import type { CenaPick } from './pick.ts';
import type { FaseCeu, TipoCeu } from './atalhosCeu.ts';
import type { RenderNavMode } from '../session/types.ts';
import { CAMERA_TESTE } from '../session/testkit.ts';
import type { InputRenderNativo } from '../nativo/eventosNativos.ts';
import { criarRepassadorInput } from '../nativo/entradaNativa.ts';

interface EventoControlado {
  evento: EventoTecla;
  prevencoes: () => number;
  paradas: () => number;
}

function tecla(key: string, extra: Partial<EventoTecla> = {}): EventoControlado {
  let prevencoes = 0;
  let paradas = 0;
  const evento: EventoTecla = {
    key,
    preventDefault: () => {
      prevencoes += 1;
    },
    stopPropagation: () => {
      paradas += 1;
    },
    stopImmediatePropagation: () => {
      paradas += 1;
    },
    ...extra,
  };
  return { evento, prevencoes: () => prevencoes, paradas: () => paradas };
}

function acoesIniciais(cameraInicial: SceneCamera = CAMERA_TESTE, cena: CenaPick | null = null) {
  let camera = cameraInicial;
  let modo: RenderNavMode = 'orbit';
  const cameras: SceneCamera[] = [];
  const chamadas: string[] = [];
  const acoes: AcoesEntradaCamera = {
    camera: () => camera,
    modo: () => modo,
    cameraInicial: () => cameraInicial,
    caixa: () => ({ min: { x: -5, y: -5, z: 0 }, max: { x: 5, y: 5, z: 10 } }),
    cena: () => cena,
    aoCamera: (nova) => {
      camera = nova;
      cameras.push(nova);
    },
    aoModo: (novo) => {
      modo = novo;
      chamadas.push(`modo:${novo}`);
    },
    aoPausar: () => chamadas.push('pausar'),
    aoGaleria: () => chamadas.push('galeria'),
    aoCapturar: () => chamadas.push('capturar'),
    aoAjuda: () => chamadas.push('ajuda'),
    aoEscapar: () => chamadas.push('escapar'),
  };
  return { acoes, cameras, chamadas, camera: () => camera, modo: () => modo };
}

describe('emCampoEditavel', () => {
  it('reconhece texto, select e slider', () => {
    expect(emCampoEditavel({ tagName: 'INPUT' })).toBe(true);
    expect(emCampoEditavel({ tagName: 'TEXTAREA' })).toBe(true);
    expect(emCampoEditavel({ tagName: 'SELECT' })).toBe(true);
    expect(emCampoEditavel({ tagName: 'DIV', isContentEditable: true })).toBe(true);
    expect(emCampoEditavel({ tagName: 'DIV', getAttribute: () => 'slider' })).toBe(true);
    expect(emCampoEditavel({ tagName: 'CANVAS' })).toBe(false);
    expect(emCampoEditavel(null)).toBe(false);
  });
});

describe('EntradaCamera — posse do teclado', () => {
  it('W na órbita é consumido (não cria parede nem dispara atalho) e não move a câmera', () => {
    const a = acoesIniciais();
    const entrada = new EntradaCamera(a.acoes, 'orbit');
    entrada.definirFoco(true);
    const { evento, prevencoes, paradas } = tecla('w');
    expect(entrada.aoKeyDown(evento)).toBe(true);
    expect(prevencoes()).toBe(1);
    expect(paradas()).toBe(2);
    expect(a.cameras).toHaveLength(0);
    expect(a.chamadas).not.toContain('capturar');
  });

  it('sem foco no canvas a view não sequestra teclas', () => {
    const a = acoesIniciais();
    const entrada = new EntradaCamera(a.acoes);
    const { evento, prevencoes } = tecla('w');
    expect(entrada.aoKeyDown(evento)).toBe(false);
    expect(prevencoes()).toBe(0);
  });

  it('foco em input/textarea não move a câmera nem consome', () => {
    const a = acoesIniciais();
    const entrada = new EntradaCamera(a.acoes, 'fly');
    entrada.definirFoco(true);
    for (const target of [{ tagName: 'INPUT' }, { tagName: 'TEXTAREA' }, { tagName: 'DIV', isContentEditable: true }]) {
      const { evento, prevencoes } = tecla('w', { target });
      expect(entrada.aoKeyDown(evento)).toBe(false);
      expect(prevencoes()).toBe(0);
    }
    entrada.aoQuadro(100);
    expect(a.cameras).toHaveLength(0);
  });

  it('atalhos globais (Ctrl+S/Z) passam; Ctrl+Enter captura', () => {
    const a = acoesIniciais();
    const entrada = new EntradaCamera(a.acoes);
    entrada.definirFoco(true);
    for (const key of ['s', 'z', 'y']) {
      const { evento, prevencoes } = tecla(key, { ctrlKey: true });
      expect(entrada.aoKeyDown(evento)).toBe(false);
      expect(prevencoes()).toBe(0);
    }
    const { evento } = tecla('Enter', { ctrlKey: true });
    expect(entrada.aoKeyDown(evento)).toBe(true);
    expect(a.chamadas).toContain('capturar');
  });

  it('números são vistas salvas, pausa, galeria, ajuda e Esc não fecham a view', () => {
    const a = acoesIniciais();
    const entrada = new EntradaCamera(a.acoes);
    entrada.definirFoco(true);
    entrada.aoKeyDown(tecla('2').evento);
    expect(a.modo()).toBe('orbit');
    expect(a.chamadas).not.toContain('modo:fly');
    entrada.definirModo('fly');
    entrada.aoKeyDown(tecla('escape').evento);
    expect(a.modo()).toBe('orbit');
    expect(a.chamadas).toEqual(expect.arrayContaining(['modo:fly', 'escapar', 'modo:orbit']));
    entrada.aoKeyDown(tecla('p').evento);
    entrada.aoKeyDown(tecla('g').evento);
    entrada.aoKeyDown(tecla('?', { shiftKey: true }).evento);
    expect(a.chamadas).toEqual(expect.arrayContaining(['pausar', 'galeria', 'ajuda']));
  });

  it('F enquadra e Home repõe a câmera inicial, com transição suave', () => {
    const a = acoesIniciais();
    const entrada = new EntradaCamera(a.acoes);
    entrada.definirFoco(true);
    entrada.aoKeyDown(tecla('f').evento);
    entrada.aoQuadro(600);
    expect(a.cameras.at(-1)!.target).toEqual({ x: 0, y: 0, z: 5 });
    entrada.aoKeyDown(tecla('home').evento);
    entrada.aoQuadro(600);
    expect(a.cameras.at(-1)).toEqual(CAMERA_TESTE);
  });

  it('duplo clique leva a 3 m do ponto atingido, olhando para ele', () => {
    const base: SceneCamera = {
      ...CAMERA_TESTE,
      position: { x: 0.25, y: 0.25, z: 5 },
      target: { x: 0.25, y: 0.25, z: 0 },
    };
    const triangulo: SceneEntity = {
      id: 'tri',
      kind: 'slab',
      transform: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1],
      visible: true,
      mesh: {
        vertexCount: 3,
        indexCount: 3,
        positions: [0, 0, 0, 1, 0, 0, 0, 1, 0],
        indices: [0, 1, 2],
        groups: [],
        hash: 'tri',
      },
    };
    const a = acoesIniciais(base, { revision: 1, entities: [triangulo] });
    const entrada = new EntradaCamera(a.acoes);
    entrada.definirFoco(true);
    entrada.definirLarguraViewport(100);
    entrada.definirAlturaViewport(100);
    expect(entrada.aoDuploClique({ clientX: 50, clientY: 50 })).toBe(true);
    entrada.aoQuadro(600);
    expect(a.camera().position).toEqual({ x: 0.25, y: 0.25, z: 3 });
    expect(a.camera().target).toEqual({ x: 0.25, y: 0.25, z: 0 });
  });

  it('duplo clique no céu não inventa alvo', () => {
    const a = acoesIniciais();
    const entrada = new EntradaCamera(a.acoes);
    entrada.definirFoco(true);
    expect(entrada.aoDuploClique({ clientX: 10, clientY: 10 })).toBe(false);
    expect(a.cameras).toHaveLength(0);
  });

  it('Ctrl+1…9 salva a pose e 1…9 volta a ela com a mesma pose', () => {
    const a = acoesIniciais();
    const salvas: Array<SceneCamera | undefined> = [];
    a.acoes.aoSalvarVista = (slot) => {
      salvas[slot] = a.camera();
    };
    a.acoes.vistaSalva = (slot) => salvas[slot] ?? null;
    const entrada = new EntradaCamera(a.acoes);
    entrada.definirFoco(true);
    const pose: SceneCamera = { ...CAMERA_TESTE, position: { x: 5, y: 6, z: 7 } };
    a.acoes.aoCamera(pose);
    expect(entrada.aoKeyDown(tecla('3', { ctrlKey: true }).evento)).toBe(true);
    expect(salvas[3]).toEqual(pose);
    a.acoes.aoCamera(CAMERA_TESTE);
    expect(entrada.aoKeyDown(tecla('3').evento)).toBe(true);
    entrada.aoQuadro(600);
    expect(a.camera()).toEqual(pose);
  });
});

describe('EntradaCamera — voo e mouse', () => {
  it('WASD move no voo com velocidade suavizada e PARA na hora ao soltar', () => {
    // premissa atualizada: sem inércia, a câmera para ao soltar (decisão do dono, 11/12; ver render-impl-decisoes.md)
    const a = acoesIniciais({ ...CAMERA_TESTE, target: { x: 13, y: -18, z: 10 } });
    const entrada = new EntradaCamera(a.acoes, 'fly');
    entrada.definirFoco(true);
    entrada.aoKeyDown(tecla('w').evento);
    entrada.aoQuadro(1000);
    expect(a.cameras).toHaveLength(1);
    expect(a.camera().position.x).toBeGreaterThan(CAMERA_TESTE.position.x);
    const antesDeSoltar = a.camera();
    entrada.aoKeyUp(tecla('w').evento);
    entrada.aoQuadro(16);
    expect(a.camera()).toEqual(antesDeSoltar);
    entrada.aoQuadro(1000);
    expect(a.camera()).toEqual(antesDeSoltar);
  });

  it('F5 preserva modo, velocidade base e pose (voo a 7 m/s e volta)', () => {
    const a = acoesIniciais({ ...CAMERA_TESTE, target: { x: 13, y: -18, z: 10 } });
    const entrada = new EntradaCamera(a.acoes, 'fly');
    entrada.definirFoco(true);
    entrada.definirVelocidadeBase(7);
    expect(entrada.velocidadeBase()).toBe(7);
    entrada.aoKeyDown(tecla('w').evento);
    entrada.aoQuadro(16);
    const cameraVoo = a.camera();

    entrada.definirModo('orbit');
    entrada.definirModo('fly');
    expect(entrada.modo()).toBe('fly');
    expect(entrada.velocidadeBase()).toBe(7);
    expect(a.camera()).toEqual(cameraVoo);

    entrada.aoKeyDown(tecla('w').evento);
    entrada.aoQuadro(1000);
    expect(a.camera().position.x - cameraVoo.position.x).toBeCloseTo(7, 6);
    entrada.aoKeyUp(tecla('w').evento);
  });

  it('Shift quadruplica e Alt reduz a velocidade; roda ajusta a base', () => {
    const a = acoesIniciais({ ...CAMERA_TESTE, target: { x: 13, y: -18, z: 10 } });
    const entrada = new EntradaCamera(a.acoes, 'fly');
    entrada.definirFoco(true);
    entrada.aoKeyDown(tecla('Shift', { shiftKey: true }).evento);
    entrada.aoKeyDown(tecla('w').evento);
    entrada.aoQuadro(1000);
    const rapido = Math.abs(a.camera().position.x - CAMERA_TESTE.position.x);
    expect(rapido).toBeGreaterThan(8);

    entrada.aoKeyUp(tecla('Shift').evento);
    entrada.aoRoda({ deltaY: -100 });
    expect(entrada.velocidadeBase()).toBeGreaterThan(3);
    entrada.aoRoda({ deltaY: 10_000 });
    expect(entrada.velocidadeBase()).toBeLessThan(3);
  });

  it('arrastar orbita/pan e roda dá zoom; no voo arrastar olha', () => {
    const a = acoesIniciais();
    const entrada = new EntradaCamera(a.acoes, 'orbit');
    entrada.aoPonteiroDown({ button: 0, clientX: 0, clientY: 0 });
    entrada.aoPonteiroMove({ button: 0, clientX: 40, clientY: 20 });
    entrada.aoPonteiroUp();
    expect(a.cameras).toHaveLength(1);
    expect(a.cameras[0]!.target).toEqual(CAMERA_TESTE.target);

    entrada.aoPonteiroDown({ button: 2, clientX: 0, clientY: 0 });
    entrada.aoPonteiroMove({ button: 2, clientX: 30, clientY: 30 });
    entrada.aoPonteiroUp();
    expect(a.cameras).toHaveLength(2);
    expect(a.cameras[1]!.target).not.toEqual(CAMERA_TESTE.target);

    const antesZoom = a.camera();
    entrada.aoRoda({ deltaY: 200 });
    expect(a.cameras).toHaveLength(3);
    expect(a.camera().position).not.toEqual(antesZoom.position);

    const voo = new EntradaCamera(a.acoes, 'fly');
    voo.definirFoco(true);
    voo.aoPonteiroDown({ button: 0, clientX: 0, clientY: 0 });
    voo.aoPonteiroMove({ button: 0, clientX: 50, clientY: 0 });
    voo.aoPonteiroUp();
    expect(a.cameras.at(-1)!.target).not.toEqual(CAMERA_TESTE.target);
  });

  it('arrasto da órbita solto PARA na hora (sem inércia)', () => {
    // premissa atualizada: sem inércia, a câmera para ao soltar (decisão do dono, 11/12; ver render-impl-decisoes.md)
    let agora = 0;
    const a = acoesIniciais();
    const entrada = new EntradaCamera(a.acoes, 'orbit', { agora: () => agora });
    entrada.definirFoco(true);
    entrada.aoPonteiroDown({ button: 0, clientX: 0, clientY: 0 });
    agora = 16;
    entrada.aoPonteiroMove({ button: 0, clientX: 40, clientY: 0 });
    entrada.aoPonteiroUp();
    const solta = a.camera();
    expect(a.cameras).toHaveLength(1);

    entrada.aoQuadro(16);
    for (let i = 0; i < 20; i += 1) entrada.aoQuadro(16);
    expect(a.cameras).toHaveLength(1);
    expect(a.camera().position).toEqual(solta.position);
  });

  it('setas na órbita fazem pan; + e - dão zoom', () => {
    const a = acoesIniciais();
    const entrada = new EntradaCamera(a.acoes, 'orbit');
    entrada.definirFoco(true);
    entrada.aoKeyDown(tecla('ArrowLeft').evento);
    expect(a.cameras).toHaveLength(1);
    const antes = a.camera();
    entrada.aoKeyDown(tecla('+').evento);
    expect(a.camera().position).not.toEqual(antes.position);
  });
});

describe('posse por módulo', () => {
  it('a lista de teclas de ferramenta cobre WASD e os atalhos da view', () => {
    for (const key of ['w', 'a', 's', 'd', 'q', 'e', 'f', 'p', 'g', '1', '2']) expect(TECLAS_FERRAMENTA.has(key)).toBe(true);
  });
});

describe('atalhos de céu — roteamento do ponteiro (W16c)', () => {
  const fases = () => {
    const registros: Array<[FaseCeu, TipoCeu, number]> = [];
    return {
      registros,
      aoCeu: (fase: FaseCeu, tipo: TipoCeu, px: number) => registros.push([fase, tipo, px]),
    };
  };

  it('Shift + botão direito não dispara olhar nem move a câmera', () => {
    const a = acoesIniciais();
    const f = fases();
    a.acoes.aoCeu = f.aoCeu;
    const entrada = new EntradaCamera(a.acoes, 'fly');
    entrada.definirFoco(true);
    entrada.aoPonteiroDown({ button: 2, clientX: 0, clientY: 0, shiftKey: true });
    entrada.aoPonteiroMove({ button: 2, clientX: 40, clientY: 10, shiftKey: true });
    entrada.aoPonteiroUp();
    expect(a.cameras).toHaveLength(0);
    expect(f.registros).toEqual([
      ['inicio', 'hora', 0],
      ['arrasto', 'hora', 40],
      ['fim', 'hora', 40],
    ]);
  });

  it('botão direito sozinho continua olhando no voo e deslocando na órbita', () => {
    const voo = acoesIniciais();
    const v = new EntradaCamera(voo.acoes, 'fly');
    v.definirFoco(true);
    v.aoPonteiroDown({ button: 2, clientX: 0, clientY: 0 });
    v.aoPonteiroMove({ button: 2, clientX: 30, clientY: 0 });
    v.aoPonteiroUp();
    expect(voo.cameras).toHaveLength(1);

    const orbita = acoesIniciais();
    const o = new EntradaCamera(orbita.acoes, 'orbit');
    o.definirFoco(true);
    o.aoPonteiroDown({ button: 2, clientX: 0, clientY: 0 });
    o.aoPonteiroMove({ button: 2, clientX: 30, clientY: 0 });
    o.aoPonteiroUp();
    expect(orbita.cameras).toHaveLength(1);
  });

  it('Ctrl+Shift escolhe a data; Alt+Shift não mexe no céu (norte só na Localização); na órbita o arrasto não dá pan', () => {
    const a = acoesIniciais();
    const f = fases();
    a.acoes.aoCeu = f.aoCeu;
    const entrada = new EntradaCamera(a.acoes, 'orbit');
    entrada.definirFoco(true);

    entrada.aoPonteiroDown({ button: 2, clientX: 0, clientY: 0, shiftKey: true, ctrlKey: true });
    entrada.aoPonteiroMove({ button: 2, clientX: -20, clientY: 0, shiftKey: true, ctrlKey: true });
    entrada.aoPonteiroUp();

    entrada.aoPonteiroDown({ button: 2, clientX: 0, clientY: 0, shiftKey: true, altKey: true });
    entrada.aoPonteiroMove({ button: 2, clientX: 50, clientY: 0, shiftKey: true, altKey: true });
    entrada.aoPonteiroUp();

    // Alt+Shift+direito virou arrasto comum de câmera (um passo), não gesto de céu.
    expect(a.cameras).toHaveLength(1);
    expect(f.registros).toEqual([
      ['inicio', 'data', 0],
      ['arrasto', 'data', -20],
      ['fim', 'data', -20],
    ]);
  });

  it('sem o callback de céu, Shift+direito mantém o comportamento antigo', () => {
    const a = acoesIniciais();
    const entrada = new EntradaCamera(a.acoes, 'fly');
    entrada.definirFoco(true);
    entrada.aoPonteiroDown({ button: 2, clientX: 0, clientY: 0, shiftKey: true });
    entrada.aoPonteiroMove({ button: 2, clientX: 40, clientY: 0, shiftKey: true });
    entrada.aoPonteiroUp();
    expect(a.cameras).toHaveLength(1);
  });
});


describe('EntradaCamera — eventos `render:input` da prévia nativa (r14/FP-10)', () => {
  const AREA = { x: 300, y: 40, width: 800, height: 600 };
  const base = { buttons: 0, shift: false, ctrl: false, alt: false, meta: false, deltaX: 0, deltaY: 0 };
  let relogio = 0;
  const entrada = (over: Partial<InputRenderNativo>): InputRenderNativo => {
    relogio += 16;
    return { kind: 'move', x: 0, y: 0, button: null, t: relogio, ...base, ...over };
  };

  /** Controlador de órbita com relógio fixo e a mesma câmera de partida. */
  function novo() {
    const a = acoesIniciais();
    const e = new EntradaCamera(a.acoes, 'orbit', { agora: () => 0 });
    e.definirFoco(true);
    return { a, e };
  }

  it('órbita (botão esquerdo): arrastar pelo `render:input` dá a mesma câmera do ponteiro no canvas', () => {
    const canvas = novo();
    const nativa = novo();
    const rep = criarRepassadorInput();
    const pontos = [[100, 100], [120, 90], [160, 70], [200, 60]] as const;
    canvas.e.aoPonteiroDown({ button: 0, clientX: AREA.x + 100, clientY: AREA.y + 100 });
    rep.repassar(nativa.e, entrada({ kind: 'down', button: 0, x: 100, y: 100 }), AREA);
    for (const [x, y] of pontos.slice(1)) {
      canvas.e.aoPonteiroMove({ button: 0, clientX: AREA.x + x, clientY: AREA.y + y });
      rep.repassar(nativa.e, entrada({ kind: 'move', x, y, buttons: 1 }), AREA);
    }
    canvas.e.aoPonteiroUp();
    rep.repassar(nativa.e, entrada({ kind: 'up', button: 0, x: 200, y: 60 }), AREA);
    expect(nativa.a.cameras.length).toBeGreaterThan(0);
    expect(nativa.a.camera()).toEqual(canvas.a.camera());
    expect(nativa.a.camera()).not.toEqual(CAMERA_TESTE);
  });

  it('pan (botão do meio) e zoom (roda) batem com o canvas', () => {
    const canvas = novo();
    const nativa = novo();
    const rep = criarRepassadorInput();
    canvas.e.aoPonteiroDown({ button: 1, clientX: AREA.x + 50, clientY: AREA.y + 50 });
    rep.repassar(nativa.e, entrada({ kind: 'down', button: 1, x: 50, y: 50 }), AREA);
    canvas.e.aoPonteiroMove({ button: 1, clientX: AREA.x + 90, clientY: AREA.y + 20 });
    rep.repassar(nativa.e, entrada({ kind: 'move', x: 90, y: 20, buttons: 4 }), AREA);
    canvas.e.aoPonteiroUp();
    rep.repassar(nativa.e, entrada({ kind: 'up', button: 1, x: 90, y: 20 }), AREA);
    expect(nativa.a.camera()).toEqual(canvas.a.camera());
    const depoisDoPan = nativa.a.cameras.length;
    expect(depoisDoPan).toBeGreaterThan(0);
    canvas.e.aoRoda({ deltaY: -100, clientX: AREA.x + 400, clientY: AREA.y + 300 });
    rep.repassar(nativa.e, entrada({ kind: 'wheel', x: 400, y: 300, deltaY: -100 }), AREA);
    expect(nativa.a.cameras.length).toBeGreaterThan(depoisDoPan);
    expect(nativa.a.camera()).toEqual(canvas.a.camera());
  });

  it('modificadores do payload chegam como no DOM (Shift+direito aciona o gesto de céu)', () => {
    const vistos: string[] = [];
    const a = acoesIniciais();
    const e = new EntradaCamera(
      { ...a.acoes, aoCeu: (fase: FaseCeu, tipo: TipoCeu, px: number) => vistos.push(`${fase}:${tipo}:${px}`) },
      'orbit',
    );
    e.definirFoco(true);
    const rep = criarRepassadorInput();
    rep.repassar(e, entrada({ kind: 'down', button: 2, x: 10, y: 10, shift: true }), AREA);
    rep.repassar(e, entrada({ kind: 'move', x: 40, y: 10, buttons: 2, shift: true }), AREA);
    rep.repassar(e, entrada({ kind: 'up', button: 2, x: 40, y: 10, shift: true }), AREA);
    expect(vistos[0]).toMatch(/^inicio:/);
    expect(vistos.some((v) => v.startsWith('arrasto:'))).toBe(true);
    expect(vistos[vistos.length - 1]).toMatch(/^fim:/);
  });

  it('um `move` sem botão no meio do arrasto fecha o gesto (release perdido)', () => {
    const { a, e } = novo();
    const rep = criarRepassadorInput();
    rep.repassar(e, entrada({ kind: 'down', button: 0, x: 100, y: 100 }), AREA);
    rep.repassar(e, entrada({ kind: 'move', x: 120, y: 100, buttons: 1 }), AREA);
    const girou = a.cameras.length;
    expect(girou).toBeGreaterThan(0);
    // Botão solto fora, sem `up`: o movimento seguinte vem com `buttons: 0` e não pode girar mais.
    rep.repassar(e, entrada({ kind: 'move', x: 200, y: 100, buttons: 0 }), AREA);
    rep.repassar(e, entrada({ kind: 'move', x: 260, y: 100, buttons: 0 }), AREA);
    expect(a.cameras.length).toBe(girou);
  });

  it('duplo clique: dois cliques próximos no tempo e no espaço chamam `aoDuploClique` no `up`', () => {
    const chamadas: Array<{ clientX: number; clientY: number }> = [];
    const alvo = {
      aoPonteiroDown: () => undefined,
      aoPonteiroMove: () => undefined,
      aoPonteiroUp: () => undefined,
      aoRoda: () => undefined,
      aoDuploClique: (ev: { clientX: number; clientY: number }) => {
        chamadas.push({ clientX: ev.clientX, clientY: ev.clientY });
        return true;
      },
    };
    const rep = criarRepassadorInput();
    const clicar = (t: number, x: number, y: number): void => {
      rep.repassar(alvo, entrada({ kind: 'down', button: 0, x, y, t }), AREA);
      rep.repassar(alvo, entrada({ kind: 'up', button: 0, x, y, t: t + 40 }), AREA);
    };
    clicar(1000, 100, 100);
    expect(chamadas).toHaveLength(0);
    clicar(1200, 102, 101);
    expect(chamadas).toEqual([{ clientX: AREA.x + 102, clientY: AREA.y + 101 }]);
    // Terceiro clique logo depois começa outra contagem (não é "triplo").
    clicar(1300, 102, 101);
    expect(chamadas).toHaveLength(1);
    // Longe, devagar ou com outro botão: nunca dupla.
    clicar(3000, 100, 100);
    clicar(3100, 200, 100);
    clicar(5000, 100, 100);
    clicar(5600, 100, 100);
    expect(chamadas).toHaveLength(1);
  });
});
