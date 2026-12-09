import { TIPOS_CIRCUITO, ROTULO_TIPO_CIRCUITO, TIPO_PADRAO_CIRCUITO, ehPontoEletrico, type Id, type Project, type TipoCircuito } from '@hestia/model';
import { useState, type ReactElement } from 'react';
import { useT } from '../../editor/i18n.ts';
import { Aviso, Botao, Lista, Secao, type OpcaoSeletor } from '../kit/index.ts';
import {
  mensagemDeAtribuicao,
  novoCircuitoComSelecao,
  tentarAcao,
  textoDe,
  type AlvoDeComandos,
  type ResultadoNovoComSelecao,
} from './circuitosAcoes.ts';
import './circuitos.css';

/*
 * "Novo circuito com a seleção" na barra de propriedades (ficha M52): aparece quando a seleção tem pelo menos um ponto elétrico
 * (tomada, interruptor, luminária ou dispositivo). O usuário escolhe o tipo e um clique cria o circuito com os pontos da seleção;
 * peça que não é ponto elétrico é ignorada e só aparece na mensagem. Nada é sugerido: vale só o que o usuário selecionou.
 */

const OPCOES_TIPO: readonly OpcaoSeletor[] = TIPOS_CIRCUITO.map((tipo) => ({ valor: tipo, rotulo: ROTULO_TIPO_CIRCUITO[tipo] }));

/** Ids da seleção que são pontos de circuito (descarta parede, quadro, eletroduto, caixa e demais peças). */
export function pontosEletricosDaSelecao(p: Project, ids: readonly Id[]): Id[] {
  return ids.filter((id) => ehPontoEletrico(p, p.elements[id]));
}

/**
 * Cria o circuito do tipo escolhido com os pontos elétricos da seleção, numa transação. Devolve `null` (sem criar circuito
 * vazio) quando a seleção não tem nenhum ponto elétrico.
 */
export function criarCircuitoDaSelecao(alvo: AlvoDeComandos, tipo: TipoCircuito, ids: readonly Id[]): ResultadoNovoComSelecao | null {
  const pontos = pontosEletricosDaSelecao(alvo.project, ids);
  if (pontos.length === 0) return null;
  return novoCircuitoComSelecao(alvo, tipo, ids);
}

export function NovoCircuitoComSelecao({ ids, alvo }: { ids: readonly Id[]; alvo: AlvoDeComandos }): ReactElement | null {
  const { t, lang } = useT();
  const [tipo, setTipo] = useState<TipoCircuito>(TIPO_PADRAO_CIRCUITO);
  const [msg, setMsg] = useState<string | null>(null);
  const pontos = pontosEletricosDaSelecao(alvo.project, ids);
  if (pontos.length === 0) return null;

  const criar = (): void => {
    const erro = tentarAcao(() => {
      const r = criarCircuitoDaSelecao(alvo, tipo, ids);
      setMsg(r === null ? textoDe('m52_atribuicao_nenhum', lang) : mensagemDeAtribuicao(r, lang));
    });
    if (erro !== null) setMsg(erro);
  };

  return (
    <Secao titulo={t('m52_titulo')} recolhivel estadoId="circuitos.novo-na-selecao">
      <div className="circ-linha">
        <Lista id="p-circ-novo-tipo" value={tipo} opcoes={OPCOES_TIPO} onChange={(v) => setTipo(v as TipoCircuito)} ariaLabel={t('m52_tipo_aria')} ajustar />
        <Botao variante="primary" onClick={criar}>{t('m52_novo_com_selecao')}</Botao>
      </div>
      {msg !== null ? <Aviso nivel="info">{msg}</Aviso> : null}
    </Secao>
  );
}
