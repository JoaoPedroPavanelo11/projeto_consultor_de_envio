import { QRCodeSVG } from 'qrcode.react';
import { useState, type ReactNode } from 'react';
import { api, type Usuario } from '../api';
import { Cabecalho, Link } from '../componentes/Cabecalho';
import { CampoCodigo, CampoSenhaAtual, CampoSenhaNova } from '../componentes/Campo';
import { ExcluirConta } from '../componentes/ExcluirConta';
import { Formulario } from '../componentes/Formulario';

type Props = { usuario: Usuario; aoMudar: (usuario: Usuario) => void; aoVoltar: () => void; aoSair: () => void };

const Secao = ({ titulo, children }: { titulo: string; children: ReactNode }) => (
  <section className="rounded-lg border border-linha bg-folha p-6">
    <h2 className="text-xl font-bold">{titulo}</h2>
    {children}
  </section>
);

function TrocarSenha() {
  const [versao, setVersao] = useState(0);
  return (
    <Secao titulo="Trocar senha">
      {versao > 0 && <p className="mt-3 rounded-md bg-papel p-3" role="status">Senha alterada. As outras sessões foram encerradas.</p>}
      <Formulario
        key={versao}
        botao="Trocar senha"
        aoEnviar={async ({ senhaAtual, senha }) => {
          await api.trocarSenha({ senhaAtual: senhaAtual!, senha: senha! });
          setVersao(versao + 1);
        }}
      >
        <CampoSenhaAtual nome="senhaAtual" />
        <CampoSenhaNova />
      </Formulario>
    </Secao>
  );
}

type Etapa = { nome: 'inicio' } | { nome: 'aplicativo'; segredo: string; endereco: string } | { nome: 'reserva'; codigos: string[] };

function DuasEtapas({ usuario, aoMudar }: Pick<Props, 'usuario' | 'aoMudar'>) {
  const [etapa, setEtapa] = useState<Etapa>({ nome: 'inicio' });

  if (etapa.nome === 'reserva')
    return (
      <Secao titulo="Guarde seus códigos de reserva">
        <p className="mt-2">
          A verificação está ativa. Se você perder o celular, cada código abaixo permite entrar uma vez. Eles não aparecem de novo, e sem eles não há como recuperar a conta.
        </p>
        <ul className="mt-4 grid gap-x-8 gap-y-1 font-mono sm:grid-cols-2">
          {etapa.codigos.map((c) => <li key={c}>{c}</li>)}
        </ul>
        <button className="botao mt-5 bg-tinta text-white hover:bg-tinta/90" onClick={() => setEtapa({ nome: 'inicio' })}>Já guardei</button>
      </Secao>
    );

  if (usuario.segundoFator)
    return (
      <Secao titulo="Verificação em duas etapas">
        <p className="mt-2 text-apagado">Ativa. Entrar na conta pede um código do aplicativo autenticador.</p>
        <Formulario
          key="desativar"
          botao="Desativar"
          aoEnviar={async ({ senha, codigo }) => {
            await api.desativar2fa({ senha: senha!, codigo: codigo! });
            aoMudar({ ...usuario, segundoFator: false });
          }}
        >
          <CampoSenhaAtual />
          <CampoCodigo dica="Do aplicativo autenticador ou de reserva." />
        </Formulario>
      </Secao>
    );

  if (etapa.nome === 'aplicativo')
    return (
      <Secao titulo="Configure o aplicativo">
        <p className="mt-2">Leia a imagem com um aplicativo autenticador, como Google Authenticator ou Microsoft Authenticator, e digite o código que aparecer.</p>
        <div className="mt-4 w-fit rounded-md bg-white p-3"><QRCodeSVG value={etapa.endereco} size={184} title="QR code para o aplicativo autenticador" /></div>
        <p className="mt-3 text-sm text-apagado">Sem câmera? Digite esta chave no aplicativo:</p>
        <p className="font-mono break-all select-all">{etapa.segredo}</p>
        <Formulario
          key="ativar"
          botao="Ativar"
          aoEnviar={async ({ codigo }) => {
            const { codigosReserva } = await api.ativar2fa(codigo!);
            setEtapa({ nome: 'reserva', codigos: codigosReserva });
            aoMudar({ ...usuario, segundoFator: true });
          }}
          extra={<button type="button" className="botao border border-tinta hover:bg-papel" onClick={() => setEtapa({ nome: 'inicio' })}>Cancelar</button>}
        >
          <CampoCodigo />
        </Formulario>
      </Secao>
    );

  return (
    <Secao titulo="Verificação em duas etapas">
      <p className="mt-2 text-apagado">Protege sua conta mesmo que alguém descubra sua senha.</p>
      <Formulario key="iniciar" botao="Configurar" aoEnviar={async ({ senha }) => setEtapa({ nome: 'aplicativo', ...(await api.iniciar2fa(senha!)) })}>
        <CampoSenhaAtual />
      </Formulario>
    </Secao>
  );
}

export function Conta({ usuario, aoMudar, aoVoltar, aoSair }: Props) {
  return (
    <div className="mx-auto max-w-2xl px-5 pb-16">
      <Cabecalho><Link onClick={aoVoltar}>Meus códigos</Link></Cabecalho>
      <main className="mt-6 space-y-6">
        <div>
          <h1 className="text-3xl font-bold">Minha conta</h1>
          <p className="mt-1 break-words text-apagado">{usuario.nome}, {usuario.email}</p>
        </div>
        <DuasEtapas usuario={usuario} aoMudar={aoMudar} />
        <TrocarSenha />
        <ExcluirConta visitante={false} aoExcluir={aoSair} />
      </main>
    </div>
  );
}
