/*
 * Dados dos kits de ambiente (ficha M46): banheiro social, lavabo, cozinha com pia, área de serviço e banheiro de suíte.
 * Só dados e tipos: o planejamento e a aplicação ficam na M45. Nenhum kit traz ponto elétrico.
 *
 * Deslocamento = distância (mm) da âncora ao ponto de inserção do item: x ao longo da parede de referência, y para dentro
 * do ambiente. Rotação relativa em graus; 0 = frente do aparelho para dentro do ambiente. Todos os números são valor
 * típico de mercado (conferir).
 */

export type AncoraKit = 'canto' | 'parede_fundo' | 'parede_lateral' | 'centro';

export interface ItemKit {
  familiaId: string;
  tipoId?: string;
  ancora: AncoraKit;
  deslocamentoMm: [number, number];
  rotacaoRelativa: number;
  valoresDeNotas?: Record<string, string>;
}

export interface Kit {
  id: string;
  nome: string;
  ambiente: 'banho' | 'cozinha' | 'servico';
  larguraMinMm: number;
  profundidadeMinMm: number;
  itens: ItemKit[];
}

export const KITS: readonly Kit[] = [
  {
    id: 'kit_banho_social',
    nome: 'Banheiro social',
    ambiente: 'banho',
    larguraMinMm: 1500, // CONFERIR: valor típico de mercado (conferir)
    profundidadeMinMm: 1800, // CONFERIR: valor típico de mercado (conferir)
    itens: [
      {
        familiaId: 'fam_vaso_sanitario',
        ancora: 'parede_fundo',
        deslocamentoMm: [700, 0], // CONFERIR: valor típico de mercado (conferir)
        rotacaoRelativa: 0, // CONFERIR: valor típico de mercado (conferir)
        valoresDeNotas: {},
      },
      {
        familiaId: 'fam_lavatorio',
        ancora: 'parede_lateral',
        deslocamentoMm: [500, 0], // CONFERIR: valor típico de mercado (conferir)
        rotacaoRelativa: 0, // CONFERIR: valor típico de mercado (conferir)
        valoresDeNotas: { hAF: 'altura.aguaLavatorio', hEsg: 'altura.esgotoLavatorio' },
      },
      {
        familiaId: 'fam_chuveiro_misturador',
        ancora: 'canto',
        deslocamentoMm: [450, 0], // CONFERIR: valor típico de mercado (conferir)
        rotacaoRelativa: 0, // CONFERIR: valor típico de mercado (conferir)
        valoresDeNotas: { hInst: 'altura.aguaChuveiro' },
      },
    ],
  },
  {
    id: 'kit_banho_lavabo',
    nome: 'Lavabo',
    ambiente: 'banho',
    larguraMinMm: 1000, // CONFERIR: valor típico de mercado (conferir)
    profundidadeMinMm: 1200, // CONFERIR: valor típico de mercado (conferir)
    itens: [
      {
        familiaId: 'fam_vaso_sanitario',
        ancora: 'parede_fundo',
        deslocamentoMm: [500, 0], // CONFERIR: valor típico de mercado (conferir)
        rotacaoRelativa: 0, // CONFERIR: valor típico de mercado (conferir)
        valoresDeNotas: {},
      },
      {
        familiaId: 'fam_lavatorio',
        ancora: 'parede_lateral',
        deslocamentoMm: [400, 0], // CONFERIR: valor típico de mercado (conferir)
        rotacaoRelativa: 0, // CONFERIR: valor típico de mercado (conferir)
        valoresDeNotas: { hAF: 'altura.aguaLavatorio', hEsg: 'altura.esgotoLavatorio' },
      },
    ],
  },
  {
    id: 'kit_cozinha_pia',
    nome: 'Cozinha com pia',
    ambiente: 'cozinha',
    larguraMinMm: 2400, // CONFERIR: valor típico de mercado (conferir)
    profundidadeMinMm: 2000, // CONFERIR: valor típico de mercado (conferir)
    itens: [
      {
        familiaId: 'fam_pia_cozinha',
        tipoId: 'pia120',
        ancora: 'parede_fundo',
        deslocamentoMm: [700, 0], // CONFERIR: valor típico de mercado (conferir)
        rotacaoRelativa: 0, // CONFERIR: valor típico de mercado (conferir)
        valoresDeNotas: { hAF: 'altura.aguaPia', hAQ: 'altura.aguaPia', hEsg: 'altura.esgotoPia' },
      },
    ],
  },
  {
    id: 'kit_servico_tanque',
    nome: 'Área de serviço',
    ambiente: 'servico',
    larguraMinMm: 1800, // CONFERIR: valor típico de mercado (conferir)
    profundidadeMinMm: 1500, // CONFERIR: valor típico de mercado (conferir)
    itens: [
      {
        familiaId: 'fam_tanque_lavar',
        tipoId: 'tanque60',
        ancora: 'parede_fundo',
        deslocamentoMm: [400, 0], // CONFERIR: valor típico de mercado (conferir)
        rotacaoRelativa: 0, // CONFERIR: valor típico de mercado (conferir)
        valoresDeNotas: { hAF: 'altura.aguaTanque', hEsg: 'altura.esgotoTanque' },
      },
      {
        familiaId: 'fam_maquina_lavar_roupa',
        tipoId: 'maq60',
        ancora: 'parede_fundo',
        deslocamentoMm: [1250, 0], // CONFERIR: valor típico de mercado (conferir)
        rotacaoRelativa: 0, // CONFERIR: valor típico de mercado (conferir)
        valoresDeNotas: { hAF: 'altura.aguaMaquina', hEsg: 'altura.esgotoMaquina' },
      },
    ],
  },
  {
    id: 'kit_banho_suite',
    nome: 'Banheiro de suíte',
    ambiente: 'banho',
    larguraMinMm: 1700, // CONFERIR: valor típico de mercado (conferir)
    profundidadeMinMm: 2000, // CONFERIR: valor típico de mercado (conferir)
    itens: [
      {
        familiaId: 'fam_vaso_sanitario',
        ancora: 'parede_fundo',
        deslocamentoMm: [700, 0], // CONFERIR: valor típico de mercado (conferir)
        rotacaoRelativa: 0, // CONFERIR: valor típico de mercado (conferir)
        valoresDeNotas: {},
      },
      {
        familiaId: 'fam_lavatorio',
        ancora: 'parede_fundo',
        deslocamentoMm: [1100, 0], // CONFERIR: valor típico de mercado (conferir)
        rotacaoRelativa: 0, // CONFERIR: valor típico de mercado (conferir)
        valoresDeNotas: { hAF: 'altura.aguaLavatorio', hEsg: 'altura.esgotoLavatorio' },
      },
      {
        familiaId: 'fam_chuveiro_eletrico',
        ancora: 'canto',
        deslocamentoMm: [450, 0], // CONFERIR: valor típico de mercado (conferir)
        rotacaoRelativa: 0, // CONFERIR: valor típico de mercado (conferir)
        valoresDeNotas: { hInst: 'altura.aguaChuveiro' },
      },
    ],
  },
];
