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
  m98_rota_longa: 'Rota de {metros} m, acima da distância máxima de {limite} m até a saída.',
  m98_saida_estreita: 'Saída com {mm} mm, mínimo {limite} mm.',
  m98_rota_estreita: 'Rota com largura livre de {mm} mm entre paredes, mínimo {limite} mm (móveis não entram na medida).',
  m98_atravessa_parede: 'A rota desenhada atravessa parede fora de porta.',
  m98_atravessa_parede_alt: 'A rota desenhada atravessa parede fora de porta; andando pelas portas o caminho é de {metros} m.',
  m98_sem_saida: 'Rota sem porta de saída marcada: termine o desenho clicando na porta.',
  m98_saida_sem_placa: 'Porta de saída sem placa de saída a menos de {mm} mm.',
  m98_sugestao: '{n} placa(s) sugerida(s), em cinza na planta. Enter aplica, Esc cancela.',
  m98_sugestao_vazia: 'Nenhuma placa a sugerir para esta rota.',
  m98_aplicar: 'Aplicar (Enter)',
  m98_cancelar: 'Cancelar (Esc)',
  m98_sem_rota: 'Desenhe uma rota de fuga neste pavimento antes de sugerir placas.',
  m98_sugestao_status: 'Sugestão de placas na planta: Enter aplica, Esc cancela.',
  m98_sugestao_aplicada: 'Placas colocadas.',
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
  m98_rota_longa: 'Route of {metros} m, above the maximum distance of {limite} m to the exit.',
  m98_saida_estreita: 'Exit with {mm} mm, minimum {limite} mm.',
  m98_rota_estreita: 'Route with clear width of {mm} mm between walls, minimum {limite} mm (furniture is not measured).',
  m98_atravessa_parede: 'The drawn route crosses a wall outside a door.',
  m98_atravessa_parede_alt: 'The drawn route crosses a wall outside a door; walking through doors the path is {metros} m.',
  m98_sem_saida: 'Route without an exit door: finish the drawing by clicking the door.',
  m98_saida_sem_placa: 'Exit door without an exit sign within {mm} mm.',
  m98_sugestao: '{n} suggested sign(s), in gray on the plan. Enter applies, Esc cancels.',
  m98_sugestao_vazia: 'No signs to suggest for this route.',
  m98_aplicar: 'Apply (Enter)',
  m98_cancelar: 'Cancel (Esc)',
  m98_sem_rota: 'Draw an escape route on this level before suggesting signs.',
  m98_sugestao_status: 'Sign suggestion on the plan: Enter applies, Esc cancels.',
  m98_sugestao_aplicada: 'Signs placed.',
};

export const ES_MEP029_INCENDIO: Record<keyof typeof PT_MEP029_INCENDIO, string> = { ...EN_MEP029_INCENDIO };

export const DE_MEP029_INCENDIO: Record<keyof typeof PT_MEP029_INCENDIO, string> = { ...EN_MEP029_INCENDIO };

export const FR_MEP029_INCENDIO: Record<keyof typeof PT_MEP029_INCENDIO, string> = { ...EN_MEP029_INCENDIO };

export const IT_MEP029_INCENDIO: Record<keyof typeof PT_MEP029_INCENDIO, string> = { ...EN_MEP029_INCENDIO };

export const PL_MEP029_INCENDIO: Record<keyof typeof PT_MEP029_INCENDIO, string> = { ...EN_MEP029_INCENDIO };
