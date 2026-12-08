import { consultarCircuitos, tabelasDoProjeto, type CircuitoConsultado, type Id, type Project, type TabelasDimensionamento, type TipoCircuito } from '@hestia/model';
import { comprimentoDoCircuito } from './comprimentoCircuito.ts';
import { circuitosAgrupadosDoCircuito } from './redeEletrica.ts';

/*
 * DIMENSIONAMENTO BÁSICO dos circuitos (ficha M65): para cada circuito, uma SUGESTÃO de seção do condutor, de disjuntor e a queda
 * de tensão, a partir da potência dos pontos que o usuário colocou e do comprimento real do traçado. Funções puras, sem tela, que
 * nunca lançam nem alteram o projeto. Escopo de propósito limitado a circuito residencial simples: NÃO calcula curto-circuito,
 * coordenação, aterramento nem proteção diferencial, e a hidráulica não é dimensionada. A única verificação de proteção é
 * `Ib ≤ In ≤ Iz`. Todos os números vêm das tabelas editáveis do projeto (valor típico de mercado, conferir); só a regra é fixa.
 */

/** Aviso fixo: sempre o primeiro item de `avisos` e o texto da faixa permanente da tela. */
export const AVISO_DIMENSIONAMENTO = 'Sugestão de cálculo básico: precisa de conferência de responsável técnico.';

const AVISO_SEM_CARGA = 'Circuito sem carga: seção mínima do uso e o menor disjuntor da tabela.';
const AVISO_SEM_COMPRIMENTO = 'Sem comprimento de traçado: queda de tensão não calculada. Ligue os pontos ao quadro com eletrodutos.';
const AVISO_EXCEDE = 'Carga acima da maior seção da tabela; dividir o circuito ou revisar a tabela.';
const AVISO_VAZIO = 'Circuito vazio: sem pontos.';

export interface EntradaDimensionamento {
  tipo: TipoCircuito;
  tensaoV: number;
  potenciaVA: number;
  /** `null` = o traçado não alcança nenhum ponto. */
  comprimentoM: number | null;
  /** Circuitos no mesmo eletroduto (>= 1). */
  agrupados: number;
}

export type SituacaoDimensionamento = 'ok' | 'sem_comprimento' | 'excede_tabela' | 'dados_invalidos';

export interface ResultadoDimensionamento {
  situacao: SituacaoDimensionamento;
  /** Ib: corrente de projeto (A). */
  correnteProjetoA: number | null;
  fatorAgrupamento: number;
  secaoMinimaMm2: number;
  secaoSugeridaMm2: number | null;
  /** Iz da seção sugerida, já com agrupamento e temperatura (A). */
  correnteAdmissivelA: number | null;
  disjuntorSugeridoA: number | null;
  /** Da seção sugerida; `null` sem comprimento. */
  quedaPct: number | null;
  /** O que obrigou a seção: o mínimo do uso, a corrente ou a queda de tensão. */
  motivoDaSecao: 'minima_do_uso' | 'corrente' | 'queda' | null;
  /** Português; o primeiro item é sempre `AVISO_DIMENSIONAMENTO`. */
  avisos: string[];
}

export interface EscolhaManual {
  secaoMm2?: number;
  disjuntorA?: number;
}

export interface DimensionamentoDoCircuito {
  circuitoId: Id;
  sugestao: ResultadoDimensionamento;
  escolha: ResultadoDimensionamento | null;
  /** A escolha manual quando existe; senão a sugestão. */
  final: ResultadoDimensionamento;
}

const finito = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

/** Número para as mensagens (até `casas` decimais, vírgula decimal). */
const fmt = (n: number, casas = 2): string => String(Math.round(n * 10 ** casas) / 10 ** casas).replace(/\./, ',');

/** Fator da linha com o maior número de circuitos que não passa de `agrupados`; acima da última linha vale a última; sem linha aplicável, 1. */
function fatorDeAgrupamento(t: TabelasDimensionamento, agrupados: number): number {
  let melhor: { circuitos: number; fator: number } | undefined;
  for (const l of t.fatorAgrupamento) if (l.circuitos <= agrupados && (melhor === undefined || l.circuitos > melhor.circuitos)) melhor = l;
  return melhor?.fator ?? 1;
}

/** Queda de tensão (%) no circuito de 2 condutores carregados: `2 × ρ × L × Ib / (seção × V) × 100`. */
const quedaDe = (t: TabelasDimensionamento, comprimentoM: number, ib: number, secaoMm2: number, tensaoV: number): number => ((2 * t.resistividade * comprimentoM * ib) / (secaoMm2 * tensaoV)) * 100;

