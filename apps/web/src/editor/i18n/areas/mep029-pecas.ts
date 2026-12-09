/** Shard de dicionário da 0.2.9: peças em linha e ligações. Paridade garantida pelo tipo. */
export const PT_MEP029_PECAS = {
  m11_peca_conexao: 'Peça',
  m11_trocar_por: 'Trocar por',
  m11_sem_opcoes: 'Nenhuma peça compatível disponível',
  m11_refaz_ramal: 'refaz ramal',
  m11_com_reducao: 'redução',
  m11_reaplicar_tipo: 'Reaplicar tipo na rede',
  m11_confirmar_reaplicar: 'Atualizar todas as peças conectadas desta rede para as regras atuais do tipo?',
  m11_confirmar: 'Confirmar',
  m11_cancelar: 'Cancelar',
  m11_trocadas: '{n} peça(s) trocada(s).',
  m11_reaplicadas: '{n} peça(s) atualizada(s) pelo tipo.',
  m11_reaplicar_nada: 'Todas as peças já seguem as regras do tipo.',
  m13_ligar_todas: 'Ligar todas as portas',
  m13_ligar_rede: 'Ligar à rede',
  m13_resumo_titulo: 'Resumo da ligação automática',
  m13_resumo_status: '{ok} porta(s) ligada(s), {pend} pendente(s).',
  m13_selecionar: 'Selecionar',
  m13_ligada: 'Ligada',
  m13_pendente: 'Pendente',
  m13_fechar: 'Fechar',
  m13_nenhuma_porta: 'Nenhuma porta aberta compatível encontrada.',
  m14_opcao: 'Unir/Aparar: Opção {idx} de {total}. Tab alterna; Enter ou clique confirma.',
  m14_falta_queda: 'Atenção: faltam {mm} mm de queda para a declividade do trecho.',
  m14_aplicar_sugestao: 'Aplicar sugestão',
  m12_ferramenta: 'Ligar',
  m12_dica_origem: 'Ligar: clique na ponta aberta ou porta de origem. Esc sai.',
  m12_dica_destino: 'Ligar: clique na porta de destino, no meio de um tubo ou no ambiente. Esc volta.',
  m12_opcao: 'Opção {idx} de {total} ({peca})',
  m12_ramal: 'Ramal',
  m12_te: 'Tê 90°',
  m12_juncao: 'Junção 45°',
  m12_direto: 'Direto',
  m12_dominios_diferentes: 'Domínios diferentes: não é possível ligar pontos de sistemas incompatíveis.',
  m12_dn_diferente: 'DN diferente: origem DN {orig} mm e destino DN {dest} mm são incompatíveis.',
  m12_concluido: 'Ligação criada.',
};

const EN_M12: Record<keyof typeof PT_MEP029_PECAS, string> = {
  m11_peca_conexao: 'Fitting',
  m11_trocar_por: 'Replace with',
  m11_sem_opcoes: 'No compatible fitting available',
  m11_refaz_ramal: 'reroutes branch',
  m11_com_reducao: 'reducer',
  m11_reaplicar_tipo: 'Reapply type to network',
  m11_confirmar_reaplicar: 'Update all connected fittings in this network to the current type rules?',
  m11_confirmar: 'Confirm',
  m11_cancelar: 'Cancel',
  m11_trocadas: '{n} fitting(s) replaced.',
  m11_reaplicadas: '{n} fitting(s) updated from type rules.',
  m11_reaplicar_nada: 'All fittings already match the type rules.',
  m13_ligar_todas: 'Connect all ports',
  m13_ligar_rede: 'Connect to network',
  m13_resumo_titulo: 'Batch connection summary',
  m13_resumo_status: '{ok} port(s) connected, {pend} pending.',
  m13_selecionar: 'Select',
  m13_ligada: 'Connected',
  m13_pendente: 'Pending',
  m13_fechar: 'Close',
  m13_nenhuma_porta: 'No open compatible ports found.',
  m14_opcao: 'Join/Trim: Option {idx} of {total}. Tab cycles; Enter or click confirms.',
  m14_falta_queda: 'Warning: missing {mm} mm of drop for configured slope.',
  m14_aplicar_sugestao: 'Apply suggestion',
  m12_ferramenta: 'Connect',
  m12_dica_origem: 'Connect: click the origin open end or port. Esc exits.',
  m12_dica_destino: 'Connect: click the destination port, pipe midpoint or room. Esc goes back.',
  m12_opcao: 'Option {idx} of {total} ({peca})',
  m12_ramal: 'Branch',
  m12_te: 'Tee 90°',
  m12_juncao: 'Wye 45°',
  m12_direto: 'Direct',
  m12_dominios_diferentes: 'Different domains: cannot connect incompatible systems.',
  m12_dn_diferente: 'Different DN: origin DN {orig} mm and target DN {dest} mm are incompatible.',
  m12_concluido: 'Connection created.',
};

export const EN_MEP029_PECAS: Record<keyof typeof PT_MEP029_PECAS, string> = EN_M12;

export const ES_MEP029_PECAS: Record<keyof typeof PT_MEP029_PECAS, string> = EN_M12;

export const DE_MEP029_PECAS: Record<keyof typeof PT_MEP029_PECAS, string> = EN_M12;

export const FR_MEP029_PECAS: Record<keyof typeof PT_MEP029_PECAS, string> = EN_M12;

export const IT_MEP029_PECAS: Record<keyof typeof PT_MEP029_PECAS, string> = EN_M12;

export const PL_MEP029_PECAS: Record<keyof typeof PT_MEP029_PECAS, string> = EN_M12;
