import {
  LOCALIZACAO_ZERO,
  geoParaUtm,
  localizacaoDe,
  localizacaoIssue,
  utmParaGeo,
  zonaUtmDeLongitude,
  type Command,
  type Hemisferio,
  type Localizacao,
  type Project,
  type ProjectStore,
} from '@hestia/model';
import type { Lang } from '../../editor/i18n.ts';

/**
 * Lógica do formulário de Localização (ficha U1/N1), sem React. O formulário trabalha com números: leste, norte e
 * altitude em metros (o campo converte para a unidade do projeto) e norte verdadeiro em GRAUS; o modelo guarda
 * RADIANOS (`Localizacao.norteVerdadeiro`). As coordenadas UTM e geográficas ficam sempre coerentes entre si: ao
 * editar um tipo, o outro é recalculado por `coordenadasUtm.ts`. O fuso automático é `round(longitude/15)` e vira
 * manual quando o usuário digita o campo.
 */

export type TipoCoordenada = 'utm' | 'geo';

export interface FormLocalizacao {
  /** Tipo mostrado no diálogo; não é gravado no projeto. */
  tipo: TipoCoordenada;
  origemE: number;
  origemN: number;
  utmZona: number;
  hemisferio: Hemisferio;
  /** Latitude em graus decimais; `null` = ainda não informada. */
  latitude: number | null;
  /** Longitude em graus decimais; `null` = ainda não informada. */
  longitude: number | null;
  cotaZero: number;
  /** Norte verdadeiro em graus, sentido horário a partir de +y. */
  norteGraus: number;
  sistema: string;
  /** Fuso horário em horas; automático se `fusoManual` for falso. */
  fusoHoras: number;
  /** O usuário digitou o fuso (senão ele segue a longitude). */
  fusoManual: boolean;
}

const GRAU = Math.PI / 180;
const ZONA_PADRAO = 23;
const HEMISFERIO_PADRAO: Hemisferio = 'S';

/** Graus → radianos. */
export const grausParaRad = (g: number): number => g * GRAU;

/** Radianos → graus, sem o ruído de ponto flutuante (arredonda a 1e-9). */
export const radParaGraus = (r: number): number => Math.round((r / GRAU) * 1e9) / 1e9;

/** Zona UTM utilizável (inteiro de 1 a 60). */
export const zonaValida = (zona: number): boolean => Number.isInteger(zona) && zona >= 1 && zona <= 60;

/** Fuso horário automático de uma longitude: `round(longitude/15)` (Brasil −38,5° ⇒ −3 h). */
export const fusoAutomatico = (longitude: number): number => (Number.isFinite(longitude) ? Math.round(longitude / 15) : 0);

/** Número finito ou `null` (para carregar um projeto antigo com campo opcional ausente/inválido). */
const numeroOuNulo = (v: number | undefined): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);

/** Formata uma coordenada em graus decimais com até `casas` casas, sem zeros à direita (`-3.7172`). */
export function formatarGraus(valor: number, casas = 7): string {
  const texto = valor.toFixed(casas).replace(/\.?0+$/, '');
  return texto === '-0' ? '0' : texto;
}

/**
 * Lê latitude/longitude em graus decimais (`-3,7172`) ou graus/minutos/segundos (`3°43'02" S`, `38°32'36" O`).
 * S/W/O/L são negativos e N/E positivos; o sinal explícito também vale. Devolve `null` se o texto não for válido
 * ou se minutos/segundos estiverem fora de 0..60.
 */
