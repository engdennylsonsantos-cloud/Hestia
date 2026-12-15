import type { UsoAmbiente } from './tipos.ts';

/** Mínimos de um uso: área (em metros quadrados) e menor dimensão útil (em metros). */
export interface MinimoUso {
  area: number;
  menorDimensao: number;
}

/**
 * Perfil de parâmetros do crítico. Todas as grandezas em unidades SI (metros, metros quadrados, fração, grau não usado).
 * Os valores são pontos de partida editáveis: cada perfil descreve um padrão de projeto, não uma exigência externa.
 */
export interface PerfilCritico {
  id: string;
  nome: string;
  descricao: string;
  dimensoes: {
    /** Mínimos por uso; `quartoPrincipal` vale para suíte/quarto principal. */
    minimos: Partial<Record<UsoAmbiente | 'quartoPrincipal', MinimoUso>>;
    /** Perda relativa abaixo do mínimo a partir da qual o problema passa de importante a grave. */
    toleranciaGrave: number;
    /** Perda relativa até a qual o déficit é só observação (arredondamento de projeto). */
    toleranciaLeve: number;
    /** Folga (fração) para um ambiente "maior que o principal" contar na hierarquia de áreas. */
    hierarquiaFolga: number;
    /** Proporção (lado maior ÷ menor) acima da qual o ambiente de permanência fica ruim; e a de gravidade. */
    proporcaoMax: number;
    proporcaoGrave: number;
    /** Pé-direito mínimo (m) de ambiente de permanência e de ambiente transitório/úmido. */
    peDireitoPermanencia: number;
    peDireitoTransitorio: number;
    /** Área acima de N vezes o mínimo do uso é desproporcional: banho/lavabo/serviço/despensa/closet (`transitorio`) e demais (`permanencia`); circulação: fração da área do pavimento e piso absoluto (em metros quadrados). */
    excesso: { transitorio: number; permanencia: number; circulacaoFracao: number; circulacaoMinima: number };
  };
  luzAr: {
    /** Área de janela ÷ área de piso mínima: permanência e transitório (cozinha, serviço, banho…). */
    razaoPermanencia: number;
    razaoTransitorio: number;
    /** Abaixo desta fração do mínimo (ex.: 0,6 = 60 %) o déficit é importante; acima, observação. */
    fracaoImportante: number;
    /** Largura mínima (m) de passagem aberta para o ambiente contar iluminação/ventilação por empréstimo. */
    larguraEmprestimo: number;
    /** Profundidade do ambiente (m, medida da janela para dentro) ÷ altura do topo da janela: acima de `profundidadeMax` a luz não chega ao fundo; acima de `profundidadeImportante` o fundo fica escuro. */
    profundidadeMax: number;
    profundidadeImportante: number;
  };
  circulacao: {
    /** Fração máxima da área do pavimento ocupada por circulação. */
    razaoMax: number;
    /** Excesso sobre o máximo (múltiplo) a partir do qual passa de observação a importante. */
    excessoImportante: number;
    /** Largura útil mínima (m) de corredor e a que torna o corredor grave. */
    corredorMin: number;
    corredorGrave: number;
    /** Menor proporção (comprimento ÷ largura) para um ambiente de circulação contar como corredor. */
    corredorProporcao: number;
    /** Vão mínimo (m): porta de ambiente comum, de banho/serviço, e entrada principal. */
    portaInterna: number;
    portaUmida: number;
    portaEntrada: number;
    /** Falta (m) para o recomendado a partir da qual a porta passa de observação a importante. */
    portaFaltaImportante: number;
    /** Percurso máximo (m) entre a garagem ou a entrada de serviço e a cozinha. */
    garagemCozinhaMax: number;
  };
  escada: {
    espelhoMax: number;
    espelhoMin: number;
    pisoMin: number;
    /** Faixa de conforto de 2·espelho + piso (m). */
    relacaoMin: number;
    relacaoMax: number;
    /** Desvio (m) fora da faixa/limite a partir do qual passa de importante a grave. */
    desvioGraveRelacao: number;
    excessoGraveEspelho: number;
    faltaGravePiso: number;
    larguraMin: number;
    larguraGrave: number;
    /** Patamar plano mínimo (m) na chegada e na saída, e ao menos a largura da escada. */
    patamarMin: number;
    /** Distância mínima (m) entre o último/primeiro degrau e a soleira de uma porta, sem patamar entre os dois. */
    portaDistanciaMin: number;
    /** Profundidade (m) da faixa plana que a frente de uma porta precisa ter. */
    portaFrente: number;
  };
  prumada: {
    /** Fração mínima da área do ambiente molhado superior que deve cair sobre ambiente molhado do pavimento de baixo. */
    coberturaMin: number;
  };
  /** Folgas de uso e conjuntos mínimos de "mobiliabilidade": o perfil recomenda estes valores às regras de mobiliário. */
  mobiliario: {
    folgaLateralCama: number;
    folgaPeCama: number;
    folgaFrenteArmario: number;
    folgaFrenteBancada: number;
    folgaFrenteLouca: number;
    folgaLateralLouca: number;
    recuoCadeira: number;
    passagemMinima: number;
    camaCasal: { largura: number; comprimento: number };
    criadoMudo: { largura: number; profundidade: number };
    sofa: { largura: number; profundidade: number };
    distanciaTv: { min: number; max: number };
    mesa4: { largura: number; profundidade: number };
    mesa6: { largura: number; profundidade: number };
  };
  /** Portas: batentes, sentido de abertura, arcos, alinhamento e parede útil. Medidas em metros. */
  portas: {
    /** Trecho de parede livre mínimo entre a borda do vão e a parede perpendicular (batente). */
    jambaMin: number;
    /** Trecho livre desejado (alvo das sugestões de deslocamento). */
    jambaAlvo: number;
    /** Porta no meio de parede curta: se o MAIOR dos dois trechos laterais também fica abaixo disto, nenhum lado comporta móvel ou painel. */
    tocoEstreito: number;
    /** Diferença (m) entre as folgas das duas pontas a partir da qual a dobradiça deve trocar de lado; e a que a torna importante. */
    dobradicaDiferenca: number;
    dobradicaImportante: number;
    /** Distância máxima (m) em que uma parede perpendicular conta para a folha encostar. */
    alcanceParede: number;
    /** Sobreposição (m) entre arcos a partir da qual as folhas colidem; abaixo disso (ou a esta distância) só se tocam. */
    arcoColisao: number;
    arcoToque: number;
    /** Banho com área menor que esta (em metros quadrados) não comporta porta abrindo sobre o vaso. */
    banhoPequenoArea: number;
    /** Faixa (m) de desalinhamento entre portas frente a frente que vale observação. */
    alinhamentoMin: number;
    alinhamentoMax: number;
    /** Trecho contínuo mínimo (m) de parede livre para a cabeceira da cama de casal. */
    cabeceiraMin: number;
    /** Distância (m) até onde a vista direta para vaso ou cama conta. */
    vistaAlcance: number;
  };
  /** Racionalidade da planta: alinhamento de paredes, eixos, continuidade e apoio entre pavimentos. */
  racionalidade: {
    /** Faces/eixos dentro desta distância (m) são o mesmo alinhamento. */
    toleranciaEixo: number;
    /** Linhas distintas por direção, por ambiente: acima disso a planta é fragmentada. */
    eixosPorAmbienteMax: number;
    /** Diferença de eixo entre paredes paralelas que é "dente": faixa (m). */
    denteMin: number;
    denteMax: number;
    /** Recuo/avanço de fachada abaixo deste valor (m) é pequeno demais para ter função. */
    recuoPequeno: number;
    /** Quantidade de recuos pequenos numa fachada a partir da qual há observação. */
    recuosPequenosMax: number;
    /** Lacuna máxima (m) entre duas paredes de mesmo eixo que deveriam ser uma só. */
    lacunaContinuidade: number;
    /** Parede de cima fora de qualquer eixo inferior por mais que isto (m) fica sem apoio. */
    apoioTolerancia: number;
    /** Sem leitura de vigas, o trecho sem apoio é observação; acima deste comprimento (m), ou em parede externa, é importante. */
    apoioTrechoImportante: number;
    /** Maior avanço (m) de laje em balanço além do apoio de baixo que ainda conta como apoio da parede de cima. */
    // CONFERIR: valor típico de mercado (conferir)
    apoioBalancoMax: number;
    /** Módulo de projeto (m); 0 = desligado. */
    modulo: number;
    moduloTolerancia: number;
  };
}

