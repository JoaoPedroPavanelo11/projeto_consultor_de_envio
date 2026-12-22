import { useCallback, useEffect, useState } from 'react';
import { api, ErroApi, mensagemDe, type Codigo, type Usuario } from '../api';
import { ExcluirConta } from '../componentes/ExcluirConta';
import { Etiqueta } from '../componentes/Etiqueta';

export function MeusCodigos({ usuario, aoSair }: { usuario: Usuario; aoSair: () => void }) {
  const [codigos, setCodigos] = useState<Codigo[] | null>(null);
  const [gerando, setGerando] = useState(false);
  const [erro, setErro] = useState('');

  const tratar = useCallback(
    (e: unknown) => {
      if (e instanceof ErroApi && e.status === 401) aoSair();
      else setErro(mensagemDe(e));
    },
    [aoSair],
  );

  const carregar = useCallback(async () => {
    setErro('');
    try {
      setCodigos((await api.codigos()).codigos);
    } catch (e) {
      tratar(e);
    }
  }, [tratar]);

  useEffect(() => void carregar(), [carregar]);

  async function gerar() {
    setGerando(true);
    setErro('');
    try {
      const novo = await api.gerarCodigo();
      setCodigos((atuais) => [novo, ...(atuais ?? [])]);
    } catch (e) {
      tratar(e);
    } finally {
      setGerando(false);
    }
  }

  async function sair() {
    if (usuario.visitante && codigos?.length && !confirm('Ao sair como visitante, você perde o acesso aos seus códigos. Sair mesmo assim?')) return;
    try {
      await api.sair();
      aoSair();
    } catch (e) {
      tratar(e);
    }
  }

  return (
    <div className="mx-auto max-w-3xl px-5 pb-16">
      <header className="flex items-center justify-between gap-4 py-5">
        <p className="font-semibold text-carimbo">Rota do Carteiro</p>
        <div className="flex min-w-0 items-center gap-4">
          <span className="truncate text-apagado">{usuario.nome}</span>
          <button className="min-h-11 shrink-0 cursor-pointer underline underline-offset-4" onClick={() => void sair()}>Sair</button>
        </div>
      </header>

      <main>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-4">
          <h1 className="text-3xl font-bold">Meus códigos</h1>
          <button
            className="botao w-full bg-carimbo text-white hover:bg-carimbo/90 sm:w-auto"
            disabled={gerando || codigos === null}
            onClick={() => void gerar()}
          >
            {gerando ? 'Gerando…' : 'Gerar código'}
          </button>
        </div>

        {erro && (
          <div className="mt-4 text-carimbo" role="alert">
            {erro}{' '}
            {codigos === null && (
              <button className="min-h-11 cursor-pointer underline" onClick={() => void carregar()}>Tentar de novo</button>
            )}
          </div>
        )}
        {codigos === null && !erro && <p className="mt-8 text-apagado" role="status">Carregando seus códigos…</p>}
        {codigos?.length === 0 && (
          <p className="mt-8 rounded-lg border border-dashed border-apagado/50 p-8 text-center text-apagado">
            Você ainda não tem códigos. Gere o primeiro para identificar o seu pacote.
          </p>
        )}
        {!!codigos?.length && (
          <ul className="mt-8 space-y-3">
            {codigos.map((c) => <Etiqueta key={c.codigo} {...c} />)}
          </ul>
        )}
      </main>

      <ExcluirConta visitante={usuario.visitante} aoExcluir={aoSair} />
    </div>
  );
}
