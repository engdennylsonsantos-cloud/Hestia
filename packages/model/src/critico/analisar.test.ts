import { describe, expect, it } from 'vitest';
import { analisarPlanta, notaDe } from './analisar.ts';
import { amb, ligacao, planta } from './fabrica.ts';
import { PERFIS_CRITICO, PERFIL_ALTO_PADRAO, PERFIL_COMPACTO, PERFIL_PADRAO, perfilPorId } from './perfis.ts';
import { FAMILIAS } from './tipos.ts';
import { TODAS_AS_REGRAS } from './regras/index.ts';

const casaBoa = () =>
  planta([
    {
      ambientes: [
        amb('sala', 'sala', [0, 0, 5, 4.5], 'p0', { janela: 3.5 }),
        amb('coz', 'cozinha', [5, 0, 9, 3.5], 'p0', { janela: 2.2 }),
        amb('hall', 'circulacao', [0, 4.5, 9, 5.6]),
        amb('q1', 'quarto', [0, 5.6, 3.4, 9], 'p0', { janela: 2.2 }),
        amb('q2', 'quarto', [3.4, 5.6, 6.8, 9], 'p0', { janela: 2.2 }),
        amb('bh', 'banho', [6.8, 5.6, 9, 8], 'p0', { janela: 0.6 }),
      ],
      conexoes: [ligacao('sala', 'hall'), ligacao('coz', 'sala', 'aberta', 3), ligacao('q1', 'hall'), ligacao('q2', 'hall'), ligacao('bh', 'hall'), ligacao('sala', 'exterior')],
    },
  ]);

describe('analisarPlanta', () => {
  it('casa bem resolvida: nota alta e nenhum problema grave', () => {
    const r = analisarPlanta(casaBoa(), PERFIL_PADRAO);
    expect(r.problemas.filter((p) => p.nivel === 'grave')).toHaveLength(0);
    expect(r.notaGeral).toBeGreaterThanOrEqual(8);
    expect(r.regrasAplicadas.length).toBeGreaterThan(5);
  });

  it('casa ruim: nota baixa, problemas graves, ordenados do mais grave ao menos', () => {
    const ruim = planta([
      {
        ambientes: [amb('q1', 'quarto', [0, 0, 2, 3]), amb('q2', 'quarto', [2, 0, 4, 3]), amb('bh', 'banho', [4, 0, 5, 2]), amb('coz', 'cozinha', [5, 0, 8, 3])],
        conexoes: [ligacao('q1', 'q2'), ligacao('bh', 'coz'), ligacao('q1', 'exterior')],
      },
    ]);
    const r = analisarPlanta(ruim, PERFIL_PADRAO);
    expect(r.notaGeral).toBeLessThan(3);
    expect(r.problemas[0]!.nivel).toBe('grave');
    const ordem = ['grave', 'importante', 'observacao'];
    const niveis = r.problemas.map((p) => ordem.indexOf(p.nivel));
    expect([...niveis].sort((a, b) => a - b)).toEqual(niveis);
    expect(r.porPavimento).toHaveLength(1);
    expect(r.porPavimento[0]!.grave).toBeGreaterThan(0);
  });

  it('a nota por família é nula quando a família não se aplica e piora quando há problema', () => {
    const r = analisarPlanta(casaBoa(), PERFIL_PADRAO);
    expect(analisarPlanta(planta([{ ambientes: [amb('s', 'sala', [0, 0, 5, 4], 'p0', { janela: 3 })] }]), PERFIL_PADRAO).notasPorFamilia.mobiliario).toBeNull();
    expect(r.notasPorFamilia.mobiliario).toBe(10);
    expect(r.notasPorFamilia.verticais).not.toBeNull();
    const ruim = analisarPlanta(planta([{ ambientes: [amb('q', 'quarto', [0, 0, 2, 2])] }]), PERFIL_PADRAO);
    expect(ruim.notasPorFamilia.dimensoes!).toBeLessThan(r.notasPorFamilia.dimensoes!);
  });

  it('notaDe é monotônica: mais problemas, nota menor; sem problemas, 10', () => {
    expect(notaDe([], 5)).toBe(10);
    const um = analisarPlanta(planta([{ ambientes: [amb('q', 'quarto', [0, 0, 2, 2])] }]), PERFIL_PADRAO).problemas;
    expect(notaDe(um, 5)).toBeLessThan(10);
    expect(notaDe([...um, ...um], 5)).toBeLessThanOrEqual(notaDe(um, 5));
  });

  it('multi-pavimento: problemas vão ao pavimento certo e há nota por pavimento', () => {
    const p = planta([
      { ambientes: [amb('b0', 'banho', [0, 0, 2, 3], 'p0', { janela: 0.6 }), amb('s', 'sala', [2, 0, 8, 5], 'p0', { janela: 3 })] },
      { ambientes: [amb('q1', 'quarto', [0, 0, 3.4, 3.4], 'p1', { janela: 2 }), amb('q2', 'quarto', [3.4, 0, 6.8, 3.4], 'p1', { janela: 2 })] },
    ]);
    const r = analisarPlanta(p, PERFIL_PADRAO);
    const banho = r.problemas.find((x) => x.regraId === 'vert.banho_pavimento');
    expect(banho?.pavimentoId).toBe('p1');
    const sem = r.problemas.find((x) => x.regraId === 'vert.sem_ligacao');
    expect(sem?.pavimentoId).toBe('p1');
    expect(r.porPavimento.map((x) => x.pavimentoId)).toEqual(['p0', 'p1']);
    expect(r.porPavimento[1]!.nota).toBeLessThan(r.porPavimento[0]!.nota);
  });

  it('todo problema traz regra, nível, pavimento, mensagem e sugestão; ids de regra são únicos', () => {
    const p = planta([{ ambientes: [amb('q', 'quarto', [0, 0, 2, 2]), amb('c', 'circulacao', [3, 0, 8, 0.6]), amb('x', 'outro', [9, 0, 11, 2])] }]);
    const r = analisarPlanta(p, PERFIL_PADRAO);
    expect(r.problemas.length).toBeGreaterThan(3);
    for (const x of r.problemas) {
      expect(x.regraId).toMatch(/^[a-z_]+\.[a-z_]+$/);
      expect(['grave', 'importante', 'observacao']).toContain(x.nivel);
      expect(FAMILIAS).toContain(x.familia);
      expect(x.pavimentoId).toBeTruthy();
      expect(x.mensagem.length).toBeGreaterThan(10);
      expect(x.sugestao.length).toBeGreaterThan(5);
    }
    const idsRegra = TODAS_AS_REGRAS.map((x) => x.id);
    expect(new Set(idsRegra).size).toBe(idsRegra.length);
  });

  it('o perfil compacto é mais tolerante que o padrão, e o alto padrão, mais severo', () => {
    const p = planta([{ ambientes: [amb('q', 'quarto', [0, 0, 3, 2.7], 'p0', { janela: 1 }), amb('s', 'sala', [4, 0, 8, 3], 'p0', { janela: 1.5 })] }]);
    const nota = (perfil: typeof PERFIL_PADRAO) => analisarPlanta(p, perfil).notaGeral;
    expect(nota(PERFIL_COMPACTO)).toBeGreaterThan(nota(PERFIL_PADRAO));
    expect(nota(PERFIL_ALTO_PADRAO)).toBeLessThanOrEqual(nota(PERFIL_PADRAO));
  });
});

