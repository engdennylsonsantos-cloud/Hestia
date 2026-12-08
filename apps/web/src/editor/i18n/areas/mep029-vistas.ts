/** Shard de dicionário da 0.2.9: vistas. Paridade garantida pelo tipo. ES/DE/FR/IT/PL provisórios iguais ao EN (a M101 traduz). */
export const PT_MEP029_VISTAS = {
  // M60: sistemas como filtro de vista
  m60_vista_planta: 'Filtro desta vista: planta {nome}',
  m60_vista_corte: 'Filtro desta vista: corte {nome}',
  m60_vista_3d: 'Filtro desta vista: 3D {nome}',
  m60_sem_vista: 'Esta vista não tem filtro de sistemas.',
  m60_ocultar: 'Ocultar este sistema',
  m60_mostrar: 'Mostrar este sistema',
  m60_meio_tom: 'Meio-tom',
  m60_cor: 'Cor',
  m60_sem_cor: 'Sem cor',
  m60_so_este: 'Só este sistema',
  m60_mostrar_todos: 'Mostrar todos',
  m60_copiar: 'Copiar para as outras plantas',
};

export const EN_MEP029_VISTAS: Record<keyof typeof PT_MEP029_VISTAS, string> = {
  m60_vista_planta: 'Filter of this view: plan {nome}',
  m60_vista_corte: 'Filter of this view: section {nome}',
  m60_vista_3d: 'Filter of this view: 3D {nome}',
  m60_sem_vista: 'This view has no system filter.',
  m60_ocultar: 'Hide this system',
  m60_mostrar: 'Show this system',
  m60_meio_tom: 'Halftone',
  m60_cor: 'Color',
  m60_sem_cor: 'No color',
  m60_so_este: 'Only this system',
  m60_mostrar_todos: 'Show all',
  m60_copiar: 'Copy to the other plans',
};

export const ES_MEP029_VISTAS: Record<keyof typeof PT_MEP029_VISTAS, string> = { ...EN_MEP029_VISTAS };

export const DE_MEP029_VISTAS: Record<keyof typeof PT_MEP029_VISTAS, string> = { ...EN_MEP029_VISTAS };

export const FR_MEP029_VISTAS: Record<keyof typeof PT_MEP029_VISTAS, string> = { ...EN_MEP029_VISTAS };

export const IT_MEP029_VISTAS: Record<keyof typeof PT_MEP029_VISTAS, string> = { ...EN_MEP029_VISTAS };

export const PL_MEP029_VISTAS: Record<keyof typeof PT_MEP029_VISTAS, string> = { ...EN_MEP029_VISTAS };
