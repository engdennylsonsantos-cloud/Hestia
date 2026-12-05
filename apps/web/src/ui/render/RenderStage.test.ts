/**
 * Testes do palco/HUD Render (F1.14, esqueleto) — props, HUD e ausência de CSS inline.
 *
 * O repositório roda no ambiente `node` e só coleta `*.test.ts`, então o markup é conferido com
 * `react-dom/server`: interessa o contrato público (canvas no buffer real, HUD, ganchos, classes),
 * não pixels. A folha `renderView.css` é da F1.13; aqui garantimos que nada usa `style=`.
 */

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { RenderCamera } from '@hestia/plugin-api';
import type { QuadroPrevia } from '../../render/preview/channel.ts';
import type { ViewportRect } from '../../render/viewport/useViewportRect.ts';
import { definirHostNativo, definirRenderNativoParaTeste } from '../../editor/recursos.ts';
import { definirNativo, limparNativo } from '../../editor/renderView.ts';
import { CAMERA_TESTE } from '../../render/session/testkit.ts';
import {
  assinarEventosNativos,
  type InputRenderNativo,
  type OuvintesEventosNativos,
} from '../../render/nativo/eventosNativos.ts';
import {
  EntradaCamera,
  type AcoesEntradaCamera,
  type AlvoCamera,
  type JanelaCamera,
} from '../../render/camera/input.ts';
import type { RenderNavMode } from '../../render/session/types.ts';
import { RenderHud, DICAS_PADRAO, formatarFps, formatarResolucao, type RenderHudProps } from './RenderHud.tsx';
import {
  RenderStage,
  aplicarVisibilidade,
  apresentadorParaStage,
  criarEnvioRetanguloPalco,
  criarGanchosStage,
  alvoQuadroNativo,
  criarPonteEventosNativos,
  type AlvoPonteNativa,
  type MontarEntradaCamera,
  type RenderStageCapacidades,
  type RenderStageProps,
  type RenderStageSessao,
} from './RenderStage.tsx';

const CAMERA: RenderCamera = {
  projection: 'perspective',
  target: { x: 0, y: 0, z: 0 },
  position: { x: 10, y: -10, z: 5 },
  up: { x: 0, y: 0, z: 1 },
  fovY: Math.PI / 3,
  orthoHeight: 10,
  near: 0.05,
  far: 5_000,
};

const sessao = (): RenderStageSessao => ({
  primeiroFrameApresentado: vi.fn(),
  definirCamera: vi.fn(),
  cameraAtual: vi.fn(() => CAMERA),
  cameraInicialDaSessao: vi.fn(() => CAMERA),
  caixaDaCenaAtual: vi.fn(() => null),
  definirModo: vi.fn(),
});

const capacidades = (over: Partial<RenderStageCapacidades> = {}): RenderStageCapacidades => ({
  perfil: 'desktop',
  previa: 'shm',
  largura: 1920,
  altura: 1080,
  features: ['mesh.inline', 'material.metalness'],
  webgpu: true,
  ...over,
});

const hud = (over: Partial<RenderHudProps> = {}): RenderHudProps => ({
  modo: 'orbit',
  fps: 32.4,
  largura: 1920,
  altura: 1080,
  backend: 'nativo',
  ...over,
});

const stage = (over: Partial<RenderStageProps> = {}): RenderStageProps => ({
  sessao: sessao(),
  capacidades: capacidades(),
  hud: hud(),
  ...over,
});

const markupStage = (over: Partial<RenderStageProps> = {}): string =>
  renderToStaticMarkup(createElement(RenderStage, stage(over)));

const markupHud = (over: Partial<RenderHudProps> = {}): string =>
  renderToStaticMarkup(createElement(RenderHud, hud(over)));

