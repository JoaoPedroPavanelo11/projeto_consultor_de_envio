import { useState } from 'react';
import { api, mensagemDe, type Usuario } from '../api';
import { Link } from '../componentes/Cabecalho';
import { Campo, CampoCodigo, CampoSenhaAtual } from '../componentes/Campo';
import { Formulario } from '../componentes/Formulario';

type Modo =
  | { tipo: 'entrar' | 'criar' | 'esqueci' }
  | { tipo: 'codigo'; email: string; senha: string }
  | { tipo: 'enviado'; email: string };

const CampoEmail = () => <Campo rotulo="E-mail" name="email" type="email" autoComplete="username" />;

export function Entrada({ aoEntrar, aviso }: { aoEntrar: (usuario: Usuario) => void; aviso?: string }) {
  const [modo, setModo] = useState<Modo>({ tipo: 'entrar' });
  const [erroVisitante, setErroVisitante] = useState('');
  const [entrando, setEntrando] = useState(false);
  const ir = (tipo: 'entrar' | 'criar' | 'esqueci') => () => setModo({ tipo });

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
    <main className="mx-auto grid max-w-5xl gap-10 px-5 py-10 md:grid-cols-[1.1fr_1fr] md:items-center md:gap-16 md:py-24">
      <div>
        <p className="font-semibold text-carimbo">Rota do Carteiro</p>
        <h1 className="mt-3 text-4xl leading-tight font-bold text-balance md:text-5xl">
          Como um pacote chegaria da França até a sua cidade?
        </h1>
        <p className="mt-4 max-w-md text-lg text-apagado">
          Gere um código de rastreio e acompanhe o carteiro nessa viagem. É uma simulação: nenhum pacote é enviado.
        </p>
        <button className="botao mt-7 w-full bg-carimbo text-white hover:bg-carimbo/90 sm:w-auto" disabled={entrando} onClick={() => void entrarComoVisitante()}>
          Entrar como visitante
        </button>
        {erroVisitante && <p className="mt-2 text-carimbo" role="alert">{erroVisitante}</p>}
        <p className="mt-2 text-sm text-apagado">Sem cadastro. Seus códigos ficam neste navegador por 7 dias.</p>
      </div>

      <section className="rounded-lg border border-linha bg-folha p-6 md:p-8">
        {modo.tipo === 'entrar' && (
          <>
            <h2 className="text-xl font-bold">Entrar na conta</h2>
            {aviso && <p className="mt-3 rounded-md bg-papel p-3" role="status">{aviso}</p>}
            <Formulario key="entrar" botao="Entrar" aoEnviar={({ email, senha }) => entrar(email!, senha!)}>
              <CampoEmail />
              <CampoSenhaAtual rotulo="Senha" />
            </Formulario>
            <div className="mt-3 flex flex-wrap gap-x-6">
              <Link onClick={ir('criar')}>Criar uma conta</Link>
              <Link onClick={ir('esqueci')}>Esqueci minha senha</Link>
            </div>
          </>
        )}

        {modo.tipo === 'codigo' && (
          <>
            <h2 className="text-xl font-bold">Verificação em duas etapas</h2>
            <Formulario key="codigo" botao="Confirmar" aoEnviar={({ codigo }) => entrar(modo.email, modo.senha, codigo)}>
              <CampoCodigo dica="Os 6 números do aplicativo autenticador, ou um código de reserva." />
            </Formulario>
            <div className="mt-3"><Link onClick={ir('entrar')}>Voltar</Link></div>
          </>
        )}

        {(modo.tipo === 'criar' || modo.tipo === 'esqueci') && (
          <>
            <h2 className="text-xl font-bold">{modo.tipo === 'criar' ? 'Criar conta' : 'Recuperar senha'}</h2>
            <p className="mt-2 text-apagado">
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
            <h2 className="text-xl font-bold">Confira seu e-mail</h2>
            <p className="mt-2">Enviamos uma mensagem para <strong className="break-words">{modo.email}</strong>. O link vale por 1 hora.</p>
            <p className="mt-2 text-apagado">Não chegou? Veja a caixa de spam ou peça de novo em alguns minutos.</p>
            <div className="mt-3"><Link onClick={ir('entrar')}>Voltar</Link></div>
          </div>
        )}
      </section>
    </main>
  );
}
