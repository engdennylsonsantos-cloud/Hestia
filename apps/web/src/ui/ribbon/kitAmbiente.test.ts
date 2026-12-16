import { createEmptyProject, makeRoom, makeWall, ProjectStore, type Kit } from '@hestia/model';
import { afterEach, describe, expect, it } from 'vitest';
import { ambientePreferido, ambientesDoNivel, aplicarKitNoAmbiente, definirLigadorDeRede, resumoDoKit, temLigadorDeRede } from './kitAmbiente.ts';

/* Kits na paleta (ficha M45), parte pura, sobre um ambiente 2,0 x 2,4 m. Kit local de teste, sem ponto elétrico. */

const KIT: Kit = {
  id: 'kit_t', nome: 'Kit de teste', ambiente: 'banho', larguraMinMm: 1500, profundidadeMinMm: 1800,
  itens: [
    { familiaId: 'fam_vaso_sanitario', ancora: 'parede_fundo', deslocamentoMm: [700, 0], rotacaoRelativa: 0 },
    { familiaId: 'fam_lavatorio', ancora: 'parede_lateral', deslocamentoMm: [500, 0], rotacaoRelativa: 0 },
  ],
};

function loja(): ProjectStore {
  const s = new ProjectStore(createEmptyProject('kits'));
  const pts = [{ x: 0, y: 0 }, { x: 0, y: 2.4 }, { x: 2, y: 2.4 }, { x: 2, y: 0 }];
  pts.forEach((a, i) => s.exec({ type: 'addWall', wall: makeWall({ id: `w${i}`, typeId: 'wt_alv14', levelId: 'lv_0', a, b: pts[(i + 1) % 4]!, locationLine: 'finishInterior' }) }));
  s.exec({ type: 'addRoom', room: makeRoom({ id: 'r2', levelId: 'lv_0', name: 'Suíte', number: '2', point: { x: 1, y: 1.2 } }) });
  return s;
}

afterEach(() => definirLigadorDeRede(null));

describe('ambientes da paleta', () => {
  it('lista os ambientes do nível e prefere o da seleção', () => {
    const s = loja();
    expect(ambientesDoNivel(s.project, 'lv_0').map((r) => r.id)).toEqual(['r2']);
    expect(ambientePreferido(s.project, 'lv_0', [])).toBe('r2');
    expect(ambientePreferido(s.project, 'lv_0', ['r2'])).toBe('r2');
    expect(ambientePreferido(s.project, 'lv_inexistente', [])).toBeNull();
  });
});

describe('resumo e aplicação', () => {
  it('o resumo conta os itens que couberam sem gravar nada', () => {
    const s = loja();
    const antes = s.project;
    const r = resumoDoKit(s.project, KIT, 'r2');
    expect(r.total).toBe(2);
    expect(r.couberam).toBe(2);
    expect(r.ok).toBe(true);
    expect(s.project).toBe(antes);
  });

  it('aplicar cria os aparelhos e um Ctrl+Z desfaz', () => {
    const s = loja();
    const antes = Object.keys(s.project.elements).length;
    const r = aplicarKitNoAmbiente(s, KIT, 'r2');
    expect(r.criados).toHaveLength(2);
    s.undo();
    expect(Object.keys(s.project.elements).length).toBe(antes);
  });

  it('"ligar à rede" só chama o ligador registrado e só com aparelhos criados', () => {
    const s = loja();
    const chamadas: string[][] = [];
    expect(temLigadorDeRede()).toBe(false);
    aplicarKitNoAmbiente(s, KIT, 'r2', {}, true);
    expect(chamadas).toHaveLength(0);
    definirLigadorDeRede((_st, ids) => { chamadas.push([...ids]); });
    expect(temLigadorDeRede()).toBe(true);
    const r = aplicarKitNoAmbiente(s, KIT, 'r2', {}, true);
    expect(chamadas).toEqual([r.criados]);
    aplicarKitNoAmbiente(s, KIT, 'r2', {}, false);
    expect(chamadas).toHaveLength(1);
  });
});
