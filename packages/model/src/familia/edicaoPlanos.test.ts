import { describe, expect, it } from 'vitest';
import {
  adicionarCorpo,
  adicionarPlano,
  arrastarPlano,
  criarCorpoPadrao,
  destravarCorpoDoPlano,
  editarPlano,
  excluirPlano,
  exportarFamilias,
  FAMILIA_FORMATO,
  FAMILIA_VERSAO,
  lerArquivo,
  renomearParametro,
  serializar,
  tentar,
  travarCorpoAoPlano,
  validarFamilia,
  vincularCotaPlano,
  type Familia,
} from './index.ts';

function familiaBase(): Familia {
  return {
    formato: FAMILIA_FORMATO,
    versao: FAMILIA_VERSAO,
    id: 'fam_f4_planos',
    nome: 'Teste Planos F4',
    categoria: 'equipamento',
    unidade: 'mm',
    hospedagem: 'nivel',
    origem: 'centro',
    parametros: [
      { id: 'L', nome: 'Largura', tipo: 'comprimento', escopo: 'instancia', padrao: 600, min: 100, max: 2000 },
      { id: 'A', nome: 'Altura', tipo: 'comprimento', escopo: 'instancia', padrao: 400 },
      { id: 'P', nome: 'Profundidade', tipo: 'comprimento', escopo: 'instancia', padrao: 400 },
      { id: 'Afast', nome: 'Afastamento', tipo: 'comprimento', escopo: 'tipo', padrao: 150, min: 50, max: 1000 },
    ],
    planos: [],
    pecas: [],
    aninhados: [],
    ferragens: [],
    tipos: [{ id: 'padrao', nome: 'Padrão', valores: { Afast: 150 } }],
    tipoPadrao: 'padrao',
  };
}

describe('F4 — planos de referência, cotas ligadas a parâmetro e cadeado de corpos', () => {
  it('cria planos, liga cota a parâmetro, trava corpo ao plano e arraste atualiza parâmetro e corpo', () => {
    const f = familiaBase();
    expect(adicionarPlano(f, { id: 'ref_esq', nome: 'Plano Esq', eixo: 'x', posicao: '100' })).toBeNull();
    expect(adicionarPlano(f, { id: 'ref_dir', nome: 'Plano Dir', eixo: 'x', posicao: '250' })).toBeNull();
    expect(adicionarCorpo(f, criarCorpoPadrao('extrusao', 'c1'))).toBeNull();

    // Cota ref_esq -> ref_dir ligada ao parâmetro Afast.
    expect(vincularCotaPlano(f, { id: 'cp_larg', eixo: 'x', dePlanoId: 'ref_esq', atePlanoId: 'ref_dir', parametro: 'Afast', travada: true })).toBeNull();
    expect(f.planos.find((p) => p.id === 'ref_dir')?.posicao).toBe('ref_esq + Afast');

    // Trava origem X de c1 ao ref_dir com folga de 20 mm.
    expect(travarCorpoAoPlano(f, 'c1', { alvo: 'origemX', planoId: 'ref_dir', deslocamento: '20' })).toBeNull();
    expect(f.corpos?.[0]?.quadro.origem[0]).toBe('ref_dir + (20)');
    expect(validarFamilia(f).filter((p) => p.nivel === 'erro')).toEqual([]);

    // Recusa exclusão de plano referenciado por cota/corpo.
    expect(excluirPlano(f, 'ref_dir')).toMatch(/em uso/);

    // Arrastar ref_dir para 500 mm (com ref_esq em 100 mm) atualiza Afast para 400 mm e desloca o corpo travado.
    expect(arrastarPlano(f, 'ref_dir', 500, { ref_esq: 100, ref_dir: 250 })).toBeNull();
    expect(f.parametros.find((p) => p.id === 'Afast')?.padrao).toBe(400);

    const env = { Afast: f.parametros.find((p) => p.id === 'Afast')!.padrao as number, ref_esq: 0, ref_dir: 0 };
    const rEsq = tentar(f.planos[0]!.posicao, env);
    expect(rEsq.ok && rEsq.valor).toBe(100);
    if (rEsq.ok) env.ref_esq = Number(rEsq.valor);
    const rDir = tentar(f.planos[1]!.posicao, env);
    expect(rDir.ok && rDir.valor).toBe(500);
    if (rDir.ok) env.ref_dir = Number(rDir.valor);
    const rCorpo = tentar(f.corpos![0]!.quadro.origem[0], env);
    expect(rCorpo.ok && rCorpo.valor).toBe(520);

    // Fixar plano com trava recusa arraste livre.
    expect(editarPlano(f, 'ref_dir', { trava: true })).toBeNull();
    expect(arrastarPlano(f, 'ref_dir', 600)).toMatch(/cadeado/);
    expect(editarPlano(f, 'ref_dir', { trava: false })).toBeNull();

    // Renomear plano atualiza fórmula e travas + ida-e-volta no arquivo mantém cotasPlano e travas.
    expect(renomearParametro(f, 'ref_dir', 'ref_dir2')).toBeNull();
    expect(f.corpos?.[0]?.travas?.[0]?.planoId).toBe('ref_dir2');
    expect(f.cotasPlano?.[0]?.atePlanoId).toBe('ref_dir2');

    const imp = lerArquivo(serializar(exportarFamilias([f])));
    expect(imp.ignoradas).toEqual([]);
    expect(imp.familias[0]?.cotasPlano?.[0]?.parametro).toBe('Afast');
    expect(imp.familias[0]?.corpos?.[0]?.travas?.[0]?.alvo).toBe('origemX');

    // Soltar trava e verificar remoção limpa.
    expect(destravarCorpoDoPlano(f, 'c1', 'origemX')).toBeNull();
    expect(f.corpos?.[0]?.travas).toBeUndefined();
  });
});
