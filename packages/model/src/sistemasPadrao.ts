import type { DominioLigacao } from './familia/tiposLigacao.ts';

/*
 * TABELA dos sistemas padrão (ficha M64): nome, sigla, domínio e cor. Usada pelo filtro de sistemas, pela legenda e pelo
 * navegador. A chave é `dominio:<dominio>` — a mesma que o filtro da vista usa — e a cor é o mesmo valor de `COR_DOMINIO`
 * do render, copiado aqui como texto `#rrggbb` porque o pacote `model` não importa o `render`.
 */

export interface SistemaPadrao {
  chave: string;
  nome: string;
  sigla: string;
  dominio: DominioLigacao;
  cor: string;
}

export const SISTEMAS_PADRAO: readonly SistemaPadrao[] = [
  { chave: 'dominio:agua_fria', nome: 'Água fria', sigla: 'AF', dominio: 'agua_fria', cor: '#1e88e5' },
  { chave: 'dominio:agua_quente', nome: 'Água quente', sigla: 'AQ', dominio: 'agua_quente', cor: '#e53935' },
  { chave: 'dominio:esgoto', nome: 'Esgoto', sigla: 'ES', dominio: 'esgoto', cor: '#6d4c41' },
  { chave: 'dominio:ventilacao', nome: 'Ventilação', sigla: 'VE', dominio: 'ventilacao', cor: '#90a4ae' },
  { chave: 'dominio:pluvial', nome: 'Pluvial', sigla: 'PL', dominio: 'pluvial', cor: '#00897b' },
  { chave: 'dominio:gas', nome: 'Gás', sigla: 'GN', dominio: 'gas', cor: '#fdd835' },
  { chave: 'dominio:incendio', nome: 'Incêndio', sigla: 'IN', dominio: 'incendio', cor: '#d81b60' },
  { chave: 'dominio:eletrica_forca', nome: 'Elétrica (força)', sigla: 'EF', dominio: 'eletrica_forca', cor: '#ff6f00' },
  { chave: 'dominio:eletroduto', nome: 'Eletroduto', sigla: 'ED', dominio: 'eletroduto', cor: '#546e7a' },
  { chave: 'dominio:eletrocalha', nome: 'Eletrocalha', sigla: 'EC', dominio: 'eletrocalha', cor: '#37474f' },
];

/** Linha do sistema padrão do domínio, ou `undefined` se o domínio não estiver na tabela. */
export function sistemaPadraoDoDominio(d: string): SistemaPadrao | undefined {
  return SISTEMAS_PADRAO.find((s) => s.dominio === d);
}