/** Markup do `<button>` com este `aria-label` (vazio se não existir). */
const buttonOf = (markup: string, label: string): string => {
  const start = markup.indexOf(`aria-label="${label}"`);
  if (start < 0) return '';
  const begin = markup.lastIndexOf('<button', start);
  return markup.slice(begin, markup.indexOf('</button>', start) + '</button>'.length);
};

describe('RenderStage — canvas no buffer real e capacidades', () => {
  it('renderiza o palco com canvas 1920×1080 (não o tamanho CSS) e focável', () => {
    const markup = markupStage();
    expect(markup).toContain('class="rv-stage"');
    expect(markup).toContain('class="rv-canvas"');
    expect(markup).toContain('width="1920"');
    expect(markup).toContain('height="1080"');
    expect(markup).toContain('tabindex="0"');
    expect(markup).toContain('aria-label="Prévia de renderização ao vivo"');
  });

  it('anuncia perfil, canal de prévia e WebGPU sem abrir canal por conta própria', () => {
    const markup = markupStage();
    expect(markup).toContain('data-perfil="desktop"');
    expect(markup).toContain('data-previa="shm"');
    expect(markup).toContain('data-webgpu="true"');

    const web = markupStage({ capacidades: capacidades({ perfil: 'web', previa: 'none', webgpu: false }) });
    expect(web).toContain('data-perfil="web"');
    expect(web).toContain('data-previa="none"');
    expect(web).toContain('data-webgpu="false"');
  });

  it('aceita fonte de prévia e ações sem mudar o contrato da F1.13', () => {
    const markup = markupStage({
      capacidades: capacidades({ previa: 'ws' }),
      previa: { nomeShm: null, aoMudancaCanal: vi.fn() },
      acoes: { aoPausar: vi.fn(), aoGaleria: vi.fn(), aoCapturar: vi.fn(), aoAjuda: vi.fn() },
    });
    expect(markup).toContain('data-canal="ws"');
    expect(buttonOf(markup, 'Pausar prévia')).not.toContain('disabled');
    expect(buttonOf(markup, 'Abrir galeria de renderização')).not.toContain('disabled');
    expect(buttonOf(markup, 'Capturar imagem')).not.toContain('disabled');
  });

  it('não tem CSS inline nem estilo calculado — só classes rv-*', () => {
    expect(markupStage()).not.toMatch(/\sstyle=/);
    expect(markupStage()).not.toMatch(/\sstyle="true"/);
  });

  it('publica as ações do HUD no canto direito e o chip de orientação (M4/M5)', () => {
    const markup = markupStage({ acoes: { aoPausar: vi.fn(), aoGaleria: vi.fn(), aoCapturar: vi.fn() } });
    expect(markup).toContain('class="rv-hud-acoes"');
    expect(markup).toContain('class="rv-chip"');
    expect(markup).toContain('aria-label="Norte"');
  });
});

describe('RenderStage — HUD composto com props da F1.13', () => {
  it('mostra modo, resolução, fps e backend na linha de estado', () => {
    const markup = markupStage();
    expect(markup).toContain('class="rv-hud"');
    expect(markup).toContain('Órbita');
    expect(markup).toContain('1920×1080');
    // SSR/montagem não tem frame desenhado: o fps é medido, então começa em 0 (não herda valor fake).
    expect(markup).toContain('0 fps');
    expect(markup).toContain('Nativo');
  });

  it('aceita dicas explícitas e velocidade no modo Voo', () => {
    const markup = markupStage({
      hud: hud({ modo: 'fly', velocidade: 2.25, dicas: { contexto: 'dica-contexto-x', atalhos: 'atalhos-y' } }),
    });
    expect(markup).toContain('Voo');
    expect(markup).toContain('2,3 m/s');
    expect(markup).toContain('dica-contexto-x');
    expect(markup).toContain('atalhos-y');
  });
});

