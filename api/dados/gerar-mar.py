"""Gera portos.json e navegacao.json.gz: o caminho de navio entre cada par de portos. Rode depois de gerar.py.

Uso: python3 gerar-mar.py   (precisa de numpy e scipy)
"""
import gzip, json, math, os
import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components, dijkstra

AQUI = os.path.dirname(os.path.abspath(__file__))

# Nome, latitude e longitude de portos de carga importantes, espalhados pelo mundo.
PORTOS = """
Santos -23.97 -46.30; Paranaguá -25.50 -48.52; Itajaí -26.90 -48.65; Rio Grande -32.06 -52.08; Vitória -20.32 -40.34; Rio de Janeiro -22.88 -43.19
Salvador -12.96 -38.50; Suape -8.39 -34.96; Fortaleza -3.72 -38.52; Belém -1.45 -48.48; Buenos Aires -34.60 -58.37; Montevidéu -34.90 -56.20
Valparaíso -33.03 -71.62; Iquique -20.20 -70.15; Callao -12.05 -77.14; Guayaquil -2.28 -79.91; Buenaventura 3.88 -77.05; Cartagena 10.40 -75.53
La Guaira 10.60 -66.94; Georgetown 6.82 -58.17; Balboa 8.95 -79.57; Colón 9.37 -79.89; Limón 10.00 -83.03; Kingston 17.97 -76.82; Santo Domingo 18.47 -69.88
San Juan 18.45 -66.10; Havana 23.15 -82.35; Port of Spain 10.65 -61.52; Veracruz 19.21 -96.13; Manzanillo 19.07 -104.30; Houston 29.40 -94.72
Nova Orleans 29.93 -90.06; Miami 25.77 -80.17; Savannah 32.08 -81.10; Norfolk 36.90 -76.33; Nova York 40.67 -74.04; Halifax 44.66 -63.57; Montreal 45.55 -73.54
Los Angeles 33.74 -118.26; Oakland 37.80 -122.32; Seattle 47.60 -122.34; Vancouver 49.29 -123.10; Anchorage 61.24 -149.89; Honolulu 21.31 -157.87
Roterdã 51.93 4.29; Antuérpia 51.30 4.29; Hamburgo 53.52 9.96; Le Havre 49.48 0.12; Londres 51.46 0.35; Southampton 50.90 -1.42; Liverpool 53.45 -3.01
Dublin 53.35 -6.21; Reykjavík 64.15 -21.84; Bergen 60.40 5.32; Oslo 59.90 10.74; Gotemburgo 57.69 11.87; Copenhague 55.69 12.60; Estocolmo 59.33 18.10
Helsinque 60.16 24.95; São Petersburgo 59.88 30.20; Gdansk 54.39 18.67; Murmansk 68.97 33.04; Bilbao 43.34 -3.03; Leixões 41.19 -8.69; Lisboa 38.70 -9.16
Algeciras 36.15 -5.40; Valência 39.44 -0.32; Barcelona 41.35 2.16; Marselha 43.33 5.34; Gênova 44.40 8.92; Nápoles 40.84 14.26; Valletta 35.90 14.52
Pireu 37.93 23.64; Istambul 41.00 28.95; Constança 44.17 28.65; Odessa 46.50 30.74; Mersin 36.80 34.64; Haifa 32.82 35.00; Limassol 34.65 33.02
Alexandria 31.20 29.87; Port Said 31.25 32.31; Túnis 36.80 10.25; Argel 36.76 3.06; Casablanca 33.61 -7.60; Las Palmas 28.14 -15.41; Funchal 32.64 -16.91
Ponta Delgada 37.74 -25.66; Praia 14.91 -23.50; Nouakchott 18.04 -16.02; Dakar 14.68 -17.42; Abidjan 5.30 -4.02; Tema 5.63 0.01; Lagos 6.43 3.39
Douala 4.05 9.69; Libreville 0.40 9.43; Luanda -8.79 13.24; Walvis Bay -22.94 14.50; Cidade do Cabo -33.91 18.43; Durban -29.87 31.03; Maputo -25.97 32.56
Beira -19.82 34.83; Dar es Salaam -6.83 39.29; Mombaça -4.05 39.62; Toamasina -18.16 49.42; Port Louis -20.15 57.49; Djibouti 11.60 43.14
Port Sudan 19.62 37.22; Jidá 21.47 39.16; Salalah 16.94 54.00; Mascate 23.61 58.41; Dubai 25.01 55.06; Kuwait 29.36 47.92; Bandar Abbas 27.14 56.20
Karachi 24.83 66.98; Mumbai 18.95 72.85; Colombo 6.95 79.85; Malé 4.18 73.51; Chennai 13.10 80.30; Calcutá 22.02 88.09; Chittagong 22.27 91.83; Yangon 16.77 96.17
Port Klang 3.00 101.39; Singapura 1.27 103.80; Laem Chabang 13.07 100.89; Ho Chi Minh 10.50 107.02; Haiphong 20.85 106.70; Jacarta -6.10 106.89
Surabaya -7.20 112.73; Makassar -5.13 119.41; Manila 14.59 120.95; Davao 7.06 125.61; Hong Kong 22.33 114.13; Kaohsiung 22.57 120.31; Xangai 31.30 121.70
Qingdao 36.07 120.31; Tianjin 38.98 117.75; Busan 35.10 129.04; Tóquio 35.62 139.79; Osaka 34.64 135.43; Vladivostok 43.09 131.89
Darwin -12.47 130.85; Fremantle -32.05 115.74; Adelaide -34.78 138.51; Melbourne -37.83 144.92; Sydney -33.97 151.21; Brisbane -27.38 153.17
Auckland -36.84 174.77; Lyttelton -43.61 172.71; Port Moresby -9.47 147.15; Nouméa -22.26 166.43; Suva -18.13 178.42; Apia -13.83 -171.76; Papeete -17.53 -149.57
"""
# Passagens estreitas demais para o mapa de 0,1 grau: canais, estreitos e a saída de portos em rios.
CANAIS = [
    [(31.35, 32.35), (30.6, 32.32), (29.9, 32.55), (28.9, 32.9), (27.7, 34.0)],  # Suez
    [(9.6, -79.9), (9.2, -79.9), (8.7, -79.5)],  # Panamá
    [(39.9, 26.0), (40.2, 26.4), (40.5, 27.0), (40.9, 28.8), (41.1, 29.05), (41.4, 29.2)],  # Dardanelos e Bósforo
    [(57.3, 11.3), (56.2, 12.4), (55.6, 12.7), (55.2, 12.7), (54.9, 13.0)],  # Oresund
    [(35.95, -6.2), (35.95, -5.4), (36.1, -4.8)],  # Gibraltar
    [(12.2, 43.6), (12.9, 43.2), (14.0, 42.6)],  # Bab el-Mandeb
    [(25.8, 55.6), (26.5, 56.5), (25.5, 57.2)],  # Ormuz
    [(3.0, 100.8), (2.2, 101.9), (1.3, 103.2), (1.2, 104.0)],  # Malaca
    [(53.5, 10.0), (53.6, 9.5), (53.9, 8.9), (54.0, 8.2)],  # Elba
    [(51.3, 4.3), (51.4, 3.6), (51.5, 3.0)],  # Escalda
    [(51.46, 0.3), (51.5, 0.9), (51.5, 1.5)],  # Tâmisa
    [(45.5, -73.5), (46.4, -72.4), (46.9, -71.1), (47.8, -69.7), (49.0, -67.5), (49.4, -65.0)],  # São Lourenço
    [(29.9, -90.0), (29.4, -89.6), (28.9, -89.4)],  # Mississippi
    [(-34.6, -58.3), (-34.8, -57.2), (-35.4, -55.5)],  # Rio da Prata
    [(-1.4, -48.5), (-0.6, -48.2), (0.2, -47.6)],  # Pará
    [(-32.1, -52.1), (-32.3, -51.9)],
    [(59.9, 10.6), (59.4, 10.6), (58.8, 10.5)],  # Oslo
    [(59.3, 18.2), (59.3, 19.2)],
    [(59.9, 30.1), (60.0, 29.0), (60.0, 27.5)],
    [(68.9, 33.1), (69.4, 33.6), (69.9, 34.0)],  # Murmansk
    [(47.6, -122.4), (48.2, -122.8), (48.3, -124.0), (48.5, -125.2)], [(49.3, -123.2), (48.8, -123.3), (48.2, -123.3)],  # Juan de Fuca
    [(61.2, -150.0), (60.5, -151.8), (59.0, -153.0)],  # Cook
    [(16.7, 96.2), (16.2, 96.4)], [(10.5, 107.0), (10.1, 107.2)], [(20.8, 106.8), (20.5, 107.2)], [(22.0, 88.1), (21.2, 88.1)],
    [(-2.3, -79.9), (-3.0, -80.3)], [(35.6, 139.8), (35.1, 139.7), (34.6, 139.6)], [(34.6, 135.4), (34.2, 135.0), (33.6, 134.9)],
    [(-37.9, 144.9), (-38.4, 144.6)], [(33.5, 130.8), (34.0, 130.9), (34.2, 130.4)], [(6.4, 3.4), (6.1, 3.4)], [(4.0, 9.6), (3.7, 9.4)],
    [(1.3, 103.8), (1.1, 103.7)], [(53.4, -3.1), (53.5, -3.6)], [(50.9, -1.4), (50.6, -1.2), (50.4, -1.2)], [(41.0, -73.9), (40.5, -74.0), (40.4, -73.5)],
    [(37.8, -122.4), (37.8, -122.7)], [(14.5, 120.9), (14.3, 120.6), (14.2, 120.2)], [(29.3, -94.7), (29.1, -94.4)], [(36.9, -76.2), (36.9, -75.7)],
]
POR_GRAU = 5
LINHAS, COLUNAS = 180 * POR_GRAU, 360 * POR_GRAU


