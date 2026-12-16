# Instruções para agentes

- Exportação IFC: antes de criar ou alterar elemento, ferramenta ou disciplina (inclusive MEP), leia e siga
  `docs/ifc/regras-exportacao.md`. Pontos que não se negociam: nada de `Pset_`/`Qto_` fora do padrão (use `Hestia_*`),
  todo tipo de elemento com destino declarado no IFC, e `npm run ifc:bsi` + `npm run ifc:quality` com 0 erros.
- Estado e pendências da validação IFC: `docs/ifc/ESTADO-validacao.md`.