describe('RenderHud — dicas, repouso e botões', () => {
  it('usa as dicas padrão do modo quando nenhuma é passada', () => {
    const orbita = markupHud();
    expect(orbita).toContain(DICAS_PADRAO.orbit.contexto);
    expect(orbita).toContain(DICAS_PADRAO.orbit.atalhos);

    const voo = markupHud({ modo: 'fly' });
    expect(voo).toContain(DICAS_PADRAO.fly.contexto);
  });

  it('r12/FP-09: HUD e ações levam data-sobre-render (oclusores interinos da prévia nativa)', () => {
    const html = markupHud();
    expect(html).toContain('class="rv-hud" data-sobre-render=""');
    expect(html).toContain('class="rv-hud-acoes" data-sobre-render=""');
  });

  it('esconde as linhas 2–3 em repouso, mantendo a linha de estado', () => {
    const markup = markupHud({ dicasVisiveis: false });
    expect(markup).toContain('class="rv-hud-estado"');
    expect(markup).not.toContain('class="rv-hud-dica"');
    expect(markup).not.toContain('class="rv-hud-atalhos"');
  });

  it('W28-C2: o indicador de navegação diz Caminhada ou Voo e some na órbita', () => {
    const caminhada = markupHud({ modo: 'caminhada' });
    expect(caminhada).toContain('data-navegacao="caminhada"');
    expect(caminhada).toContain('title="Espaço alterna voo e caminhada"');
    const livre = markupHud({ modo: 'livre' });
    expect(livre).toContain('data-navegacao="voo"');
    expect(markupHud({ modo: 'orbit' })).not.toContain('rv-hud-navegacao');
  });

  it('pausar/retomar troca rótulo e aria-pressed; captura bloqueada explica o motivo', () => {
    const pausado = markupHud({ pausado: true, onPausar: vi.fn(), onGaleria: vi.fn() });
    const retomar = buttonOf(pausado, 'Retomar prévia');
    expect(retomar).toContain('aria-pressed="true"');
    expect(retomar).not.toContain('disabled');

    const captura = buttonOf(markupHud({ capturaBloqueada: 'Backend preparando', onCapturar: vi.fn() }), 'Capturar imagem');
    expect(captura).toContain('disabled');
    expect(captura).toContain('title="Backend preparando"');
  });

  it('sem callbacks, os botões ficam desabilitados (nenhuma ação implícita)', () => {
    const markup = markupHud();
    expect(buttonOf(markup, 'Pausar prévia')).toContain('disabled');
    expect(buttonOf(markup, 'Abrir galeria de renderização')).toContain('disabled');
    expect(buttonOf(markup, 'Capturar imagem')).toContain('disabled');
  });
});

describe('visibilidade da aba', () => {
  it('ocultar pausa; voltar retoma só quando não há pausa do usuário (M1)', () => {
    const efeitos = {
      pausar: vi.fn(),
      retomar: vi.fn(),
      abaOculta: vi.fn(),
      abaVisivel: vi.fn(),
    };

    aplicarVisibilidade(true, false, efeitos);
    expect(efeitos.pausar).toHaveBeenCalledTimes(1);
    expect(efeitos.abaOculta).toHaveBeenCalledTimes(1);
    expect(efeitos.retomar).not.toHaveBeenCalled();

    efeitos.pausar.mockClear();
    aplicarVisibilidade(false, true, efeitos);
    expect(efeitos.retomar).not.toHaveBeenCalled();
    expect(efeitos.abaVisivel).toHaveBeenCalledTimes(1);

    aplicarVisibilidade(false, false, efeitos);
    expect(efeitos.retomar).toHaveBeenCalledTimes(1);
  });
});

