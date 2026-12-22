import { useState, type ComponentProps, type FormEvent } from 'react';
import { api, mensagemDe, type Usuario } from '../api';

function Campo({ rotulo, dica, ...props }: { rotulo: string; dica?: string } & ComponentProps<'input'>) {
  return (
    <label className="block">
      <span className="font-medium">{rotulo}</span>
      <input {...props} required className="mt-1 block min-h-11 w-full rounded-md border border-apagado/60 bg-folha px-3 text-base" />
      {dica && <span className="mt-1 block text-sm text-apagado">{dica}</span>}
    </label>
  );
}

export function Entrada({ aoEntrar }: { aoEntrar: (usuario: Usuario) => void }) {
  const [criando, setCriando] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState('');

  async function acessar(pedido: () => Promise<{ usuario: Usuario }>) {
    setEnviando(true);
    setErro('');
    try {
      aoEntrar((await pedido()).usuario);
    } catch (e) {
      setErro(mensagemDe(e));
      setEnviando(false);
    }
  }

  function enviar(evento: FormEvent<HTMLFormElement>) {
    evento.preventDefault();
    const campos = Object.fromEntries(new FormData(evento.currentTarget)) as { nome: string; email: string; senha: string };
    void acessar(() => (criando ? api.cadastrar(campos) : api.entrar(campos)));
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
        <button
          className="botao mt-7 w-full bg-carimbo text-white hover:bg-carimbo/90 sm:w-auto"
          disabled={enviando}
          onClick={() => void acessar(api.visitante)}
        >
          Entrar como visitante
        </button>
        <p className="mt-2 text-sm text-apagado">Sem cadastro. Seus códigos ficam neste navegador por 7 dias.</p>
      </div>

      <section className="rounded-lg border border-linha bg-folha p-6 md:p-8">
        <h2 className="text-xl font-bold">{criando ? 'Criar conta' : 'Entrar na conta'}</h2>
        <form className="mt-5 space-y-4" onSubmit={enviar}>
          {criando && <Campo rotulo="Nome" name="nome" autoComplete="name" maxLength={80} />}
          <Campo rotulo="E-mail" name="email" type="email" autoComplete="email" />
          <Campo
            rotulo="Senha"
            name="senha"
            type="password"
            autoComplete={criando ? 'new-password' : 'current-password'}
            minLength={criando ? 8 : undefined}
            maxLength={128}
            dica={criando ? 'Pelo menos 8 caracteres.' : undefined}
          />
          <button className="botao w-full bg-tinta text-white hover:bg-tinta/90" disabled={enviando}>
            {criando ? 'Criar conta' : 'Entrar'}
          </button>
        </form>
        {erro && <p className="mt-4 text-carimbo" role="alert">{erro}</p>}
        <button
          className="mt-3 min-h-11 cursor-pointer underline underline-offset-4"
          onClick={() => {
            setCriando(!criando);
            setErro('');
          }}
        >
          {criando ? 'Já tenho conta' : 'Criar uma conta'}
        </button>
      </section>
    </main>
  );
}
