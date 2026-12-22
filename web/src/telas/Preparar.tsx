import { useCallback, useState } from 'react';
import { api, ErroApi, mensagemDe, type Cidade, type Modalidade, type Ponto, type Viagem } from '../api';
import { Cabecalho, Link } from '../componentes/Cabecalho';
import { EscolherCidade } from '../componentes/EscolherCidade';
import { CodigoGigante, Etiqueta, papelDo } from '../componentes/Etiqueta';

export type Destino = { tipo: 'nenhum' } | { tipo: 'procurando' } | { tipo: 'gps'; ponto: Ponto } | { tipo: 'cidade'; cidade: Cidade | null; motivo?: string };

const MODALIDADES: { valor: Modalidade; nome: string; como: string }[] = [
  { valor: 'expresso', nome: 'Expresso', como: 'Vai de avião sempre que ajuda. Leva poucos dias.' },
  { valor: 'economico', nome: 'Econômico', como: 'Vai de caminhão e navio. Pode levar semanas.' },
];

/** 2 casas decimais são cerca de 1 km: a posição exata nem sai do navegador. */
const arredondar = (v: number) => Math.round(v * 100) / 100;

function motivoDaFalha({ code }: GeolocationPositionError): string {
  if (code === 1) return 'O navegador não liberou sua localização. Escolha sua cidade.';
  return 'Não foi possível achar sua localização agora. Escolha sua cidade.';
}

type Props = { codigo: string; destino: Destino; aoMudarDestino: (destino: Destino) => void; aoLocalizar: (viagem: Viagem) => void; aoVoltar: () => void; aoSair: () => void };

export function Preparar({ codigo, destino, aoMudarDestino: setDestino, aoLocalizar, aoVoltar, aoSair }: Props) {
  const [origem, setOrigem] = useState<Cidade | null>(null);
  const [modalidade, setModalidade] = useState<Modalidade>('expresso');
  const [erro, setErro] = useState('');
  const [enviando, setEnviando] = useState(false);

  const falhar = useCallback(
    (e: unknown) => {
      if (e instanceof ErroApi && e.status === 401) aoSair();
      else setErro(mensagemDe(e));
    },
    [aoSair],
  );

  function usarLocalizacao() {
    setErro('');
    if (!navigator.geolocation) return setDestino({ tipo: 'cidade', cidade: null, motivo: 'Este navegador não informa a localização. Escolha sua cidade.' });
    setDestino({ tipo: 'procurando' });
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => setDestino({ tipo: 'gps', ponto: { lat: arredondar(coords.latitude), lon: arredondar(coords.longitude) } }),
      (e) => setDestino({ tipo: 'cidade', cidade: null, motivo: motivoDaFalha(e) }),
      { timeout: 12_000, maximumAge: 5 * 60_000 },
    );
  }

  async function localizar() {
    if (!origem) return setErro('Escolha a cidade de onde o pacote sai.');
    if (destino.tipo !== 'gps' && !(destino.tipo === 'cidade' && destino.cidade)) return setErro('Informe onde você está.');
    setErro('');
    setEnviando(true);
    try {
      aoLocalizar(await api.localizar({ codigo, origem: origem.id, destino: destino.tipo === 'gps' ? destino.ponto : { cidade: destino.cidade!.id }, modalidade }));
    } catch (e) {
      falhar(e);
      setEnviando(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-5 pb-16">
      <Cabecalho><Link onClick={aoVoltar}>Meus códigos</Link></Cabecalho>
      <main className="mt-4 grid items-start gap-8 md:grid-cols-[13rem_1fr] md:gap-12">
        <Etiqueta papel={papelDo(codigo)} className="hidden md:block"><CodigoGigante codigo={codigo} /></Etiqueta>
        <form
          className="envelope p-5 sm:p-8"
          onSubmit={(e) => {
            e.preventDefault();
            void localizar();
          }}
        >
          <h1 className="titulo text-4xl sm:text-5xl">De onde o pacote sai?</h1>
          <p className="mt-2 text-apagado md:hidden">Código {codigo}</p>
          <div className="mt-6"><EscolherCidade cidade={origem} aoEscolher={setOrigem} aoFalhar={falhar} /></div>

          <h2 className="titulo mt-10 text-3xl">Onde você está?</h2>
          <div className="mt-4" aria-live="polite">
            {(destino.tipo === 'nenhum' || destino.tipo === 'procurando') && (
              <>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                  <button type="button" className="botao-vazado" disabled={destino.tipo === 'procurando'} onClick={usarLocalizacao}>
                    {destino.tipo === 'procurando' ? 'Procurando…' : 'Usar minha localização'}
                  </button>
                  <Link onClick={() => setDestino({ tipo: 'cidade', cidade: null })}>Escolher minha cidade</Link>
                </div>
                <p className="mt-3 text-apagado">Usamos sua posição aproximada, de cerca de 1 km. Nosso servidor a envia ao OSRM, que acha as ruas, sem dizer quem é você. Ela não fica guardada.</p>
              </>
            )}
            {destino.tipo === 'gps' && (
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                <p className="font-semibold">Localização encontrada.</p>
                <Link onClick={() => setDestino({ tipo: 'cidade', cidade: null })}>Escolher minha cidade</Link>
              </div>
            )}
            {destino.tipo === 'cidade' && (
              <>
                {destino.motivo && <p className="mb-4">{destino.motivo}</p>}
                <EscolherCidade paisInicial={destino.cidade?.pais ?? 'BR'} cidade={destino.cidade} aoEscolher={(cidade) => setDestino({ ...destino, cidade })} aoFalhar={falhar} />
                <div className="mt-2"><Link onClick={usarLocalizacao}>Usar minha localização</Link></div>
              </>
            )}
          </div>

          <fieldset className="mt-10">
            <legend className="titulo text-3xl">Como ele vai?</legend>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {MODALIDADES.map(({ valor, nome, como }) => (
                <label key={valor} className="cursor-pointer rounded-[3px] border-2 border-tinta/35 p-3 transition-colors hover:border-tinta has-checked:border-tinta has-checked:bg-ceu has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-carimbo">
                  <span className="flex items-center gap-2 font-semibold">
                    <input type="radio" name="modalidade" className="size-4 accent-carimbo" checked={modalidade === valor} onChange={() => setModalidade(valor)} />
                    {nome}
                  </span>
                  <span className="mt-1 block text-sm">{como}</span>
                </label>
              ))}
            </div>
          </fieldset>

          {erro && <p className="mt-6 font-medium text-carimbo" role="alert">{erro}</p>}
          <button className="botao-forte mt-8 w-full text-lg sm:w-auto sm:px-8" disabled={enviando}>{enviando ? 'Calculando a rota…' : 'Localizar pacote'}</button>
        </form>
      </main>
    </div>
  );
}