/** Menor disjuntor da tabela com `In ≥ ib` (e `≤ limite` quando dado). */
function menorDisjuntor(t: TabelasDimensionamento, ib: number, limite = Infinity): number | null {
  const lista = [...t.disjuntoresA].sort((a, b) => a - b);
  return lista.find((n) => n >= ib - 1e-9 && n <= limite + 1e-9) ?? null;
}

function invalido(e: EntradaDimensionamento, t: TabelasDimensionamento, motivo: string): ResultadoDimensionamento {
  return {
    situacao: 'dados_invalidos',
    correnteProjetoA: null,
    fatorAgrupamento: 1,
    secaoMinimaMm2: t.secaoMinimaPorTipo[e.tipo] ?? 0,
    secaoSugeridaMm2: null,
    correnteAdmissivelA: null,
    disjuntorSugeridoA: null,
    quedaPct: null,
    motivoDaSecao: null,
    avisos: [AVISO_DIMENSIONAMENTO, motivo],
  };
}

function entradaInvalida(e: EntradaDimensionamento): string | null {
  if (!finito(e.tensaoV) || e.tensaoV <= 0) return 'Dados inválidos: a tensão do circuito precisa ser maior que zero.';
  if (!finito(e.potenciaVA) || e.potenciaVA < 0) return 'Dados inválidos: a potência do circuito não pode ser negativa.';
  if (!finito(e.agrupados) || e.agrupados < 1) return 'Dados inválidos: o número de circuitos agrupados precisa ser pelo menos 1.';
  if (e.comprimentoM !== null && (!finito(e.comprimentoM) || e.comprimentoM < 0)) return 'Dados inválidos: o comprimento do traçado não pode ser negativo.';
  return null;
}

/** Uma seção candidata passa na corrente? (`Ib ≤ In ≤ Iz` com algum disjuntor da tabela.) */
const passaNaCorrente = (t: TabelasDimensionamento, ib: number, iz: number): boolean => ib <= iz + 1e-9 && menorDisjuntor(t, ib, iz) !== null;

/** Sugestão de seção, disjuntor e queda para o circuito. Nunca lança. */
export function dimensionarCircuito(e: EntradaDimensionamento, t: TabelasDimensionamento): ResultadoDimensionamento {
  const erro = entradaInvalida(e);
  if (erro !== null) return invalido(e, t, erro);
  const ib = e.potenciaVA / e.tensaoV;
  const fAgrup = fatorDeAgrupamento(t, e.agrupados);
  const minima = t.secaoMinimaPorTipo[e.tipo] ?? 0;
  const secoes = [...t.correntePorSecao].sort((a, b) => a.secaoMm2 - b.secaoMm2).filter((l) => l.secaoMm2 >= minima);
  const avisos = [AVISO_DIMENSIONAMENTO];
  if (e.potenciaVA === 0) avisos.push(AVISO_SEM_CARGA);
  const base = { correnteProjetoA: ib, fatorAgrupamento: fAgrup, secaoMinimaMm2: minima };

  let anterior: { corrente: boolean; queda: boolean } | null = null;
  for (const linha of secoes) {
    const iz = linha.correnteA * fAgrup * t.fatorTemperatura;
    const corrente = passaNaCorrente(t, ib, iz);
    const queda = e.comprimentoM === null ? 0 : quedaDe(t, e.comprimentoM, ib, linha.secaoMm2, e.tensaoV);
    const quedaOk = e.comprimentoM === null || queda <= t.quedaMaximaPct + 1e-9;
    if (corrente && quedaOk) {
      if (e.comprimentoM === null) avisos.push(AVISO_SEM_COMPRIMENTO);
      const motivo = anterior === null ? 'minima_do_uso' : !anterior.corrente ? 'corrente' : !anterior.queda ? 'queda' : 'minima_do_uso';
      return {
        ...base,
        situacao: e.comprimentoM === null ? 'sem_comprimento' : 'ok',
        secaoSugeridaMm2: linha.secaoMm2,
        correnteAdmissivelA: iz,
        disjuntorSugeridoA: menorDisjuntor(t, ib, iz),
        quedaPct: e.comprimentoM === null ? null : queda,
        motivoDaSecao: motivo,
        avisos,
      };
    }
    anterior = { corrente, queda: quedaOk };
  }
  avisos.push(AVISO_EXCEDE);
  if (e.comprimentoM === null) avisos.push(AVISO_SEM_COMPRIMENTO);
  return { ...base, situacao: 'excede_tabela', secaoSugeridaMm2: null, correnteAdmissivelA: null, disjuntorSugeridoA: null, quedaPct: null, motivoDaSecao: null, avisos };
}

/**
 * Resultado com a escolha do usuário no lugar da sugestão (o que faltar na escolha vem da sugestão). Nunca recusa: só avisa quando
 * o condutor não aguenta a corrente, o disjuntor está fora de `Ib ≤ In ≤ Iz`, a seção fica abaixo do mínimo do uso ou a queda passa do limite.
 */
