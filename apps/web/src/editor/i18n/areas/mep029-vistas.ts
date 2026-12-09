/** Shard de dicionário da 0.2.9: vistas (M20, M21, M22). Paridade garantida pelo tipo. */
export const PT_MEP029_VISTAS = {
  m20_ferramenta_nao_elevacao: 'Esta ferramenta ainda não funciona na elevação.',
  m20_profundidade: 'Profundidade',
  m20_profundidade_dica: 'Distância ao plano da vista (m)',
};

const EN_MEP029_VISTAS_BASE: Record<keyof typeof PT_MEP029_VISTAS, string> = {
  m20_ferramenta_nao_elevacao: 'This tool is not yet available in elevation view.',
  m20_profundidade: 'Depth',
  m20_profundidade_dica: 'Offset from view plane (m)',
};

export const EN_MEP029_VISTAS: Record<keyof typeof PT_MEP029_VISTAS, string> = EN_MEP029_VISTAS_BASE;

export const ES_MEP029_VISTAS: Record<keyof typeof PT_MEP029_VISTAS, string> = EN_MEP029_VISTAS_BASE;

export const DE_MEP029_VISTAS: Record<keyof typeof PT_MEP029_VISTAS, string> = EN_MEP029_VISTAS_BASE;

export const FR_MEP029_VISTAS: Record<keyof typeof PT_MEP029_VISTAS, string> = EN_MEP029_VISTAS_BASE;

export const IT_MEP029_VISTAS: Record<keyof typeof PT_MEP029_VISTAS, string> = EN_MEP029_VISTAS_BASE;

export const PL_MEP029_VISTAS: Record<keyof typeof PT_MEP029_VISTAS, string> = EN_MEP029_VISTAS_BASE;