describe('ganchos do palco', () => {
  it('primeiroFrameApresentado e definirCamera delegam à sessão', () => {
    const alvo = sessao();
    const ganchos = criarGanchosStage(alvo);

    ganchos.primeiroFrameApresentado();
    expect(alvo.primeiroFrameApresentado).toHaveBeenCalledTimes(1);

    ganchos.definirCamera(CAMERA);
    expect(alvo.definirCamera).toHaveBeenCalledWith(CAMERA);
  });

  it('montarEntradaCamera delega à fábrica injetada com alvo, janela, ações e modo', () => {
    const criada = { desmontar: vi.fn() } as unknown as EntradaCamera;
    const montar = vi.fn<MontarEntradaCamera>(() => criada);
    const ganchos = criarGanchosStage(sessao(), { montarEntrada: montar });

    const alvo = { addEventListener: vi.fn() } as unknown as AlvoCamera;
    const janela = { addEventListener: vi.fn() } as unknown as JanelaCamera;
    const acoes = {} as AcoesEntradaCamera;

    const entrada = ganchos.montarEntradaCamera(alvo, janela, acoes, 'fly');
    expect(montar).toHaveBeenCalledWith(alvo, janela, acoes, 'fly');
    expect(entrada).toBe(criada);
  });

  it('apresentarQuadro entrega o frame externo (web/F1.17) sem abrir canal', () => {
    const externo = vi.fn();
    const ganchos = criarGanchosStage(sessao(), { apresentarQuadro: externo });
    const quadro = { frameId: 1, width: 1, height: 1, stride: 4, format: 'rgba8', colorSpace: 'srgb', pixels: new Uint8Array(4) } as QuadroPrevia;
    ganchos.apresentarQuadro(quadro);
    expect(externo).toHaveBeenCalledWith(quadro);
    expect(ganchos.primeiroFrameApresentado).toBeTypeOf('function');
  });
});

describe('formatação do HUD', () => {
  it('resolução usa o sinal × e não aceita valor inválido', () => {
    expect(formatarResolucao(1920, 1080)).toBe('1920×1080');
    expect(formatarResolucao(Number.NaN, -1)).toBe('0×0');
  });

  it('fps é inteiro e nunca vira NaN', () => {
    expect(formatarFps(32.4)).toBe('32 fps');
    expect(formatarFps(Number.NaN)).toBe('0 fps');
  });
});


describe('web sem WebGPU e motivo da prévia (M1/M2)', () => {
  it('M1: `web` com `webgpu: false` não cria Canvas2D — a fábrica nem é chamada', () => {
    const criar = vi.fn(() => ({ desenhar: () => true, redimensionar: () => undefined, destruir: () => undefined, descricao: 'teste' }));
    expect(apresentadorParaStage({ perfil: 'web', webgpu: false }, criar)).toBeNull();
    expect(criar).not.toHaveBeenCalled();
    expect(apresentadorParaStage({ perfil: 'web', webgpu: true }, criar)).not.toBeNull();
    expect(apresentadorParaStage({ perfil: 'desktop', webgpu: false }, criar)).not.toBeNull();
    expect(criar).toHaveBeenCalledTimes(2);
  });

  it('M2: o motivo do fallback aparece no palco para suporte/DV-71', () => {
    expect(markupStage({ capacidades: capacidades({ previa: 'ws', motivoPrevia: 'shm_sem_nome' }) })).toContain('data-motivo-previa="shm_sem_nome"');
    expect(markupStage({ capacidades: capacidades({ previa: 'ws' }) })).not.toContain('data-motivo-previa');
  });
});

