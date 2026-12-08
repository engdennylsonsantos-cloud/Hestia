/** Shard de dicionário da 0.2.9: vistas. Preenchido pelas fichas da 0.2.9 (PT e EN reais; ES, DE, FR, IT e PL provisórios iguais ao EN até a M101). Paridade garantida pelo tipo. */
export const PT_MEP029_VISTAS = {
  m71_titulo: 'Notas de projeto',
  m71_sub: 'Valores padrão que as ferramentas usam. Edite o número para mudar só neste projeto.',
  m71_aviso: 'Valores típicos de mercado: confira com o responsável técnico antes de usar no projeto.',
  m71_busca: 'Buscar nota',
  m71_so_alteradas: 'Só alteradas',
  m71_so_nao_conferidas: 'Só não conferidas',
  m71_resumo: '{n} notas, {a} alteradas, {c} conferidas',
  m71_col_desc: 'Descrição',
  m71_col_valor: 'Valor',
  m71_col_padrao: 'Padrão',
  m71_col_conferido: 'Conferido',
  m71_conferir: 'conferir',
  m71_conferido_por: 'conferido por {nome} em {data}',
  m71_pedir_nome: 'Nome de quem conferiu',
  m71_confirmar_nome: 'Registrar',
  m71_cancelar_nome: 'Cancelar',
  m71_voltar_padrao: 'Voltar ao padrão',
  m71_restaurar_todos: 'Restaurar todos',
  m71_restaurar_confirma: 'Voltar todas as notas ao padrão? As conferências também serão apagadas.',
  m71_erro_valor: 'Valor negativo ou que não é número não é aceito.',
  m71_erro_nome: 'Informe o nome de quem conferiu.',
  m71_confirma_grande: 'O valor {valor} é mais de 10 vezes o padrão ({padrao}). Usar mesmo assim?',
  m71_sim: 'Sim',
  m71_nao: 'Não',
  m71_nenhuma: 'Nenhuma nota encontrada.',
  m72_salvar_padrao: 'Salvar como padrão',
  m72_carregar_padrao: 'Carregar padrão',
  m72_resumo: 'O arquivo traz {n} notas e {m} tabelas. Aplicar ao projeto?',
  m72_aplicar: 'Aplicar',
  m72_aplicado: 'Carregado: {n} notas e {m} tabelas. Ctrl+Z desfaz.',
  m72_erro_leitura: 'Não foi possível ler o arquivo.',
};

export const EN_MEP029_VISTAS: Record<keyof typeof PT_MEP029_VISTAS, string> = {
  m71_titulo: 'Project notes',
  m71_sub: 'Default values the tools use. Edit a number to change it only in this project.',
  m71_aviso: 'Typical market values: check with the responsible professional before using them in the project.',
  m71_busca: 'Search notes',
  m71_so_alteradas: 'Changed only',
  m71_so_nao_conferidas: 'Unchecked only',
  m71_resumo: '{n} notes, {a} changed, {c} checked',
  m71_col_desc: 'Description',
  m71_col_valor: 'Value',
  m71_col_padrao: 'Default',
  m71_col_conferido: 'Checked',
  m71_conferir: 'to check',
  m71_conferido_por: 'checked by {nome} on {data}',
  m71_pedir_nome: 'Name of who checked',
  m71_confirmar_nome: 'Register',
  m71_cancelar_nome: 'Cancel',
  m71_voltar_padrao: 'Back to default',
  m71_restaurar_todos: 'Restore all',
  m71_restaurar_confirma: 'Return every note to its default? The checks will be erased as well.',
  m71_erro_valor: 'A negative value or one that is not a number is not accepted.',
  m71_erro_nome: 'Enter the name of who checked.',
  m71_confirma_grande: 'The value {valor} is more than 10 times the default ({padrao}). Use it anyway?',
  m71_sim: 'Yes',
  m71_nao: 'No',
  m71_nenhuma: 'No notes found.',
  m72_salvar_padrao: 'Save as default',
  m72_carregar_padrao: 'Load default',
  m72_resumo: 'The file has {n} notes and {m} tables. Apply to the project?',
  m72_aplicar: 'Apply',
  m72_aplicado: 'Loaded: {n} notes and {m} tables. Ctrl+Z undoes it.',
  m72_erro_leitura: 'The file could not be read.',
};

export const ES_MEP029_VISTAS: Record<keyof typeof PT_MEP029_VISTAS, string> = { ...EN_MEP029_VISTAS };

export const DE_MEP029_VISTAS: Record<keyof typeof PT_MEP029_VISTAS, string> = { ...EN_MEP029_VISTAS };

export const FR_MEP029_VISTAS: Record<keyof typeof PT_MEP029_VISTAS, string> = { ...EN_MEP029_VISTAS };

export const IT_MEP029_VISTAS: Record<keyof typeof PT_MEP029_VISTAS, string> = { ...EN_MEP029_VISTAS };

export const PL_MEP029_VISTAS: Record<keyof typeof PT_MEP029_VISTAS, string> = { ...EN_MEP029_VISTAS };
