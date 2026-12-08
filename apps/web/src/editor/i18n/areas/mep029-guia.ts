/** Shard de dicionário da 0.2.9: guia no app. Vazio na M01; preenchido pelas fichas da 0.2.9. Paridade garantida pelo tipo. */
export const PT_MEP029_GUIA = {
  m62_titulo: 'Próximo passo',
  m62_fazer: 'Fazer',
  m62_ignorar: 'Ignorar',
  m62_ocultar: 'Ocultar guia',
  m62_sem_acao: 'Esse passo ainda não tem um botão neste programa: use a aba Sistemas.',
  m62_nada_a_sugerir: 'Nenhum próximo passo a sugerir agora.',
  m62_geral_sem_paredes: 'Desenhe as paredes primeiro.',
  m62_hidro_sem_aparelho: 'Coloque os aparelhos sanitários.',
  m62_hidro_portas_abertas: 'Ligue as portas dos aparelhos ({n} aberta(s)).',
  m62_hidro_sem_prumada: 'Coloque a prumada de {sistema}.',
  m62_hidro_sem_ventilacao: 'Falta ventilação do esgoto.',
  m62_hidro_sem_pluvial: 'Coloque calhas e prumadas pluviais.',
  m62_hidro_rede_avisos: 'Corrija {n} aviso(s) da rede.',
  m62_ele_sem_pontos: 'Coloque os pontos elétricos (tomadas, interruptores e luminárias).',
  m62_ele_sem_quadro: 'Coloque o quadro de distribuição.',
  m62_ele_sem_circuito: 'Crie os circuitos ({n} ponto(s) fora de circuito).',
  m62_ele_sem_ligacao: 'Ligue os pontos ao quadro ({n} sem eletroduto).',
  m62_ele_avisos: 'Confira {n} aviso(s) da elétrica.',
  m62_ele_conferir_carga: 'Confira o quadro de cargas e as notas de projeto.',
  m62_inc_preparar: 'Prepare o projeto de incêndio.',
  m62_inc_avisos: 'Corrija {n} aviso(s) do preventivo.',
  m62_geral_notas: 'Revise as notas de projeto.',
};

export const EN_MEP029_GUIA: Record<keyof typeof PT_MEP029_GUIA, string> = {
  m62_titulo: 'Next step',
  m62_fazer: 'Do it',
  m62_ignorar: 'Ignore',
  m62_ocultar: 'Hide guide',
  m62_sem_acao: 'This step has no button in this program yet: use the Systems tab.',
  m62_nada_a_sugerir: 'No next step to suggest right now.',
  m62_geral_sem_paredes: 'Draw the walls first.',
  m62_hidro_sem_aparelho: 'Place the plumbing fixtures.',
  m62_hidro_portas_abertas: 'Connect the fixture ports ({n} open).',
  m62_hidro_sem_prumada: 'Place the {sistema} riser.',
  m62_hidro_sem_ventilacao: 'The drain vent is missing.',
  m62_hidro_sem_pluvial: 'Place gutters and rainwater risers.',
  m62_hidro_rede_avisos: 'Fix {n} network warning(s).',
  m62_ele_sem_pontos: 'Place the electrical points (outlets, switches and luminaires).',
  m62_ele_sem_quadro: 'Place the distribution board.',
  m62_ele_sem_circuito: 'Create the circuits ({n} point(s) outside a circuit).',
  m62_ele_sem_ligacao: 'Connect the points to the board ({n} without conduit).',
  m62_ele_avisos: 'Check {n} electrical warning(s).',
  m62_ele_conferir_carga: 'Check the load schedule and the project notes.',
  m62_inc_preparar: 'Prepare the fire protection project.',
  m62_inc_avisos: 'Fix {n} fire protection warning(s).',
  m62_geral_notas: 'Review the project notes.',
};

export const ES_MEP029_GUIA: Record<keyof typeof PT_MEP029_GUIA, string> = { ...EN_MEP029_GUIA };

export const DE_MEP029_GUIA: Record<keyof typeof PT_MEP029_GUIA, string> = { ...EN_MEP029_GUIA };

export const FR_MEP029_GUIA: Record<keyof typeof PT_MEP029_GUIA, string> = { ...EN_MEP029_GUIA };

export const IT_MEP029_GUIA: Record<keyof typeof PT_MEP029_GUIA, string> = { ...EN_MEP029_GUIA };

export const PL_MEP029_GUIA: Record<keyof typeof PT_MEP029_GUIA, string> = { ...EN_MEP029_GUIA };