export function verificarEscolha(e: EntradaDimensionamento, t: TabelasDimensionamento, escolha: EscolhaManual): ResultadoDimensionamento {
  const sugestao = dimensionarCircuito(e, t);
  if (sugestao.situacao === 'dados_invalidos' || sugestao.correnteProjetoA === null) return sugestao;
  const ib = sugestao.correnteProjetoA;
  const secao = escolha.secaoMm2 ?? sugestao.secaoSugeridaMm2;
  const disjuntor = escolha.disjuntorA ?? sugestao.disjuntorSugeridoA ?? menorDisjuntor(t, ib);
  const avisos = [AVISO_DIMENSIONAMENTO];
  if (e.potenciaVA === 0) avisos.push(AVISO_SEM_CARGA);
  const linha = secao === null ? undefined : t.correntePorSecao.find((l) => l.secaoMm2 === secao);
  const iz = linha === undefined ? null : linha.correnteA * sugestao.fatorAgrupamento * t.fatorTemperatura;
  if (secao === null) avisos.push(AVISO_EXCEDE);
  else if (iz === null) avisos.push(`Seção ${secao} mm² fora da tabela de corrente: capacidade do condutor não conferida.`); // units-ok: seção do condutor (mm²), grandeza elétrica
  if (iz !== null && ib > iz + 1e-9) avisos.push(`Condutor não suporta a corrente: ${fmt(ib)} A contra ${fmt(iz)} A admissíveis.`);
  if (disjuntor !== null && disjuntor < ib - 1e-9) avisos.push(`Disjuntor menor que a corrente de projeto: ${disjuntor} A contra ${fmt(ib)} A.`);
  if (disjuntor !== null && iz !== null && disjuntor > iz + 1e-9) avisos.push(`Disjuntor acima da capacidade do condutor: ${disjuntor} A contra ${fmt(iz)} A.`);
  if (secao !== null && secao < sugestao.secaoMinimaMm2) avisos.push(`Seção abaixo do mínimo do uso (${sugestao.secaoMinimaMm2} mm²).`); // units-ok: seção do condutor (mm²), grandeza elétrica
  const queda = secao === null || e.comprimentoM === null ? null : quedaDe(t, e.comprimentoM, ib, secao, e.tensaoV);
  if (queda !== null && queda > t.quedaMaximaPct + 1e-9) avisos.push(`Queda de tensão acima do limite: ${fmt(queda)} % contra ${t.quedaMaximaPct} %.`);
  if (e.comprimentoM === null) avisos.push(AVISO_SEM_COMPRIMENTO);
  return {
    situacao: secao === null ? 'excede_tabela' : e.comprimentoM === null ? 'sem_comprimento' : 'ok',
    correnteProjetoA: ib,
    fatorAgrupamento: sugestao.fatorAgrupamento,
    secaoMinimaMm2: sugestao.secaoMinimaMm2,
    secaoSugeridaMm2: secao,
    correnteAdmissivelA: iz,
    disjuntorSugeridoA: disjuntor,
    quedaPct: queda,
    motivoDaSecao: escolha.secaoMm2 === undefined ? sugestao.motivoDaSecao : null,
    avisos,
  };
}

function entradaDoCircuito(p: Project, c: CircuitoConsultado): EntradaDimensionamento {
  return { tipo: c.tipo, tensaoV: c.tensao, potenciaVA: c.totalVA, comprimentoM: comprimentoDoCircuito(p, c).comprimentoM, agrupados: circuitosAgrupadosDoCircuito(p, c.id) };
}

/** Sugestão (e escolha manual, se houver) de cada circuito do projeto, por id. Nunca lança, não altera o projeto. */
export function dimensionarProjeto(p: Project): Record<Id, DimensionamentoDoCircuito> {
  const t = tabelasDoProjeto(p);
  const saida: Record<Id, DimensionamentoDoCircuito> = {};
  for (const c of consultarCircuitos(p).circuitos) {
    let entrada: EntradaDimensionamento;
    try {
      entrada = entradaDoCircuito(p, c);
    } catch {
      entrada = { tipo: c.tipo, tensaoV: c.tensao, potenciaVA: c.totalVA, comprimentoM: null, agrupados: 1 };
    }
    const sugestao = dimensionarCircuito(entrada, t);
    if (c.pontos.length === 0) sugestao.avisos.push(AVISO_VAZIO);
    const manual = p.dimensionamentoEletrico?.escolhas?.[c.id];
    const escolha = manual === undefined ? null : verificarEscolha(entrada, t, manual);
    if (escolha !== null && c.pontos.length === 0) escolha.avisos.push(AVISO_VAZIO);
    saida[c.id] = { circuitoId: c.id, sugestao, escolha, final: escolha ?? sugestao };
  }
  return saida;
}
