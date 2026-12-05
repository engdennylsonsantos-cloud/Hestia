import type { Project } from './types.ts';
import { t, type Lang } from './i18n.ts';
import type { Hemisferio } from './coordenadasUtm.ts';

const GRAU = Math.PI / 180;

/** Atmosfera mínima lida pelo cálculo do sol (o bloco de render pode estar ausente ou antigo). */
interface AtmosferaSol {
  latitude?: number;
  longitude?: number;
  timeZone?: number;
  trueNorthOffset?: number;
}

/** Sol do projeto: local, fuso e norte já resolvidos para o render e para o painel. */
export interface SolDoProjeto {
  /** Latitude geográfica em graus decimais (negativa ao sul). */
  latitude: number;
  /** Longitude geográfica em graus decimais (negativa a oeste). */
  longitude: number;
  /** Fuso horário em horas (ex.: −3). */
  fusoHoras: number;
  /** Norte verdadeiro em graus, sentido horário a partir do +y do projeto. */
  norteVerdadeiroGraus: number;
}

const numeroFinito = (v: number | undefined, padrao: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : padrao;

/**
 * Fonte única do sol: latitude, longitude, fuso e norte verdadeiro vêm de `Project.localizacao`.
 * Compatibilidade: projeto sem latitude/longitude na Localização continua usando os campos antigos de
 * `render.atmosphere` (graus; `trueNorthOffset` já é graus). O `fusoHoras` gravado na Localização vale
 * quando existe; senão é o automático `round(longitude/15)` — o mesmo da ficha N1.
 */
export function solDoProjeto(
  p: Pick<Project, 'localizacao' | 'render'>,
  atmosfera?: AtmosferaSol,
): SolDoProjeto {
  const l = localizacaoDe(p);
  const a: AtmosferaSol | undefined = atmosfera ?? (p.render?.atmosphere as AtmosferaSol | undefined);
  const latitude = typeof l.latitude === 'number' && Number.isFinite(l.latitude) ? l.latitude : null;
  const longitude = typeof l.longitude === 'number' && Number.isFinite(l.longitude) ? l.longitude : null;
  if (latitude !== null && longitude !== null) {
    const fusoHoras =
      typeof l.fusoHoras === 'number' && Number.isFinite(l.fusoHoras) ? l.fusoHoras : Math.round(longitude / 15);
    return {
      latitude,
      longitude,
      fusoHoras,
      norteVerdadeiroGraus: l.norteVerdadeiro / GRAU,
    };
  }
  return {
    latitude: numeroFinito(a?.latitude, 0),
    longitude: numeroFinito(a?.longitude, 0),
    fusoHoras: numeroFinito(a?.timeZone, 0),
    norteVerdadeiroGraus: numeroFinito(a?.trueNorthOffset, 0),
  };
}

/**
 * Migração ao abrir: copia latitude, longitude e norte do `render.atmosphere` antigo para a
 * `localizacao` quando ela ainda não tem coordenadas geográficas. O `trueNorthOffset` do render está
 * em GRAUS e a Localização guarda RADIANOS, por isso a conversão. Sem valores fora do padrão (0/0/0),
 * nada é criado; com Localização já georreferenciada, nada é sobrescrito (a divergência vira aviso em
 * `renderIssues`). Idempotente.
 */
export function unificarLocalizacaoComRender(p: Project): Project {
  const raw = p.render as unknown;
  if (!raw || typeof raw !== 'object') return p;
  const atmosfera = (raw as Record<string, unknown>).atmosphere as unknown;
  if (!atmosfera || typeof atmosfera !== 'object') return p;
  const a = atmosfera as Record<string, unknown>;
  const latitude = typeof a.latitude === 'number' && Number.isFinite(a.latitude) ? a.latitude : undefined;
  const longitude = typeof a.longitude === 'number' && Number.isFinite(a.longitude) ? a.longitude : undefined;
  const norteGraus = typeof a.trueNorthOffset === 'number' && Number.isFinite(a.trueNorthOffset) ? a.trueNorthOffset : undefined;
  const l = p.localizacao;
  const temLatitude = typeof l?.latitude === 'number' && Number.isFinite(l.latitude);
  const temLongitude = typeof l?.longitude === 'number' && Number.isFinite(l.longitude);
  if (temLatitude && temLongitude) return p;
  const mudouLocal = (latitude !== undefined && latitude !== 0) || (longitude !== undefined && longitude !== 0);
  const mudouNorte = norteGraus !== undefined && norteGraus !== 0;
  if (!mudouLocal && !mudouNorte) return p;
  const base: Localizacao = l ?? LOCALIZACAO_ZERO;
  const nova: Localizacao = { ...base };
  if (!temLatitude && latitude !== undefined) nova.latitude = latitude;
  if (!temLongitude && longitude !== undefined) nova.longitude = longitude;
  if (norteGraus !== undefined && (!Number.isFinite(base.norteVerdadeiro) || base.norteVerdadeiro === 0)) {
    nova.norteVerdadeiro = norteGraus * GRAU;
  }
  return { ...p, localizacao: nova };
}

export interface Localizacao {
  /** Coordenada real (leste, norte), em metros, do ponto (0, 0) do projeto. */
  origemE: number;
  origemN: number;
  /** Altitude real (m) da cota 0 do projeto. Cota exibida = z do projeto + cotaZero. */
  cotaZero: number;
  /** Norte verdadeiro: ângulo (rad) medido do eixo +y do projeto, sentido horário. 0 = o norte é +y. */
  norteVerdadeiro: number;
  /** Zona UTM (1..60) da origem. Opcional: projeto antigo só tem `origemE`/`origemN`. */
  utmZona?: number;
  /** Hemisfério da origem UTM. Opcional, pela mesma compatibilidade. */
  hemisferio?: Hemisferio;
  /** Latitude geográfica da origem, em graus decimais (negativa ao sul). Opcional. */
  latitude?: number;
  /** Longitude geográfica da origem, em graus decimais (negativa a oeste). Opcional. */
  longitude?: number;
  /** Fuso horário em horas (ex.: −3). Só entra quando o usuário o define manualmente. */
  fusoHoras?: number;
  /** O fuso foi digitado pelo usuário (senão vale o automático `round(longitude/15)`). */
  fusoManual?: boolean;
  /** Texto livre do sistema de referência (ex.: "SIRGAS 2000 / UTM 23S"). Só informação. */
  sistema?: string;
}

/** Localização zerada: vale quando o projeto não tem `localizacao`. */
export const LOCALIZACAO_ZERO: Localizacao = { origemE: 0, origemN: 0, cotaZero: 0, norteVerdadeiro: 0 };

/** Localização efetiva do projeto (ausente = tudo zero). */
export const localizacaoDe = (p: Pick<Project, 'localizacao'>): Localizacao => p.localizacao ?? LOCALIZACAO_ZERO;

/** Norte verdadeiro do projeto em graus (sentido horário a partir do +y). */
export const norteVerdadeiroEmGraus = (p: Pick<Project, 'localizacao'>): number => localizacaoDe(p).norteVerdadeiro / GRAU;

/**
 * Localização do projeto com o norte verdadeiro novo (graus), preservando origem, cota e demais campos. A rotação da
 * seta `'verdadeiro'` grava por aqui num ÚNICO comando `setLocalizacao` (um passo de desfazer), nunca só a instância.
 */
export function localizacaoComNorteVerdadeiroGraus(p: Pick<Project, 'localizacao'>, graus: number): Localizacao {
  return { ...localizacaoDe(p), norteVerdadeiro: graus * GRAU };
}

/** Comando que grava o norte verdadeiro (graus) preservando o resto da Localização; é um só passo de desfazer. */
export function comandoNorteVerdadeiroGraus(p: Pick<Project, 'localizacao'>, graus: number): { type: 'setLocalizacao'; localizacao: Localizacao } {
  return { type: 'setLocalizacao', localizacao: localizacaoComNorteVerdadeiroGraus(p, graus) };
}

/** Cota exibida ao usuário: z do projeto mais a altitude real da cota zero (A.3 item 7). Use com `formatQuantity`. */
export const cotaExibida = (p: Pick<Project, 'localizacao'>, z: number): number => z + localizacaoDe(p).cotaZero;

/** Inverso de `cotaExibida`: valor digitado pelo usuário → z do projeto. */
export const cotaDoProjeto = (p: Pick<Project, 'localizacao'>, valor: number): number => valor - localizacaoDe(p).cotaZero;

/**
 * Coordenada real (leste, norte), em metros, de um ponto (x, y) do projeto.
 * Convenção: `norteVerdadeiro` (θ) é o ângulo do +y do projeto até o norte verdadeiro, sentido horário (θ = 0: o norte é +y).
 * Logo o norte verdadeiro é (sen θ, cos θ) no projeto e o leste verdadeiro é (cos θ, −sen θ):
 *   leste = origemE + x·cos θ − y·sen θ;  norte = origemN + x·sen θ + y·cos θ.
 * Com θ = 0: leste = origemE + x e norte = origemN + y. Com θ = π/2 o +y do projeto aponta para o oeste verdadeiro.
 */
export function coordenadaReal(p: Pick<Project, 'localizacao'>, pt: { x: number; y: number }): { leste: number; norte: number } {
  const l = localizacaoDe(p);
  const c = Math.cos(l.norteVerdadeiro);
  const s = Math.sin(l.norteVerdadeiro);
  return { leste: l.origemE + pt.x * c - pt.y * s, norte: l.origemN + pt.x * s + pt.y * c };
}

/** Inverso de `coordenadaReal`: coordenada real (leste, norte) → ponto (x, y) do projeto. */
export function coordenadaDoProjeto(p: Pick<Project, 'localizacao'>, real: { leste: number; norte: number }): { x: number; y: number } {
  const l = localizacaoDe(p);
  const c = Math.cos(l.norteVerdadeiro);
  const s = Math.sin(l.norteVerdadeiro);
  const dE = real.leste - l.origemE;
  const dN = real.norte - l.origemN;
  return { x: dE * c + dN * s, y: -dE * s + dN * c };
}

/** Problema da localização, ou null se estiver válida (números finitos e faixas dos campos opcionais). */
export function localizacaoIssue(l: Localizacao, lang: Lang = 'pt'): string | null {
  const obrigatorios = [l?.origemE, l?.origemN, l?.cotaZero, l?.norteVerdadeiro];
  const opcionais = [l?.utmZona, l?.latitude, l?.longitude, l?.fusoHoras];
  const obrigatoriosOk = obrigatorios.every((n) => typeof n === 'number' && Number.isFinite(n));
  const opcionaisOk = opcionais.every((n) => n === undefined || (typeof n === 'number' && Number.isFinite(n)));
  if (!obrigatoriosOk || !opcionaisOk) return t(lang, 'md_loc_invalida');
  if (l?.utmZona !== undefined && (!Number.isInteger(l.utmZona) || l.utmZona < 1 || l.utmZona > 60)) {
    return t(lang, 'md_loc_zona_invalida');
  }
  if (l?.hemisferio !== undefined && l.hemisferio !== 'N' && l.hemisferio !== 'S') {
    return t(lang, 'md_loc_hemisferio_invalido');
  }
  if (l?.latitude !== undefined && Math.abs(l.latitude) > 90) return t(lang, 'md_loc_latitude_invalida');
  if (l?.longitude !== undefined && Math.abs(l.longitude) > 180) return t(lang, 'md_loc_longitude_invalida');
  return null;
}
