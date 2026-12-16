/** Dados do guia de uso (M63): os passos da casa térrea e do sobrado, na mesma ordem do GUIA-USO. */
export interface PassoGuia {
  id: string;
  chaveTitulo: string;
  chaveTexto: string;
  acao?: { tipo: 'ferramenta' | 'botao' | 'painel'; alvo: string };
}

export interface TrilhaGuia {
  id: 'casa_terrea' | 'sobrado';
  chaveTitulo: string;
  disciplinas: ('hidro' | 'eletrica' | 'incendio')[];
  passos: PassoGuia[];
}

/** Lista fechada dos alvos que o painel pode abrir (ficha M63). */
export const ALVOS_ACAO = [
  'aparelhoSanitario',
  'ligarTodas',
  'ligar',
  'tubo',
  'pontoEletrico',
  'quadroEletrico',
  'circuitos',
  'quadroDeCargas',
  'conferirEletrica',
  'notasProjeto',
  'preventivoPreset',
  'gradeAmbiente',
  'rotaFuga',
] as const;

function passo(trilha: TrilhaGuia['id'], n: number, acao?: PassoGuia['acao']): PassoGuia {
  return {
    id: `${trilha}.${n}`,
    chaveTitulo: `guia_${trilha}_${n}_titulo`,
    chaveTexto: `guia_${trilha}_${n}_texto`,
    ...(acao === undefined ? {} : { acao }),
  };
}

export const TRILHAS_GUIA: readonly TrilhaGuia[] = [
  {
    id: 'casa_terrea',
    chaveTitulo: 'guia_trilha_casa_terrea_titulo',
    disciplinas: ['hidro', 'eletrica', 'incendio'],
    passos: [
      passo('casa_terrea', 1),
      passo('casa_terrea', 2),
      passo('casa_terrea', 3, { tipo: 'painel', alvo: 'notasProjeto' }),
      passo('casa_terrea', 4),
      passo('casa_terrea', 5, { tipo: 'botao', alvo: 'aparelhoSanitario' }),
      passo('casa_terrea', 6),
      passo('casa_terrea', 7, { tipo: 'botao', alvo: 'aparelhoSanitario' }),
      passo('casa_terrea', 8, { tipo: 'botao', alvo: 'ligarTodas' }),
      passo('casa_terrea', 9, { tipo: 'ferramenta', alvo: 'ligar' }),
      passo('casa_terrea', 10),
      passo('casa_terrea', 11),
      passo('casa_terrea', 12),
      passo('casa_terrea', 13, { tipo: 'botao', alvo: 'pontoEletrico' }),
      passo('casa_terrea', 14),
      passo('casa_terrea', 15, { tipo: 'botao', alvo: 'quadroEletrico' }),
      passo('casa_terrea', 16, { tipo: 'painel', alvo: 'circuitos' }),
      passo('casa_terrea', 17),
      passo('casa_terrea', 18),
      passo('casa_terrea', 19, { tipo: 'painel', alvo: 'conferirEletrica' }),
      passo('casa_terrea', 20, { tipo: 'painel', alvo: 'quadroDeCargas' }),
      passo('casa_terrea', 21, { tipo: 'botao', alvo: 'preventivoPreset' }),
      passo('casa_terrea', 22),
      passo('casa_terrea', 23, { tipo: 'painel', alvo: 'circuitos' }),
      passo('casa_terrea', 24, { tipo: 'ferramenta', alvo: 'gradeAmbiente' }),
      passo('casa_terrea', 25, { tipo: 'ferramenta', alvo: 'rotaFuga' }),
      passo('casa_terrea', 26),
      passo('casa_terrea', 27),
      passo('casa_terrea', 28),
    ],
  },
  {
    id: 'sobrado',
    chaveTitulo: 'guia_trilha_sobrado_titulo',
    disciplinas: ['hidro', 'eletrica', 'incendio'],
    passos: [
      passo('sobrado', 1, { tipo: 'painel', alvo: 'conferirEletrica' }),
      passo('sobrado', 2),
      passo('sobrado', 3),
      passo('sobrado', 4, { tipo: 'botao', alvo: 'ligarTodas' }),
      passo('sobrado', 5, { tipo: 'botao', alvo: 'pontoEletrico' }),
      passo('sobrado', 6, { tipo: 'ferramenta', alvo: 'ligar' }),
      passo('sobrado', 7),
      passo('sobrado', 8, { tipo: 'ferramenta', alvo: 'rotaFuga' }),
      passo('sobrado', 9, { tipo: 'painel', alvo: 'conferirEletrica' }),
      passo('sobrado', 10),
    ],
  },
];
