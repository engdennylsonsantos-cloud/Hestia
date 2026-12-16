import { buildTemplate, type Project } from '@hestia/model';
import { geradoresCritico } from './fixtureCriticoGeradores.ts';
import { portasCritico } from './fixtureCriticoPortas.ts';
import { aleatoriaCritico, racionalCritico } from './fixtureCriticoRacional.ts';
import { escadasCritico } from './fixtureCriticoEscadas.ts';
import { moveisCritico } from './fixtureCriticoMoveis.ts';
import { predioCritico } from './fixtureCriticoPredio.ts';
import { sobradoRuim, terreoRuim } from './fixtureCriticoRuim.ts';

/** Projetos do relatório: os de prova do crítico e os modelos do app. */
export function projetosDoCritico(): Array<{ nome: string; projeto: () => Project }> {
  return [
    { nome: 'terreo-ruim', projeto: terreoRuim },
    { nome: 'sobrado-ruim', projeto: sobradoRuim },
    { nome: 'moveis', projeto: moveisCritico },
    { nome: 'escadas', projeto: escadasCritico },
    { nome: 'portas', projeto: portasCritico },
    { nome: 'casa-aleatoria', projeto: aleatoriaCritico },
    { nome: 'casa-racional', projeto: racionalCritico },
    { nome: 'geradores', projeto: geradoresCritico },
    { nome: 'casa-alto-padrao', projeto: () => buildTemplate('house-premium') },
    { nome: 'casa-disciplinas', projeto: () => buildTemplate('casa-disciplinas') },
    { nome: 'predio-10', projeto: predioCritico },
  ];
}
