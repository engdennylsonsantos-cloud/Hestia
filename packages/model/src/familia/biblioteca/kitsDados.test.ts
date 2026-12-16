import { describe, expect, it } from 'vitest';
import { BIBLIOTECA_BASE, BIBLIOTECA_MEP, familiaDaBiblioteca } from './index.ts';
import { KITS, type ItemKit } from './kitsDados.ts';

/*
 * Ficha M46: dados dos kits de ambiente. Só dados: este teste trava os cinco kits, os ids de família e de tipo, as alturas
 * de nota e a regra "kit nunca traz ponto elétrico". Os números são os da ficha, escritos de forma literal.
 */

/**
 * Espelho literal das chaves de altura de `NOTAS_PADRAO` (M70, seção "Alturas de pontos" do NOTAS-PROJETO.md). A M70 ainda
 * não está na base: quando entrar, este teste troca a lista pelo import de `NOTAS_PADRAO` (mesmo padrão do teste da M70).
 */
const CHAVES_ALTURA_NOTA_PADRAO = [
  'altura.tomadaBaixa',
  'altura.tomadaMedia',
  'altura.tomadaAlta',
  'altura.tomadaArCondicionado',
  'altura.interruptor',
  'altura.pontoTv',
  'altura.quadroCentro',
  'altura.arandela',
  'altura.aguaLavatorio',
  'altura.aguaPia',
  'altura.aguaTanque',
  'altura.aguaMaquina',
  'altura.aguaChuveiro',
  'altura.aguaVasoCaixa',
  'altura.torneiraJardim',
  'altura.registroGaveta',
  'altura.registroPressao',
  'altura.esgotoLavatorio',
  'altura.esgotoPia',
  'altura.esgotoTanque',
  'altura.esgotoMaquina',
] as const;

/**
 * Parâmetros de altura que a família ainda não tem e a M45 ignora (a ficha manda não editar as famílias antigas):
 * o lavatório de exemplo não tem `hAF` nem `hEsg`.
 */
const IGNORADOS_ESPERADOS = [
  'kit_banho_social:fam_lavatorio:hAF',
  'kit_banho_social:fam_lavatorio:hEsg',
  'kit_banho_lavabo:fam_lavatorio:hAF',
  'kit_banho_lavabo:fam_lavatorio:hEsg',
  'kit_banho_suite:fam_lavatorio:hAF',
  'kit_banho_suite:fam_lavatorio:hEsg',
];

/** Itens de um kit pelo id; erro no teste se o kit não existe. */
function itensDe(id: string): ItemKit[] {
  const kit = KITS.find((k) => k.id === id);
  if (!kit) throw new Error(`kit ausente: ${id}`);
  return kit.itens;
}

/** Resumo comparável de um item (sem depender do objeto vazio de `valoresDeNotas`). */
function resumo(i: ItemKit): [string, string | null, string, [number, number], number, Record<string, string>] {
  return [i.familiaId, i.tipoId ?? null, i.ancora, i.deslocamentoMm, i.rotacaoRelativa, i.valoresDeNotas ?? {}];
}

