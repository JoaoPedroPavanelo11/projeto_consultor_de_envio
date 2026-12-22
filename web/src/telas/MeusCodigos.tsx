import { useCallback, useEffect, useState } from 'react';
import { api, ErroApi, mensagemDe, type Codigo, type Usuario } from '../api';
import { Cabecalho, Link } from '../componentes/Cabecalho';
import { CodigoGigante, Etiqueta, papelDo } from '../componentes/Etiqueta';
import { ExcluirConta } from '../componentes/ExcluirConta';

const formatarData = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

function EtiquetaDoCodigo({ codigo, criadoEm, aoLocalizar }: Codigo & { aoLocalizar: () => void }) {
  const [copia, setCopia] = useState<'' | 'ok' | 'falhou'>('');

  useEffect(() => {
    if (!copia) return;
    const espera = setTimeout(() => setCopia(''), 2500);
    return () => clearTimeout(espera);
  }, [copia]);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(codigo);
      setCopia('ok');
    } catch {
      setCopia('falhou');
    }
  }

  return (
    <li>
      <Etiqueta papel={papelDo(codigo)}>
        <CodigoGigante codigo={codigo} />
        <p className="mt-3 text-sm"><span className="sr-only">Gerado em </span>{formatarData.format(new Date(criadoEm))}</p>
        <div className="picote mt-4" />
        <div className="mt-4 grid gap-2">
          <button className="botao-principal px-2" aria-label={`Localizar ${codigo}`} onClick={aoLocalizar}>Localizar</button>
          <button className="botao-vazado px-2" aria-label={`Copiar código ${codigo}`} onClick={() => void copiar()}>{copia === 'ok' ? 'Copiado' : 'Copiar'}</button>
        </div>
        <p className={copia === 'falhou' ? 'mt-2 text-sm select-all' : 'sr-only'} role="status">
          {copia === 'ok' && 'Código copiado.'}
          {copia === 'falhou' && `Copie manualmente: ${codigo}`}
        </p>
      </Etiqueta>
    </li>
  );
}

type Props = { usuario: Usuario; aoLocalizar: (codigo: string) => void; aoAbrirConta: () => void; aoSair: () => void };

export function MeusCodigos({ usuario, aoLocalizar, aoAbrirConta, aoSair }: Props) {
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
    <div className="mx-auto max-w-5xl px-5 pb-16">
      <Cabecalho>
        {usuario.visitante ? <span className="text-apagado max-sm:hidden">Visitante</span> : <Link onClick={aoAbrirConta}>Minha conta</Link>}
        <Link onClick={() => void sair()}>Sair</Link>
      </Cabecalho>

      <main className="mt-6">
        <h1 className="titulo text-5xl sm:text-6xl">Meus códigos</h1>
        <div className="mt-6 flex flex-wrap items-end gap-x-8 gap-y-5">
          <button className="botao-forte px-7 text-lg max-sm:w-full" disabled={gerando || codigos === null} onClick={() => void gerar()}>
            {gerando ? 'Gerando…' : 'Gerar código'}
          </button>
          <form
            className="flex w-full max-w-md items-end gap-2 sm:w-auto sm:flex-1"
            onSubmit={(e) => {
              e.preventDefault();
              const codigo = String(new FormData(e.currentTarget).get('codigo')).replace(/[\s-]/g, '').toUpperCase();
              if (codigos?.some((c) => c.codigo === codigo)) aoLocalizar(codigo);
              else setErro('Código não encontrado.');
            }}
          >
            <label className="min-w-0 flex-1">
              <span className="mb-1 block font-semibold">Localizar pelo código</span>
              <input name="codigo" className="caixa" required maxLength={40} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="Cole o código aqui" />
            </label>
            <button className="botao-vazado">Localizar</button>
          </form>
        </div>

        {erro && (
          <div className="mt-5 font-medium text-carimbo" role="alert">
            {erro}{' '}
            {codigos === null && <Link onClick={() => void carregar()}>Tentar de novo</Link>}
          </div>
        )}
        {codigos === null && !erro && <p className="mt-10 text-apagado" role="status">Carregando seus códigos…</p>}
        {codigos?.length === 0 && (
          <p className="mt-10 max-w-md text-lg">Você ainda não tem códigos. Cada um identifica um pacote e vira uma etiqueta aqui.</p>
        )}
        {!!codigos?.length && (
          <ul className="mt-10 grid grid-cols-2 items-start gap-4 sm:grid-cols-3 sm:gap-6 lg:grid-cols-4">
            {codigos.map((c) => <EtiquetaDoCodigo key={c.codigo} {...c} aoLocalizar={() => aoLocalizar(c.codigo)} />)}
          </ul>
        )}
      </main>

      {usuario.visitante && <footer className="mt-14"><ExcluirConta visitante aoExcluir={aoSair} /></footer>}
    </div>
  );
}