const m = (area: number, menorDimensao: number): MinimoUso => ({ area, menorDimensao });

export const PERFIL_PADRAO: PerfilCritico = {
  id: 'residencial-padrao',
  nome: 'Residencial — padrão',
  descricao: 'Casa ou apartamento de padrão médio, com boa prática de conforto e funcionalidade.',
  dimensoes: {
    minimos: {
      quarto: m(9, 2.6),
      quartoPrincipal: m(12, 3),
      sala: m(12, 3),
      jantar: m(8, 2.4),
      cozinha: m(6, 2),
      banho: m(3.6, 1.5),
      lavabo: m(1.6, 1),
      servico: m(3, 1.4),
      escritorio: m(6, 2),
      garagem: m(12, 2.4),
    },
    toleranciaGrave: 0.25,
    toleranciaLeve: 0.05,
    hierarquiaFolga: 0.05,
    proporcaoMax: 2.2,
    proporcaoGrave: 3,
    peDireitoPermanencia: 2.5,
    peDireitoTransitorio: 2.3,
    excesso: { transitorio: 2.5, permanencia: 3.5, circulacaoFracao: 0.2, circulacaoMinima: 6 },
  },
  luzAr: { razaoPermanencia: 0.125, razaoTransitorio: 0.0625, fracaoImportante: 0.6, larguraEmprestimo: 1.4, profundidadeMax: 2.5, profundidadeImportante: 3.2 },
  circulacao: {
    razaoMax: 0.15,
    excessoImportante: 1.35,
    corredorMin: 0.9,
    corredorGrave: 0.75,
    corredorProporcao: 2.5,
    portaInterna: 0.8,
    portaUmida: 0.7,
    portaEntrada: 0.9,
    portaFaltaImportante: 0.1,
    garagemCozinhaMax: 12,
  },
  escada: {
    espelhoMax: 0.18,
    espelhoMin: 0.15,
    pisoMin: 0.27,
    relacaoMin: 0.62,
    relacaoMax: 0.65,
    desvioGraveRelacao: 0.04,
    excessoGraveEspelho: 0.02,
    faltaGravePiso: 0.05,
    larguraMin: 0.9,
    larguraGrave: 0.75,
    patamarMin: 0.9,
    portaDistanciaMin: 0.6,
    portaFrente: 0.9,
  },
  prumada: { coberturaMin: 0.5 },
  portas: {
    jambaMin: 0.1,
    jambaAlvo: 0.15,
    tocoEstreito: 0.6,
    dobradicaDiferenca: 0.15,
    dobradicaImportante: 0.6,
    alcanceParede: 2,
    arcoColisao: 0.05,
    arcoToque: 0.03,
    banhoPequenoArea: 2.5,
    alinhamentoMin: 0.05,
    alinhamentoMax: 0.3,
    cabeceiraMin: 1.4,
    vistaAlcance: 4,
  },
  racionalidade: {
    toleranciaEixo: 0.01,
    eixosPorAmbienteMax: 1.6,
    denteMin: 0.02,
    denteMax: 0.2,
    recuoPequeno: 0.3,
    recuosPequenosMax: 2,
    lacunaContinuidade: 0.6,
    apoioTolerancia: 0.1,
    apoioTrechoImportante: 3,
    apoioBalancoMax: 1.5,
    modulo: 0,
    moduloTolerancia: 0.01,
  },
  mobiliario: {
    folgaLateralCama: 0.6,
    folgaPeCama: 0.9,
    folgaFrenteArmario: 0.8,
    folgaFrenteBancada: 1,
    folgaFrenteLouca: 0.6,
    folgaLateralLouca: 0.2,
    recuoCadeira: 0.75,
    passagemMinima: 0.6,
    camaCasal: { largura: 1.4, comprimento: 1.9 },
    criadoMudo: { largura: 0.45, profundidade: 0.4 },
    sofa: { largura: 2.1, profundidade: 0.9 },
    distanciaTv: { min: 1.8, max: 3.5 },
    mesa4: { largura: 1.2, profundidade: 0.8 },
    mesa6: { largura: 1.6, profundidade: 0.9 },
  },
};

