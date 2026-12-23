"""Gera os arquivos desta pasta. Só precisa rodar de novo para atualizar os dados.

Uso: python3 -I gerar.py <pasta com as fontes>

Fontes (baixe para uma mesma pasta):
  cities1000.json                              GeoNames, pelo pacote geonamescache do PyPI (CC BY 4.0)
  rg_cities1000.csv                            GeoNames, pelo pacote reverse_geocoder do PyPI (CC BY 4.0)
  cities.pbf                                   GeoNames com o tipo de cada lugar, pelo pacote all-the-cities do npm (CC BY 4.0)
  municipios-br.sqlite                         IBGE, pelo pacote municipios-br do npm
  airports.csv                                 OurAirports (domínio público)
  ne_10m_admin_1_states_provinces.geojson      Natural Earth (domínio público)
  ne_10m_populated_places.geojson              Natural Earth
  ne_10m_land.geojson                          Natural Earth
  ne_50m_admin_0_countries.geojson             Natural Earth
  ne_50m_geography_marine_polys.geojson        Natural Earth

Depois dele, rode gerar-mar.py, que usa os arquivos gerados aqui.
"""
import collections, csv, gzip, json, math, os, re, sqlite3, sys, unicodedata

FONTES, SAIDA = sys.argv[1], os.path.dirname(os.path.abspath(__file__))
ler = lambda nome: json.load(open(os.path.join(FONTES, nome), encoding='utf8'))


# O Natural Earth usa português de Portugal em vários nomes; aqui vale o uso no Brasil.
NO_BRASIL = {
    'Nova Iorque': 'Nova York', 'Moscovo': 'Moscou', 'Copenhaga': 'Copenhague', 'Amesterdão': 'Amsterdã', 'Roterdão': 'Roterdã',
    'Teerão': 'Teerã', 'Bagdade': 'Bagdá', 'Estugarda': 'Stuttgart', 'Helsínquia': 'Helsinque',
    'Banguecoque': 'Bangkok', 'Deli': 'Délhi', 'Nova Deli': 'Nova Délhi', 'Carachi': 'Karachi', 'Bombaim': 'Mumbai', 'Colónia': 'Colônia',
    'Génova': 'Gênova', 'Lausana': 'Lausanne', 'Nova Orleães': 'Nova Orleans', 'Bona': 'Bonn', 'Bilbau': 'Bilbao', 'Valeta': 'Valletta',
    'Monterrei': 'Monterrey', 'Guaiaquil': 'Guayaquil', 'Cáli': 'Cali', 'Nagoia': 'Nagoya',
    'Fucheu': 'Fuzhou', 'Sucheu': 'Suzhou', 'Zaoshuang': 'Zaozhuang', 'Camberra': 'Canberra', 'Marraquexe': 'Marrakech', 'Tunes': 'Túnis',
    'Quioto': 'Kyoto', 'Cónia': 'Konya', 'Orã': 'Oran', 'Ruão': 'Rouen', 'Estetino': 'Szczecin', 'Gante': 'Gand',
    'São Francisco': 'San Francisco', 'Bisqueque': 'Bishkek', 'Asgabate': 'Ashgabat', 'Córdova': 'Córdoba',
    'Nova Jérsia': 'Nova Jersey', 'Chechénia': 'Chechênia', 'Ispaão': 'Isfahan', 'Saxónia': 'Saxônia', 'Grande Polónia': 'Grande Polônia',
    'Mar das Caraíbas': 'Mar do Caribe', 'Mar da Gronelândia': 'Mar da Groenlândia', 
    'Pequena Polónia': 'Pequena Polônia', 'Ilhas Jónicas': 'Ilhas Jônicas', 'Iucatão': 'Yucatán', 'Assuão': 'Assuã',
}


def normalizar(texto):
    """Igual à função normalizar() de src/modules/lugares/texto.ts."""
    sem_acento = ''.join(c for c in unicodedata.normalize('NFD', texto) if not unicodedata.combining(c))
    return re.sub(r'[^a-z0-9]+', ' ', sem_acento.lower()).strip()


def no_brasil(nome):
    nome = re.sub(r'^d[aeo]s? ', '', re.sub(r'\s*\(.*\)$', '', nome))
    return NO_BRASIL.get(nome, nome)


def km(lat1, lon1, lat2, lon2):
    a, b = math.radians(lat1), math.radians(lat2)
    h = math.sin((b - a) / 2) ** 2 + math.cos(a) * math.cos(b) * math.sin(math.radians(lon2 - lon1) / 2) ** 2
    return 12742 * math.asin(min(1, math.sqrt(h)))


def gravar(nome, conteudo):
    # mtime=0: rodar de novo com os mesmos dados gera o mesmo arquivo.
    with open(os.path.join(SAIDA, nome), 'wb') as f, gzip.GzipFile(fileobj=f, mode='wb', mtime=0, filename='') as z:
        z.write(conteudo)


