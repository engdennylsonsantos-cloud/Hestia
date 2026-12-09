/** Shard de dicionário da 0.2.9: peças em linha e ligações. Paridade garantida pelo tipo. */
export const PT_MEP029_PECAS = {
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
