import { lerNotas, NOME_ARQUIVO_NOTAS, serializarNotas, type NotasLidas } from '@hestia/io';
import { useRef, useState, type ChangeEvent, type ReactElement } from 'react';
import { editor } from '../../editor/controller.ts';
import { useT } from '../../editor/i18n.ts';
import { Aviso, Botao } from '../kit/index.ts';
import { aplicarNotasLidas, resumoDaCarga } from './notasArquivoAcoes.ts';

function baixar(nome: string, conteudo: string): void {
  const url = URL.createObjectURL(new Blob([conteudo], { type: 'application/json;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = nome;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

/**
 * "Salvar como padrão" e "Carregar padrão" da tela de notas (ficha M72). Salvar baixa `notas-hestia.json` com o que difere do padrão;
 * carregar lê o arquivo, mostra o resumo e os avisos e só aplica depois da confirmação.
 */
export function NotasArquivoBarra(): ReactElement {
  const { t } = useT();
  const entrada = useRef<HTMLInputElement>(null);
  const [lido, setLido] = useState<NotasLidas | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [feito, setFeito] = useState<string | null>(null);

  const escolher = async (e: ChangeEvent<HTMLInputElement>): Promise<void> => {
    const arquivo = e.target.files?.[0];
    e.target.value = '';
    if (!arquivo) return;
    setErro(null);
    setFeito(null);
    setLido(null);
    try {
      setLido(lerNotas(await arquivo.text()));
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : t('m72_erro_leitura'));
    }
  };

  const aplicar = (): void => {
    if (lido === null) return;
    const r = aplicarNotasLidas(editor.store, lido);
    setLido(null);
    setFeito(t('m72_aplicado', { n: r.notas, m: r.tabelas }));
  };

  const resumo = lido === null ? null : resumoDaCarga(lido);
  return (
    <div className="notas-arquivo">
      <div className="notas-barra">
        <Botao onClick={() => baixar(NOME_ARQUIVO_NOTAS, serializarNotas(editor.project))}>{t('m72_salvar_padrao')}</Botao>
        <Botao onClick={() => entrada.current?.click()}>{t('m72_carregar_padrao')}</Botao>
        <input ref={entrada} type="file" accept=".json,application/json" hidden aria-label={t('m72_carregar_padrao')} onChange={(e) => { void escolher(e); }} />
      </div>
      {erro !== null ? <Aviso nivel="erro">{erro}</Aviso> : null}
      {feito !== null ? <Aviso nivel="info">{feito}</Aviso> : null}
      {lido !== null && resumo !== null ? (
        <Aviso nivel="aviso">
          <div>{t('m72_resumo', { n: resumo.notas, m: resumo.tabelas })}</div>
          {lido.avisos.map((a) => <div key={a}>{a}</div>)}
          <div className="notas-acoes">
            <Botao variante="small" disabled={resumo.notas === 0 && resumo.tabelas === 0} onClick={aplicar}>{t('m72_aplicar')}</Botao>
            <Botao variante="small" onClick={() => setLido(null)}>{t('m71_cancelar_nome')}</Botao>
          </div>
        </Aviso>
      ) : null}
    </div>
  );
}
