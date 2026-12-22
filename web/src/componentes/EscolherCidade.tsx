import { useEffect, useId, useRef, useState } from 'react';
import { api, mensagemDe, type Cidade, type Estado } from '../api';
import { Rotulo } from './Campo';

const nomeDoPais = new Intl.DisplayNames('pt-BR', { type: 'region' });
export const pais = (sigla: string) => nomeDoPais.of(sigla) ?? sigla;
export const porExtenso = (c: Cidade) => [c.nome, c.estado, pais(c.pais)].filter((p, i, todos) => p && todos.indexOf(p) === i).join(', ');

/** Os países não mudam enquanto o site está aberto: busca uma vez para todos os campos. */
let paises: Promise<{ sigla: string; nome: string }[]> | undefined;
function buscarPaises() {
  paises ??= api.paises().then((r) => r.paises.map((sigla) => ({ sigla, nome: pais(sigla) })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')));
  paises.catch(() => (paises = undefined));
  return paises;
}

type Props = { paisInicial?: string; cidade: Cidade | null; aoEscolher: (cidade: Cidade | null) => void; aoFalhar: (erro: unknown) => void };

/** País, estado (opcional) e cidade. Ao abrir o campo da cidade, aparecem as maiores do lugar. */
export function EscolherCidade({ paisInicial = '', cidade, aoEscolher, aoFalhar }: Props) {
  const id = useId();
  const [lista, setLista] = useState<{ sigla: string; nome: string }[]>([]);
  const [sigla, setSigla] = useState(paisInicial);
  const [estados, setEstados] = useState<Estado[]>([]);
  const [estado, setEstado] = useState('');

  useEffect(() => {
    let vivo = true;
    buscarPaises().then((r) => vivo && setLista(r), (e) => vivo && aoFalhar(e));
    return () => void (vivo = false);
  }, [aoFalhar]);

  useEffect(() => {
    setEstados([]);
    if (!sigla) return;
    let vivo = true;
    api.estados(sigla).then((r) => vivo && setEstados(r.estados), (e) => vivo && aoFalhar(e));
    return () => void (vivo = false);
  }, [sigla, aoFalhar]);

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <Rotulo htmlFor={`${id}-pais`}>País</Rotulo>
        <select id={`${id}-pais`} className="caixa" value={sigla} onChange={(e) => { setSigla(e.target.value); setEstado(''); aoEscolher(null); }}>
          <option value="" disabled>Escolha</option>
          {lista.map((p) => <option key={p.sigla} value={p.sigla}>{p.nome}</option>)}
        </select>
      </div>
      <div>
        <Rotulo htmlFor={`${id}-estado`}>Estado ou região</Rotulo>
        <select id={`${id}-estado`} className="caixa" value={estado} disabled={!estados.length} onChange={(e) => { setEstado(e.target.value); aoEscolher(null); }}>
          <option value="">Todos</option>
          {estados.map((e) => <option key={e.codigo} value={e.codigo}>{e.nome}</option>)}
        </select>
      </div>
      <div className="sm:col-span-2">
        <CampoCidade key={`${sigla}.${estado}`} pais={sigla} estado={estado} cidade={cidade} aoEscolher={aoEscolher} />
      </div>
    </div>
  );
}

type Busca = { cidades: Cidade[]; aviso: string };

/** Campo com sugestões, no padrão "combobox" de acessibilidade: setas, Enter e Esc funcionam. */
function CampoCidade({ pais: sigla, estado, cidade, aoEscolher }: { pais: string; estado: string; cidade: Cidade | null; aoEscolher: Props['aoEscolher'] }) {
  const id = useId();
  const [texto, setTexto] = useState(cidade?.nome ?? '');
  const [aberto, setAberto] = useState(false);
  const [{ cidades, aviso }, setBusca] = useState<Busca>({ cidades: [], aviso: '' });
  const [marcada, setMarcada] = useState(0);
  const lista = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (!aberto || !sigla) return;
    const cancelar = new AbortController();
    // Espera a pessoa parar de digitar, e descarta a resposta de um texto que já mudou.
    const espera = setTimeout(async () => {
      try {
        const r = await api.cidades({ pais: sigla, estado: estado || undefined, texto }, cancelar.signal);
        setBusca({ cidades: r.cidades, aviso: r.cidades.length ? '' : 'Nenhuma cidade com esse nome.' });
        setMarcada(0);
      } catch (e) {
        if (!cancelar.signal.aborted) setBusca({ cidades: [], aviso: mensagemDe(e) });
      }
    }, texto ? 180 : 0);
    return () => {
      clearTimeout(espera);
      cancelar.abort();
    };
  }, [aberto, sigla, estado, texto]);

  useEffect(() => lista.current?.children[marcada]?.scrollIntoView({ block: 'nearest' }), [marcada]);

  function escolher(c: Cidade) {
    aoEscolher(c);
    setTexto(c.nome);
    setAberto(false);
  }

  const mostrando = aberto && !!(cidades.length || aviso);
  return (
    <div className="relative">
      <Rotulo htmlFor={id}>Cidade</Rotulo>
      <input
        id={id}
        className="caixa"
        role="combobox"
        aria-expanded={mostrando}
        aria-controls={`${id}-lista`}
        aria-autocomplete="list"
        aria-activedescendant={mostrando && cidades[marcada] ? `${id}-${marcada}` : undefined}
        autoComplete="off"
        spellCheck={false}
        maxLength={60}
        disabled={!sigla}
        placeholder={sigla ? 'Digite o nome da cidade' : 'Escolha o país primeiro'}
        value={texto}
        onFocus={() => setAberto(true)}
        onClick={() => setAberto(true)}
        onBlur={() => setAberto(false)}
        onChange={(e) => { setTexto(e.target.value); setAberto(true); aoEscolher(null); }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            setAberto(true);
            if (cidades.length) setMarcada((marcada + (e.key === 'ArrowDown' ? 1 : -1) + cidades.length) % cidades.length);
          } else if (e.key === 'Enter' && mostrando && cidades[marcada]) {
            e.preventDefault();
            escolher(cidades[marcada]);
          } else if (e.key === 'Escape') setAberto(false);
        }}
      />
      {mostrando && (
        <ul
          ref={lista}
          id={`${id}-lista`}
          role="listbox"
          aria-label="Cidades"
          className="absolute inset-x-0 z-10 mt-1 max-h-64 overflow-auto rounded-[3px] border border-tinta/60 bg-white py-1 shadow-lg"
          // Sem isto, o clique tiraria o foco do campo e fecharia a lista antes da escolha.
          onMouseDown={(e) => e.preventDefault()}
        >
          {cidades.map((c, i) => (
            <li
              key={c.id}
              id={`${id}-${i}`}
              role="option"
              aria-selected={i === marcada}
              className={`min-h-11 cursor-pointer px-3 py-2 ${i === marcada ? 'bg-tinta text-white' : 'hover:bg-ceu'}`}
              onClick={() => escolher(c)}
            >
              {c.nome}{c.estado && <span className={i === marcada ? 'text-white/80' : 'text-apagado'}>, {c.estado}</span>}
            </li>
          ))}
          {aviso && <li className="px-3 py-2 text-apagado" role="status">{aviso}</li>}
        </ul>
      )}
    </div>
  );
}
