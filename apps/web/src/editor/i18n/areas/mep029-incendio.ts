/** Shard de dicionário da 0.2.9: incêndio. Vazio na M01; preenchido pelas fichas da 0.2.9. Paridade garantida pelo tipo. */
export const PT_MEP029_INCENDIO = {
  m94_titulo_extintores: 'Conferir extintores',
  m94_titulo_hidrantes: 'Conferir hidrantes',
  m94_titulo_sprinklers: 'Conferir chuveiros e detectores',
  m94_titulo_alarme: 'Conferir alarme e emergência',
  m94_titulo_rotaFuga: 'Conferir rota de fuga',
  m94_aviso_responsavel: 'Conferência de apoio: os valores vêm das Notas de projeto e precisam de conferência de responsável técnico. O programa não escolhe onde ficam os equipamentos.',
  m94_nenhum_aviso: 'Nenhum aviso neste pavimento.',
  m94_resumo: '{n} aviso(s) neste pavimento.',
  m94_ir: 'Ir para',
  m94_ir_aria: 'Ir para o elemento: {msg}',
  m94_grade_grossa: 'Pavimento grande: a cobertura foi calculada com células maiores e pode ter folga de alguns centímetros.',
  m94_area_sem_cobertura: '{pct} % do piso sem cobertura de extintor (caminhamento de {metros} m). Ambientes: {ambientes}.',
  m94_alca: 'Alça do extintor a {mm} mm, acima do limite de {limite} mm.',
  m94_base: 'Base do extintor a {mm} mm, abaixo do mínimo de {limite} mm.',
  m94_sem_placa: 'Extintor sem placa de sinalização a menos de {mm} mm.',
  m94_cobertura_ligada: 'Cobertura dos extintores ligada: verde alcança, vermelho não alcança (a pé, sem atravessar parede).',
  m94_cobertura_desligada: 'Cobertura desligada.',
};

export const EN_MEP029_INCENDIO: Record<keyof typeof PT_MEP029_INCENDIO, string> = {
  m94_titulo_extintores: 'Check extinguishers',
  m94_titulo_hidrantes: 'Check hydrants',
  m94_titulo_sprinklers: 'Check sprinklers and detectors',
  m94_titulo_alarme: 'Check alarm and emergency lighting',
  m94_titulo_rotaFuga: 'Check escape route',
  m94_aviso_responsavel: 'Support check: values come from the project notes and need review by a responsible professional. The program does not choose where equipment goes.',
  m94_nenhum_aviso: 'No warnings on this level.',
  m94_resumo: '{n} warning(s) on this level.',
  m94_ir: 'Go to',
  m94_ir_aria: 'Go to the element: {msg}',
  m94_grade_grossa: 'Large level: coverage was computed with larger cells and may be off by a few centimeters.',
  m94_area_sem_cobertura: '{pct} % of the floor has no extinguisher coverage (walking distance of {metros} m). Rooms: {ambientes}.',
  m94_alca: 'Extinguisher handle at {mm} mm, above the limit of {limite} mm.',
  m94_base: 'Extinguisher base at {mm} mm, below the minimum of {limite} mm.',
  m94_sem_placa: 'Extinguisher without a sign within {mm} mm.',
  m94_cobertura_ligada: 'Extinguisher coverage on: green is reached, red is not (on foot, without crossing walls).',
  m94_cobertura_desligada: 'Coverage off.',
};

export const ES_MEP029_INCENDIO: Record<keyof typeof PT_MEP029_INCENDIO, string> = { ...EN_MEP029_INCENDIO };

export const DE_MEP029_INCENDIO: Record<keyof typeof PT_MEP029_INCENDIO, string> = { ...EN_MEP029_INCENDIO };

export const FR_MEP029_INCENDIO: Record<keyof typeof PT_MEP029_INCENDIO, string> = { ...EN_MEP029_INCENDIO };

export const IT_MEP029_INCENDIO: Record<keyof typeof PT_MEP029_INCENDIO, string> = { ...EN_MEP029_INCENDIO };

export const PL_MEP029_INCENDIO: Record<keyof typeof PT_MEP029_INCENDIO, string> = { ...EN_MEP029_INCENDIO };
