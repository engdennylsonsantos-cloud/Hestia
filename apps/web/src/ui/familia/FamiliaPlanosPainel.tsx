import {
  adicionarPlano,
  editarPlano,
  excluirPlano,
  removerCotaPlano,
  travarCorpoAoPlano,
  destravarCorpoDoPlano,
  vincularCotaPlano,
  type AlvoTravaCorpo,
  type Eixo,
} from '@hestia/model';
import { useState, type ReactElement } from 'react';
import { Alternar, Botao, CampoTexto, Lista } from '../kit/index.ts';
import { useCorpoSel } from './familiaCorpo.ts';
import { executarPeca } from './familiaPecaAviso.ts';
import { resolucaoCorrente, useFamilia } from './familiaStore.ts';

/*
 * Painel de Planos de Referência, Cotas ligadas a Parâmetro e Cadeado de Corpos (F4).
 * Coexiste com `caixariaCadeado.ts` (móveis); todos os controles usam `apps/web/src/ui/kit`.
 */

const EIXOS: Array<{ valor: Eixo; rotulo: string }> = [
  { valor: 'x', rotulo: 'X' },
  { valor: 'y', rotulo: 'Y' },
  { valor: 'z', rotulo: 'Z' },
];

const ALVOS: Array<{ valor: AlvoTravaCorpo; rotulo: string }> = [
  { valor: 'origemX', rotulo: 'Origem X' },
  { valor: 'origemY', rotulo: 'Origem Y' },
  { valor: 'origemZ', rotulo: 'Origem Z' },
  { valor: 'largura', rotulo: 'Largura' },
  { valor: 'altura', rotulo: 'Altura' },
  { valor: 'comprimento', rotulo: 'Comprimento' },
];

