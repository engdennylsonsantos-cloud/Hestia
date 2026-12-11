import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEmptyProject, unitsOf } from '@hestia/model';
import { ATRASO_CARTAO_MS, cartaoDoTipo, criarControleAtraso, estatisticasCartao, limparCacheCartao } from './cartaoTipos.ts';

/**
 * Cartão do tipo (decisão do dono, 11/12): abre só depois da parada do ponteiro, gera as vistas no mesmo caminho do
 * diálogo Editar tipo e guarda no cache. A lista lê só os campos; a geração começa no cartão.
 */
const p = createEmptyProject();
const units = unitsOf(p);
const porta = p.openingTypes.ot_p80!;

beforeEach(() => limparCacheCartao());
afterEach(() => vi.useRealTimers());

describe('atraso do ponteiro', () => {
  it('não abre antes de ~1,5 s e abre quando o atraso vence', () => {
    vi.useFakeTimers();
    const abertos: string[] = [];
    const controle = criarControleAtraso((v: string) => abertos.push(v));
    expect(ATRASO_CARTAO_MS).toBe(1500);
    controle.agendar('porta');
    vi.advanceTimersByTime(1499);
    expect(abertos).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(abertos).toEqual(['porta']);
  });

  it('cancelar desarma o pedido pendente e um novo agendamento substitui o anterior', () => {
    vi.useFakeTimers();
    const abertos: string[] = [];
    const controle = criarControleAtraso((v: string) => abertos.push(v));
    controle.agendar('porta');
    controle.cancelar();
    vi.advanceTimersByTime(3000);
    expect(abertos).toEqual([]);

    controle.agendar('antiga');
    vi.advanceTimersByTime(1000);
    controle.agendar('janela');
    vi.advanceTimersByTime(1500);
    expect(abertos).toEqual(['janela']);
  });
});

describe('cartão do tipo', () => {
  it('monta a elevação, a planta, o corte e o 3D, com parâmetros e descrição', () => {
    const cartao = cartaoDoTipo({ kind: 'door', type: porta, materials: p.materials }, 'pt', units);
    expect(cartao.vistas.map((v) => v.id)).toEqual(['elevation', 'plan', 'section', '3d']);
    for (const vista of cartao.vistas) {
      expect(vista.svg, vista.id).toContain('<svg');
      expect(vista.svg, vista.id).toContain('<path');
    }
    expect(cartao.vistas.find((v) => v.id === '3d')!.svg).toContain('viewBox="0 0 340 210"');
    expect(cartao.linhas[0]).toEqual({ rotulo: 'L×A', valor: '80 × 210 cm' });
    expect(cartao.descricao).toBe('');
  });

  it('gera as imagens uma vez e reusa o mesmo cartão no cache', () => {
    const primeiro = cartaoDoTipo({ kind: 'door', type: porta, materials: p.materials }, 'pt', units);
    expect(estatisticasCartao()).toEqual({ geracoes: 1, entradas: 1 });
    const segundo = cartaoDoTipo({ kind: 'door', type: porta, materials: p.materials }, 'pt', units);
    expect(segundo).toBe(primeiro);
    expect(estatisticasCartao()).toEqual({ geracoes: 1, entradas: 1 });
  });

  it('idioma e unidades diferentes são entradas diferentes do cache', () => {
    cartaoDoTipo({ kind: 'door', type: porta, materials: p.materials }, 'pt', units);
    cartaoDoTipo({ kind: 'door', type: porta, materials: p.materials }, 'en', unitsOf(p, 'en'));
    expect(estatisticasCartao()).toEqual({ geracoes: 2, entradas: 2 });
  });

  it('tipo sem vistas próprias ainda traz imagem, parâmetros e descrição', () => {
    const cartao = cartaoDoTipo({ kind: 'wall', type: p.wallTypes.wt_alv14!, materials: p.materials }, 'pt', units);
    expect(cartao.vistas).toEqual([]);
    expect(cartao.linhas.length).toBe(2);
    expect(cartao.descricao.length).toBeGreaterThan(0);
  });
});

describe('ligação com a lista (fonte)', () => {
  const fonte = readFileSync(new URL('./TypeSelector.tsx', import.meta.url), 'utf8');

  it('arma o cartão no item e no botão, e o esconde ao sair e com Esc', () => {
    expect(fonte).toContain('onMouseEnter={(e) => agendarCartao');
    expect(fonte).toContain('onMouseEnter={(e) => {');
    expect(fonte).toContain('onMouseLeave={esconderCartao}');
    expect(fonte).toContain("e.key !== 'Escape'");
    expect(fonte).toContain('cartaoDoTipo(pedido.option.subject');
  });
});
