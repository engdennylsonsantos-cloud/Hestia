/**
 * W56 — mapas complementares da biblioteca/catálogo no caminho do render.
 *
 * Uma textura `basica:<id>` (madeira, pedra, cerâmica e tijolo empacotados no app) traz só a COR no `.webp`; o item
 * homônimo do catálogo online pode trazer `NormalDX` e `Roughness`. O exportador (`sceneExport`) emite a cor procedural
 * e a escala do material, mas não consulta o catálogo para o `basica:`. Este passo, já no caminho da view Render
 * (`cenaHost`), completa os slots que faltam com o MESMO `textureMapping` (escala em metros, rotação, deslocamento e
 * repetição) e registra as `SceneTexture` correspondentes. É puro: não baixa nem gera bytes.
 *
 * Fica de fora: cor (os bytes empacotados são a cor do 3D), materiais de bloco (`uvSource: 'mesh'`), materiais sem mapa
 * de cor no fio (web/WASM com `procedurais: false`) e categorias sem textura de origem (concreto/tecido do projeto).
 */
import type { TexturasCatalogo } from '@hestia/io';
import { TEXTURAS_BASICAS_MAPAS, materialProjetoDoAcabamento, type Project } from '@hestia/model';
import type { SceneContent, SceneMaterial } from '@hestia/plugin-api';
import { idTexturaProcedural, texturaProcedural, texturasDaImagem } from '../../plugins/sceneTexturas.ts';

const PREFIXO_BASICA = 'basica:';
const PREFIXO_CATALOGO = 'catalogo:';

/** O `imagemId` de um material precisa do catálogo online? `catalogo:` sempre; `basica:` para normal/rugosidade. */
export function imagemUsaCatalogo(imagemId: string | undefined): boolean {
  return typeof imagemId === 'string' && (imagemId.startsWith(PREFIXO_CATALOGO) || imagemId.startsWith(PREFIXO_BASICA));
}

export interface OpcoesComplementosTextura {
  catalogo: TexturasCatalogo | null;
  base: string;
  /** Em desktop, injeta também mapas locais empacotados (`_NormalGL`/`_Roughness`/`_AO`) quando faltarem no catálogo. */
  locais?: boolean;
}

interface DeclaracaoBasica {
  /** Id do item no catálogo (`basica:Wood022` → `Wood022`). */
  id: string;
  escalaMetros: number;
  rotacao: number;
  deslocamento: [number, number];
  repetir: boolean;
  variacao?: boolean;
}

function declaracoesBasicas(projeto: Project): Map<string, DeclaracaoBasica> {
  const out = new Map<string, DeclaracaoBasica>();
  for (const m of Object.values(projeto.materials)) {
    const t = m.aparencia?.textura;
    if (!t || !t.imagemId.startsWith(PREFIXO_BASICA)) continue;
    out.set(m.id, {
      id: t.imagemId.slice(PREFIXO_BASICA.length),
      escalaMetros: t.escalaMetros,
      rotacao: t.rotacao,
      deslocamento: [t.deslocamento[0], t.deslocamento[1]],
      repetir: t.repetir,
      ...(t.variacao === true ? { variacao: true } : {}),
    });
  }
  return out;
}

