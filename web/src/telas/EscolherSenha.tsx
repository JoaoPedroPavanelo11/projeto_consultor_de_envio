import { api, type Usuario } from '../api';
import { Cabecalho, Link } from '../componentes/Cabecalho';
import { Campo, CampoSenhaNova } from '../componentes/Campo';
import { Etiqueta } from '../componentes/Etiqueta';
import { Formulario } from '../componentes/Formulario';

export type LinkDoEmail = { tipo: 'cadastro' | 'senha'; token: string };

/** Lê o link do e-mail e tira o token da barra de endereço e do histórico. */
export function lerLinkDoEmail(): LinkDoEmail | null {
  const achado = /^#(cadastro|senha)=([\w-]+)$/.exec(location.hash);
  if (!achado) return null;
  history.replaceState(null, '', location.pathname);
  return { tipo: achado[1] as LinkDoEmail['tipo'], token: achado[2]! };
}

type Props = { link: LinkDoEmail; aoEntrar: (usuario: Usuario) => void; aoRedefinir: () => void; aoDesistir: () => void };

export function EscolherSenha({ link: { tipo, token }, aoEntrar, aoRedefinir, aoDesistir }: Props) {
  const novo = tipo === 'cadastro';
  return (
    <div className="mx-auto max-w-md px-5 pb-16">
      <Cabecalho />
      <main className="mt-6"><Etiqueta>
        <h1 className="titulo text-4xl">{novo ? 'Falta pouco' : 'Escolha uma nova senha'}</h1>
        <p className="mt-3">
          {novo ? 'Seu e-mail será confirmado ao criar a conta.' : 'As sessões abertas em outros aparelhos serão encerradas.'}
        </p>
        <Formulario
          botao={novo ? 'Criar conta' : 'Salvar senha'}
          aoEnviar={async ({ nome, senha }) => {
            if (novo) return aoEntrar((await api.concluirCadastro({ token, nome: nome!, senha: senha! })).usuario);
            await api.redefinirSenha({ token, senha: senha! });
            aoRedefinir();
          }}
        >
          {novo && <Campo rotulo="Nome" name="nome" autoComplete="name" maxLength={80} />}
          <CampoSenhaNova rotulo={novo ? 'Senha' : undefined} />
        </Formulario>
        <div className="mt-3"><Link onClick={aoDesistir}>Ir para o início</Link></div>
      </Etiqueta></main>
    </div>
  );
}
