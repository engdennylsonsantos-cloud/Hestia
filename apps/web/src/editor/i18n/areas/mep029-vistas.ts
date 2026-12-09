/** Shard de dicionário da 0.2.9: vistas (M20, M21, M22). Paridade garantida pelo tipo. */
export const PT_MEP029_VISTAS = {
  m20_ferramenta_nao_elevacao: 'Esta ferramenta ainda não funciona na elevação.',
  m20_profundidade: 'Profundidade',
  m20_profundidade_dica: 'Distância ao plano da vista (m)',
  m21_ligacao_livre: 'Ligação livre',
  m21_ligacao_conectada: 'Ligação conectada',
  m22_plano_3d: 'Plano de trabalho 3D',
  m22_trava_cota_dica: 'Segure Ctrl para travar a cota do último ponto',
};

const EN_MEP029_VISTAS_BASE: Record<keyof typeof PT_MEP029_VISTAS, string> = {
  m20_ferramenta_nao_elevacao: 'This tool is not yet available in elevation view.',
  m20_profundidade: 'Depth',
  m20_profundidade_dica: 'Offset from view plane (m)',
  m21_ligacao_livre: 'Free connection',
  m21_ligacao_conectada: 'Connected port',
  m22_plano_3d: '3D work plane',
  m22_trava_cota_dica: 'Hold Ctrl to lock elevation of the last point',
};

export const EN_MEP029_VISTAS: Record<keyof typeof PT_MEP029_VISTAS, string> = EN_MEP029_VISTAS_BASE;

export const ES_MEP029_VISTAS: Record<keyof typeof PT_MEP029_VISTAS, string> = EN_MEP029_VISTAS_BASE;

export const DE_MEP029_VISTAS: Record<keyof typeof PT_MEP029_VISTAS, string> = EN_MEP029_VISTAS_BASE;

export const FR_MEP029_VISTAS: Record<keyof typeof PT_MEP029_VISTAS, string> = EN_MEP029_VISTAS_BASE;

export const IT_MEP029_VISTAS: Record<keyof typeof PT_MEP029_VISTAS, string> = EN_MEP029_VISTAS_BASE;

export const PL_MEP029_VISTAS: Record<keyof typeof PT_MEP029_VISTAS, string> = EN_MEP029_VISTAS_BASE;