// r05 — a interface usa a área nativa quando a opção `renderNativo()` está ligada.
describe('RenderStage — render nativo (r05; barra da r12)', () => {
  afterEach(() => {
    definirRenderNativoParaTeste(null);
    limparNativo();
  });

  it('opção desligada (padrão): canvas e apresentador intactos, sem área reservada', () => {
    const markup = markupStage();
    expect(markup).toContain('<canvas class="rv-canvas"');
    expect(markup).not.toContain('arn-area');
    expect(markup).not.toContain('data-render-nativo');
    // O palco web/canvas mantém o HUD flutuante (a barra é só do nativo).
    expect(markup).toContain('class="rv-hud"');
    expect(markup).not.toContain('bpn-barra');
  });

  it('opção ligada mas host que subiu o sidecar (nativo=false): o palco volta ao canvas e ao HUD flutuante', () => {
    definirRenderNativoParaTeste(true);
    definirHostNativo(false);
    const markup = markupStage();
    expect(markup).toContain('<canvas class="rv-canvas"');
    expect(markup).not.toContain('arn-area');
    expect(markup).not.toContain('data-render-nativo');
    expect(markup).toContain('class="rv-hud"');
  });

  it('opção ligada: AreaRenderNativa no lugar do canvas, sem apresentador e sem .rv-hud sobre a área', () => {
    definirRenderNativoParaTeste(true);
    const markup = markupStage();
    expect(markup).not.toContain('<canvas');
    expect(markup).toContain('<div class="arn-area"');
    expect(markup).toContain('Interativo · 0 amostras · 0 fps');
    expect(markup).toContain('data-render-nativo="true"');
    // r12/FP-08: botões e indicadores saem do retângulo — vão para a barra, abaixo da área.
    expect(markup).not.toContain('class="rv-hud"');
    expect(markup).not.toContain('rv-hud-acoes');
    expect(markup).toContain('class="bpn-barra"');
    expect(markup).toContain('aria-label="Barra do palco"');
    // r12/FP-09: o que ainda cobre a área leva o marcador de oclusor (chip, dicas).
    expect(markup).toContain('class="rv-chip" data-sobre-render=""');
    expect(markup).toContain('class="rv-dicas" data-sobre-render=""');
    expect(markup).not.toMatch(/\sstyle=/);
  });

  it('r12/FP-07: com nativo ligado, a barra e a área mostram o fps do store, não 0', () => {
    definirRenderNativoParaTeste(true);
    definirNativo({
      estado: { mode: 'refining', samples: 320, targetSamples: 1024 },
      stats: { fps: 59.4, frameMs: 16.8, gpuMs: 12.3, renderScale: 0.75, width: 1440, height: 810 },
    });
    const markup = markupStage();
    expect(markup).toContain(
      'Refinando · 320/1024 amostras · 59 fps · 16,8 ms · GPU 12,3 ms · 75% · Nível Equilibrada',
    );
    // A área reservada lê o mesmo store (r12/FP-07), não o default zerado.
    expect(markup).toContain('Refinando · 320/1024 amostras · 59 fps');
    expect(markup).not.toContain('0 fps');
  });

  it('r12/FP-07: no nativo, a geometria do overlay de caminho vem do render:stats', () => {
    definirRenderNativoParaTeste(true);
    definirNativo({ stats: { fps: 30, frameMs: 33.3, gpuMs: null, renderScale: 1, width: 1440, height: 810 } });
    const markup = markupStage({
      cameraPath: {
        keyframes: [
          { slot: 1, timestampS: 0, durationS: 1, transition: 'cut', animateHour: false, camera: CAMERA },
        ],
      },
    });
    expect(markup).toContain('viewBox="0 0 1440 810"');
    expect(markup).toContain('class="rv-cam-path-overlay" data-sobre-render=""');
  });

  it('criarEnvioRetanguloPalco manda cada retângulo, literal, ao enviador injetado', () => {
    const rect: ViewportRect = {
      x: 12,
      y: 140,
      width: 900,
      height: 520,
      scale: 2,
      visible: true,
      occluders: [{ x: 12, y: 140, width: 200, height: 30 }],
    };
    const enviar = vi.fn();
    criarEnvioRetanguloPalco(enviar)(rect);
    expect(enviar).toHaveBeenCalledTimes(1);
    expect(enviar).toHaveBeenCalledWith(rect);
  });

  it('falha do envio (síncrona ou rejeição) nunca vira erro não tratado na interface', async () => {
    const rect: ViewportRect = { x: 0, y: 0, width: 800, height: 600, scale: 1, visible: true, occluders: [] };
    expect(() =>
      criarEnvioRetanguloPalco(() => {
        throw new Error('comando ausente');
      })(rect),
    ).not.toThrow();
    const rejeita = vi.fn(async () => {
      throw new Error('janela fechando');
    });
    criarEnvioRetanguloPalco(rejeita)(rect);
    await Promise.resolve();
    await Promise.resolve();
    expect(rejeita).toHaveBeenCalledTimes(1);
    // Fora do Tauri o enviador padrão (`enviarViewportRect`) é no-op silencioso.
    expect(() => criarEnvioRetanguloPalco()(rect)).not.toThrow();
  });
});

