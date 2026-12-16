import { createEmptyProject, familiaDaBiblioteca, ProjectStore, type Component, type FiltroSistemasVista, type Project } from '@hestia/model';
import { describe, expect, it } from 'vitest';
import { chaveDeCircuito, chaveDeDominio, efeitoDoFiltro, efeitosDoFiltro, filtroDaVista, sistemaDoComponente } from './filtroSistemas.ts';

/* Ficha M60: sistemas como filtro de vista. Cena com um tubo de água fria, um de esgoto, um aparelho nos dois e uma tomada em circuito. */

const comp = (id: string, fam: string, x = 0): Omit<Component, 'order'> => ({ id, kind: 'component', familyId: fam, typeId: null, levelId: 'lv_0', x, y: 0, z: 0, rotation: 0, mirrored: false, mark: '' });

/** Família de teste com ligações nos domínios pedidos (copia uma família real e troca só o id e as ligações). */
function familiaCom(id: string, dominios: Array<'agua_fria' | 'esgoto' | 'eletrica_forca'>) {
  const base = structuredClone(familiaDaBiblioteca('fam_tomada')!);
  const molde = base.ligacoes?.[0];
  return { ...base, id, ligacoes: dominios.map((d, i) => ({ ...(molde ?? { id: 'x', nome: 'x', posicao: ['0', '0', '0'], direcao: ['0', '0', '1'], fluxo: 'entrada' }), id: `l${i}`, dominio: d })) } as unknown as typeof base;
}

function cena(): Project {
  const base = createEmptyProject('t');
  // As famílias de teste entram direto no projeto (sem passar pela validação de `upsertFamily`): só importam as ligações.
  base.componentFamilies = Object.fromEntries([familiaCom('t_af', ['agua_fria']), familiaCom('t_es', ['esgoto']), familiaCom('t_af_es', ['agua_fria', 'esgoto']), familiaCom('t_tom', ['eletrica_forca'])].map((f) => [f.id, f]));
  const s = new ProjectStore(base);
  s.exec({ type: 'addComponent', component: comp('af', 't_af', 0) });
  s.exec({ type: 'addComponent', component: comp('es', 't_es', 1) });
  s.exec({ type: 'addComponent', component: comp('ap', 't_af_es', 2) });
  s.exec({ type: 'addComponent', component: comp('tom', 't_tom', 3) });
  s.exec({ type: 'addCircuitoEletrico', circuito: { id: 'c2', nome: 'C2', tipo: 'tomadas_uso_geral', tensao: 127, cor: '#d9480f', pontos: [{ componenteId: 'tom', potenciaVA: 600 }] } });
  return s.project;
}

const c = (p: Project, id: string): Component => p.elements[id] as Component;

describe('sistemaDoComponente', () => {
  it('tubo: devolve a chave do domínio', () => {
    const p = cena();
    expect(sistemaDoComponente(p, c(p, 'af'))).toEqual([chaveDeDominio('agua_fria')]);
  });
  it('aparelho com água fria e esgoto: as duas chaves', () => {
    const p = cena();
    expect(sistemaDoComponente(p, c(p, 'ap'))).toEqual([chaveDeDominio('agua_fria'), chaveDeDominio('esgoto')]);
  });
  it('tomada de circuito: domínio e circuito', () => {
    const p = cena();
    expect(sistemaDoComponente(p, c(p, 'tom'))).toEqual([chaveDeDominio('eletrica_forca'), chaveDeCircuito('c2')]);
  });
  it('conexão com sistema gravado entra pelo id do sistema', () => {
    const p = cena();
    const e = structuredClone(c(p, 'af'));
    e.ligacoes = { l0: { componenteId: 'es', ligacaoId: 'l0', sistemaId: 'sis1' } };
    expect(sistemaDoComponente(p, e)).toEqual(['sis1', chaveDeDominio('agua_fria')]);
  });
});