export function parseGraus(texto: string): number | null {
  let s = (texto ?? '').trim().replace(/[−–]/g, '-').replace(/\s+/g, ' ');
  if (s === '') return null;

  const direcao = /([NSEWOLnsewol])\s*$/.exec(s);
  let letra = '';
  if (direcao) {
    letra = direcao[1]!.toUpperCase();
    s = s.slice(0, direcao.index).trim();
  }

  let negativo = letra === 'S' || letra === 'W' || letra === 'O' || letra === 'L';
  if (s.startsWith('-')) {
    negativo = true;
    s = s.slice(1).trim();
  } else if (s.startsWith('+')) {
    s = s.slice(1).trim();
  }

  s = s.replace(/[°º'′"″]/g, ' ').replace(/\s+/g, ' ').trim();
  if (s === '') return null;
  const partes = s.split(' ');
  if (partes.length > 3) return null;

  const numeros = partes.map((p) => Number(p.replace(',', '.')));
  if (numeros.some((n) => !Number.isFinite(n))) return null;
  const [graus = 0, minutos = 0, segundos = 0] = numeros;
  if (minutos < 0 || minutos >= 60 || segundos < 0 || segundos >= 60) return null;

  const valor = Math.abs(graus) + minutos / 60 + segundos / 3600;
  return negativo ? -valor : valor;
}

/** Valores iniciais do formulário a partir da localização do projeto (ausente = tudo zero). */
export function formDaLocalizacao(p: Pick<Project, 'localizacao'>): FormLocalizacao {
  const l = localizacaoDe(p);
  let latitude = numeroOuNulo(l.latitude);
  let longitude = numeroOuNulo(l.longitude);
  const utmZona = l.utmZona ?? (longitude !== null ? zonaUtmDeLongitude(longitude) : ZONA_PADRAO);
  const hemisferio = l.hemisferio ?? (latitude !== null ? (latitude < 0 ? 'S' : 'N') : HEMISFERIO_PADRAO);

  // Projeto antigo só com UTM: deriva as geográficas quando a zona foi gravada e a origem é um ponto real.
  if ((latitude === null || longitude === null) && l.utmZona !== undefined && zonaValida(l.utmZona) && (l.origemE !== 0 || l.origemN !== 0)) {
    const geo = utmParaGeo({ e: l.origemE, n: l.origemN, zona: l.utmZona, hemisferio });
    if (Number.isFinite(geo.latitude) && Number.isFinite(geo.longitude)) {
      latitude = geo.latitude;
      longitude = geo.longitude;
    }
  }

  const fusoManual = l.fusoManual ?? false;
  return {
    tipo: 'utm',
    origemE: l.origemE,
    origemN: l.origemN,
    utmZona,
    hemisferio,
    latitude,
    longitude,
    cotaZero: l.cotaZero,
    norteGraus: radParaGraus(l.norteVerdadeiro),
    sistema: l.sistema ?? '',
    fusoHoras: fusoManual && l.fusoHoras !== undefined ? l.fusoHoras : fusoAutomatico(longitude ?? 0),
    fusoManual,
  };
}

/** Formulário → localização do modelo (norte em radianos; sistema só entra se tiver texto). */
export function localizacaoDoForm(f: FormLocalizacao): Localizacao {
  const sistema = f.sistema.trim();
  const loc: Localizacao = {
    origemE: f.origemE,
    origemN: f.origemN,
    cotaZero: f.cotaZero,
    norteVerdadeiro: grausParaRad(f.norteGraus),
    utmZona: f.utmZona,
    hemisferio: f.hemisferio,
  };
  if (f.latitude !== null) loc.latitude = f.latitude;
  if (f.longitude !== null) loc.longitude = f.longitude;
  if (f.fusoManual) {
    loc.fusoHoras = f.fusoHoras;
    loc.fusoManual = true;
  }
  if (sistema !== '') loc.sistema = sistema;
  return loc;
}

/** Problema do formulário (validação ao vivo, com a regra do modelo), ou null se estiver válido. */
export const problemaDoForm = (f: FormLocalizacao, lang: Lang = 'pt'): string | null => localizacaoIssue(localizacaoDoForm(f), lang);

/** O formulário vale o mesmo que "sem localização" (tudo zero e sem sistema)? */
export function formEhZero(f: FormLocalizacao): boolean {
  const z = LOCALIZACAO_ZERO;
  return (
    f.origemE === z.origemE &&
    f.origemN === z.origemN &&
    f.cotaZero === z.cotaZero &&
    f.norteGraus === 0 &&
    f.sistema.trim() === '' &&
    (f.latitude === null || f.latitude === 0) &&
    (f.longitude === null || f.longitude === 0) &&
    !f.fusoManual
  );
}

/** Comando de aplicar: tudo zero e sem sistema remove a localização (projeto volta a "ausente"); senão grava. */
export const comandoDeLocalizacao = (f: FormLocalizacao): Command => ({ type: 'setLocalizacao', localizacao: formEhZero(f) ? null : localizacaoDoForm(f) });

/** O formulário difere do que o projeto já tem? (habilita o Aplicar). */
export function formMudou(f: FormLocalizacao, p: Pick<Project, 'localizacao'>): boolean {
  const a = formDaLocalizacao(p);
  return (
    a.origemE !== f.origemE ||
    a.origemN !== f.origemN ||
    a.utmZona !== f.utmZona ||
    a.hemisferio !== f.hemisferio ||
    a.latitude !== f.latitude ||
    a.longitude !== f.longitude ||
    a.cotaZero !== f.cotaZero ||
    a.norteGraus !== f.norteGraus ||
    a.sistema !== f.sistema.trim() ||
    a.fusoManual !== f.fusoManual ||
    (f.fusoManual && a.fusoHoras !== f.fusoHoras)
  );
}

/** Troca o tipo de coordenada sem mudar o ponto (se o outro lado ainda não existe, deriva do informado). */
export function definirTipo(f: FormLocalizacao, tipo: TipoCoordenada): FormLocalizacao {
  if (tipo === f.tipo) return f;
  const n: FormLocalizacao = { ...f, tipo };
  if (tipo === 'geo' && (n.latitude === null || n.longitude === null) && zonaValida(n.utmZona) && (n.origemE !== 0 || n.origemN !== 0)) {
    const geo = utmParaGeo({ e: n.origemE, n: n.origemN, zona: n.utmZona, hemisferio: n.hemisferio });
    if (Number.isFinite(geo.latitude) && Number.isFinite(geo.longitude)) {
      n.latitude = geo.latitude;
      n.longitude = geo.longitude;
      if (!n.fusoManual) n.fusoHoras = fusoAutomatico(n.longitude);
    }
  }
  return n;
}

/** Edita um campo UTM e recalcula as geográficas (e o fuso automático). */
export function editarUtm(f: FormLocalizacao, patch: Partial<Pick<FormLocalizacao, 'origemE' | 'origemN' | 'utmZona' | 'hemisferio'>>): FormLocalizacao {
  const n: FormLocalizacao = { ...f, ...patch };
  if (n.origemE === 0 && n.origemN === 0) {
    // (0, 0) é o "sem localização" do projeto: não há geográficas coerentes a derivar.
    n.latitude = null;
    n.longitude = null;
    if (!n.fusoManual) n.fusoHoras = 0;
  } else if (zonaValida(n.utmZona)) {
    const geo = utmParaGeo({ e: n.origemE, n: n.origemN, zona: n.utmZona, hemisferio: n.hemisferio });
    if (Number.isFinite(geo.latitude) && Number.isFinite(geo.longitude)) {
      n.latitude = geo.latitude;
      n.longitude = geo.longitude;
      if (!n.fusoManual) n.fusoHoras = fusoAutomatico(n.longitude);
    }
  }
  return n;
}

/** Edita latitude/longitude (graus) e recalcula o UTM (e o fuso automático). */
export function editarGeo(f: FormLocalizacao, patch: Partial<Pick<FormLocalizacao, 'latitude' | 'longitude'>>): FormLocalizacao {
  const n: FormLocalizacao = { ...f, ...patch };
  if (n.longitude !== null && Number.isFinite(n.longitude) && !n.fusoManual) n.fusoHoras = fusoAutomatico(n.longitude);
  if (
    n.latitude !== null &&
    n.longitude !== null &&
    Number.isFinite(n.latitude) &&
    Number.isFinite(n.longitude) &&
    Math.abs(n.latitude) <= 90 &&
    Math.abs(n.longitude) <= 180
  ) {
    const utm = geoParaUtm({ latitude: n.latitude, longitude: n.longitude });
    n.origemE = utm.e;
    n.origemN = utm.n;
    n.utmZona = utm.zona;
    n.hemisferio = utm.hemisferio;
  }
  return n;
}

/** Fuso digitado pelo usuário: passa a valer como manual e deixa de seguir a longitude. */
export const editarFuso = (f: FormLocalizacao, horas: number): FormLocalizacao => ({ ...f, fusoHoras: horas, fusoManual: true });

/** Volta o fuso ao automático da longitude atual. */
export const usarFusoAutomatico = (f: FormLocalizacao): FormLocalizacao => ({ ...f, fusoManual: false, fusoHoras: fusoAutomatico(f.longitude ?? 0) });

/** Aplica o formulário como UM passo de desfazer. Devolve o problema (nada muda) ou null. */
export function aplicarLocalizacao(store: Pick<ProjectStore, 'exec'>, f: FormLocalizacao, rotulo: string, lang: Lang = 'pt'): string | null {
  const problema = problemaDoForm(f, lang);
  if (problema) return problema;
  try {
    store.exec(comandoDeLocalizacao(f), rotulo, lang);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