// r09 — a ponte dos eventos da prévia nativa (state/stats no store, input na entrada de câmera).
describe('RenderStage — ponte de eventos nativos (r09)', () => {
  afterEach(() => {
    definirRenderNativoParaTeste(null);
    limparNativo();
  });

  const RECT: ViewportRect = {
    x: 12,
    y: 140,
    width: 900,
    height: 520,
    scale: 2,
    visible: true,
    occluders: [],
  };

  const espiaoEntrada = () => ({
    aoPonteiroDown: vi.fn(),
    aoPonteiroMove: vi.fn(),
    aoPonteiroUp: vi.fn(),
    aoRoda: vi.fn(),
  });

  const input = (over: Partial<InputRenderNativo> = {}): InputRenderNativo => ({
    kind: 'down',
    x: 100,
    y: 50,
    button: 0,
    buttons: 1,
    shift: false,
    ctrl: false,
    alt: false,
    meta: false,
    deltaX: 0,
    deltaY: 0,
    t: 0,
    ...over,
  });

  /** Monta a ponte com `assinar` falso: espia os ouvintes capturados e o que o palco viu. */
  function ponte(over: { rect?: ViewportRect | null; entradaNula?: boolean; entrada?: EntradaCamera } = {}) {
    const captured: { ouvintes?: OuvintesEventosNativos } = {};
    const cancelar = vi.fn();
    const espiao = espiaoEntrada();
    const entradaReal = over.entrada ?? (espiao as unknown as EntradaCamera);
    const visto: { estados: string[]; stats: unknown[] } = { estados: [], stats: [] };
    const alvo: AlvoPonteNativa = {
      entrada: over.entradaNula ? () => null : () => entradaReal,
      retangulo: () => (over.rect === undefined ? RECT : over.rect),
      aoEstado: (estado, amostras, amAlvo) => visto.estados.push(`${estado}:${amostras}/${amAlvo}`),
      aoStats: (stats) => visto.stats.push(stats),
    };
    const devolver = criarPonteEventosNativos(alvo, (ouvintes) => {
      captured.ouvintes = ouvintes;
      return cancelar;
    });
    return {
      ouvintes: captured.ouvintes as Required<OuvintesEventosNativos>,
      espiao,
      visto,
      cancelar,
      devolver,
    };
  }

  it('render:state vai ao HUD da área (modo, amostras/alvo)', () => {
    const p = ponte();
    p.ouvintes.onState({ mode: 'refining', samples: 320, targetSamples: 1024 });
    p.ouvintes.onState({ mode: 'converged', samples: 1024, targetSamples: 1024 });
    expect(p.visto.estados).toEqual(['refining:320/1024', 'converged:1024/1024']);
  });

  it('render:stats chega ao palco com as medidas do tique', () => {
    const p = ponte();
    p.ouvintes.onStats({ fps: 59.9, frameMs: 16.7, gpuMs: null, renderScale: 1, width: 1280, height: 720 });
    expect(p.visto.stats).toEqual([{ fps: 59.9, frameMs: 16.7, gpuMs: null, renderScale: 1, width: 1280, height: 720 }]);
  });

  it('down/move/up/wheel caem nos handlers do controlador com coordenadas da janela', () => {
    const p = ponte();
    p.ouvintes.onInput(input({ kind: 'down', x: 100, y: 50 }));
    expect(p.espiao.aoPonteiroDown).toHaveBeenCalledWith(expect.objectContaining({ button: 0, clientX: 112, clientY: 190 }));
    p.ouvintes.onInput(input({ kind: 'move', x: 160, y: 55, button: null }));
    expect(p.espiao.aoPonteiroMove).toHaveBeenCalledWith(expect.objectContaining({ button: -1, clientX: 172, clientY: 195 }));
    p.ouvintes.onInput(input({ kind: 'up', x: 160, y: 55 }));
    expect(p.espiao.aoPonteiroUp).toHaveBeenCalledWith(expect.objectContaining({ clientX: 172, clientY: 195 }));
    p.ouvintes.onInput(input({ kind: 'wheel', x: 300, y: 200, button: null, deltaY: -100 }));
    expect(p.espiao.aoRoda).toHaveBeenCalledWith({ deltaY: -100, clientX: 312, clientY: 340 });
  });

  it('sem retângulo ou sem entrada montada, o input é descartado sem erro', () => {
    const semRect = ponte({ rect: null });
    expect(() => semRect.ouvintes.onInput(input())).not.toThrow();
    expect(semRect.espiao.aoPonteiroDown).not.toHaveBeenCalled();
    const semEntrada = ponte({ entradaNula: true });
    expect(() => semEntrada.ouvintes.onInput(input())).not.toThrow();
  });

  it('r14/FP-12: quem intercepta o clique (conta-gotas) consome o down; move/up/roda seguem', () => {
    const consumidos: string[] = [];
    const captured: { ouvintes?: OuvintesEventosNativos } = {};
    const espiao = espiaoEntrada();
    const alvo: AlvoPonteNativa = {
      entrada: () => espiao as unknown as EntradaCamera,
      retangulo: () => RECT,
      aoEstado: () => undefined,
      aoStats: () => undefined,
      interceptar: (evento, area) => {
        if (evento.kind !== 'down') return false;
        consumidos.push(`${evento.x}/${area.width}`);
        return true;
      },
    };
    criarPonteEventosNativos(alvo, (ouvintes) => {
      captured.ouvintes = ouvintes;
      return () => undefined;
    });
    captured.ouvintes?.onInput?.(input({ kind: 'down', x: 100, y: 50 }));
    expect(consumidos).toEqual(['100/' + RECT.width]);
    expect(espiao.aoPonteiroDown).not.toHaveBeenCalled();
    captured.ouvintes?.onInput?.(input({ kind: 'move', x: 110, y: 50 }));
    captured.ouvintes?.onInput?.(input({ kind: 'wheel', x: 110, y: 50, button: null, deltaY: 100 }));
    expect(espiao.aoPonteiroMove).toHaveBeenCalledTimes(1);
    expect(espiao.aoRoda).toHaveBeenCalledTimes(1);
  });

  it('r14/FP-10: duplo clique pelo host chega à entrada como `aoDuploClique` no segundo up', () => {
    const p = ponte();
    const dupla = vi.fn(() => true);
    (p.espiao as unknown as { aoDuploClique: typeof dupla }).aoDuploClique = dupla;
    p.ouvintes.onInput(input({ kind: 'down', x: 100, y: 50, t: 1000 }));
    p.ouvintes.onInput(input({ kind: 'up', x: 100, y: 50, t: 1040 }));
    p.ouvintes.onInput(input({ kind: 'down', x: 101, y: 50, t: 1200 }));
    expect(dupla).not.toHaveBeenCalled();
    p.ouvintes.onInput(input({ kind: 'up', x: 101, y: 50, t: 1240 }));
    expect(dupla).toHaveBeenCalledWith({ clientX: 113, clientY: 190 });
  });

  it('primeiro frame nativo: render:state e render:stats chamam `aoQuadro` (sem canvas, é o único sinal de frame)', () => {
    const captured: { ouvintes?: OuvintesEventosNativos } = {};
    const sessao = { primeiroFrameApresentado: vi.fn() };
    criarPonteEventosNativos(
      {
        entrada: () => null,
        retangulo: () => null,
        aoEstado: () => undefined,
        aoStats: () => undefined,
        ...alvoQuadroNativo(() => sessao),
      },
      (ouvintes) => {
        captured.ouvintes = ouvintes;
        return () => undefined;
      },
    );
    expect(sessao.primeiroFrameApresentado).not.toHaveBeenCalled();
    captured.ouvintes?.onState?.({ mode: 'interactive', samples: 1, targetSamples: 64 });
    expect(sessao.primeiroFrameApresentado).toHaveBeenCalledTimes(1);
    captured.ouvintes?.onStats?.({ fps: 30, frameMs: 33, gpuMs: null, renderScale: 1, width: 800, height: 450 });
    expect(sessao.primeiroFrameApresentado).toHaveBeenCalledTimes(2);
    // `input` não é frame.
    captured.ouvintes?.onInput?.(input({ kind: 'move', x: 1, y: 1, button: null }));
    expect(sessao.primeiroFrameApresentado).toHaveBeenCalledTimes(2);
  });

  it('o cancelamento devolvido pela ponte é o do host', () => {
    const p = ponte();
    p.devolver();
    expect(p.cancelar).toHaveBeenCalledTimes(1);
  });

  it('o controlador real de câmera orbita e dá zoom com o input repassado (sem lógica nova)', () => {
    const cameras: unknown[] = [];
    const acoes: AcoesEntradaCamera = {
      camera: () => CAMERA_TESTE,
      modo: (): RenderNavMode => 'orbit',
      cameraInicial: () => CAMERA_TESTE,
      caixa: () => null,
      aoCamera: (camera) => cameras.push(camera),
      aoModo: () => undefined,
      aoPausar: () => undefined,
      aoGaleria: () => undefined,
      aoCapturar: () => undefined,
      aoAjuda: () => undefined,
      aoEscapar: () => undefined,
    };
    const real = new EntradaCamera(acoes, 'orbit');
    const p = ponte({ entrada: real });
    p.ouvintes.onInput(input({ kind: 'down', x: 100, y: 50 }));
    expect(cameras).toHaveLength(0);
    p.ouvintes.onInput(input({ kind: 'move', x: 160, y: 50, button: null }));
    expect(cameras).toHaveLength(1);
    p.ouvintes.onInput(input({ kind: 'wheel', x: 160, y: 50, button: null, deltaY: 100 }));
    expect(cameras).toHaveLength(2);
    p.ouvintes.onInput(input({ kind: 'up', x: 160, y: 50 }));
    p.ouvintes.onInput(input({ kind: 'leave', x: 160, y: 50, button: null }));
    expect(cameras).toHaveLength(2);
    real.desmontar();
  });

  it('fora do Tauri a ponte padrão não assina nada (opção desligada não muda nada)', () => {
    const visto: string[] = [];
    const alvo: AlvoPonteNativa = {
      entrada: () => null,
      retangulo: () => RECT,
      aoEstado: (estado) => visto.push(estado),
      aoStats: () => visto.push('stats'),
    };
    const devolver = criarPonteEventosNativos(alvo);
    expect(typeof devolver).toBe('function');
    expect(() => devolver()).not.toThrow();
    expect(visto).toEqual([]);
    // A assinatura padrão fora da casca é no-op — nada de ouvintes nem de erro.
    expect(() => assinarEventosNativos({ onInput: vi.fn() })).not.toThrow();
  });

  it('opção ligada: o div da área é focável (a entrada de câmera monta nele)', () => {
    definirRenderNativoParaTeste(true);
    expect(markupStage()).toContain('tabindex="0"');
  });
});
