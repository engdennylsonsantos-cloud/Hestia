/** Shard de dicionário da 0.2.9: elétrica. Preenchido pelas fichas da 0.2.9 (PT e EN reais; ES, DE, FR, IT e PL provisórios iguais ao EN até a M101). Paridade garantida pelo tipo. */
export const PT_MEP029_ELETRICA = {
  m67_aviso: 'Sugestão de cálculo básico: precisa de conferência de responsável técnico.',
  m67_sub: 'Listagem por quadro: um circuito por linha, com pontos, potência, comprimento pelo traçado e a sugestão de condutor e disjuntor. Clique numa linha para ver a conta e escolher à mão.',
  m67_tabelas: 'Tabelas de cálculo',
  m67_col_ib: 'Ib (A)',
  m67_col_condutor: 'Condutor (mm²)', // units-ok: seção do condutor em mm²
  m67_col_disjuntor: 'Disjuntor (A)',
  m67_col_queda: 'Queda (%)',
  m67_col_situacao: 'Situação',
  m67_sit_ok: 'ok',
  m67_sit_sem_comprimento: 'sem comprimento',
  m67_sit_excede: 'carga acima da tabela',
  m67_sit_invalido: 'dados inválidos',
  m67_sug: 'sug.',
  m67_alerta: 'Escolha com aviso',
  m67_detalhe_titulo: 'Conta do circuito {nome}',
  m67_conta_ib: 'Corrente de projeto Ib = {va} VA / {v} V = {ib} A',
  m67_conta_agrup: '{n} circuito(s) no mesmo eletroduto: fator de agrupamento {f}',
  m67_conta_minima: 'Seção mínima do uso: {s} mm²', // units-ok: seção do condutor em mm²
  m67_conta_secao: 'Seção do condutor: {s} mm² ({motivo})', // units-ok: seção do condutor em mm²
  m67_conta_sem_secao: 'Nenhuma seção da tabela atende: divida o circuito ou revise a tabela.',
  m67_conta_iz: 'Capacidade do condutor Iz = {tab} A x {f} x {temp} = {iz} A',
  m67_conta_disjuntor: 'Disjuntor: {in} A (Ib <= In <= Iz)',
  m67_conta_queda: 'Queda de tensão: {q} % (limite {lim} %)',
  m67_conta_sem_queda: 'Queda de tensão não calculada: sem comprimento de traçado.',
  m67_motivo_minima_do_uso: 'seção mínima do uso',
  m67_motivo_corrente: 'definida pela corrente',
  m67_motivo_queda: 'definida pela queda de tensão',
  m67_motivo_escolha: 'escolha manual',
  m67_escolha_secao: 'Seção do condutor (mm²)', // units-ok: seção do condutor em mm²
  m67_escolha_disjuntor: 'Disjuntor (A)',
  m67_escolha_sugestao: 'sugestão',
  m67_voltar_sugestao: 'Voltar à sugestão',
  m67_tabelas_titulo: 'Tabelas de cálculo',
  m67_tabelas_sub: 'Tabelas do dimensionamento básico dos circuitos. Valores típicos de mercado: confira antes de usar.',
  m67_conferir: 'conferir',
  m67_restaurar_tabela: 'Restaurar padrão',
  m67_restaurar_tudo: 'Restaurar tudo',
  m67_salvar: 'Salvar',
  m67_remover: 'Remover',
  m67_adicionar_linha: 'Adicionar linha',
  m67_tab_corrente: 'Corrente máxima por seção',
  m67_tab_agrupamento: 'Fator de agrupamento',
  m67_tab_secao_minima: 'Seção mínima por uso',
  m67_tab_disjuntores: 'Disjuntores comerciais',
  m67_tab_queda: 'Queda de tensão máxima (%)',
  m67_tab_resistividade: 'Resistividade do cobre (ohm·mm²/m)', // units-ok: seção do condutor em mm²
  m67_tab_temperatura: 'Fator de temperatura',
  m67_col_secao: 'Seção (mm²)', // units-ok: seção do condutor em mm²
  m67_col_corrente: 'Corrente (A)',
  m67_col_circuitos: 'Circuitos',
  m67_col_fator: 'Fator',
  m67_col_disjuntor_a: 'Disjuntor (A)',
  m55_inserir_caixa_passagem: 'Inserir caixa de passagem aqui',
};