def poligonos(feicao):
    g = feicao['geometry']
    return [g['coordinates']] if g['type'] == 'Polygon' else g['coordinates']


def bairros():
    """Ids do GeoNames marcados como PPLX, parte de uma cidade: "Eixample" não é destino de encomenda, Barcelona é."""
    dados, p = open(os.path.join(FONTES, 'cities.pbf'), 'rb').read(), 0
    def varint():
        nonlocal p
        valor = desvio = 0
        while True:
            byte = dados[p]
            p += 1
            valor |= (byte & 127) << desvio
            desvio += 7
            if byte < 128:
                return valor
    ids = set()
    while p < len(dados):
        fim, codigo, tipo = varint() + p, 0, b''
        while p < fim:
            chave = varint()
            valor = varint()  # Número, ou tamanho do texto que vem em seguida.
            if chave == 1 << 3:
                codigo = valor >> 1
            elif chave & 7 == 2:
                if chave >> 3 == 7:
                    tipo = dados[p:p + valor]
                p += valor
        if tipo == b'PPLX':
            ids.add(codigo)
    return ids


# ---- Cidades ----
cidades = [
    {'id': c['geonameid'], 'pais': c['countrycode'], 'estado': c['admin1code'], 'nome': c['name'], 'lat': c['latitude'],
     'lon': c['longitude'], 'pop': c['population'], 'outros': c['alternatenames'], 'fuso': c['timezone']}
    for c in ler('cities1000.json').values()
]
em_portugues = {}
for f in ler('ne_10m_populated_places.geojson')['features']:
    p = f['properties']
    if p.get('GEONAMESID') and p.get('NAME_PT'):
        em_portugues[int(p['GEONAMESID'])] = no_brasil(p['NAME_PT'])
for c in cidades:
    c['original'], c['nome'] = c['nome'], em_portugues.get(c['id'], c['nome'])

partes = bairros()
do_brasil = collections.defaultdict(list)
for c in cidades:
    if c['pais'] == 'BR':
        for nome in {normalizar(n) for n in (c['nome'], c['original'], *c['outros'])}:
            do_brasil[nome].append(c)
# "Lyon 08" e "Marseille 13" são distritos numerados, e não cidades.
distrito = re.compile(r'^(Lyon|Marseille|Paris) \d\d$')
cidades = [c for c in cidades if c['pais'] != 'BR' and c['id'] not in partes and not distrito.match(c['nome'])]
# No Brasil vale a lista oficial: o GeoNames mistura municípios com bairros, distritos e povoados.
uf_no_geonames = {}
municipios = sqlite3.connect(f"file:{os.path.join(FONTES, 'municipios-br.sqlite')}?mode=ro", uri=True).execute(
    'SELECT ibge_code, name, uf, latitude, longitude, coalesce(populacao_estimada_2025, populacao_2022, 0), capital FROM municipios').fetchall()
for _, nome, uf, lat, lon, _, capital in municipios:
    if capital:
        uf_no_geonames[uf] = max((c for c in do_brasil[normalizar(nome)] if km(lat, lon, c['lat'], c['lon']) < 60), key=lambda c: c['pop'])['estado']
sem_par = []
for ibge, nome, uf, lat, lon, pop, _ in municipios:
    iguais = [c for c in do_brasil[normalizar(nome)] if c['estado'] == uf_no_geonames[uf] and km(lat, lon, c['lat'], c['lon']) < 30]
    par = min(iguais, key=lambda c: km(lat, lon, c['lat'], c['lon']), default=None)
    if not par:
        sem_par.append(f'{nome}/{uf}')
    vizinha = par or min((c for grupo in do_brasil.values() for c in grupo if c['estado'] == uf_no_geonames[uf]), key=lambda c: km(lat, lon, c['lat'], c['lon']))
    # Sem correspondente no GeoNames, o id vem do código do IBGE, numa faixa que o GeoNames não usa.
    cidades.append({'id': par['id'] if par else 100_000_000 + ibge, 'pais': 'BR', 'estado': uf_no_geonames[uf], 'nome': nome, 'original': nome,
                    'lat': lat, 'lon': lon, 'pop': pop, 'outros': par['outros'] if par else [], 'fuso': vizinha['fuso']})
print(len(municipios), 'municípios no Brasil;', len(sem_par), 'fora do GeoNames:', ', '.join(sem_par[:12]))
cidades.sort(key=lambda c: (-c['pop'], c['id']))
for c in cidades:
    # Nomes em outras línguas ("Londres", "London") só das cidades maiores, e só em letras latinas.
    outros = [n for n in c['outros'] if c['pop'] >= 50_000 and len(n) <= 40 and re.fullmatch(r"[\u0000-\u024f'’ .-]+", n)]
    c['buscas'] = sorted({b for b in map(normalizar, [c['original'], c['nome'], *outros]) if len(b) > 1})