def km(a, b):
    f1, f2 = math.radians(a[0]), math.radians(b[0])
    h = math.sin((f2 - f1) / 2) ** 2 + math.cos(f1) * math.cos(f2) * math.sin(math.radians(b[1] - a[1]) / 2) ** 2
    return 12742 * math.asin(min(1, math.sqrt(h)))


celula = lambda lat, lon: (min(LINHAS - 1, int((90 - lat) * POR_GRAU)), int((lon + 180) * POR_GRAU) % COLUNAS)
centro = lambda linha, coluna: (90 - (linha + 0.5) / POR_GRAU, (coluna + 0.5) / POR_GRAU - 180)

# ---- Onde dá para navegar ----
terra = np.unpackbits(np.frombuffer(gzip.open(os.path.join(AQUI, 'terra.bin.gz')).read(), np.uint8)).reshape(1800, 3600)
mar = terra.reshape(LINHAS, 2, COLUNAS, 2).sum(axis=(1, 3)) <= 1
no_canal = np.zeros_like(mar)
for canal in CANAIS:
    for a, b in zip(canal, canal[1:]):
        for i in range(101):
            no_canal[celula(a[0] + (b[0] - a[0]) * i / 100, a[1] + (b[1] - a[1]) * i / 100)] = True
costa = ~mar
for eixo in (0, 1):
    costa = costa | np.roll(costa, 1, eixo) | np.roll(costa, -1, eixo)
