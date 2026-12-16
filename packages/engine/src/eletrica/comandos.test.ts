import { createEmptyProject, familiaDaBiblioteca, ProjectStore, type Component, type Familia, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import {
  comandoDaLuminaria, comandoDoInterruptor, ligacoesDeComando, planejarApagarComandoDoInterruptor, planejarInterruptorExtra,
  planejarLigarLuminarias, planejarSoltarLuminaria, resumoDoComando, tipoPorQuantidade, verificarComandos,
} from './comandos.ts';

/*
 * Comandos de iluminação (ficha M56): interruptor principal, extras (paralelo e intermediário), luminárias, recusas e desenho.
 */

const IDS = ['fam_interruptor_simples', 'fam_tomada_2p_t', 'fam_luminaria_spot_embutido'];
const FAMILIAS: Familia[] = IDS.map((id) => {
  const f = familiaDaBiblioteca(id);
  if (!f) throw new Error(`família ausente da biblioteca: ${id}`);
  return structuredClone(f);
});

const comp = (id: string, familyId: string, x = 0, y = 0): Component => ({
  id, kind: 'component', familyId, typeId: null, levelId: 'lv_0', order: 0, x, y, z: 0, rotation: 0, mirrored: false, mark: id,
});

function cena(): ProjectStore {
  const p: Project = {
    ...createEmptyProject('t'),
    componentFamilies: Object.fromEntries(FAMILIAS.map((f) => [f.id, f])),
    elements: Object.fromEntries([
      comp('i1', 'fam_interruptor_simples', 0, 0), comp('i2', 'fam_interruptor_simples', 5, 0), comp('i3', 'fam_interruptor_simples', 9, 0),
      comp('l1', 'fam_luminaria_spot_embutido', 2, 2), comp('l2', 'fam_luminaria_spot_embutido', 3, 2), comp('t1', 'fam_tomada_2p_t', 1, 0),
    ].map((c) => [c.id, c])),
  };
  return new ProjectStore(p);
}

const gravar = (s: ProjectStore, comandos: ReturnType<typeof planejarLigarLuminarias>['comandos']): void => {
  s.transaction('t', () => { for (const c of comandos) s.exec(c); });
};
const ids = (): ((prefixo: string) => string) => { let n = 0; return (pre) => `${pre}_${++n}`; };

describe('M56: tipo e consulta', () => {
  it('o tipo segue o número de interruptores', () => {
    expect(tipoPorQuantidade(1)).toBe('simples');
    expect(tipoPorQuantidade(2)).toBe('paralelo');
    expect(tipoPorQuantidade(3)).toBe('intermediario');
    expect(tipoPorQuantidade(5)).toBe('intermediario');
  });
});

describe('M56: ligar luminárias', () => {
  it('cria um comando simples e as próximas luminárias entram no mesmo', () => {
    const s = cena();
    const r = planejarLigarLuminarias(s.project, 'i1', ['l1'], ids());
    expect(r.ok).toBe(true);
    gravar(s, r.comandos);
    expect(s.project.comandosEletricos![r.comandoId!]).toMatchObject({ interruptorId: 'i1', luminariaIds: ['l1'], tipo: 'simples' });
    const r2 = planejarLigarLuminarias(s.project, 'i1', ['l2'], ids());
    gravar(s, r2.comandos);
    expect(Object.keys(s.project.comandosEletricos!)).toHaveLength(1);
    expect(comandoDoInterruptor(s.project, 'i1')!.luminariaIds).toEqual(['l1', 'l2']);
    expect(comandoDaLuminaria(s.project, 'l2')!.id).toBe(r.comandoId);
  });

  it('um undo desfaz a transação inteira', () => {
    const s = cena();
    gravar(s, planejarLigarLuminarias(s.project, 'i1', ['l1', 'l2'], ids()).comandos);
    s.undo();
    expect('comandosEletricos' in s.project).toBe(false);
  });

  it('recusa quem não é interruptor, quem não é luminária e luminária de outro interruptor', () => {
    const s = cena();
    expect(planejarLigarLuminarias(s.project, 't1', ['l1']).ok).toBe(false);
    expect(planejarLigarLuminarias(s.project, 'i1', ['t1']).motivo).toMatch(/luminárias/);
    gravar(s, planejarLigarLuminarias(s.project, 'i1', ['l1'], ids()).comandos);
    const r = planejarLigarLuminarias(s.project, 'i2', ['l1']);
    expect(r.ok).toBe(false);
    expect(r.motivo).toMatch(/outro interruptor/);
  });

  it('ligar de novo a mesma luminária não grava nada', () => {
    const s = cena();
    gravar(s, planejarLigarLuminarias(s.project, 'i1', ['l1'], ids()).comandos);
    const r = planejarLigarLuminarias(s.project, 'i1', ['l1']);
    expect(r.ok).toBe(false);
    expect(r.comandos).toEqual([]);
  });
});

describe('M56: paralelo e intermediário', () => {
  it('um segundo interruptor vira paralelo e o terceiro, intermediário', () => {
    const s = cena();
    const r = planejarLigarLuminarias(s.project, 'i1', ['l1'], ids());
    gravar(s, r.comandos);
    gravar(s, planejarInterruptorExtra(s.project, r.comandoId!, 'i2').comandos);
    expect(s.project.comandosEletricos![r.comandoId!]).toMatchObject({ tipo: 'paralelo', interruptoresExtras: ['i2'] });
    gravar(s, planejarInterruptorExtra(s.project, r.comandoId!, 'i3').comandos);
    expect(resumoDoComando(s.project.comandosEletricos![r.comandoId!]!)).toEqual({ tipo: 'intermediario', interruptores: 3, luminarias: 1 });
    expect(comandoDoInterruptor(s.project, 'i3')!.id).toBe(r.comandoId);
  });

  it('recusa extra repetido, que já comanda outra coisa ou que não é interruptor', () => {
    const s = cena();
    const novoId = ids();
    const r = planejarLigarLuminarias(s.project, 'i1', ['l1'], novoId);
    gravar(s, r.comandos);
    expect(planejarInterruptorExtra(s.project, r.comandoId!, 'i1').ok).toBe(false);
    expect(planejarInterruptorExtra(s.project, r.comandoId!, 't1').ok).toBe(false);
    gravar(s, planejarLigarLuminarias(s.project, 'i2', ['l2'], novoId).comandos);
    expect(planejarInterruptorExtra(s.project, r.comandoId!, 'i2').motivo).toMatch(/já comanda/);
    expect(planejarInterruptorExtra(s.project, 'nada', 'i3').ok).toBe(false);
  });
});

describe('M56: soltar e apagar', () => {
  it('soltar a última luminária apaga o comando; senão só tira da lista', () => {
    const s = cena();
    gravar(s, planejarLigarLuminarias(s.project, 'i1', ['l1', 'l2'], ids()).comandos);
    gravar(s, planejarSoltarLuminaria(s.project, 'l1').comandos);
    expect(comandoDoInterruptor(s.project, 'i1')!.luminariaIds).toEqual(['l2']);
    gravar(s, planejarSoltarLuminaria(s.project, 'l2').comandos);
    expect('comandosEletricos' in s.project).toBe(false);
    expect(planejarSoltarLuminaria(s.project, 'l2').ok).toBe(false);
  });

  it('apagar o comando pelo interruptor extra', () => {
    const s = cena();
    const r = planejarLigarLuminarias(s.project, 'i1', ['l1'], ids());
    gravar(s, r.comandos);
    gravar(s, planejarInterruptorExtra(s.project, r.comandoId!, 'i2').comandos);
    gravar(s, planejarApagarComandoDoInterruptor(s.project, 'i2').comandos);
    expect('comandosEletricos' in s.project).toBe(false);
    expect(planejarApagarComandoDoInterruptor(s.project, 'i2').ok).toBe(false);
  });
});

describe('M56: linhas do desenho', () => {
  it('cada interruptor liga a cada luminária do comando, só no pavimento pedido', () => {
    const s = cena();
    const r = planejarLigarLuminarias(s.project, 'i1', ['l1', 'l2'], ids());
    gravar(s, r.comandos);
    gravar(s, planejarInterruptorExtra(s.project, r.comandoId!, 'i2').comandos);
    const l = ligacoesDeComando(s.project, 'lv_0');
    expect(l).toHaveLength(4);
    expect(l[0]).toMatchObject({ tipo: 'paralelo', de: { x: 0, y: 0 }, para: { x: 2, y: 2 } });
    expect(ligacoesDeComando(s.project, 'outro')).toEqual([]);
  });
});

describe('M56: luminária sem comando', () => {
  it('lista as luminárias sem interruptor e some quando o usuário liga', () => {
    const s = cena();
    expect(verificarComandos(s.project)).toEqual([{ codigo: 'luminaria_sem_comando', elementId: 'l1' }, { codigo: 'luminaria_sem_comando', elementId: 'l2' }]);
    gravar(s, planejarLigarLuminarias(s.project, 'i1', ['l1'], ids()).comandos);
    expect(verificarComandos(s.project).map((a) => a.elementId)).toEqual(['l2']);
  });
});
