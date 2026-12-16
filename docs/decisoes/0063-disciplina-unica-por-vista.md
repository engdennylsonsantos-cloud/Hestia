# 0063 · Disciplina única por vista

Data: 2026-12-10. Revoga, na decisão 0060, o item 5 do adendo 3 (disciplina de trabalho pessoal) e o que dependia dele. Os demais itens do adendo 3 — perfis por disciplina, disciplinas criadas no projeto, remapeamento de categoria e garantia de cobertura — continuam valendo.

## Contexto

Havia duas disciplinas para a mesma vista: a da propriedade (gravada no projeto) e "Minha disciplina", um valor só de sessão na barra de baixo. O valor de sessão passava por cima da vista na tela, mas não valia na prancha nem no DXF: a tela divergia do que era impresso e exportado. Também não era o que o colaborador via da vista do outro, porque a presença publicava a escolha pessoal.

## Decisão

1. **Uma disciplina por vista, a das propriedades.** Cada vista tem um único campo de disciplina, já existente e opcional no esquema 37:
   - planta padrão do nível: `Level.discipline` (ausente = Arquitetura);
   - planta adicional: `PlanView.discipline`;
   - corte/elevação: `SectionView.discipline` (ausente = Arquitetura);
   - 3D padrão ou vista 3D salva: `View3DSettings.discipline` (ausente = todas as disciplinas).
2. **O seletor "Minha disciplina" foi removido.** Nenhum valor de sessão sobrepõe a disciplina da vista. A barra de vista pode mostrar (e, quando fizer sentido, editar) a mesma propriedade da vista, nunca um segundo valor. A prancha, o DXF, a seleção, o meio-tom, os bloqueados de edição, o aviso ao traçar rede, o guia de próximo passo e a presença do colaborar passam a ler essa única disciplina.
3. **Criar planta escolhe a disciplina na criação.** A criação pelo navegador (submenu de disciplinas do projeto) e a planta em 1 clique já gravam a disciplina escolhida na nova `PlanView`; a disciplina também continua editável nas propriedades da vista.
4. **"Mudar para &lt;disciplina&gt;" não cria um segundo valor.** O botão da barra de status e o atalho da paleta de aparelhos alteram a disciplina da vista ativa, num passo de desfazer. Quem quer outra disciplina sem mexer na vista atual cria uma planta nova na disciplina desejada.
5. **Arquivos antigos e sessões antigas.** Nada muda no esquema (continua 37) e nenhum campo novo é obrigatório: o projeto nunca guardou a disciplina pessoal. Um eventual valor de sessão antigo (`minhaDisciplina`) é ignorado, sem erro; a chave não é mais inicializada nem entra nas chaves de cache de visibilidade.

## Consequências

- A tela e a prancha mostram a mesma disciplina, sem opção escondida de sessão.
- Trocar a disciplina de uma vista existente passa a ser uma alteração do projeto (com desfazer), visível para todos e persistida no arquivo.
- A 3D sem disciplina continua mostrando todas as disciplinas; a 3D com disciplina usa a mesma regra da planta e do corte.
- Testes antigos que verificavam a disciplina pessoal passam a falhar de propósito; a mudança de resultado é o efeito pretendido desta decisão e os testes não foram alterados.