describe('kits de ambiente (ficha M46)', () => {
  it('tem 5 kits, com ids únicos', () => {
    expect(KITS).toHaveLength(5);
    expect(new Set(KITS.map((k) => k.id)).size).toBe(5);
  });

  it('nomes, ambientes e medidas mínimas são os da ficha', () => {
    expect(KITS.map((k) => [k.id, k.nome, k.ambiente, k.larguraMinMm, k.profundidadeMinMm])).toEqual([
      ['kit_banho_social', 'Banheiro social', 'banho', 1500, 1800],
      ['kit_banho_lavabo', 'Lavabo', 'banho', 1000, 1200],
      ['kit_cozinha_pia', 'Cozinha com pia', 'cozinha', 2400, 2000],
      ['kit_servico_tanque', 'Área de serviço', 'servico', 1800, 1500],
      ['kit_banho_suite', 'Banheiro de suíte', 'banho', 1700, 2000],
    ]);
  });

  it('os itens, âncoras, deslocamentos, rotações e notas são os da ficha', () => {
    expect(itensDe('kit_banho_social').map(resumo)).toEqual([
      ['fam_vaso_sanitario', null, 'parede_fundo', [700, 0], 0, {}],
      ['fam_lavatorio', null, 'parede_lateral', [500, 0], 0, { hAF: 'altura.aguaLavatorio', hEsg: 'altura.esgotoLavatorio' }],
      ['fam_chuveiro_misturador', null, 'canto', [450, 0], 0, { hInst: 'altura.aguaChuveiro' }],
    ]);
    expect(itensDe('kit_banho_lavabo').map(resumo)).toEqual([
      ['fam_vaso_sanitario', null, 'parede_fundo', [500, 0], 0, {}],
      ['fam_lavatorio', null, 'parede_lateral', [400, 0], 0, { hAF: 'altura.aguaLavatorio', hEsg: 'altura.esgotoLavatorio' }],
    ]);
    expect(itensDe('kit_cozinha_pia').map(resumo)).toEqual([
      ['fam_pia_cozinha', 'pia120', 'parede_fundo', [700, 0], 0, { hAF: 'altura.aguaPia', hAQ: 'altura.aguaPia', hEsg: 'altura.esgotoPia' }],
    ]);
    expect(itensDe('kit_servico_tanque').map(resumo)).toEqual([
      ['fam_tanque_lavar', 'tanque60', 'parede_fundo', [400, 0], 0, { hAF: 'altura.aguaTanque', hEsg: 'altura.esgotoTanque' }],
      ['fam_maquina_lavar_roupa', 'maq60', 'parede_fundo', [1250, 0], 0, { hAF: 'altura.aguaMaquina', hEsg: 'altura.esgotoMaquina' }],
    ]);
    expect(itensDe('kit_banho_suite').map(resumo)).toEqual([
      ['fam_vaso_sanitario', null, 'parede_fundo', [700, 0], 0, {}],
      ['fam_lavatorio', null, 'parede_fundo', [1100, 0], 0, { hAF: 'altura.aguaLavatorio', hEsg: 'altura.esgotoLavatorio' }],
      ['fam_chuveiro_eletrico', null, 'canto', [450, 0], 0, { hInst: 'altura.aguaChuveiro' }],
    ]);
  });

  it('toda família existe na biblioteca base ou MEP', () => {
    for (const kit of KITS) {
      for (const item of kit.itens) {
        const naBase = BIBLIOTECA_BASE.some((f) => f.id === item.familiaId);
        const naMep = BIBLIOTECA_MEP.some((f) => f.id === item.familiaId);
        expect(naBase || naMep, `${kit.id}: família ausente: ${item.familiaId}`).toBe(true);
        expect(familiaDaBiblioteca(item.familiaId)).toBeDefined();
      }
    }
  });

  it('todo tipo informado existe na família', () => {
    for (const kit of KITS) {
      for (const item of kit.itens) {
        if (item.tipoId === undefined) continue;
        const familia = familiaDaBiblioteca(item.familiaId);
        expect(
          familia?.tipos.some((t) => t.id === item.tipoId),
          `${kit.id}: tipo ausente em ${item.familiaId}: ${item.tipoId}`,
        ).toBe(true);
      }
    }
  });

  it('cada chave de valoresDeNotas é uma nota de altura do projeto', () => {
    for (const kit of KITS) {
      for (const item of kit.itens) {
        for (const chave of Object.values(item.valoresDeNotas ?? {})) {
          expect(CHAVES_ALTURA_NOTA_PADRAO, `${kit.id}: chave de nota: ${chave}`).toContain(chave);
        }
      }
    }
  });

  it('cada parâmetro de nota existe na família, salvo os ignorados esperados', () => {
    const ignorados: string[] = [];
    for (const kit of KITS) {
      for (const item of kit.itens) {
        const familia = familiaDaBiblioteca(item.familiaId);
        if (!familia) continue; // o teste de existência da família cobre
        for (const parametro of Object.keys(item.valoresDeNotas ?? {})) {
          if (!familia.parametros.some((p) => p.id === parametro)) ignorados.push(`${kit.id}:${item.familiaId}:${parametro}`);
        }
      }
    }
    expect(ignorados.sort()).toEqual([...IGNORADOS_ESPERADOS].sort());
  });

  it('nenhum item é de dispositivo elétrico nem de luminária', () => {
    for (const kit of KITS) {
      for (const item of kit.itens) {
        const familia = familiaDaBiblioteca(item.familiaId);
        expect(familia?.categoria, `${kit.id}: ${item.familiaId}`).not.toBe('dispositivo_eletrico');
        expect(familia?.categoria, `${kit.id}: ${item.familiaId}`).not.toBe('luminaria');
        expect(item.familiaId).not.toMatch(/tomada|interruptor|luminaria/i);
      }
    }
  });

  it('largura e profundidade mínimas são positivas', () => {
    for (const kit of KITS) {
      expect(kit.larguraMinMm, kit.id).toBeGreaterThan(0);
      expect(kit.profundidadeMinMm, kit.id).toBeGreaterThan(0);
    }
  });
});
