import { act, panel, split, stack, t, tool, type RibbonPanel } from '../model.ts';

/**
 * Painel Incêndio da aba Sistemas (ficha M01 abriu o arquivo; M61 o coloca na aba; M94 a M98 acrescentam os botões ao FIM da
 * lista, um bloco por ficha). O Preventivo de incêndio é uma disciplina de CONFIGURAÇÃO do projeto (0.2.9): o painel reúne as peças de incêndio, a planta preparada e a ação que adiciona a disciplina.
 * O extintor, o hidrante e o alarme ficam na ferramenta grande; os tipos/variantes de uso menos frequente é que vão para o menu.
 */
export function painelIncendio(): RibbonPanel {
  return panel('sis-incendio', t('Incêndio', 'Fire Protection'),
    // M61
    act('incendioPreparar', 'large'),
    act('incendioAdicionarDisciplina', 'large'),
    // M94: o usuário coloca e o programa confere; nenhum botão sugere posições
    split(act('incExtintorPqs6', 'large', t('Extintor', 'Extinguisher')), [
      act('incExtintorCo2_4', 'small'), act('incExtintorAgua10', 'small'),
    ]),
    stack(
      act('incExtintorPqs4', 'small'),
      act('incExtintorPqs12', 'small'),
      act('incExtintorCo2_6', 'small'),
    ),
    stack(act('incMostrarCobertura', 'small'), act('incConferirExtintores', 'small')),
    split(act('incPlacaExtintor', 'large', t('Placa', 'Sign')), [
      act('incPlacaSaida', 'small'), act('incPlacaHidrante', 'small'),
      act('incPlacaAlarme', 'small'), act('incPlacaSeta', 'small'),
    ]),
    // M95: hidrantes e mangotinhos (a ligação à rede é a de Ligar todas as portas)
    act('incHidranteAbrigo', 'large', t('Hidrante', 'Hydrant')),
    stack(act('incHidranteMangotinho', 'small'), act('incHidranteRecalque', 'small')),
    stack(act('incMostrarAlcance', 'small'), act('incConferirHidrantes', 'small'), act('incConferirChuveiros', 'small')),
    // M96: a grade só coloca chuveiros (hidráulica); detector é ponto elétrico, o programa só confere
    tool('gradeAmbiente', 'large', { label: t('Grade no ambiente', 'Room grid'), icon: 'mepEquipamento' }),
    // M97: o usuário coloca cada dispositivo; o programa só confere distâncias e lista o que falta
    split(act('incAcionador', 'large', t('Alarme', 'Alarm')), [
      act('incCentralAlarme', 'small'), act('incBlocoEmergencia', 'small'),
    ]),
    stack(
      act('incDetectorFumaca', 'small'),
      act('incDetectorTemperatura', 'small'),
      act('incAvisador', 'small'),
    ),
    act('incConferirAlarme', 'large'),
    // M98: o usuário desenha a rota e o programa mede; a sugestão automática vale só para placas de sinalização
    tool('rotaFuga', 'large', { label: t('Rota de fuga', 'Escape route'), icon: 'mepEquipamento' }),
    stack(act('incSugerirPlacas', 'small'), act('incConferirRotas', 'small')),
  );
}
