import type { Id, Layer, Material } from './types.ts';

/** Lista de materiais de fachada e revestimento incluídos no pacote PBR CC0. */
export const PACOTE_FACHADA_MATERIAIS: readonly Id[] = [
  'mat_tijolinho_ingles',
  'mat_tijolo_escuro',
  'mat_tijolinho_branco',
  'mat_concreto_aparente',
  'mat_pintura_texturizada',
  'mat_madeira_fachada',
  'mat_pedra_fachada',
  'mat_porcelanato_fachada',
  'mat_ceramica_revestimento',
  'mat_acm_fachada',
  'mat_marmore_carrara',
  'mat_granito_sao_gabriel',
];

export interface TexturaCamadaDecodificada {
  baseId: Id;
  escalaMetros?: number;
  rotacao?: number;
}

const ARRED_4 = (x: number): number => Math.round(x * 1e4) / 1e4;
const NORM_ANG = (deg: number): number => {
  const m = ((deg % 360) + 360) % 360;
  const r = Math.round(m * 100) / 100;
  return r === 360 ? 0 : r;
};

/**
 * Chave do material de uma camada considerando overrides opcionais de escala (m) e rotação (°).
 * Sem overrides efetivos, devolve exatamente `materialId` para não alterar lotes nem caches legados.
 */
export function chaveMaterialDaCamada(materialId: Id, textura?: Layer['textura']): Id {
  if (!textura) return materialId;
  const escala = typeof textura.escalaMetros === 'number' && Number.isFinite(textura.escalaMetros) && textura.escalaMetros > 0
    ? ARRED_4(textura.escalaMetros)
    : undefined;
  const rotacao = typeof textura.rotacao === 'number' && Number.isFinite(textura.rotacao)
    ? NORM_ANG(textura.rotacao)
    : undefined;
  const temRotacaoEfetiva = rotacao !== undefined && rotacao !== 0;
  if (escala === undefined && !temRotacaoEfetiva) return materialId;
  return `${materialId}@tx:${escala ?? ''}:${rotacao ?? ''}`;
}

/** Separa o id base do projeto e eventuais ajustes `@tx:<escala>:<rotacao>` codificados em `id`. */
export function decodificarChaveMaterialDaCamada(id: Id): TexturaCamadaDecodificada {
  const idx = id.indexOf('@tx:');
  if (idx <= 0) return { baseId: id };
  const baseId = id.slice(0, idx);
  const rest = id.slice(idx + 4);
  const colon = rest.indexOf(':');
  if (colon < 0) return { baseId };
  const sStr = rest.slice(0, colon);
  const rStr = rest.slice(colon + 1);
  const s = sStr !== '' ? Number(sStr) : undefined;
  const r = rStr !== '' ? Number(rStr) : undefined;
  return {
    baseId,
    ...(s !== undefined && Number.isFinite(s) && s > 0 ? { escalaMetros: s } : {}),
    ...(r !== undefined && Number.isFinite(r) ? { rotacao: NORM_ANG(r) } : {}),
  };
}

/**
 * Aplica escala e rotação de camada sobre uma cópia rasa do material base quando ele possui textura configurada.
 */
export function aplicarTexturaDoMaterial(m: Material, ajuste?: { escalaMetros?: number; rotacao?: number }): Material {
  if (!ajuste) return m;
  const t = m.aparencia?.textura;
  if (!t) return m;
  const escala = typeof ajuste.escalaMetros === 'number' && Number.isFinite(ajuste.escalaMetros) && ajuste.escalaMetros > 0
    ? ajuste.escalaMetros
    : t.escalaMetros;
  const rotacao = typeof ajuste.rotacao === 'number' && Number.isFinite(ajuste.rotacao)
    ? NORM_ANG(ajuste.rotacao)
    : t.rotacao;
  if (escala === t.escalaMetros && rotacao === t.rotacao) return m;
  return {
    ...m,
    aparencia: {
      ...m.aparencia,
      textura: { ...t, escalaMetros: escala, rotacao },
    },
  };
}