export function FamiliaPlanosPainel(): ReactElement {
  const familia = useFamilia((s) => s.historico.atual);
  const mostrarPlanos = useFamilia((s) => s.mostrarPlanos);
  const corpoSelId = useCorpoSel((s) => s.id);
  const corpoSel = familia.corpos?.find((c) => c.id === corpoSelId);

  const [erro, setErro] = useState<string | null>(null);
  const [novoId, setNovoId] = useState('ref_x1');
  const [novoEixo, setNovoEixo] = useState<Eixo>('x');
  const [novaPos, setNovaPos] = useState('100');

  const [cotaPlanoId, setCotaPlanoId] = useState('');
  const [cotaParamId, setCotaParamId] = useState('L');

  const [travaAlvo, setTravaAlvo] = useState<AlvoTravaCorpo>('origemX');
  const [travaPlanoId, setTravaPlanoId] = useState('');
  const [travaDesl, setTravaDesl] = useState('0');

  const planos = familia.planos;
  const cotas = familia.cotasPlano ?? [];
  const env = resolucaoCorrente().env;

  const opcoesPlanos = planos.map((p) => ({ valor: p.id, rotulo: `${p.nome} (${p.eixo.toUpperCase()})` }));
  const opcoesParams = familia.parametros.map((p) => ({ valor: p.id, rotulo: `${p.id} (${p.nome})` }));
  const planoAlvoCota = planos.some((p) => p.id === cotaPlanoId) ? cotaPlanoId : (planos[0]?.id ?? '');
  const planoAlvoTrava = planos.some((p) => p.id === travaPlanoId) ? travaPlanoId : (planos[0]?.id ?? '');

  const criar = (): void => {
    const id = novoId.trim();
    const motivo = executarPeca('Criar plano de referência', (f) =>
      adicionarPlano(f, { id, nome: id, eixo: novoEixo, posicao: novaPos }),
    );
    setErro(motivo);
    if (motivo === null) {
      setNovoId(`ref_${novoEixo}${planos.length + 2}`);
    }
  };

  const vincular = (): void => {
    const alvo = planos.find((p) => p.id === planoAlvoCota);
    if (!alvo) { setErro('Crie um plano primeiro'); return; }
    const cid = `cp_${alvo.id}`;
    setErro(executarPeca('Vincular cota ao parâmetro', (f) =>
      vincularCotaPlano(f, { id: cid, eixo: alvo.eixo, dePlanoId: 'origem', atePlanoId: alvo.id, parametro: cotaParamId, travada: true }),
    ));
  };

  const travarCorpo = (): void => {
    if (!corpoSel || !planoAlvoTrava) return;
    setErro(executarPeca('Travar corpo ao plano', (f) =>
      travarCorpoAoPlano(f, corpoSel.id, { alvo: travaAlvo, planoId: planoAlvoTrava, ...(travaDesl.trim() && travaDesl.trim() !== '0' ? { deslocamento: travaDesl } : {}) }),
    ));
  };

  return (
    <details className="fam-planos-box">
      <summary>Planos de referência e cadeado ({planos.length})</summary>
      <div className="fam-planos-body">
        <Alternar checked={mostrarPlanos} onChange={(v) => useFamilia.getState().set({ mostrarPlanos: v })}>
          Mostrar planos nas vistas
        </Alternar>
        {erro !== null && <div className="fam-err" role="alert">{erro}</div>}

        {planos.map((p) => {
          const val = env[p.id];
          const valStr = typeof val === 'number' ? `${Math.round(val * 10) / 10} mm` : p.posicao;
          return (
            <div key={p.id} className="fam-row">
              <span>{p.nome} ({p.eixo.toUpperCase()}) · {valStr}</span>
              <Botao onClick={() => setErro(executarPeca('Cadeado do plano', (f) => editarPlano(f, p.id, { trava: !p.trava })))}>
                {p.trava ? 'Destravar' : 'Travar'}
              </Botao>
              <Botao onClick={() => setErro(executarPeca('Excluir plano', (f) => excluirPlano(f, p.id)))}>
                Excluir
              </Botao>
            </div>
          );
        })}

        <div className="fam-row">
          <CampoTexto value={novoId} onCommit={setNovoId} placeholder="Id do plano" />
          <Lista value={novoEixo} opcoes={EIXOS} onChange={(v) => setNovoEixo(v as Eixo)} />
          <CampoTexto value={novaPos} onCommit={setNovaPos} placeholder="Posição mm" />
          <Botao variante="primary" onClick={criar}>+ Plano</Botao>
        </div>

        {planos.length > 0 && opcoesParams.length > 0 && (
          <div className="fam-row">
            <Lista value={planoAlvoCota} opcoes={opcoesPlanos} onChange={setCotaPlanoId} />
            <Lista value={cotaParamId} opcoes={opcoesParams} onChange={setCotaParamId} />
            <Botao onClick={vincular}>Ligar parâmetro</Botao>
          </div>
        )}

        {cotas.map((c) => (
          <div key={c.id} className="fam-row">
            <span className="fam-mut">{c.dePlanoId} → {c.atePlanoId} ({c.parametro ?? 'livre'})</span>
            <Botao onClick={() => setErro(executarPeca('Remover cota do plano', (f) => removerCotaPlano(f, c.id)))}>Remover</Botao>
          </div>
        ))}

        {corpoSel !== undefined && planos.length > 0 && (
          <div className="fam-grp">
            <div className="fam-gh">Cadeado em {corpoSel.nome}</div>
            <div className="fam-row">
              <Lista value={travaAlvo} opcoes={ALVOS} onChange={(v) => setTravaAlvo(v as AlvoTravaCorpo)} />
              <Lista value={planoAlvoTrava} opcoes={opcoesPlanos} onChange={setTravaPlanoId} />
              <CampoTexto value={travaDesl} onCommit={setTravaDesl} placeholder="Folga mm" />
              <Botao variante="primary" onClick={travarCorpo}>Travar</Botao>
            </div>
            {(corpoSel.travas ?? []).map((t) => (
              <div key={t.alvo} className="fam-row">
                <span className="fam-mut">{t.alvo} → {t.planoId}</span>
                <Botao onClick={() => setErro(executarPeca('Destravar corpo', (f) => destravarCorpoDoPlano(f, corpoSel.id, t.alvo)))}>Soltar</Botao>
              </div>
            ))}
          </div>
        )}
      </div>
    </details>
  );
}
