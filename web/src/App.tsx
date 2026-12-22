import { useCallback, useEffect, useState } from 'react';
import { api, ErroApi, mensagemDe, type Usuario } from './api';
import { Entrada } from './telas/Entrada';
import { MeusCodigos } from './telas/MeusCodigos';

type Sessao = { fase: 'carregando' } | { fase: 'erro'; mensagem: string } | { fase: 'pronta'; usuario: Usuario | null };

export function App() {
  const [sessao, setSessao] = useState<Sessao>({ fase: 'carregando' });

  const carregar = useCallback(async () => {
    setSessao({ fase: 'carregando' });
    try {
      setSessao({ fase: 'pronta', usuario: (await api.eu()).usuario });
    } catch (erro) {
      if (erro instanceof ErroApi && erro.status === 401) setSessao({ fase: 'pronta', usuario: null });
      else setSessao({ fase: 'erro', mensagem: mensagemDe(erro) });
    }
  }, []);

  useEffect(() => void carregar(), [carregar]);

  const aoSair = useCallback(() => setSessao({ fase: 'pronta', usuario: null }), []);

  return (
    <>
      <div className="faixa-aerea" aria-hidden="true" />
      {sessao.fase === 'carregando' && <p className="p-8 text-apagado" role="status">Carregando…</p>}
      {sessao.fase === 'erro' && (
        <div className="p-8" role="alert">
          <p>{sessao.mensagem}</p>
          <button className="botao mt-4 bg-tinta text-white" onClick={() => void carregar()}>Tentar de novo</button>
        </div>
      )}
      {sessao.fase === 'pronta' &&
        (sessao.usuario ? (
          <MeusCodigos usuario={sessao.usuario} aoSair={aoSair} />
        ) : (
          <Entrada aoEntrar={(usuario) => setSessao({ fase: 'pronta', usuario })} />
        ))}
    </>
  );
}