latitudes = 90 - (np.arange(LINHAS) + 0.5) / POR_GRAU
custo = np.where(costa, 1.6, 1.0)  # Navio grande não vai colado na praia.
custo[no_canal] = 1.2
longitudes = (np.arange(COLUNAS) + 0.5) / POR_GRAU - 180
gelo = (latitudes[:, None] > 66) & ~((longitudes > -15) & (longitudes < 50))[None, :] | (latitudes[:, None] > 73) | (latitudes[:, None] < -58)
custo[gelo] *= 6
mar = mar | no_canal

# ---- Grafo: cada célula de mar ligada às 8 vizinhas ----
numero = np.arange(LINHAS * COLUNAS).reshape(LINHAS, COLUNAS)
origens, destinos, pesos = [], [], []
passo_lat = 6371 * math.radians(1 / POR_GRAU)
passo_lon = passo_lat * np.cos(np.radians(latitudes))
for dl, dc in [(0, 1), (1, 0), (1, 1), (1, -1)]:
    outra = np.roll(numero, (-dl, -dc), (0, 1))
    liga = mar & np.roll(mar, (-dl, -dc), (0, 1))
    if dl:
        liga[-1] = False
    if dl and dc:  # Na diagonal, não corta a ponta de um cabo; num canal, a diagonal é o próprio caminho.
        liga &= np.roll(mar, -dl, 0) | np.roll(mar, -dc, 1) | (no_canal & np.roll(no_canal, (-dl, -dc), (0, 1)))
    comprimento = np.hypot(dl * passo_lat, dc * passo_lon)[:, None] * (custo + np.roll(custo, (-dl, -dc), (0, 1))) / 2
    origens.append(numero[liga]); destinos.append(outra[liga]); pesos.append(comprimento[liga])
grafo = coo_matrix((np.concatenate(pesos), (np.concatenate(origens), np.concatenate(destinos))), shape=(numero.size, numero.size)).tocsr()

# Lagos e enseadas fechadas também são mar no mapa, mas de lá não se sai: só vale o maior pedaço ligado.
_, pedaco = connected_components(grafo, directed=False)
aberto = (pedaco == np.bincount(pedaco).argmax()).reshape(LINHAS, COLUNAS)


