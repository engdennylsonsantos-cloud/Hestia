/** Shard de dicionário da 0.2.9: disciplinas. Paridade garantida pelo tipo. ES/DE/FR/IT/PL provisórios iguais ao EN (a M101 traduz). */
export const PT_MEP029_DISCIPLINAS = {
  // M61: planta por disciplina, "Mudar para" e preset de incêndio
  m61_mudar_para: 'Mudar para {disciplina}',
  m61_planta_criada: 'Criada a planta {nome}.',
  m61_planta_aberta: 'Planta {nome} aberta.',
  m61_preventivo_adicionado: 'Disciplina Preventivo de incêndio adicionada ao projeto.',
  m62_disc_sem_pecas: 'Coloque as peças de {disciplina}.',
  m62_disc_avisos: 'Confira {n} aviso(s) da rede de {disciplina}.',
};

export const EN_MEP029_DISCIPLINAS: Record<keyof typeof PT_MEP029_DISCIPLINAS, string> = {
  m61_mudar_para: 'Switch to {disciplina}',
  m61_planta_criada: 'Plan {nome} created.',
  m61_planta_aberta: 'Plan {nome} opened.',
  m61_preventivo_adicionado: 'Fire protection discipline added to the project.',
  m62_disc_sem_pecas: 'Place the {disciplina} parts.',
  m62_disc_avisos: 'Check {n} warning(s) in the {disciplina} network.',
};

export const ES_MEP029_DISCIPLINAS: Record<keyof typeof PT_MEP029_DISCIPLINAS, string> = { ...EN_MEP029_DISCIPLINAS };

export const DE_MEP029_DISCIPLINAS: Record<keyof typeof PT_MEP029_DISCIPLINAS, string> = { ...EN_MEP029_DISCIPLINAS };

export const FR_MEP029_DISCIPLINAS: Record<keyof typeof PT_MEP029_DISCIPLINAS, string> = { ...EN_MEP029_DISCIPLINAS };

export const IT_MEP029_DISCIPLINAS: Record<keyof typeof PT_MEP029_DISCIPLINAS, string> = { ...EN_MEP029_DISCIPLINAS };

export const PL_MEP029_DISCIPLINAS: Record<keyof typeof PT_MEP029_DISCIPLINAS, string> = { ...EN_MEP029_DISCIPLINAS };
