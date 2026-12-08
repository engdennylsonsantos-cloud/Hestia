/** Shard de dicionário da 0.2.9: aparelhos e kits. Preenchido pelas fichas da 0.2.9 (PT e EN reais; ES, DE, FR, IT e PL provisórios iguais ao EN até a M101). Paridade garantida pelo tipo. */
export const PT_MEP029_APARELHOS = {
  m44_titulo: 'Aparelho sanitário',
  m44_sub: 'Escolha o aparelho e clique na planta para colocar. R gira, Esc cancela.',
  m44_grupo_banho: 'Banho',
  m44_grupo_cozinha: 'Cozinha e serviço',
  m44_grupo_reservatorio: 'Reservatório e prumadas',
  m44_grupo_equipamentos: 'Equipamentos',
  m44_ultimo: 'Último aparelho:',
  m44_outra_disciplina: 'Aparelhos hidráulicos são da disciplina Hidrossanitário.',
  m44_mudar_disciplina: 'Mudar para Hidrossanitário',
};

export const EN_MEP029_APARELHOS: Record<keyof typeof PT_MEP029_APARELHOS, string> = {
  m44_titulo: 'Fixture',
  m44_sub: 'Pick a fixture and click on the plan to place it. R rotates, Esc cancels.',
  m44_grupo_banho: 'Bath',
  m44_grupo_cozinha: 'Kitchen and service',
  m44_grupo_reservatorio: 'Tank and risers',
  m44_grupo_equipamentos: 'Equipment',
  m44_ultimo: 'Last fixture:',
  m44_outra_disciplina: 'Plumbing fixtures belong to the Plumbing discipline.',
  m44_mudar_disciplina: 'Switch to Plumbing',
};

export const ES_MEP029_APARELHOS: Record<keyof typeof PT_MEP029_APARELHOS, string> = { ...EN_MEP029_APARELHOS };

export const DE_MEP029_APARELHOS: Record<keyof typeof PT_MEP029_APARELHOS, string> = { ...EN_MEP029_APARELHOS };

export const FR_MEP029_APARELHOS: Record<keyof typeof PT_MEP029_APARELHOS, string> = { ...EN_MEP029_APARELHOS };

export const IT_MEP029_APARELHOS: Record<keyof typeof PT_MEP029_APARELHOS, string> = { ...EN_MEP029_APARELHOS };

export const PL_MEP029_APARELHOS: Record<keyof typeof PT_MEP029_APARELHOS, string> = { ...EN_MEP029_APARELHOS };
