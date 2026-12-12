import { describe, expect, it } from 'vitest';
import { LevelResolveCache } from '@hestia/engine';
import { projetoComPavimentos } from '@hestia/engine/src/worker/fixturePavimentos.ts';
import type { ResolvedLevel } from '@hestia/engine';
import { ProjectStore, type Id, type Project } from '@hestia/model';
import { clipboardFrom, pasteAlignedToLevelsCommand } from '@hestia/tools';
import type { Scene3DOptions } from '@hestia/render';
import { Montagem3dProgressiva, type CenaMontagem, type FonteNiveis } from './montagem3dProgressiva.ts';

const OPT: Scene3DOptions = { edges: false, shadows: false, dark: false };

/** Agendador manual: a fatia agendada só roda quando o teste chama `rodar` (é o tempo ocioso do navegador). */
function filaManual(): { agendar: (t: () => void) => void; rodar: () => void } {
  const fila: Array<() => void> = [];
  return {
    agendar: (t) => fila.push(t),
    rodar: () => {
      while (fila.length > 0) fila.shift()!();
    },
  };
}

/** Cena que guarda os níveis de cada atualização (a identidade do nível revela se ele foi re-resolvido). */
class CenaAnotada implements CenaMontagem {
  readonly chamadas: Array<{ niveis: ResolvedLevel[]; projeto: Project }> = [];
  update(projeto: Project, niveis: ResolvedLevel[]): void {
    this.chamadas.push({ niveis: [...niveis], projeto });
  }
}

/**
 * Desempenho do colar/desfazer na montagem 3D, sem relógio: o que se conta são os níveis mandados re-resolver e as
 * atualizações de cena. O colar de um pavimento inteiro num projeto de 5 pavimentos invalida o nível colado e os dois
 * vizinhos por cota (a chave deles inclui o conteúdo dele); os demais pavimentos têm de continuar com o MESMO objeto
 * resolvido, e o trabalho não pode acontecer dentro do evento que pediu a edição (a resposta volta antes da fila).
 */
describe('montagem 3D: colar e desfazer sem remontar o projeto', () => {
  it('colar um pavimento invalida só ele e os vizinhos; nada é resolvido no evento', () => {
    const store = new ProjectStore(projetoComPavimentos(5));
    const cache = new LevelResolveCache();
    const calculados: Id[] = [];
    const fonte: FonteNiveis = {
      resolver: (id) => {
        calculados.push(id);
        return cache.get(store.project, id);
      },
    };
    const cena = new CenaAnotada();
    const fila = filaManual();
    const m = new Montagem3dProgressiva({ cena, fonte, aoAtualizar: () => undefined, aoConcluir: () => undefined, agendar: fila.agendar, adiarRevalidacao: true });
    m.atualizar(store.project, OPT, 'pav_0');
    fila.rodar();
    const antes = cena.chamadas.at(-1)!.niveis;
    expect(antes.map((n) => n.levelId)).toEqual(['pav_0', 'pav_1', 'pav_2', 'pav_3', 'pav_4']);
    calculados.length = 0;
    const atualizacoes = cena.chamadas.length;

    const ids = Object.values(store.project.elements)
      .filter((e) => (e as { levelId?: Id }).levelId === 'pav_0' || (e as { hostId?: Id }).hostId?.startsWith('pav_0_') === true)
      .map((e) => e.id);
    const clip = clipboardFrom(store.project, ids)!;
    store.exec(pasteAlignedToLevelsCommand(store.project, clip, ['pav_1'])!.command, 'colar');

    m.atualizar(store.project, OPT, 'pav_0');
    // O clique/colar responde antes da remontagem: a cena antiga segue na tela e nenhum nível é resolvido no evento.
    expect(cena.chamadas).toHaveLength(atualizacoes);
    expect(calculados).toEqual([]);

    fila.rodar();
    expect(calculados).toEqual(['pav_0', 'pav_1', 'pav_2']);
    const depois = cena.chamadas.at(-1)!.niveis;
    expect(depois.map((n) => n.levelId)).toEqual(['pav_0', 'pav_1', 'pav_2', 'pav_3', 'pav_4']);
    // Os pavimentos fora da vizinhança por cota mantêm a resolução (nada de retesselar o projeto inteiro).
    expect(depois[3]).toBe(antes[3]);
    expect(depois[4]).toBe(antes[4]);
    expect(depois[1]).not.toBe(antes[1]);
    expect(m.montados).toBe(5);
  });

  it('desfazer a colagem também responde antes da remontagem e reaproveita os níveis intactos', () => {
    const store = new ProjectStore(projetoComPavimentos(5));
    const cache = new LevelResolveCache();
    const calculados: Id[] = [];
    const fonte: FonteNiveis = {
      resolver: (id) => {
        calculados.push(id);
        return cache.get(store.project, id);
      },
    };
    const cena = new CenaAnotada();
    const fila = filaManual();
    const m = new Montagem3dProgressiva({ cena, fonte, aoAtualizar: () => undefined, aoConcluir: () => undefined, agendar: fila.agendar, adiarRevalidacao: true });
    m.atualizar(store.project, OPT, 'pav_0');
    fila.rodar();
    const ids = Object.values(store.project.elements)
      .filter((e) => (e as { levelId?: Id }).levelId === 'pav_0' || (e as { hostId?: Id }).hostId?.startsWith('pav_0_') === true)
      .map((e) => e.id);
    const clip = clipboardFrom(store.project, ids)!;
    store.exec(pasteAlignedToLevelsCommand(store.project, clip, ['pav_1'])!.command, 'colar');
    m.atualizar(store.project, OPT, 'pav_0');
    fila.rodar();
    const colado = cena.chamadas.at(-1)!.niveis;
    calculados.length = 0;
    const atualizacoes = cena.chamadas.length;

    store.undo();
    m.atualizar(store.project, OPT, 'pav_0');
    expect(cena.chamadas).toHaveLength(atualizacoes);
    expect(calculados).toEqual([]);

    fila.rodar();
    expect(calculados).toEqual(['pav_0', 'pav_1', 'pav_2']);
    const desfeito = cena.chamadas.at(-1)!.niveis;
    expect(desfeito[3]).toBe(colado[3]);
    expect(desfeito[4]).toBe(colado[4]);
    expect(desfeito[1]).not.toBe(colado[1]);
    expect(m.montados).toBe(5);
  });
});
