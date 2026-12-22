import { useCallback, useEffect, useState } from 'react';
import { api, ErroApi, mensagemDe, type Usuario } from './api';
import { Conta } from './telas/Conta';
import { Entrada } from './telas/Entrada';
import { EscolherSenha, lerLinkDoEmail } from './telas/EscolherSenha';
import { MeusCodigos } from './telas/MeusCodigos';

type Sessao = { fase: 'carregando' } | { fase: 'erro'; mensagem: string } | { fase: 'pronta'; usuario: Usuario | null };

// Lido uma vez, ao abrir a página: o token some da barra de endereço em seguida.
const linkInicial = lerLinkDoEmail();

export function App() {
  const [sessao, setSessao] = useState<Sessao>({ fase: 'carregando' });
  const [link, setLink] = useState(linkInicial);
  const [naConta, setNaConta] = useState(false);
  const [aviso, setAviso] = useState('');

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

  // Link do e-mail aberto na mesma aba em que o site já estava.
  useEffect(() => {
    const aoMudarEndereco = () => {
      const novo = lerLinkDoEmail();
      if (novo) setLink(novo);
    };
    addEventListener('hashchange', aoMudarEndereco);
    return () => removeEventListener('hashchange', aoMudarEndereco);
  }, []);

  const definirUsuario = useCallback((usuario: Usuario) => setSessao({ fase: 'pronta', usuario }), []);
  const aoSair = useCallback(() => {
    setNaConta(false);
    setSessao({ fase: 'pronta', usuario: null });
  }, []);

  function tela() {
    if (link)
      return (
        <EscolherSenha
          key={link.token}
          link={link}
          aoEntrar={(usuario) => {
            setLink(null);
            definirUsuario(usuario);
          }}
          aoRedefinir={() => {
            setLink(null);
            setAviso('Senha alterada. Entre com a nova senha.');
            void carregar();
          }}
          aoDesistir={() => setLink(null)}
        />
      );
    if (sessao.fase === 'carregando') return <p className="p-8 text-apagado" role="status">Carregando…</p>;
    if (sessao.fase === 'erro')
      return (
        <div className="p-8" role="alert">
          <p>{sessao.mensagem}</p>
          <button className="botao mt-4 bg-tinta text-white" onClick={() => void carregar()}>Tentar de novo</button>
        </div>
      );
    if (!sessao.usuario)
      return (
        <Entrada
          aviso={aviso}
          aoEntrar={(usuario) => {
            setAviso('');
            definirUsuario(usuario);
          }}
        />
      );
    if (naConta) return <Conta usuario={sessao.usuario} aoMudar={definirUsuario} aoVoltar={() => setNaConta(false)} aoSair={aoSair} />;
    return <MeusCodigos usuario={sessao.usuario} aoAbrirConta={() => setNaConta(true)} aoSair={aoSair} />;
  }

  return (
    <>
      <div className="faixa-aerea" aria-hidden="true" />
      {tela()}
    </>
  );
}
