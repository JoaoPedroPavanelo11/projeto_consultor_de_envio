// Gera src/mapa/mundo-110.json (globo) e mundo-50.json (de perto) a partir do Natural Earth (domínio público).
// Uso: node mapa/gerar.mjs <pasta com os .geojson>   Fonte: github.com/nvkelso/natural-earth-vector
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { geoArea } from 'd3-geo';
import { topology } from 'topojson-server';

const ler = (nome) => JSON.parse(readFileSync(join(process.argv[2], `${nome}.geojson`), 'utf8')).features;

/** O d3 espera o contorno no sentido horário; ao contrário, o país viraria "o mundo menos ele". */
function orientar(feicao) {
  if (geoArea(feicao) <= 2 * Math.PI) return feicao;
  const { type, coordinates } = feicao.geometry;
  const virar = (poligono) => poligono.map((anel) => [...anel].reverse());
  return { ...feicao, geometry: { type, coordinates: type === 'Polygon' ? virar(coordinates) : coordinates.map(virar) } };
}

const paises = (nome) => ({
  type: 'FeatureCollection',
  features: ler(nome).map((f) => orientar({ type: 'Feature', id: f.properties.ISO_A2_EH, properties: {}, geometry: f.geometry })),
});
/** Tudo numa feição só: o mapa desenha estas linhas de uma vez. */
const linhas = (nome, filtro = () => true) => ({
  type: 'MultiLineString',
  coordinates: ler(nome).filter((f) => f.geometry && filtro(f.properties)).flatMap(({ geometry: g }) => (g.type === 'LineString' ? [g.coordinates] : g.coordinates)),
});
const lagos = {
  type: 'FeatureCollection',
  features: ler('ne_50m_lakes').filter((f) => f.properties.scalerank <= 3).map((f) => orientar({ type: 'Feature', properties: {}, geometry: f.geometry })),
};

for (const [arquivo, objetos, precisao] of [
  ['mundo-110', { paises: paises('ne_110m_admin_0_countries') }, 1e4],
  ['mundo-50', {
    paises: paises('ne_50m_admin_0_countries'),
    estados: linhas('ne_50m_admin_1_states_provinces_lines'),
    rios: linhas('ne_50m_rivers_lake_centerlines', (p) => p.scalerank <= 6),
    lagos,
  }, 1e5],
]) {
  const destino = new URL(`../src/mapa/${arquivo}.json`, import.meta.url);
  writeFileSync(destino, JSON.stringify(topology(objetos, precisao)));
}
