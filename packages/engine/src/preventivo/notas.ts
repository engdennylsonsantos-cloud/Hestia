import type { Project } from '@hestia/model';

/*
 * Notas de projeto do PREVENTIVO (ficha M70 e NOTAS-PROJETO.md, seção 6). Enquanto `notaDe` da M70 não chega nesta base, este
 * adaptador lê `p.notasProjeto?.[chave]?.valor` e cai no padrão abaixo. Quando a M70 entrar, trocar o corpo de `notaPreventivo`
 * por `notaDe(p, chave)` e apagar a tabela local; nenhum chamador muda.
 */

// CONFERIR: valor típico de mercado (conferir). Todos em mm.
export const PADRAO_PREVENTIVO = {
  'incendio.extintor.raioCaminhamento': 20000,
  'incendio.extintor.alturaAlca': 1600,
  'incendio.extintor.alturaBase': 150,
  'incendio.hidrante.alturaRegistro': 1300,
  'incendio.hidrante.alcanceMangueira': 30000,
  'incendio.mangotinho.alcance': 30000,
  'incendio.reservaTecnicaL': 0,
  'incendio.sprinkler.espacamentoMax': 3000,
  'incendio.sprinkler.afastamentoParedeMax': 1500,
  'incendio.sprinkler.afastamentoParedeMin': 100,
  'incendio.sprinkler.distanciaForro': 150,
  'incendio.detector.espacamento': 8000,
  'incendio.detector.afastamentoParede': 4000,
  'incendio.acionador.altura': 1200,
  'incendio.acionador.distanciaSaida': 5000,
  'incendio.avisador.altura': 2200,
  'incendio.central.altura': 1500,
  'incendio.emergencia.altura': 2200,
  'incendio.emergencia.distanciaMax': 15000,
  'incendio.placaSaida.altura': 2300,
  'incendio.fuga.distanciaMax': 30000,
  'incendio.fuga.larguraMinSaida': 1100,
  'incendio.fuga.larguraMinRota': 1200,
} as const;

export type ChaveNotaPreventivo = keyof typeof PADRAO_PREVENTIVO;

/** Valor da nota do projeto (ou o padrão). Valor ausente, não numérico ou negativo cai no padrão; nunca lança. */
export function notaPreventivo(p: Project, chave: ChaveNotaPreventivo): number {
  const guardado = p.notasProjeto?.[chave]?.valor;
  return typeof guardado === 'number' && Number.isFinite(guardado) && guardado >= 0 ? guardado : PADRAO_PREVENTIVO[chave];
}
