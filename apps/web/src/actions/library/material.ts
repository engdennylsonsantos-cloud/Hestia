/**
 * Ações da biblioteca de materiais (docs/ia/PLANO.md §5, frente a6-site).
 *
 * `material.criar` grava um `Material` com id do host; `material.listar` é consulta (com busca por termo/classe/unidade)
 * e `material.apagar` usa `deleteMaterial`, recusando material em uso. Nada é aplicado aqui.
 */

import { ActionError, type ActionDef, type ActionResult, type JsonValue } from '@hestia/action-api';
import { materialUsage, type Material, type Project } from '@hestia/model';
import { lerProjeto, objeto, texto, textoOpcional } from '../site/common.ts';
import { PARAMS_APAGAR, PARAMS_CRIAR, PARAMS_LISTAR, materialDe } from './materialForm.ts';

function criarMaterial(ctx: Parameters<ActionDef['run']>[0], params: Readonly<Record<string, JsonValue>>): ActionResult {
  const material = materialDe(objeto(params.material, 'material'), ctx.newId('mat'));
  return { commands: [{ type: 'upsertMaterial', material }], result: { id: material.id } };
}

/** Remove acentos e caixa para a busca (mesma regra do navegador de materiais). */
function normaliza(textoBusca: string): string {
  return textoBusca.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
}

function combina(m: Material, termo: string): boolean {
  if (termo === '') return true;
  const identidade = m.identidade ?? {};
  const campos = [m.name, m.category, identidade.classe, identidade.descricao, identidade.fabricante, identidade.modelo, identidade.comentarios, ...(identidade.palavrasChave ?? [])];
  return campos.some((campo) => typeof campo === 'string' && normaliza(campo).includes(termo));
}

function listarMateriais(ctx: Parameters<ActionDef['run']>[0], params: Readonly<Record<string, JsonValue>>): ActionResult {
  const p: Project = lerProjeto(ctx);
  const termo = normaliza(textoOpcional(params.termo, 'termo')?.trim() ?? '');
  const classe = textoOpcional(params.classe, 'classe')?.trim();
  const unidade = textoOpcional(params.unidade, 'unidade');
  const lista = Object.values(p.materials)
    .filter((m) => combina(m, termo))
    .filter((m) => classe === undefined || normaliza(m.identidade?.classe ?? '') === normaliza(classe))
    .filter((m) => unidade === undefined || m.unit === unidade)
    .sort((a, b) => a.name.localeCompare(b.name, 'pt'))
    .map((m) => ({
      id: m.id,
      name: m.name,
      color: m.color,
      hatch: m.hatch,
      gloss: m.gloss,
      opacity: m.opacity,
      cost: m.cost,
      unit: m.unit,
      usos: materialUsage(p, m.id),
      ...(m.category !== undefined ? { category: m.category } : {}),
      ...(m.identidade?.classe !== undefined ? { classe: m.identidade.classe } : {}),
    }));
  return { result: { materials: lista } };
}

function apagarMaterial(ctx: Parameters<ActionDef['run']>[0], params: Readonly<Record<string, JsonValue>>): ActionResult {
  const p = lerProjeto(ctx);
  const id = texto(params.id, 'id');
  if (!p.materials[id]) throw new ActionError('not_found', `material inexistente: "${id}"`, { id });
  const usos = materialUsage(p, id);
  if (usos > 0) {
    throw new ActionError('invalid_params', `material em uso (${usos} referência(s)): "${id}"`, { id, usos });
  }
  return { commands: [{ type: 'deleteMaterial', id }], result: { id } };
}

/** Ações de materiais registradas no host. */
export const libraryActions: readonly ActionDef[] = [
  {
    id: 'material.criar',
    group: 'project',
    title: { pt: 'Criar material', en: 'Create material' },
    description: {
      pt: 'Cria um material no projeto; o id vem do host. Blocos opcionais (identidade, gráficos, aparência, físico e térmico) são preservados.',
      en: 'Creates a project material; the host issues the id. Optional blocks (identity, graphics, appearance, physical and thermal) are kept.',
    },
    params: PARAMS_CRIAR,
    headless: true,
    mutates: true,
    run: criarMaterial,
  },
  {
    id: 'material.listar',
    group: 'query',
    title: { pt: 'Listar materiais', en: 'List materials' },
    description: { pt: 'Lista os materiais do projeto, com busca por termo, classe e unidade.', en: 'Lists project materials, filtered by term, class and unit.' },
    params: PARAMS_LISTAR,
    headless: true,
    mutates: false,
    run: listarMateriais,
  },
  {
    id: 'material.apagar',
    group: 'project',
    title: { pt: 'Apagar material', en: 'Delete material' },
    description: { pt: 'Apaga um material sem uso; material referenciado pelo projeto é recusado.', en: 'Deletes an unused material; a referenced material is refused.' },
    params: PARAMS_APAGAR,
    headless: true,
    mutates: true,
    run: apagarMaterial,
  },
];
