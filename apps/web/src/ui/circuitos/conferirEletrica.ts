import {
  diagnosticarEletrica, textoDoAvisoLimite, verificarComandos, verificarLimitesDeCircuitos, verificarRedeEletrica, classeEletrica,
} from '@hestia/engine';
import { isComponent, type Id, type Project } from '@hestia/model';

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

const textos = (codigo: string, valor?: number, limite?: number): { gravidade: Gravidade; texto: string } | null => {
  switch (codigo) {
    case 'dispositivo_sem_caixa':
      return { gravidade: 'aviso', texto: 'Dispositivo fora de caixa. Selecione-o e use Ponto elétrico para colocá-lo numa caixa.' };
    case 'caixa_vazia':
      return { gravidade: 'info', texto: 'Caixa sem nenhum dispositivo.' };
    case 'caixa_acima_do_limite':
      return { gravidade: 'aviso', texto: `Caixa com ${valor} dispositivos (limite ${limite}). Use uma caixa maior ou divida os pontos.` };
    case 'eletroduto_acima_do_limite':
      return { gravidade: 'aviso', texto: `Eletroduto com ${valor} circuitos (limite ${limite}). Separe o traçado ou ajuste o limite nas notas de projeto.` };
    case 'caixa_passagem_acima_do_limite':
      return { gravidade: 'aviso', texto: `Caixa de passagem com ${valor} circuitos (limite ${limite}).` };
    case 'trecho_sem_caixa_longo':
      return { gravidade: 'aviso', texto: `Trecho reto de ${valor} mm sem caixa de passagem (limite ${limite} mm). Insira uma caixa de passagem.` };
    case 'curvas_entre_caixas':
      return { gravidade: 'aviso', texto: `${valor} curvas entre caixas (limite ${limite}). Insira uma caixa de passagem.` };
    case 'caixa_sem_eletroduto':
      return { gravidade: 'aviso', texto: 'Caixa sem eletroduto ligado.' };
    case 'circuito_sem_quadro':
      return { gravidade: 'aviso', texto: 'Circuito sem quadro. Escolha o quadro no painel Circuitos.' };
    case 'ponto_sem_eletroduto':
      return { gravidade: 'aviso', texto: 'Ponto sem caminho de eletroduto até o quadro. Ligue o circuito ao quadro.' };
    case 'quadro_sem_posicao':
      return { gravidade: 'erro', texto: `Quadro com ${valor} circuitos e só ${limite} posições. Aumente as posições do quadro.` };
    case 'ponto_potencia_zero':
      return { gravidade: 'info', texto: 'Ponto com potência zero.' };
    case 'luminaria_sem_comando':
      return { gravidade: 'aviso', texto: 'Luminária sem interruptor. Use Comando de luz para ligá-la.' };
    default:
      return null;
  }
};

/** Junta todas as fontes numa lista única, sem repetir `(codigo, elementId, circuitoId)`, ordenada por gravidade, tipo e elemento. */
export function conferirEletrica(p: Project): ItemConferir[] {
  const itens: ItemConferir[] = [];
  const vistos = new Set<string>();
  const adicionar = (codigo: string, elementId: Id | undefined, circuitoId: Id | undefined, valor?: number, limite?: number): void => {
    const t = textos(codigo, valor, limite);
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
export function textoDoContador(itens: readonly ItemConferir[]): string {
  const n = contarAvisos(itens);
  return n === 0 ? 'Sem avisos' : n === 1 ? '1 aviso' : `${n} avisos`;
}

export const ROTULO_GRAVIDADE: Record<Gravidade, string> = { erro: 'Erros', aviso: 'Avisos', info: 'Informações' };
