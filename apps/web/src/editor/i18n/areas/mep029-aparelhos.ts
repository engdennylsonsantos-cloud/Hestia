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
  m44_aba_aparelhos: 'Aparelhos',
  m45_aba_kits: 'Kits',
  m45_kit: 'Kit',
  m45_ambiente: 'Ambiente',
  m45_resumo: '{n} de {total} itens cabem no ambiente.',
  m45_sem_kits: 'Nenhum kit disponível.',
  m45_sem_ambiente: 'Crie um ambiente no pavimento ativo para usar um kit.',
  m45_sem_eletrico: 'O kit traz só aparelhos: os pontos elétricos são colocados por você.',
  m45_ligar_rede: 'Ligar à rede',
  m45_girar: 'Girar 90°',
  m45_aplicar: 'Aplicar kit',
  m45_status_aplicado: '{n} aparelhos criados ({kit}). Ctrl+Z desfaz.',
  m45_na_planta: 'Na planta',
  m45_clicar_ambiente: 'Aplicar clicando no ambiente',
  m45_clicar_dica: 'Mova o cursor sobre o ambiente: a prévia do kit aparece. R gira; o clique aplica; Esc cancela.',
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
  m44_aba_aparelhos: 'Fixtures',
  m45_aba_kits: 'Kits',
  m45_kit: 'Kit',
  m45_ambiente: 'Room',
  m45_resumo: '{n} of {total} items fit in the room.',
  m45_sem_kits: 'No kits available.',
  m45_sem_ambiente: 'Create a room on the active level to use a kit.',
  m45_sem_eletrico: 'The kit has fixtures only: you place the electrical points yourself.',
  m45_ligar_rede: 'Connect to the network',
  m45_girar: 'Rotate 90°',
  m45_aplicar: 'Apply kit',
  m45_status_aplicado: '{n} fixtures created ({kit}). Ctrl+Z undoes.',
  m45_na_planta: 'On the plan',
  m45_clicar_ambiente: 'Apply by clicking the room',
  m45_clicar_dica: 'Move the cursor over the room: the kit preview appears. R rotates; click applies; Esc cancels.',
};

export const ES_MEP029_APARELHOS: Record<keyof typeof PT_MEP029_APARELHOS, string> = { ...EN_MEP029_APARELHOS };

export const DE_MEP029_APARELHOS: Record<keyof typeof PT_MEP029_APARELHOS, string> = { ...EN_MEP029_APARELHOS };

export const FR_MEP029_APARELHOS: Record<keyof typeof PT_MEP029_APARELHOS, string> = { ...EN_MEP029_APARELHOS };

export const IT_MEP029_APARELHOS: Record<keyof typeof PT_MEP029_APARELHOS, string> = { ...EN_MEP029_APARELHOS };

export const PL_MEP029_APARELHOS: Record<keyof typeof PT_MEP029_APARELHOS, string> = { ...EN_MEP029_APARELHOS };