# ---- Estados: o Natural Earth tem o nome em português; o nível certo muda de país para país ----
celulas = collections.defaultdict(list)
for f in ler('ne_10m_admin_1_states_provinces.geojson')['features']:
    for poligono in poligonos(f):
        anel = poligono[0]
        xs, ys = [p[0] for p in anel], [p[1] for p in anel]
        for x in range(math.floor(min(xs)), math.floor(max(xs)) + 1):
            for y in range(math.floor(min(ys)), math.floor(max(ys)) + 1):
                celulas[x, y].append((anel, f['properties']))


def dentro(x, y, anel):
    resultado = False
    for (x1, y1), (x2, y2) in zip(anel, anel[1:]):
        if (y1 > y) != (y2 > y) and x < (x2 - x1) * (y - y1) / (y2 - y1) + x1:
            resultado = not resultado
    return resultado


antigos = collections.defaultdict(list)
for r in csv.DictReader(open(os.path.join(FONTES, 'rg_cities1000.csv'), encoding='utf8')):
    antigos[r['cc'], r['name']].append((float(r['lat']), float(r['lon']), r['admin1']))

grupos = collections.defaultdict(list)
for c in cidades:
    if c['estado']:
        grupos[c['pais'], c['estado']].append(c)
CORRECOES = {
    ('GB', 'ENG'): 'Inglaterra', ('GB', 'SCT'): 'Escócia', ('GB', 'WLS'): 'País de Gales', ('GB', 'NIR'): 'Irlanda do Norte',
    ('BR', '07'): 'Distrito Federal', ('US', 'DC'): 'Distrito de Colúmbia',
}
estados, antigo_de = {}, {}
for (pais, codigo), grupo in grupos.items():
    votos = {'nome': collections.Counter(), 'region': collections.Counter(), 'antigo': collections.Counter()}
    for c in grupo[:40]:
        for anel, p in celulas[math.floor(c['lon']), math.floor(c['lat'])]:
            if p['iso_a2'] == pais and dentro(c['lon'], c['lat'], anel):
                votos['nome'][p['name_pt'] or p['name']] += 1
                if p['region']:
                    votos['region'][p['region']] += 1
                break
        for lat, lon, estado in antigos[pais, c['nome']]:
            if estado and km(lat, lon, c['lat'], c['lon']) < 10:
                votos['antigo'][estado] += 1
                break
    def melhor(tipo):
        total = sum(votos[tipo].values())
        nome, n = (votos[tipo].most_common(1) or [(None, 0)])[0]
        return nome if total and n / total >= 0.8 else None
    antigo_de[pais, codigo] = melhor('antigo')
    escolhido = CORRECOES.get((pais, codigo)) or melhor('nome') or melhor('region') or antigo_de[pais, codigo]
    if escolhido:
        estados[pais, codigo] = no_brasil(escolhido)
# Dois códigos com o mesmo nome no mesmo país: fica com o nome quem tem mais gente; o outro usa o nome antigo.
por_nome = collections.defaultdict(list)
for chave, nome in estados.items():
    por_nome[chave[0], nome].append(chave)
for (pais, nome), chaves in por_nome.items():
    for chave in sorted(chaves, key=lambda k: -sum(c['pop'] for c in grupos[k]))[1:]:
        if antigo_de[chave] and (pais, antigo_de[chave]) not in por_nome:
            estados[chave] = antigo_de[chave]
        else:
            del estados[chave]
for c in cidades:
    if (c['pais'], c['estado']) not in estados:
        c['estado'] = ''

linhas = ['\t'.join(['E', *chave, nome]) for chave, nome in sorted(estados.items())]
linhas += ['\t'.join(['C', str(c['id']), c['pais'], c['estado'], c['nome'], f"{c['lat']:.4f}", f"{c['lon']:.4f}", str(c['pop']), '|'.join(c['buscas']), c['fuso']]) for c in cidades]
gravar('lugares.tsv.gz', '\n'.join(linhas).encode())

# ---- Aeroportos grandes, com voos regulares ----
perto = collections.defaultdict(list)
for c in cidades:
    perto[round(c['lat']), round(c['lon'])].append(c)
