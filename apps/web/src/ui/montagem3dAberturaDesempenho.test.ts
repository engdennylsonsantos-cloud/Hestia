import { describe, expect, it } from 'vitest';
import { LevelResolveCache } from '@hestia/engine';
import { projetoComPavimentos } from '@hestia/engine/src/worker/fixturePavimentos.ts';
import type { ResolvedLevel } from '@hestia/engine';
import type { Id, Project } from '@hestia/model';
import type { Scene3DOptions } from '@hestia/render';
import { LOTE_MAXIMO, Montagem3dProgressiva, type CenaMontagem, type FonteNiveis } from './montagem3dProgressiva.ts';

const OPT: Scene3DOptions = { edges: true, shadows: true, dark: false };

/**
 * Abertura a frio do 3D medida por OPERAÇÕES, não por relógio: quantos níveis cada atualização de cena leva e quantas
 * resoluções acontecem na thread da interface. A montagem pronta em segundo plano tem de entrar em fatias de um
 * pavimento (o visível primeiro), nunca com o projeto inteiro num `update` — é esse update gigante que travava a tela.
 */
function filaManual(): { agendar: (t: () => void) => void; rodarUm: () => boolean } {
  const fila: Array<() => void> = [];
  return {
    agendar: (t) => fila.push(t),
    rodarUm: () => {
      const t = fila.shift();
      if (!t) return false;
      t();
      return true;
    },
  };
}

class CenaAnotada implements CenaMontagem {
  readonly tamanhos: number[] = [];
  update(_p: Project, niveis: ResolvedLevel[]): void {
    this.tamanhos.push(niveis.length);
  }
}

describe('montagem 3D: abertura progressiva em operações', () => {
  it('20 níveis prontos: a cena cresce em lotes limitados, sem nenhum cálculo na thread da interface', () => {
    const p = projetoComPavimentos(20);
    const ids = p.levels.map((l) => l.id);
    const cache = new LevelResolveCache();
    const prontos = new Map<Id, ResolvedLevel>(ids.map((id) => [id, cache.get(p, id)] as const));
    const fonte: FonteNiveis = {
      // Se a montagem calcular um nível aqui, o teste falha (é justamente o custo que saiu da abertura).
      resolver: () => {
        throw new Error('nível já pronto não pode ser re-resolvido na abertura');
      },
      pronto: (id) => prontos.get(id) ?? null,
    };
    const cena = new CenaAnotada();
    const fila = filaManual();
    const m = new Montagem3dProgressiva({ cena, fonte, aoAtualizar: () => undefined, aoConcluir: () => undefined, agendar: fila.agendar });

    m.iniciar(p, OPT, 'pav_10');
    // O primeiro quadro mostra só o pavimento ativo.
    expect(cena.tamanhos).toEqual([1]);

    let passos = 0;
    while (fila.rodarUm()) passos++;
    // Várias atualizações (uma por vez cedendo a thread), com lote no máximo `LOTE_MAXIMO`: nunca o projeto inteiro.
    expect(cena.tamanhos).toHaveLength(5);
    expect(passos).toBe(4);
    expect(cena.tamanhos.at(-1)).toBe(20);
    for (let i = 1; i < cena.tamanhos.length; i++) expect(cena.tamanhos[i]! - cena.tamanhos[i - 1]!).toBeLessThanOrEqual(LOTE_MAXIMO);
    expect(m.montados).toBe(20);
  });

  it('4 pavimentos: cada atualização traz um lote limitado, nunca os quatro de uma vez', () => {
    // Mesma forma do estágio S2 da vistoria: 4 pavimentos densos. O que se mede é o tamanho do lote na cena.
    const p = projetoComPavimentos(4);
    const ids = p.levels.map((l) => l.id);
    const cache = new LevelResolveCache();
    const prontos = new Map<Id, ResolvedLevel>(ids.map((id) => [id, cache.get(p, id)] as const));
    const cena = new CenaAnotada();
    const fila = filaManual();
    const m = new Montagem3dProgressiva({
      cena,
      fonte: { resolver: () => { throw new Error('nível pronto'); }, pronto: (id) => prontos.get(id) ?? null },
      aoAtualizar: () => undefined,
      aoConcluir: () => undefined,
      agendar: fila.agendar,
    });
    m.iniciar(p, OPT, 'pav_0');
    expect(cena.tamanhos).toEqual([1]);
    while (fila.rodarUm()) {
      // Nada a conferir a cada passo: a asserção final cobre o formato dos lotes.
    }
    expect(cena.tamanhos).toEqual([1, 3, 4]);
    expect(m.montados).toBe(4);
  });
});
