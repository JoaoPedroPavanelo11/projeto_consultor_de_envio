import { useCallback, useEffect, useRef, useState } from 'react';
import { api, mensagemDe, type Usuario, type Viagem } from '../api';
import { Link, Marca } from '../componentes/Cabecalho';
import { Campo, CampoCodigo, CampoSenhaAtual } from '../componentes/Campo';
import { Etiqueta } from '../componentes/Etiqueta';
import { Formulario } from '../componentes/Formulario';
import { posicao } from '../mapa/camera';
import exemplo from '../mapa/exemplo.json';
import { Mapa } from '../mapa/Mapa';

const VIAGEM = exemplo as Viagem;

type Modo =
  | { tipo: 'inicio' | 'entrar' | 'criar' | 'esqueci' }
  | { tipo: 'codigo'; email: string; senha: string }
  | { tipo: 'enviado'; email: string };

const CampoEmail = () => <Campo rotulo="E-mail" name="email" type="email" autoComplete="username" />;

/** A viagem de exemplo, repetida sem parar. O globo gira junto com o carteiro. */
function GloboDeExemplo() {
  const [semMovimento] = useState(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
  const tempo = useRef(semMovimento ? 45 : 20);
  const avancar = useCallback((segundos: number) => {
    // Três vezes mais rápido, pulando os trechos curtos, que não aparecem nesta distância.
    if (!semMovimento) tempo.current = tempo.current > 96 ? 12 : tempo.current + segundos * 3;
  }, [semMovimento]);
  const quadro = useCallback((t: number) => ({ centro: posicao(VIAGEM, t).lugar, raioKm: 9000 }), []);
  const area = useCallback((largura: number, altura: number) => {
    // No computador, um globo grande que sai pela direita; no celular, meio globo saindo por baixo.
    if (largura >= 1024) return { x: largura * 0.46, y: altura * 0.04, largura: altura * 1.06, altura: altura * 1.06 };
    return { x: largura * 0.03, y: 0, largura: largura * 0.94, altura: largura * 0.94 };
  }, []);
  return <Mapa className="size-full" viagem={VIAGEM} tempo={tempo} quadro={quadro} area={area} cor="#f2b8c6" aoAvancar={avancar} andando descricao={`Exemplo de viagem, de ${VIAGEM.origem.nome} até ${VIAGEM.destino.cidade.nome}.`} />;
}

/** Sem contas, só aparece a entrada como visitante. */
export function Entrada({ contas, aoEntrar, aviso }: { contas: boolean; aoEntrar: (usuario: Usuario) => void; aviso?: string }) {
  const [modo, setModo] = useState<Modo>({ tipo: aviso ? 'entrar' : 'inicio' });
  const [erroVisitante, setErroVisitante] = useState('');
  const [entrando, setEntrando] = useState(false);
  const formulario = useRef<HTMLDivElement>(null);
  const ir = (tipo: 'inicio' | 'entrar' | 'criar' | 'esqueci') => () => setModo({ tipo });

  // Ao trocar de formulário, o cursor já vai para o primeiro campo.
  useEffect(() => formulario.current?.querySelector('input')?.focus(), [modo.tipo]);

  async function entrarComoVisitante() {
    setEntrando(true);
    setErroVisitante('');
    try {
      aoEntrar((await api.visitante()).usuario);
    } catch (e) {
      setErroVisitante(mensagemDe(e));
      setEntrando(false);
    }
  }

  async function entrar(email: string, senha: string, codigo?: string) {
    const resposta = await api.entrar({ email, senha, codigo });
    if ('usuario' in resposta) aoEntrar(resposta.usuario);
    else setModo({ tipo: 'codigo', email, senha });
  }

  return (
    <div className="relative min-h-svh overflow-hidden">
      <div className="absolute inset-x-0 bottom-0 h-[42svh] lg:inset-0 lg:h-auto"><GloboDeExemplo /></div>
      <main className="relative mx-auto min-h-svh max-w-7xl px-5 pb-[44svh] sm:px-8 lg:pb-8">
        <header className="flex items-center justify-between py-4">
          <Marca />
          {contas && modo.tipo === 'inicio' && <span className="lg:hidden"><Link onClick={ir('entrar')}>Entrar</Link></span>}
        </header>

        {modo.tipo === 'inicio' ? (
          <div className="mt-6 max-w-[34rem] sm:mt-10 lg:mt-[9svh]">
            <h1 className="titulo text-[clamp(3.1rem,11vw,6.2rem)] lg:text-[clamp(4.4rem,6.8vw,6.2rem)]">Veja um pacote cruzar o mundo até você</h1>
            <p className="mt-5 max-w-md text-lg">
              Escolha de onde ele sai e siga o carteiro no mapa. A viagem é uma simulação e dura 2 minutos.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <button className="botao-forte px-7 text-lg max-sm:w-full" disabled={entrando} onClick={() => void entrarComoVisitante()}>
                {entrando ? 'Entrando…' : 'Entrar como visitante'}
              </button>
              {contas && <button className="botao-vazado max-lg:hidden" onClick={ir('entrar')}>Entrar na conta</button>}
            </div>
            {erroVisitante && <p className="mt-3 font-medium text-carimbo" role="alert">{erroVisitante}</p>}
            <p className="mt-3 text-sm">Sem cadastro. Seus códigos ficam neste navegador por 7 dias.</p>
          </div>
        ) : (
          <div ref={formulario} className="mt-2 max-w-md lg:mt-[6svh]">
            <Etiqueta>
              {modo.tipo === 'entrar' && (
                <>
                  <h1 className="titulo text-4xl">Entrar na conta</h1>
                  {aviso && <p className="mt-3 font-medium" role="status">{aviso}</p>}
                  <Formulario key="entrar" botao="Entrar" aoEnviar={({ email, senha }) => entrar(email!, senha!)}>
                    <CampoEmail />
                    <CampoSenhaAtual rotulo="Senha" />
                  </Formulario>
                  <div className="picote mt-6" />
                  <div className="mt-2 flex flex-wrap gap-x-6">
                    <Link onClick={ir('criar')}>Criar uma conta</Link>
                    <Link onClick={ir('esqueci')}>Esqueci minha senha</Link>
                    <Link onClick={ir('inicio')}>Voltar</Link>
                  </div>
                </>
              )}

              {modo.tipo === 'codigo' && (
                <>
                  <h1 className="titulo text-4xl">Verificação em duas etapas</h1>
                  <Formulario key="codigo" botao="Confirmar" aoEnviar={({ codigo }) => entrar(modo.email, modo.senha, codigo)}>
                    <CampoCodigo dica="Os 6 números do aplicativo autenticador, ou um código de reserva." />
                  </Formulario>
                  <div className="mt-3"><Link onClick={ir('entrar')}>Voltar</Link></div>
                </>
              )}

              {(modo.tipo === 'criar' || modo.tipo === 'esqueci') && (
                <>
                  <h1 className="titulo text-4xl">{modo.tipo === 'criar' ? 'Criar conta' : 'Recuperar senha'}</h1>
                  <p className="mt-3">
                    {modo.tipo === 'criar' ? 'Enviaremos um link para confirmar seu e-mail e escolher a senha.' : 'Enviaremos um link para você escolher uma nova senha.'}
                  </p>
                  <Formulario
                    key={modo.tipo}
                    botao="Enviar link"
                    aoEnviar={async ({ email }) => {
                      await (modo.tipo === 'criar' ? api.pedirCadastro(email!) : api.esqueciSenha(email!));
                      setModo({ tipo: 'enviado', email: email! });
                    }}
                  >
                    <CampoEmail />
                  </Formulario>
                  <div className="mt-3"><Link onClick={ir('entrar')}>Voltar</Link></div>
                </>
              )}

              {modo.tipo === 'enviado' && (
                <div role="status">
                  <h1 className="titulo text-4xl">Confira seu e-mail</h1>
                  <p className="mt-3">Enviamos uma mensagem para <strong className="break-words">{modo.email}</strong>. O link vale por 1 hora.</p>
                  <p className="mt-2 text-apagado">Não chegou? Veja a caixa de spam ou peça de novo em alguns minutos.</p>
                  <div className="mt-3"><Link onClick={ir('entrar')}>Voltar</Link></div>
                </div>
              )}
            </Etiqueta>
          </div>
        )}
        <p className="absolute right-5 bottom-4 rounded-[3px] bg-ceu/85 px-2 py-0.5 text-sm">Exemplo: de {VIAGEM.origem.nome} até {VIAGEM.destino.cidade.nome}</p>
      </main>
    </div>
  );
}
