/** Shard de dicionário da 0.2.9: disciplinas. Paridade garantida pelo tipo. ES/DE/FR/IT/PL provisórios iguais ao EN (a M101 traduz). */
export const PT_MEP029_DISCIPLINAS = {
  // M61: planta por disciplina, "Mudar para" e preset de incêndio
  m61_mudar_para: 'Mudar para {disciplina}',
  m61_planta_criada: 'Criada a planta {nome}.',
  m61_planta_aberta: 'Planta {nome} aberta.',
};

export const EN_MEP029_DISCIPLINAS: Record<keyof typeof PT_MEP029_DISCIPLINAS, string> = {
  m61_mudar_para: 'Switch to {disciplina}',
  m61_planta_criada: 'Plan {nome} created.',
  m61_planta_aberta: 'Plan {nome} opened.',
};

export const ES_MEP029_DISCIPLINAS: Record<keyof typeof PT_MEP029_DISCIPLINAS, string> = { ...EN_MEP029_DISCIPLINAS };

export const DE_MEP029_DISCIPLINAS: Record<keyof typeof PT_MEP029_DISCIPLINAS, string> = { ...EN_MEP029_DISCIPLINAS };

export const FR_MEP029_DISCIPLINAS: Record<keyof typeof PT_MEP029_DISCIPLINAS, string> = { ...EN_MEP029_DISCIPLINAS };

export const IT_MEP029_DISCIPLINAS: Record<keyof typeof PT_MEP029_DISCIPLINAS, string> = { ...EN_MEP029_DISCIPLINAS };

export const PL_MEP029_DISCIPLINAS: Record<keyof typeof PT_MEP029_DISCIPLINAS, string> = { ...EN_MEP029_DISCIPLINAS };
