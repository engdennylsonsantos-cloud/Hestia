import type { Familia } from '../tipos.ts';
import { derivado } from './novosApoio.ts';
import { anelVentilacao, corpoVentilacao, dimensao, encaixeDe, familiaVentilacao, ligacaoVentilacao, mm, parametroDe, parametroDn, parametroEncaixe, parametroEspessura, tiposPorDn } from './tuboVentilacaoApoio.ts';

/*
 * Famílias novas de ventilação do esgoto (ficha M32): o terminal (tubo com chapéu) e o adaptador entre o esgoto e a ventilação.
 * O terminal sobe a partir da ligação `a` (na origem, saindo para −Z) e termina num chapéu que impede a entrada de água.
 * O adaptador é um anel curto, como a luva, com uma ponta de esgoto e outra de ventilação.
 */

const COMPRIMENTO_TERMINAL = derivado('Lt', 'Comprimento do terminal', '3 * De');

export const FAMILIA_VENT_TERMINAL: Familia = familiaVentilacao({
  id: 'fam_vent_terminal',
  nome: 'Terminal de ventilação',
  categoria: 'terminal_hidraulico',
  descricao: 'Terminal de ventilação do esgoto: tubo de PVC De × (De − 2e) de comprimento Lt = 3 De com chapéu circular no topo. Uma ligação na base (ponta A), fluxo nos dois sentidos. DN 40 a 100.',
  parametros: [
    parametroDn('DN', 'Diâmetro nominal (DN)', 50),
    parametroDe('DN'),
    parametroEspessura('DN'),
    COMPRIMENTO_TERMINAL,
    dimensao('L', 'Largura'),
    dimensao('A', 'Altura'),
    dimensao('P', 'Profundidade'),
  ],
  corpos: [
    corpoVentilacao('tubo', 'Tubo', 'tubo', { tipo: 'extrusao', perfil: anelVentilacao(), comprimento: 'Lt' }, { origem: ['0', '0', '0'] }),
    corpoVentilacao('chapeu', 'Chapéu', 'tampa', { tipo: 'extrusao', perfil: { tipo: 'circulo', diametro: 'De * 1.8' }, comprimento: 'De * 0.25' }, { origem: ['0', '0', 'Lt + De * 0.15'] }),
  ],
  ligacoes: [ligacaoVentilacao('a', 'Ponta A', ['0', '0', '0'], ['0', '0', '-1'], 'De')],
  ifc: { classe: 'IFCSTACKTERMINAL' },
  tipos: tiposPorDn((dn) => ({ L: mm(1.8 * dn), P: mm(1.8 * dn), A: mm(3.4 * dn) })),
  tipoPadrao: 'dn50',
});

const COMPRIMENTO_ADAPTADOR = derivado('Ll', 'Comprimento do adaptador', '2 * Lf');

export const FAMILIA_VENT_ADAPTADOR_ESGOTO: Familia = familiaVentilacao({
  id: 'fam_vent_adaptador_esgoto',
  nome: 'Adaptador esgoto–ventilação',
  categoria: 'conexao_tubo',
  descricao: 'Adaptador de PVC entre o esgoto e a ventilação: anel curto De × (De − 2e) de comprimento Ll = 2 Lf, com uma ponta de esgoto (A) e outra de ventilação (B).',
  parametros: [
    parametroDn('DN', 'Diâmetro nominal (DN)', 50),
    parametroDe('DN'),
    parametroEspessura('DN'),
    parametroEncaixe('DN'),
    COMPRIMENTO_ADAPTADOR,
    dimensao('L', 'Largura'),
    dimensao('A', 'Altura'),
    dimensao('P', 'Profundidade'),
  ],
  corpos: [corpoVentilacao('adaptador', 'Adaptador', 'conexao', { tipo: 'extrusao', perfil: anelVentilacao(), comprimento: 'Ll' }, { origem: ['0', '0', '0'] })],
  ligacoes: [
    { id: 'esgoto', nome: 'Ponta de esgoto', dominio: 'esgoto', sistema: 'Esgoto primário', secao: 'redonda', posicao: ['0', '0', '0'], direcao: ['0', '0', '-1'], diametro: 'De', fluxo: 'ambos' },
    ligacaoVentilacao('vent', 'Ponta de ventilação', ['0', '0', 'Ll'], ['0', '0', '1'], 'De'),
  ],
  ifc: { classe: 'IFCPIPEFITTING' },
  tipos: tiposPorDn((dn) => ({ L: dn, P: dn, A: mm(2 * encaixeDe(dn)) })),
  tipoPadrao: 'dn50',
});