export const PERFIL_COMPACTO: PerfilCritico = {
  ...PERFIL_PADRAO,
  id: 'residencial-compacto',
  nome: 'Residencial — compacto',
  descricao: 'Habitação de área reduzida: mínimos enxutos, mantendo funcionalidade básica.',
  dimensoes: {
    minimos: {
      quarto: m(7.5, 2.3),
      quartoPrincipal: m(9, 2.6),
      sala: m(9, 2.6),
      jantar: m(6, 2.2),
      cozinha: m(4.5, 1.6),
      banho: m(2.8, 1.3),
      lavabo: m(1.2, 0.9),
      servico: m(2, 1.2),
      escritorio: m(4.5, 1.8),
      garagem: m(10, 2.2),
    },
    toleranciaGrave: 0.25,
    toleranciaLeve: 0.05,
    hierarquiaFolga: 0.05,
    proporcaoMax: 2.4,
    proporcaoGrave: 3.2,
    peDireitoPermanencia: 2.4,
    peDireitoTransitorio: 2.2,
    excesso: { transitorio: 2.5, permanencia: 3, circulacaoFracao: 0.15, circulacaoMinima: 5 },
  },
  luzAr: { razaoPermanencia: 0.1, razaoTransitorio: 0.05, fracaoImportante: 0.6, larguraEmprestimo: 1.2, profundidadeMax: 3, profundidadeImportante: 3.6 },
  circulacao: {
    razaoMax: 0.12,
    excessoImportante: 1.35,
    corredorMin: 0.8,
    corredorGrave: 0.7,
    corredorProporcao: 2.5,
    portaInterna: 0.7,
    portaUmida: 0.6,
    portaEntrada: 0.8,
    portaFaltaImportante: 0.1,
    garagemCozinhaMax: 10,
  },
  escada: { ...PERFIL_PADRAO.escada, espelhoMax: 0.19, pisoMin: 0.25, relacaoMin: 0.6, relacaoMax: 0.66, larguraMin: 0.8, larguraGrave: 0.7, patamarMin: 0.8 },
  mobiliario: {
    ...PERFIL_PADRAO.mobiliario,
    folgaLateralCama: 0.5,
    folgaPeCama: 0.7,
    folgaFrenteArmario: 0.7,
    folgaFrenteBancada: 0.9,
    camaCasal: { largura: 1.4, comprimento: 1.9 },
    sofa: { largura: 1.8, profundidade: 0.85 },
    distanciaTv: { min: 1.5, max: 3 },
    mesa4: { largura: 0.9, profundidade: 0.9 },
  },
  portas: { ...PERFIL_PADRAO.portas, jambaMin: 0.08, jambaAlvo: 0.12, banhoPequenoArea: 2.2, alcanceParede: 1.8, cabeceiraMin: 1.4 },
  racionalidade: { ...PERFIL_PADRAO.racionalidade, eixosPorAmbienteMax: 1.8 },
};

