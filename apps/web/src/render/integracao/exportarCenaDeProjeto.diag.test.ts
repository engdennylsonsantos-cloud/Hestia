/**
 * Ferramenta de diagnóstico (pula sozinha sem a variável): exporta a cena e os settings de um projeto REAL pelo mesmo
 * caminho do app (`montarCenaDoProjeto` + `snapshotParaOFio` + `montarSettingsDoProjeto`), para o sidecar/Rust medir a
 * prévia contra a captura com a geometria exata do dono.
 *
 * Uso: `HESTIA_EXPORT_PROJETO=<projeto.hestia.json> HESTIA_EXPORT_SAIDA=<dir> npx vitest run <este arquivo>`.
 * Camera: `HESTIA_EXPORT_CAMERA="px,py,pz,tx,ty,tz"` (metros do projeto, Z para cima); sem ela usa a câmera salva.
 */
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { migrateProject } from '@hestia/model';
import { editor } from '../../editor/controller.ts';
import { snapshotParaOFio } from '../session/malhasCompartilhadas.ts';
import { montarCenaDoProjeto, montarSettingsDoProjeto } from './cenaHost.ts';

const ARQ = process.env.HESTIA_EXPORT_PROJETO;

describe.skipIf(!ARQ)('diagnóstico: exporta a cena de um projeto real', () => {
  it('grava cena.json e settings.json', () => {
    const bruto = JSON.parse(readFileSync(ARQ!, 'utf8')) as Record<string, unknown>;
    const projeto = migrateProject(bruto as never);
    editor.load(projeto, 'diag.hestia.json');
    const salva = (projeto.render as { views?: { camera?: unknown }[] } | undefined)?.views?.[0]?.camera as
      | { position: { x: number; y: number; z: number }; target: { x: number; y: number; z: number } }
      | undefined;
    const arg = process.env.HESTIA_EXPORT_CAMERA?.split(',').map(Number);
    const camera = {
      projection: 'perspective' as const,
      position: arg ? { x: arg[0]!, y: arg[1]!, z: arg[2]! } : salva!.position,
      target: arg ? { x: arg[3]!, y: arg[4]!, z: arg[5]! } : salva!.target,
      up: { x: 0, y: 0, z: 1 },
      fovY: 0.8726646259971648,
      orthoHeight: 0,
      near: 0.1,
      far: 1000,
    };
    const cena = snapshotParaOFio(montarCenaDoProjeto(editor.project, { camera, revision: 1, projectId: 'prj-diag' }));
    const settings = montarSettingsDoProjeto(editor.project, { preview: 'balanced', temporalAA: true, maxFps: 60 });
    const saida = process.env.HESTIA_EXPORT_SAIDA ?? '/tmp';
    mkdirSync(saida, { recursive: true });
    writeFileSync(join(saida, 'cena.json'), JSON.stringify({ snapshot: cena, camera }));
    writeFileSync(join(saida, 'settings.json'), JSON.stringify(settings));
    expect(cena.entities.length).toBeGreaterThan(0);
  });
});