def arco(a, b, n):
    v = lambda p: np.array([math.cos(math.radians(p[0])) * math.cos(math.radians(p[1])), math.cos(math.radians(p[0])) * math.sin(math.radians(p[1])), math.sin(math.radians(p[0]))])
    va, vb = v(a), v(b)
    angulo = math.acos(max(-1, min(1, float(va @ vb))))
    f = np.linspace(0, 1, n)[:, None]
    p = va * (1 - f) + vb * f if angulo < 1e-9 else (np.sin((1 - f) * angulo) * va + np.sin(f * angulo) * vb) / math.sin(angulo)
    return np.degrees(np.arctan2(p[:, 2], np.hypot(p[:, 0], p[:, 1]))), np.degrees(np.arctan2(p[:, 1], p[:, 0]))


def livre(a, b):
    lat, lon = arco(a, b, max(3, int(km(a, b) / 8)))
    linhas = np.minimum(LINHAS - 1, ((90 - lat) * POR_GRAU).astype(int))
    colunas = ((lon + 180) * POR_GRAU).astype(int) % COLUNAS
    return bool((mar[linhas, colunas] & ~gelo[linhas, colunas]).all())


def alisar(pontos):
    """Troca a escadinha das células por retas longas, enquanto elas não cruzarem terra."""
    resultado, i = [pontos[0]], 0
    while i < len(pontos) - 1:
        passo, melhor = 1, i + 1
        while i + passo < len(pontos):
            if livre(pontos[i], pontos[i + passo]):
                melhor = i + passo
            elif passo > 8 * (melhor - i) + 40:
                break
            passo = max(passo + 1, int(passo * 1.25))
        if livre(pontos[i], pontos[-1]):
            melhor = len(pontos) - 1
        i = melhor
        resultado.append(pontos[i])
    return resultado


# ---- Portos, com o país e o fuso da cidade mais próxima ----
cidades = []
for linha in gzip.open(os.path.join(AQUI, 'lugares.tsv.gz'), 'rt', encoding='utf8'):
    c = linha.rstrip('\n').split('\t')
    if c[0] == 'C':
        cidades.append((float(c[5]), float(c[6]), c[2], c[9]))
posicoes = np.array([c[:2] for c in cidades])
portos = []
for texto in PORTOS.replace('\n', ';').split(';'):
    if not texto.strip():
        continue
    nome, lat, lon = texto.strip().rsplit(' ', 2)
    lat, lon = float(lat), float(lon)
    d = (posicoes[:, 0] - lat) ** 2 + ((posicoes[:, 1] - lon) * math.cos(math.radians(lat))) ** 2
    _, _, pais, fuso = cidades[int(d.argmin())]
    portos.append((nome, pais, lat, lon, fuso))


def celula_do_porto(lat, lon):
    linha, coluna = celula(lat, lon)
    opcoes = [(l, c % COLUNAS) for l in range(linha - 4, linha + 5) for c in range(coluna - 8, coluna + 9) if aberto[l, c % COLUNAS]]
    return min(opcoes, key=lambda lc: km((lat, lon), centro(*lc)), default=None)


saidas = [celula_do_porto(p[2], p[3]) for p in portos]
longe = [(p[0], s and round(km((p[2], p[3]), centro(*s)))) for p, s in zip(portos, saidas) if not s or km((p[2], p[3]), centro(*s)) > 40]
if longe:
    raise SystemExit(f'Sem saída para o mar aberto (e a quantos km fica a mais próxima): {longe}. Falta um canal em CANAIS.')
nos = [int(numero[s]) for s in saidas]
rotas, sem_rota = {}, []
for i in range(len(portos)):
    distancias, anterior = dijkstra(grafo, directed=False, indices=nos[i], return_predecessors=True)
    for j in range(i + 1, len(portos)):
        if not np.isfinite(distancias[nos[j]]):
            sem_rota.append((portos[i][0], portos[j][0]))
            continue
        caminho, no = [], nos[j]
        while no >= 0:
            caminho.append(centro(no // COLUNAS, no % COLUNAS))
            no = int(anterior[no])
        caminho = [(portos[i][2], portos[i][3]), *alisar(caminho[::-1]), (portos[j][2], portos[j][3])]
        total = round(sum(km(a, b) for a, b in zip(caminho, caminho[1:])))
        rotas[f'{i}-{j}'] = [total, [round(v, 1) for ponto in caminho[1:-1] for v in ponto]]
print(len(portos), 'portos;', len(rotas), 'rotas; sem rota:', sem_rota[:10])

with open(os.path.join(AQUI, 'portos.json'), 'w', encoding='utf8') as f:
    f.write('[\n' + ',\n'.join(json.dumps(p, ensure_ascii=False) for p in portos) + '\n]\n')
with open(os.path.join(AQUI, 'navegacao.json.gz'), 'wb') as f, gzip.GzipFile(fileobj=f, mode='wb', mtime=0, filename='') as z:
    z.write(json.dumps(rotas, separators=(',', ':')).encode())