export const PERFIL_ALTO_PADRAO: PerfilCritico = {
  ...PERFIL_PADRAO,
  id: 'residencial-alto-padrao',
  nome: 'Residencial — alto padrão',
  descricao: 'Residência de alto padrão: ambientes generosos, circulação confortável, escada amena.',
  dimensoes: {
    minimos: {
      quarto: m(12, 3),
      quartoPrincipal: m(16, 3.4),
      sala: m(20, 3.6),
      jantar: m(12, 3),
      cozinha: m(10, 2.4),
      banho: m(5, 1.8),
      lavabo: m(2.4, 1.2),
      servico: m(5, 1.8),
      escritorio: m(9, 2.4),
      garagem: m(15, 2.7),
    },
    toleranciaGrave: 0.25,
    toleranciaLeve: 0.05,
    hierarquiaFolga: 0.05,
    proporcaoMax: 2,
    proporcaoGrave: 2.8,
    peDireitoPermanencia: 2.7,
    peDireitoTransitorio: 2.5,
    excesso: { transitorio: 3, permanencia: 4, circulacaoFracao: 0.25, circulacaoMinima: 8 },
  },
  luzAr: { razaoPermanencia: 0.15, razaoTransitorio: 0.08, fracaoImportante: 0.6, larguraEmprestimo: 1.6, profundidadeMax: 2.2, profundidadeImportante: 2.8 },
  circulacao: {
    razaoMax: 0.18,
    excessoImportante: 1.35,
    corredorMin: 1.1,
    corredorGrave: 0.9,
    corredorProporcao: 2.5,
    portaInterna: 0.9,
    portaUmida: 0.8,
    portaEntrada: 1,
    portaFaltaImportante: 0.1,
    garagemCozinhaMax: 18,
  },
  escada: { ...PERFIL_PADRAO.escada, espelhoMax: 0.175, pisoMin: 0.28, relacaoMin: 0.62, relacaoMax: 0.64, larguraMin: 1.1, larguraGrave: 0.9, patamarMin: 1 },
  mobiliario: {
    ...PERFIL_PADRAO.mobiliario,
    folgaLateralCama: 0.75,
    folgaPeCama: 1,
    folgaFrenteArmario: 0.9,
    folgaFrenteBancada: 1.2,
    folgaFrenteLouca: 0.7,
    camaCasal: { largura: 1.9, comprimento: 2.1 },
    sofa: { largura: 2.4, profundidade: 1 },
    distanciaTv: { min: 2.2, max: 4 },
    mesa4: { largura: 1.4, profundidade: 0.9 },
    mesa6: { largura: 1.8, profundidade: 1 },
  },
  portas: { ...PERFIL_PADRAO.portas, jambaMin: 0.12, jambaAlvo: 0.2, banhoPequenoArea: 3, cabeceiraMin: 1.8, alinhamentoMax: 0.35 },
  racionalidade: { ...PERFIL_PADRAO.racionalidade, eixosPorAmbienteMax: 1.5, recuoPequeno: 0.4 },
};

export const PERFIS_CRITICO: readonly PerfilCritico[] = [PERFIL_PADRAO, PERFIL_COMPACTO, PERFIL_ALTO_PADRAO];

export const perfilPorId = (id: string): PerfilCritico | undefined => PERFIS_CRITICO.find((p) => p.id === id);