/** Id do material sem os sufixos de variante (`#smoke`, `#nu`, `~hash`, `@tx:...`). */
function idBase(id: string): string {
  const tx = id.indexOf('@tx:');
  const s = tx > 0 ? id.slice(0, tx) : id;
  const i = s.search(/[#~]/);
  return i > 0 ? s.slice(0, i) : s;
}

/**
 * Completa os mapas de normal/rugosidade dos materiais `basica:` a partir do catálogo e (quando `locais` está ativo)
 * dos `.webp` CC0 empacotados em `/texturas-basicas/`, na escala do material. Devolve o MESMO objeto quando não há o
 * que completar.
 */
export function completarMapasDaBiblioteca<T extends SceneContent>(
  conteudo: T,
  projeto: Project,
  opcoes: OpcoesComplementosTextura,
): T {
  if (!opcoes.catalogo && !opcoes.locais) return conteudo;
  const declaracoes = declaracoesBasicas(projeto);
  const temExplicitos = Object.values(projeto.materials).some(
    (m) => m.aparencia?.relevoMapa?.startsWith(PREFIXO_BASICA) || m.aparencia?.rugosidadeMapa?.startsWith(PREFIXO_BASICA),
  );
  if (declaracoes.size === 0 && (!opcoes.locais || !temExplicitos)) return conteudo;

  const texturas = new Map(conteudo.textures.map((t) => [t.id, t]));
  let mudou = false;
  const materiais = conteudo.materials.map((m): SceneMaterial => {
    if (m.uvSource === 'mesh') return m;
    const existentes = new Set((m.textures ?? []).map((t) => t.slot));
    const extras: Array<{ slot: 'normal' | 'roughness' | 'ao'; textureId: string }> = [];
    const baseMatId = idBase(m.id);
    // O material do próprio alvo vence o equivalente do pacote PBR, como no 3D (`scene3d.ts`, `materialNoProjeto`): o
    // recuo para o acabamento/matéria-prima só vale quando o projeto ainda não tem material com esse id.
    const propioMat = projeto.materials[baseMatId];
    const equivId = propioMat ? undefined : materialProjetoDoAcabamento(baseMatId);
    const projMat = propioMat ?? (equivId ? projeto.materials[equivId] : undefined);
    const explicitNormal = opcoes.locais && projMat?.aparencia?.relevoMapa?.startsWith(PREFIXO_BASICA) ? projMat.aparencia.relevoMapa.slice(PREFIXO_BASICA.length) : undefined;
    const explicitRough = opcoes.locais && projMat?.aparencia?.rugosidadeMapa?.startsWith(PREFIXO_BASICA) ? projMat.aparencia.rugosidadeMapa.slice(PREFIXO_BASICA.length) : undefined;
    const decl = declaracoes.get(baseMatId) ?? (equivId ? declaracoes.get(equivId) : undefined);
    if (!decl && !explicitNormal && !explicitRough) return m;
    // Só completa mapas automáticos quem já tem a cor no fio; mapas explícitos (`relevoMapa`/`rugosidadeMapa`) entram em `locais: true`.
    if (!existentes.has('color') && !explicitNormal && !explicitRough) return m;
    const mapeamento = m.textureMapping ?? {
      scaleMeters: decl?.escalaMetros ?? 0.6,
      rotationDeg: decl?.rotacao ?? 0,
      offsetMeters: decl?.deslocamento ?? [0, 0],
      repeat: decl?.repetir ?? true,
      ...(decl?.variacao ? { variation: true } : {}),
    };
    if (decl && opcoes.catalogo && existentes.has('color')) {
      const r = texturasDaImagem(`${PREFIXO_CATALOGO}${decl.id}`, {
        escalaMetros: mapeamento.scaleMeters,
        rotacao: mapeamento.rotationDeg,
        deslocamento: [mapeamento.offsetMeters[0], mapeamento.offsetMeters[1]],
        repetir: mapeamento.repeat,
        variacao: mapeamento.variation,
      }, opcoes.catalogo, opcoes.base);
      if (r) {
        const doCatalogo = (r.campos.textures ?? []).filter(
          (t): t is { slot: 'normal' | 'roughness' | 'ao'; textureId: string } =>
            (t.slot === 'normal' || t.slot === 'roughness' || t.slot === 'ao') && !existentes.has(t.slot),
        );
        const usados = new Set(doCatalogo.map((t) => t.textureId));
        for (const t of r.texturas) if (usados.has(t.id)) texturas.set(t.id, t);
        for (const e of doCatalogo) {
          existentes.add(e.slot);
          extras.push(e);
        }
      }
    }
    if (opcoes.locais) {
      const normalBase = explicitNormal && TEXTURAS_BASICAS_MAPAS[explicitNormal] ? explicitNormal : decl && TEXTURAS_BASICAS_MAPAS[decl.id] ? decl.id : undefined;
      const roughBase = explicitRough && TEXTURAS_BASICAS_MAPAS[explicitRough] ? explicitRough : decl && TEXTURAS_BASICAS_MAPAS[decl.id] ? decl.id : undefined;
      const aoBase = decl && TEXTURAS_BASICAS_MAPAS[decl.id]?.ao ? decl.id : undefined;
      const candidatos: Array<{ slot: 'normal' | 'roughness' | 'ao'; receita: string; normalConv?: 'gl' }> = [
        ...(normalBase ? [{ slot: 'normal' as const, receita: `${PREFIXO_BASICA}${normalBase}_NormalGL`, normalConv: 'gl' as const }] : []),
        ...(roughBase ? [{ slot: 'roughness' as const, receita: `${PREFIXO_BASICA}${roughBase}_Roughness` }] : []),
        ...(aoBase ? [{ slot: 'ao' as const, receita: `${PREFIXO_BASICA}${aoBase}_AO` }] : []),
      ];
      for (const c of candidatos) {
        if (existentes.has(c.slot)) continue;
        const texId = idTexturaProcedural(c.receita);
        extras.push({ slot: c.slot, textureId: texId });
        if (!texturas.has(texId)) texturas.set(texId, texturaProcedural(c.receita, 'linear', c.normalConv));
        existentes.add(c.slot);
      }
    }
    if (extras.length === 0) return m;
    mudou = true;
    return { ...m, textures: [...(m.textures ?? []), ...extras], textureMapping: mapeamento };
  });
  if (!mudou) return conteudo;
  return {
    ...conteudo,
    materials: materiais,
    textures: [...texturas.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
  };
}
