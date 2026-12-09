import { act, panel, split, t, tool, type RibbonPanel } from '../model.ts';

/**
 * Painel Incêndio da aba Sistemas (ficha M01 abriu o arquivo; M61 o coloca na aba; M94 a M98 acrescentam os botões ao FIM da
 * lista, um bloco por ficha). O Preventivo de incêndio é uma disciplina de CONFIGURAÇÃO do projeto (0.2.9): o painel reúne as peças de incêndio, a planta preparada e a ação que adiciona a disciplina.
 */
export function painelIncendio(): RibbonPanel {
  return panel('sis-incendio', t('Incêndio', 'Fire Protection'),
    // M61
    act('incendioPreparar', 'large'),
    act('incendioAdicionarDisciplina', 'large'),
    // M94: o usuário coloca e o programa confere; nenhum botão sugere posições
    split(act('incExtintorPqs6', 'large', t('Extintor', 'Extinguisher')), [
      act('incExtintorPqs4', 'small'), act('incExtintorPqs6', 'small'), act('incExtintorPqs12', 'small'),
      act('incExtintorCo2_4', 'small'), act('incExtintorCo2_6', 'small'), act('incExtintorAgua10', 'small'),
    ]),
    split(act('incPlacaExtintor', 'large', t('Placa', 'Sign')), [
      act('incPlacaSaida', 'small'), act('incPlacaExtintor', 'small'), act('incPlacaHidrante', 'small'),
      act('incPlacaAlarme', 'small'), act('incPlacaSeta', 'small'),
    ]),
    act('incMostrarCobertura', 'large'),
    act('incConferirExtintores', 'large'),
    // M95: hidrantes e mangotinhos (a ligação à rede é a de Ligar todas as portas)
    split(act('incHidranteAbrigo', 'large', t('Hidrante', 'Hydrant')), [act('incHidranteAbrigo', 'small'), act('incHidranteMangotinho', 'small'), act('incHidranteRecalque', 'small')]),
    act('incMostrarAlcance', 'large'),
    act('incConferirHidrantes', 'large'),
    // M96: a grade só coloca chuveiros (hidráulica); detector é ponto elétrico, o programa só confere
    tool('gradeAmbiente', 'large', { label: t('Grade no ambiente', 'Room grid'), icon: 'mepEquipamento' }),
    act('incConferirChuveiros', 'large'),
    // M97: o usuário coloca cada dispositivo; o programa só confere distâncias e lista o que falta
    split(act('incAcionador', 'large', t('Alarme', 'Alarm')), [
      act('incDetectorFumaca', 'small'), act('incDetectorTemperatura', 'small'), act('incAcionador', 'small'),
      act('incAvisador', 'small'), act('incCentralAlarme', 'small'), act('incBlocoEmergencia', 'small'),
    ]),
    act('incConferirAlarme', 'large'),
    // M98: o usuário desenha a rota e o programa mede; a sugestão automática vale só para placas de sinalização
    tool('rotaFuga', 'large', { label: t('Rota de fuga', 'Escape route'), icon: 'mepEquipamento' }),
    act('incSugerirPlacas', 'large'),
    act('incConferirRotas', 'large'),
  );
}
