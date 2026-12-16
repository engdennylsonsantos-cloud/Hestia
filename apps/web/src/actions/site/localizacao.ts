/**
 * Ação de localização do projeto (docs/ia/PLANO.md §5, frente a6-site).
 *
 * O modelo guarda coordenadas planas em metros (`origemE`/`origemN`) e o norte verdadeiro em RADIANOS. Para o agente,
 * a ação aceita latitude/longitude em graus e projeta para UTM (SIRGAS 2000), ou aceita o par plano já em metros.
 * Nada é aplicado aqui.
 */

import { ActionError, type ActionDef, type ActionResult, type JsonValue, type ParamSchema } from '@hestia/action-api';
import { localizacaoIssue, type Localizacao } from '@hestia/model';
import { numero, numeroOpcional, textoOpcional } from './common.ts';
import { sistemaUtm, utmDe } from './geo.ts';

const PARAMS: ParamSchema = {
  type: 'object',
  properties: {
    latitude: {
      type: 'number',
      minimum: -90,
      maximum: 90,
      description: { pt: 'Latitude geodésica em graus; junto com longitude gera a origem UTM.', en: 'Geodetic latitude in degrees; with longitude it yields the UTM origin.' },
    },
    longitude: {
      type: 'number',
      minimum: -180,
      maximum: 180,
      description: { pt: 'Longitude geodésica em graus.', en: 'Geodetic longitude in degrees.' },
    },
    origemE: { type: 'number', description: { pt: 'Leste da origem do projeto (m), quando já se conhece o par plano.', en: 'Project origin easting (m), when the planar pair is already known.' } },
    origemN: { type: 'number', description: { pt: 'Norte da origem do projeto (m).', en: 'Project origin northing (m).' } },
    altitude: {
      type: 'number',
      minimum: -10_000,
      maximum: 10_000,
      description: { pt: 'Altitude real da cota 0 do projeto (m); grava `cotaZero`.', en: 'Real altitude of project datum 0 (m); stored as `cotaZero`.' },
    },
    cotaZero: { type: 'number', minimum: -10_000, maximum: 10_000, description: { pt: 'Mesmo que `altitude`.', en: 'Same as `altitude`.' } },
    norte: {
      type: 'number',
      description: { pt: 'Norte verdadeiro em RADIANOS, horário a partir do +y do projeto.', en: 'True north in RADIANS, clockwise from project +y.' },
    },
    sistema: { type: 'string', maxLength: 120, description: { pt: 'Texto do sistema de referência; ausente com latitude/longitude = UTM calculado.', en: 'Datum text; absent with latitude/longitude = computed UTM.' } },
  },
  additionalProperties: false,
};

function parDe(params: Readonly<Record<string, JsonValue>>): { origemE: number; origemN: number; sistema?: string } {
  const temGeo = params.latitude !== undefined || params.longitude !== undefined;
  const temPlano = params.origemE !== undefined || params.origemN !== undefined;
  if (temGeo && temPlano) {
    throw new ActionError('invalid_params', 'informe latitude/longitude OU origemE/origemN, não os dois');
  }
  if (temGeo) {
    if (params.latitude === undefined || params.longitude === undefined) {
      throw new ActionError('invalid_params', 'informe "latitude" e "longitude" juntos');
    }
    const latitude = numero(params.latitude, 'latitude');
    const longitude = numero(params.longitude, 'longitude');
    if (latitude < -90 || latitude > 90) {
      throw new ActionError('invalid_params', '"latitude" deve estar entre -90 e 90', { latitude });
    }
    if (longitude < -180 || longitude > 180) {
      throw new ActionError('invalid_params', '"longitude" deve estar entre -180 e 180', { longitude });
    }
    const utm = utmDe(latitude, longitude);
    return { origemE: utm.easting, origemN: utm.northing, sistema: sistemaUtm(utm) };
  }
  if (params.origemE === undefined || params.origemN === undefined) {
    throw new ActionError('invalid_params', 'informe latitude/longitude ou origemE/origemN');
  }
  return { origemE: numero(params.origemE, 'origemE'), origemN: numero(params.origemN, 'origemN') };
}

function definir(_ctx: Parameters<ActionDef['run']>[0], params: Readonly<Record<string, JsonValue>>): ActionResult {
  if (params.altitude !== undefined && params.cotaZero !== undefined) {
    throw new ActionError('invalid_params', 'use "altitude" ou "cotaZero", não os dois');
  }
  const par = parDe(params);
  const altitude = params.altitude !== undefined ? numero(params.altitude, 'altitude') : (numeroOpcional(params.cotaZero, 'cotaZero') ?? 0);
  const norte = numeroOpcional(params.norte, 'norte') ?? 0;
  const sistemaInformado = textoOpcional(params.sistema, 'sistema')?.trim();
  const sistema = params.latitude !== undefined && sistemaInformado === undefined ? par.sistema : sistemaInformado;

  const localizacao: Localizacao = {
    origemE: par.origemE,
    origemN: par.origemN,
    cotaZero: altitude,
    norteVerdadeiro: norte,
    ...(sistema ? { sistema } : {}),
  };
  const problema = localizacaoIssue(localizacao);
  if (problema) throw new ActionError('invalid_params', problema);

  const zerada =
    localizacao.origemE === 0 && localizacao.origemN === 0 && localizacao.cotaZero === 0 && localizacao.norteVerdadeiro === 0 && !localizacao.sistema;
  if (zerada) {
    return { commands: [{ type: 'setLocalizacao', localizacao: null }], result: { localizacao: null } };
  }
  return {
    commands: [{ type: 'setLocalizacao', localizacao }],
    result: {
      localizacao: {
        origemE: localizacao.origemE,
        origemN: localizacao.origemN,
        cotaZero: localizacao.cotaZero,
        norteVerdadeiro: localizacao.norteVerdadeiro,
        ...(localizacao.sistema !== undefined ? { sistema: localizacao.sistema } : {}),
      },
    },
  };
}

/** Ação de localização registrada no host. */
export const localizacaoActions: readonly ActionDef[] = [
  {
    id: 'localizacao.definir',
    group: 'project',
    title: { pt: 'Definir localização', en: 'Set project location' },
    description: {
      pt: 'Define origem (UTM por latitude/longitude ou par plano em metros), altitude da cota zero, norte verdadeiro e sistema de referência.',
      en: 'Sets the origin (UTM from latitude/longitude or planar meters), datum altitude, true north and reference system.',
    },
    params: PARAMS,
    headless: true,
    mutates: true,
    run: definir,
  },
];