export const EN_MEP029_ELETRICA: Record<keyof typeof PT_MEP029_ELETRICA, string> = {
  m67_aviso: 'Basic calculation suggestion: it needs to be checked by a responsible professional.',
  m67_sub: 'Listing by panel: one circuit per row, with points, load, tracing length and the suggested conductor and breaker. Click a row to see the calculation and choose by hand.',
  m67_tabelas: 'Calculation tables',
  m67_col_ib: 'Ib (A)',
  m67_col_condutor: 'Conductor (mm²)', // units-ok: seção do condutor em mm²
  m67_col_disjuntor: 'Breaker (A)',
  m67_col_queda: 'Drop (%)',
  m67_col_situacao: 'Status',
  m67_sit_ok: 'ok',
  m67_sit_sem_comprimento: 'no length',
  m67_sit_excede: 'load above the table',
  m67_sit_invalido: 'invalid data',
  m67_sug: 'sug.',
  m67_alerta: 'Choice with a warning',
  m67_detalhe_titulo: 'Calculation of circuit {nome}',
  m67_conta_ib: 'Design current Ib = {va} VA / {v} V = {ib} A',
  m67_conta_agrup: '{n} circuit(s) in the same conduit: grouping factor {f}',
  m67_conta_minima: 'Minimum section for the use: {s} mm²', // units-ok: seção do condutor em mm²
  m67_conta_secao: 'Conductor section: {s} mm² ({motivo})', // units-ok: seção do condutor em mm²
  m67_conta_sem_secao: 'No section in the table is enough: split the circuit or review the table.',
  m67_conta_iz: 'Conductor capacity Iz = {tab} A x {f} x {temp} = {iz} A',
  m67_conta_disjuntor: 'Breaker: {in} A (Ib <= In <= Iz)',
  m67_conta_queda: 'Voltage drop: {q} % (limit {lim} %)',
  m67_conta_sem_queda: 'Voltage drop not calculated: no tracing length.',
  m67_motivo_minima_do_uso: 'minimum section for the use',
  m67_motivo_corrente: 'set by the current',
  m67_motivo_queda: 'set by the voltage drop',
  m67_motivo_escolha: 'manual choice',
  m67_escolha_secao: 'Conductor section (mm²)', // units-ok: seção do condutor em mm²
  m67_escolha_disjuntor: 'Breaker (A)',
  m67_escolha_sugestao: 'suggestion',
  m67_voltar_sugestao: 'Back to the suggestion',
  m67_tabelas_titulo: 'Calculation tables',
  m67_tabelas_sub: 'Tables of the basic circuit sizing. Typical market values: check them before use.',
  m67_conferir: 'to check',
  m67_restaurar_tabela: 'Restore default',
  m67_restaurar_tudo: 'Restore everything',
  m67_salvar: 'Save',
  m67_remover: 'Remove',
  m67_adicionar_linha: 'Add row',
  m67_tab_corrente: 'Maximum current per section',
  m67_tab_agrupamento: 'Grouping factor',
  m67_tab_secao_minima: 'Minimum section per use',
  m67_tab_disjuntores: 'Commercial breakers',
  m67_tab_queda: 'Maximum voltage drop (%)',
  m67_tab_resistividade: 'Copper resistivity (ohm·mm²/m)', // units-ok: seção do condutor em mm²
  m67_tab_temperatura: 'Temperature factor',
  m67_col_secao: 'Section (mm²)', // units-ok: seção do condutor em mm²
  m67_col_corrente: 'Current (A)',
  m67_col_circuitos: 'Circuits',
  m67_col_fator: 'Factor',
  m67_col_disjuntor_a: 'Breaker (A)',
  m55_inserir_caixa_passagem: 'Insert junction box here',
};

export const ES_MEP029_ELETRICA: Record<keyof typeof PT_MEP029_ELETRICA, string> = { ...EN_MEP029_ELETRICA };

export const DE_MEP029_ELETRICA: Record<keyof typeof PT_MEP029_ELETRICA, string> = { ...EN_MEP029_ELETRICA };

export const FR_MEP029_ELETRICA: Record<keyof typeof PT_MEP029_ELETRICA, string> = { ...EN_MEP029_ELETRICA };

export const IT_MEP029_ELETRICA: Record<keyof typeof PT_MEP029_ELETRICA, string> = { ...EN_MEP029_ELETRICA };

export const PL_MEP029_ELETRICA: Record<keyof typeof PT_MEP029_ELETRICA, string> = { ...EN_MEP029_ELETRICA };