describe('efeitoDoFiltro', () => {
  it('sem filtro nada muda', () => {
    const p = cena();
    expect(efeitoDoFiltro(p, c(p, 'af'), undefined)).toEqual({ oculto: false, tom: 'normal' });
    expect(efeitoDoFiltro(p, c(p, 'af'), {})).toEqual({ oculto: false, tom: 'normal' });
  });
  it('oculta o esgoto; o aparelho com água fria continua (só some se TODOS os sistemas dele somem)', () => {
    const p = cena();
    const f: FiltroSistemasVista = { [chaveDeDominio('esgoto')]: { oculto: true } };
    expect(efeitoDoFiltro(p, c(p, 'es'), f).oculto).toBe(true);
    expect(efeitoDoFiltro(p, c(p, 'ap'), f).oculto).toBe(false);
    expect(efeitoDoFiltro(p, c(p, 'af'), f).oculto).toBe(false);
  });
  it('oculta os dois domínios: o aparelho some', () => {
    const p = cena();
    const f: FiltroSistemasVista = { [chaveDeDominio('esgoto')]: { oculto: true }, [chaveDeDominio('agua_fria')]: { oculto: true } };
    expect(efeitoDoFiltro(p, c(p, 'ap'), f).oculto).toBe(true);
  });
  it('oculto vence meio-tom na mesma chave', () => {
    const p = cena();
    const f: FiltroSistemasVista = { [chaveDeDominio('esgoto')]: { oculto: true, tom: 'halftone' } };
    expect(efeitoDoFiltro(p, c(p, 'es'), f)).toEqual({ oculto: true, tom: 'normal' });
  });
  it('meio-tom de um sistema e normal forçado do outro: normal', () => {
    const p = cena();
    const f: FiltroSistemasVista = { [chaveDeDominio('esgoto')]: { tom: 'halftone' }, [chaveDeDominio('agua_fria')]: { tom: 'normal' } };
    expect(efeitoDoFiltro(p, c(p, 'ap'), f).tom).toBe('normal');
    expect(efeitoDoFiltro(p, c(p, 'es'), f).tom).toBe('halftone');
  });
  it('meio-tom em um sistema e o outro sem regra: meio-tom', () => {
    const p = cena();
    const f: FiltroSistemasVista = { [chaveDeDominio('esgoto')]: { tom: 'halftone' } };
    expect(efeitoDoFiltro(p, c(p, 'ap'), f).tom).toBe('halftone');
  });
  it('precedência: circuito vence domínio na visibilidade', () => {
    const p = cena();
    const f: FiltroSistemasVista = { [chaveDeDominio('eletrica_forca')]: { oculto: true }, [chaveDeCircuito('c2')]: { oculto: false } };
    expect(efeitoDoFiltro(p, c(p, 'tom'), f).oculto).toBe(false);
  });
  it('cor só do circuito não desfaz a ocultação do domínio, e a cor do circuito vence a do domínio', () => {
    const p = cena();
    const f: FiltroSistemasVista = { [chaveDeDominio('eletrica_forca')]: { oculto: true, cor: '#00ff00' }, [chaveDeCircuito('c2')]: { cor: '#ff0000' } };
    const ef = efeitoDoFiltro(p, c(p, 'tom'), f);
    expect(ef.oculto).toBe(true);
    expect(ef.cor).toBe('#ff0000');
  });
  it('circuito C2 em vermelho: só a tomada do circuito recebe a cor', () => {
    const p = cena();
    const f: FiltroSistemasVista = { [chaveDeCircuito('c2')]: { cor: '#ff0000' } };
    expect(efeitosDoFiltro(p, f).cores.get('tom')).toBe('#ff0000');
    expect(efeitosDoFiltro(p, f).cores.has('af')).toBe(false);
  });
});

describe('efeitosDoFiltro', () => {
  it('"Só este sistema": os outros em meio-tom e este normal', () => {
    const p = cena();
    const f: FiltroSistemasVista = {
      [chaveDeDominio('agua_fria')]: { tom: 'normal' },
      [chaveDeDominio('esgoto')]: { tom: 'halftone' },
      [chaveDeDominio('eletrica_forca')]: { tom: 'halftone' },
    };
    const e = efeitosDoFiltro(p, f);
    expect([...e.meioTom].sort()).toEqual(['es', 'tom']);
    expect(e.ocultos.size).toBe(0);
  });
  it('sem filtro devolve conjuntos vazios e reaproveita o resultado por projeto e filtro', () => {
    const p = cena();
    expect(efeitosDoFiltro(p, undefined).ocultos.size).toBe(0);
    const f: FiltroSistemasVista = { [chaveDeDominio('esgoto')]: { oculto: true } };
    expect(efeitosDoFiltro(p, f)).toBe(efeitosDoFiltro(p, f));
    expect([...efeitosDoFiltro(p, f).ocultos]).toEqual(['es']);
  });
});

describe('filtroDaVista', () => {
  it('lê o filtro do nível (planta padrão), da planta adicional, do corte e do 3D; projeto sem o campo devolve undefined', () => {
    const p = createEmptyProject('t');
    expect(filtroDaVista(p, { tipo: 'planta', nivelId: 'lv_0' })).toBeUndefined();
    expect(filtroDaVista(p, { tipo: '3d' })).toBeUndefined();
    const f: FiltroSistemasVista = { 'dominio:esgoto': { oculto: true } };
    const q = structuredClone(p);
    q.levels[0]!.sistemas = f;
    q.planViews = [{ id: 'pv1', levelId: 'lv_0', discipline: 'hidrossanitario', name: 'H', sistemas: { 'dominio:gas': { oculto: true } } }];
    q.view3d = { sistemas: f } as Project['view3d'];
    expect(filtroDaVista(q, { tipo: 'planta', nivelId: 'lv_0' })).toBe(f);
    expect(filtroDaVista(q, { tipo: 'planta', nivelId: 'lv_0', plantaId: 'pv1' })).toEqual({ 'dominio:gas': { oculto: true } });
    expect(filtroDaVista(q, { tipo: '3d' })).toBe(f);
    expect(filtroDaVista(q, { tipo: 'corte', id: 'nao-existe' })).toBeUndefined();
  });
});
