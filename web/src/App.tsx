import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ErroApi, mensagemDe, type Usuario, type Viagem } from './api';
import { Conta } from './telas/Conta';
import { Entrada } from './telas/Entrada';
import { EscolherSenha, lerLinkDoEmail } from './telas/EscolherSenha';
import { MeusCodigos } from './telas/MeusCodigos';
import { Preparar, type Destino } from './telas/Preparar';
import { Viagem as TelaDaViagem } from './telas/Viagem';

type Sessao = { fase: 'carregando' } | { fase: 'erro'; mensagem: string } | { fase: 'pronta'; usuario: Usuario | null };
type Tela = { nome: 'codigos' } | { nome: 'conta' } | { nome: 'preparar'; codigo: string } | { nome: 'viagem'; viagem: Viagem };

const INICIO: Tela = { nome: 'codigos' };
const SEM_DESTINO: Destino = { tipo: 'nenhum' };
const TITULOS: Record<Tela['nome'], string> = { codigos: 'Meus códigos', conta: 'Minha conta', preparar: 'De onde o pacote sai?', viagem: 'Viagem' };

// Lido uma vez, ao abrir a página: o token some da barra de endereço em seguida.
const linkInicial = lerLinkDoEmail();

/**
 * Faz o botão "voltar" do navegador funcionar. O endereço não muda: um código ou
 * uma localização na URL iriam parar no histórico e em links compartilhados.
 */
function useTelas() {
  const pilha = useRef<Tela[]>([INICIO]);
  const [tela, setTela] = useState<Tela>(INICIO);

  useEffect(() => {
    history.replaceState({ n: 0 }, '');
    const aoVoltar = () => {
      setTela(pilha.current[Number(history.state?.n)] ?? INICIO);
      scrollTo(0, 0);
    };
    addEventListener('popstate', aoVoltar);
    return () => removeEventListener('popstate', aoVoltar);
  }, []);

  const abrir = useCallback((nova: Tela) => {
    const n = Number(history.state?.n ?? 0) + 1;
    pilha.current = [...pilha.current.slice(0, n), nova];
    history.pushState({ n }, '');
    setTela(nova);
    scrollTo(0, 0);
  }, []);
  /** Ao sair da conta, as telas anteriores não podem voltar com dados de quem saiu. */
  const recomecar = useCallback(() => {
    pilha.current = [INICIO];
    history.replaceState({ n: 0 }, '');
    setTela(INICIO);
  }, []);
  return { tela, abrir, recomecar };
}

export function App() {
  const [sessao, setSessao] = useState<Sessao>({ fase: 'carregando' });
  const [link, setLink] = useState(linkInicial);
  const [aviso, setAviso] = useState('');
  const [contas, setContas] = useState(false);
  const { tela, abrir, recomecar } = useTelas();
  // Só na memória desta aba: evita pedir a localização de novo a cada pacote.
  const [destino, setDestino] = useState<Destino>(SEM_DESTINO);
  const logado = sessao.fase === 'pronta' && !!sessao.usuario;

  // Quem usa leitor de tela ou teclado começa cada tela pelo título, e não onde estava o botão anterior.
  const primeira = useRef(true);
  useEffect(() => {
    document.title = logado ? `${TITULOS[tela.nome]} | Rota do Carteiro` : 'Rota do Carteiro';
    if (!logado) return;
    if (primeira.current) return void (primeira.current = false);
    const titulo = document.querySelector('h1');
    if (!titulo) return;
    titulo.tabIndex = -1;
    titulo.focus({ preventScroll: true });
  }, [tela, logado]);

  const carregar = useCallback(async () => {
    setSessao({ fase: 'carregando' });
    try {
      const usuarioAtual = api.eu().then((r) => r.usuario, (erro) => {
        if (erro instanceof ErroApi && erro.status === 401) return null;
        throw erro;
      });
      const [opcoes, usuario] = await Promise.all([api.opcoes(), usuarioAtual]);
      setContas(opcoes.contas);
      setSessao({ fase: 'pronta', usuario });
    } catch (erro) {
      setSessao({ fase: 'erro', mensagem: mensagemDe(erro) });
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
    recomecar();
    setDestino(SEM_DESTINO);
    setSessao({ fase: 'pronta', usuario: null });
  }, [recomecar]);
  const irParaCodigos = useCallback(() => abrir(INICIO), [abrir]);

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
  if (sessao.fase === 'carregando') return <p className="p-8" role="status">Carregando…</p>;
  if (sessao.fase === 'erro')
    return (
      <div className="p-8" role="alert">
        <p>{sessao.mensagem}</p>
        <button className="botao-principal mt-4" onClick={() => void carregar()}>Tentar de novo</button>
      </div>
    );
  const { usuario } = sessao;
  if (!usuario)
    return (
      <Entrada
        contas={contas}
        aviso={aviso}
        aoEntrar={(novo) => {
          setAviso('');
          definirUsuario(novo);
        }}
      />
    );
  switch (tela.nome) {
    case 'conta':
      return <Conta usuario={usuario} aoMudar={definirUsuario} aoVoltar={irParaCodigos} aoSair={aoSair} />;
    case 'preparar':
      return <Preparar key={tela.codigo} codigo={tela.codigo} destino={destino} aoMudarDestino={setDestino} aoVoltar={irParaCodigos} aoSair={aoSair} aoLocalizar={(viagem) => abrir({ nome: 'viagem', viagem })} />;
    case 'viagem':
      return <TelaDaViagem viagem={tela.viagem} aoVoltar={irParaCodigos} aoRepetir={() => abrir({ nome: 'preparar', codigo: tela.viagem.codigo })} />;
    case 'codigos':
      return <MeusCodigos usuario={usuario} aoLocalizar={(codigo) => abrir({ nome: 'preparar', codigo })} aoAbrirConta={() => abrir({ nome: 'conta' })} aoSair={aoSair} />;
  }
}