aeroportos = []
for a in csv.DictReader(open(os.path.join(FONTES, 'airports.csv'), encoding='utf8')):
    if a['type'] != 'large_airport' or a['scheduled_service'] != 'yes' or not a['iata_code']:
        continue
    lat, lon, municipio = float(a['latitude_deg']), float(a['longitude_deg']), re.sub(r'\s*[(/,].*$', '', a['municipality'])
    vizinhas = [c for i in (-1, 0, 1) for j in (-1, 0, 1) for c in perto[round(lat) + i, round(lon) + j] if km(lat, lon, c['lat'], c['lon']) < 80]
    mesma = [c for c in vizinhas if normalizar(municipio) in c['buscas']]
    cidade = max(mesma or vizinhas, key=lambda c: c['pop'], default=None)
    # Numa ilha sem cidade perto, vale o fuso da cidade mais próxima.
    fuso = (cidade or min(cidades, key=lambda c: km(lat, lon, c['lat'], c['lon'])))['fuso']
    aeroportos.append([a['iata_code'], cidade['nome'] if cidade else municipio, a['iso_country'], round(lat, 4), round(lon, 4), fuso])
with open(os.path.join(SAIDA, 'aeroportos.json'), 'w', encoding='utf8') as f:
    f.write('[\n' + ',\n'.join(json.dumps(a, ensure_ascii=False) for a in sorted(aeroportos)) + '\n]\n')



def pintar(poligono, por_grau, marcar):
    """Chama marcar(linha, coluna) para cada célula com o centro dentro do polígono. As linhas vão do norte para o sul."""
    colunas, linhas = 360 * por_grau, 180 * por_grau
    cruzamentos = collections.defaultdict(list)
    for anel in poligono:
        for (x1, y1), (x2, y2) in zip(anel, anel[1:]):
            if y1 == y2:
                continue
            alto, baixo = max(y1, y2), min(y1, y2)
            for linha in range(max(0, math.ceil((90 - alto) * por_grau - 0.5)), min(linhas - 1, math.floor((90 - baixo) * por_grau - 0.5)) + 1):
                y = 90 - (linha + 0.5) / por_grau
                if (y1 > y) != (y2 > y):
                    cruzamentos[linha].append(x1 + (y - y1) * (x2 - x1) / (y2 - y1))
    for linha, xs in cruzamentos.items():
        xs.sort()
        for de, ate in zip(xs[::2], xs[1::2]):
            for coluna in range(max(0, math.ceil((de + 180) * por_grau - 0.5)), min(colunas - 1, math.floor((ate + 180) * por_grau - 0.5)) + 1):
                marcar(linha, coluna)


# ---- Terra e mar: 1 bit por célula de 0,1 grau, do norte para o sul e do oeste para o leste ----
COLUNAS, LINHAS = 3600, 1800
mascara = bytearray(COLUNAS * LINHAS // 8)


def marcar_terra(linha, coluna):
    i = linha * COLUNAS + coluna
    mascara[i >> 3] |= 128 >> (i & 7)


for f in ler('ne_10m_land.geojson')['features']:
    for poligono in poligonos(f):
        pintar(poligono, 10, marcar_terra)
gravar('terra.bin.gz', bytes(mascara))

# ---- Que país ou que mar é este? Dois mapas de 0,25 grau, 1 byte por célula: a posição do nome na lista ----
camadas, nomes = [], []
for arquivo, nome_de in [
    ('ne_50m_admin_0_countries.geojson', lambda p: p['ISO_A2_EH'] if len(p['ISO_A2_EH']) == 2 else None),
    ('ne_50m_geography_marine_polys.geojson', lambda p: p['name_pt'] and no_brasil(p['name_pt'][0].upper() + p['name_pt'][1:])),
]:
    camada, lista = bytearray(1440 * 720), [None]
    # Do maior para o menor: o Canal da Mancha é pintado por cima do Atlântico.
    for f in sorted(ler(arquivo)['features'], key=lambda f: f['properties'].get('scalerank', 0)):
        nome = nome_de(f['properties'])
        if not nome or f['properties'].get('featurecla') == 'river':
            continue
        if nome not in lista:
            lista.append(nome)
        indice = lista.index(nome)
        for poligono in poligonos(f):
            pintar(poligono, 4, lambda linha, coluna: camada.__setitem__(linha * 1440 + coluna, indice))
    camadas.append(bytes(camada))
    nomes.append(lista)
gravar('regioes.bin.gz', b''.join(camadas))
with open(os.path.join(SAIDA, 'regioes.json'), 'w', encoding='utf8') as f:
    json.dump({'paises': nomes[0], 'mares': nomes[1]}, f, ensure_ascii=False)
    f.write('\n')

print(len(cidades), 'cidades;', sum(len(c['buscas']) for c in cidades), 'nomes;', len(estados), 'estados;', len(aeroportos), 'aeroportos')
print('sem estado:', sum(1 for c in cidades if not c['estado']), collections.Counter(c['pais'] for c in cidades if not c['estado']).most_common(12))
if '--faltando' in sys.argv:
    print(sorted({(k, g[0]['nome'], len(g)) for k, g in grupos.items() if k not in estados}, key=lambda x: -x[2])[:40])
