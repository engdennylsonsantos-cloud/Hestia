import {
  avisosDeOcupacao, diagnosticarEletrica, textoDoAvisoLimite, verificarComandos, verificarLimitesDeCircuitos, verificarRedeEletrica, classeEletrica,
} from '@hestia/engine';
import { isComponent, type Id, type Project } from '@hestia/model';
import { t as traduzir, type Lang } from '../../editor/i18n.ts';

/*
 * Conferir elétrica (ficha M58): UMA lista com tudo que a parte elétrica pede de atenção, juntando `diagnosticarEletrica`, a rede
 * física (`verificarRedeEletrica`, M59), os limites dos circuitos (`verificarLimitesDeCircuitos`, M52) e os comandos
 * (`verificarComandos`, M56). Só AVISOS: nada bloqueia nem corrige sozinho; a sugestão vem em texto. Os limites vêm das notas de
 * projeto (valores típicos de mercado, a conferir). Sem dimensionamento (fica no Quadro de cargas).
 */

export type Gravidade = 'erro' | 'aviso' | 'info';

export interface ItemConferir {
  /** Código unificado (ex.: `dispositivo_sem_caixa`, `muitos_pontos`). */
  codigo: string;
  gravidade: Gravidade;
  elementId?: Id;
  circuitoId?: Id;
  texto: string;
}

const ORDEM: Record<Gravidade, number> = { erro: 0, aviso: 1, info: 2 };

const textos = (codigo: string, lang: Lang, valor?: number, limite?: number): { gravidade: Gravidade; texto: string } | null => {
  const texto = (chave: Parameters<typeof traduzir>[1], args?: Record<string, string | number>): string => traduzir(lang, chave, args);
  const numeros = { valor: valor ?? 0, limite: limite ?? 0 };
  switch (codigo) {
    case 'dispositivo_sem_caixa':
      return { gravidade: 'aviso', texto: texto('m58_dispositivo_sem_caixa') };
    case 'caixa_vazia':
      return { gravidade: 'info', texto: texto('m58_caixa_vazia') };
    case 'caixa_acima_do_limite':
      return { gravidade: 'aviso', texto: texto('m58_caixa_acima_do_limite', numeros) };
    case 'eletroduto_acima_do_limite':
      return { gravidade: 'aviso', texto: texto('m58_eletroduto_acima_do_limite', numeros) };
    case 'caixa_passagem_acima_do_limite':
      return { gravidade: 'aviso', texto: texto('m58_caixa_passagem_acima_do_limite', numeros) };
    case 'trecho_sem_caixa_longo':
      return { gravidade: 'aviso', texto: texto('m58_trecho_sem_caixa_longo', numeros) };
    case 'curvas_entre_caixas':
      return { gravidade: 'aviso', texto: texto('m58_curvas_entre_caixas', numeros) };
    case 'caixa_sem_eletroduto':
      return { gravidade: 'aviso', texto: texto('m58_caixa_sem_eletroduto') };
    case 'circuito_sem_quadro':
      return { gravidade: 'aviso', texto: texto('m58_circuito_sem_quadro') };
    case 'ponto_sem_eletroduto':
      return { gravidade: 'aviso', texto: texto('m58_ponto_sem_eletroduto') };
    case 'quadro_sem_posicao':
      return { gravidade: 'erro', texto: texto('m58_quadro_sem_posicao', numeros) };
    case 'ponto_potencia_zero':
      return { gravidade: 'info', texto: texto('m58_ponto_potencia_zero') };
    case 'luminaria_sem_comando':
      return { gravidade: 'aviso', texto: texto('m58_luminaria_sem_comando') };
    default:
      return null;
  }
};

/** Junta todas as fontes numa lista única, sem repetir `(codigo, elementId, circuitoId)`, ordenada por gravidade, tipo e elemento. */
export function conferirEletrica(p: Project, lang: Lang = 'pt'): ItemConferir[] {
  const itens: ItemConferir[] = [];
  const vistos = new Set<string>();
  const adicionar = (codigo: string, elementId: Id | undefined, circuitoId: Id | undefined, valor?: number, limite?: number): void => {
    const t = textos(codigo, lang, valor, limite);
    if (!t) return;
    const chave = `${codigo}|${elementId ?? ''}|${circuitoId ?? ''}`;
    if (vistos.has(chave)) return;
    vistos.add(chave);
    itens.push({ codigo, gravidade: t.gravidade, ...(elementId !== undefined ? { elementId } : {}), ...(circuitoId !== undefined ? { circuitoId } : {}), texto: t.texto });
  };

  for (const d of diagnosticarEletrica(p)) {
    const e = p.elements[d.elementId];
    if (d.codigo === 'dispositivo_sem_eletroduto') {
      // Dispositivo dentro de caixa não precisa de eletroduto próprio (a caixa leva); fora de caixa o aviso é o de "sem caixa".
      if (isComponent(e) && classeEletrica(p, e) === 'caixa') adicionar('caixa_sem_eletroduto', d.elementId, undefined);
      continue;
    }
    adicionar(d.codigo, d.elementId, d.circuitoId, d.valor, d.limite);
  }
  for (const a of verificarRedeEletrica(p)) adicionar(a.codigo, a.elementId, a.circuitoId, a.valor, a.limite);
  // Fiação: eletroduto com mais condutores do que o limite de ocupação do projeto (só avisa).
  for (const a of avisosDeOcupacao(p)) {
    const chave = `${a.codigo}|${a.elementId}|`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    itens.push({ codigo: a.codigo, gravidade: 'aviso', elementId: a.elementId, texto: traduzir(lang, 'fio_conferir_ocupacao', { n: a.condutores, pct: String(Math.round(a.valor * 10) / 10).replace('.', ','), limite: a.limite }) });
  }
  for (const a of verificarLimitesDeCircuitos(p)) {
    const chave = `${a.codigo}|${a.elementId}|${a.circuitoId}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    const nome = p.circuitosEletricos?.[a.circuitoId]?.nome ?? a.circuitoId;
    itens.push({ codigo: a.codigo, gravidade: 'aviso', elementId: a.elementId, circuitoId: a.circuitoId, texto: `${nome}: ${textoDoAvisoLimite(a)}` });
  }
  for (const a of verificarComandos(p)) adicionar(a.codigo, a.elementId, undefined);

  return itens.sort((a, b) => ORDEM[a.gravidade] - ORDEM[b.gravidade] || (a.codigo < b.codigo ? -1 : a.codigo > b.codigo ? 1 : 0) || (a.elementId ?? '').localeCompare(b.elementId ?? ''));
}

/** Quantos itens pedem atenção (erro e aviso; a informação não conta). */
export const contarAvisos = (itens: readonly ItemConferir[]): number => itens.filter((i) => i.gravidade !== 'info').length;

/** "3 avisos", "1 aviso", "Sem avisos". */
export function textoDoContador(itens: readonly ItemConferir[], lang: Lang = 'pt'): string {
  const n = contarAvisos(itens);
  return n === 0 ? traduzir(lang, 'm58_contador_sem') : n === 1 ? traduzir(lang, 'm58_contador_um') : traduzir(lang, 'm58_contador_n', { n });
}

/** Rótulo da gravidade na lista ("Erros", "Avisos", "Informações"). */
export const rotuloGravidade = (g: Gravidade, lang: Lang = 'pt'): string =>
  traduzir(lang, g === 'erro' ? 'm58_gravidade_erro' : g === 'aviso' ? 'm58_gravidade_aviso' : 'm58_gravidade_info');