describe('perfis', () => {
  it('há três perfis com ids únicos, e todos os números são finitos e positivos', () => {
    expect(PERFIS_CRITICO).toHaveLength(3);
    expect(new Set(PERFIS_CRITICO.map((p) => p.id)).size).toBe(3);
    const visita = (o: unknown, caminho: string): void => {
      if (typeof o === 'number') {
        expect(Number.isFinite(o) && (o > 0 || caminho.endsWith('racionalidade.modulo')), caminho).toBe(true);
      } else if (o && typeof o === 'object') {
        for (const [k, v] of Object.entries(o)) visita(v, `${caminho}.${k}`);
      }
    };
    for (const p of PERFIS_CRITICO) visita({ ...p, id: undefined, nome: undefined, descricao: undefined }, p.id);
  });

  it('mínimos crescem do compacto ao alto padrão e a escada ficou mais amena', () => {
    for (const uso of ['quarto', 'sala', 'cozinha', 'banho'] as const) {
      const c = PERFIL_COMPACTO.dimensoes.minimos[uso]!.area;
      const p = PERFIL_PADRAO.dimensoes.minimos[uso]!.area;
      const a = PERFIL_ALTO_PADRAO.dimensoes.minimos[uso]!.area;
      expect(c).toBeLessThan(p);
      expect(p).toBeLessThan(a);
    }
    expect(PERFIL_ALTO_PADRAO.escada.espelhoMax).toBeLessThan(PERFIL_PADRAO.escada.espelhoMax);
    expect(PERFIL_COMPACTO.escada.larguraMin).toBeLessThan(PERFIL_PADRAO.escada.larguraMin);
    expect(perfilPorId('residencial-compacto')).toBe(PERFIL_COMPACTO);
    expect(perfilPorId('nao-existe')).toBeUndefined();
  });

  it('a faixa de conforto da escada é coerente (mín < máx) e o mínimo de espelho < máximo', () => {
    for (const p of PERFIS_CRITICO) {
      expect(p.escada.relacaoMin).toBeLessThan(p.escada.relacaoMax);
      expect(p.escada.espelhoMin).toBeLessThan(p.escada.espelhoMax);
      expect(p.dimensoes.proporcaoMax).toBeLessThan(p.dimensoes.proporcaoGrave);
    }
  });
});
