// Cobertura, só com leitura do IXC; nenhum dado sai para serviços de mapa.
// - pelo CEP: em quais caixas estão ligados os clientes desse CEP
// - pela localização: linha reta até as caixas, com folga para estimar o cabo
const config = require('./env');
const servicos = require('./servicos');
const { listarTudo } = require('./incidentes');

const VALIDADE = 30 * 60 * 1000; // a lista de caixas muda pouco; as portas são lidas na hora
const CONFERIR = 5; // de quantas caixas próximas ler as portas
const VIZINHOS = 15; // de quantos cadastros do CEP procurar a caixa
const FORA_DA_REGIAO = 30000; // mais longe que isso, o provável é a localização estar errada
const COMO_COPIAR = 'No Google Maps, clique com o botão direito em cima da casa e depois nos números, para copiar.';
let lista = null;
let emCurso = null;
const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });

const noBrasil = (lat, lng) => lat > -34 && lat < 6 && lng > -74 && lng < -28;
const numero = (v) => Number(String(v ?? '').trim().replace(',', '.'));

/** Aceita coordenadas (com ponto, vírgula ou graus) e links de mapa que tragam o ponto exato. */
function lerLocal(entrada) {
  let texto = String(entrada ?? '').slice(0, 2000).trim();
  if (!texto) throw erro('Cole a localização do cliente.');
  try { texto = decodeURIComponent(texto); } catch { /* não era um link codificado */ }
  texto = texto.replace(/[−–]/g, '-');
  const pares = [];
  const pino = [...texto.matchAll(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/g)].pop();
  if (pino) pares.push([pino[1], pino[2]]);
  const graus = texto.match(/(\d{1,2})°\s*(\d{1,2})['′’]\s*([\d.,]+)["″”]\s*([NS])[\s,;+]*(\d{1,2})°\s*(\d{1,2})['′’]\s*([\d.,]+)["″”]\s*([WO])/i);
  if (graus) {
    const decimal = (g, m, s, sinal) => sinal * (Number(g) + Number(m) / 60 + numero(s) / 3600);
    pares.push([decimal(graus[1], graus[2], graus[3], /s/i.test(graus[4]) ? -1 : 1), decimal(graus[5], graus[6], graus[7], -1)]);
  }
  // O par depois de "@" é só o centro do mapa na tela, não a casa: não serve
  const par = texto.match(/(?<![\d.,@-])(-?\d{1,2}[.,]\d{3,})[\s,;+]+(-?\d{1,2}[.,]\d{3,})/);
  if (par) pares.push([par[1], par[2]]);
  for (const [a, b] of pares) {
    const lat = numero(a); const lng = numero(b);
    if (noBrasil(lat, lng)) return { lat: Number(lat.toFixed(6)), lng: Number(lng.toFixed(6)) };
  }
  if (pares.length) throw erro('Essa localização não fica no Brasil. Confira os números, com o sinal de menos.');
  if (/^\d{2}\.?\d{3}-?\d{0,3}$/.test(texto)) throw erro('Isso parece um CEP. Digite no campo CEP, com os 8 números.');
  if (/goo\.gl/i.test(texto)) throw erro(`Esse link curto não traz a localização. Abra o link no navegador. ${COMO_COPIAR}`);
  throw erro(`Não encontrei a localização exata nesse texto. ${COMO_COPIAR}`);
}

function metrosEntre(a, b) {
  const rad = (g) => (g * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371000 * Math.asin(Math.sqrt(h));
}

const temLocal = (x) => noBrasil(x.lat, x.lng);

async function lerCaixas() {
  const ativas = (await listarTudo('rad_caixa_ftth')).filter((x) => x.status !== 'I');
  const todas = new Map(ativas.map((x) => [String(x.id), { id: String(x.id), nome: x.descricao || `Caixa #${x.id}`, capacidade: Number(x.capacidade) || null, lat: numero(x.latitude), lng: numero(x.longitude) }]));
  const caixas = [...todas.values()].filter(temLocal);
  if (!caixas.length) throw new Error('Nenhuma caixa com localização');
  lista = { todas, caixas, semLocal: ativas.length - caixas.length, lidaEm: Date.now() };
  return lista;
}

async function caixasComLocal() {
  if (lista && Date.now() - lista.lidaEm < VALIDADE) return lista;
  emCurso ||= lerCaixas().finally(() => { emCurso = null; });
  try { return await emCurso; } catch {
    throw erro('Não consegui ler as caixas no IXC. Tente de novo. Se continuar, escolha a opção de verificar com a equipe.', 502);
  }
}

async function portasLivres(caixa) {
  if (!caixa.capacidade) return null;
  try {
    const { ocupadas, semPorta } = await servicos.portasEmUso(caixa.id);
    return Math.max(0, caixa.capacidade - new Set(ocupadas.map((x) => x.porta)).size - semPorta);
  } catch { return null; } // sem a leitura das portas, a distância continua valendo
}

/** tem = cabo estimado dentro do limite; cheia = igual, sem porta livre; limite = o cabo pode passar; nao = nem em linha reta chega; conferir = fora da região */
async function consultar(texto) {
  const local = lerLocal(texto);
  const limite = config.coberturaMetros;
  const { caixas, semLocal } = await caixasComLocal();
  const ordenadas = caixas.map((x) => ({ x, distancia: metrosEntre(local, x) })).sort((a, b) => a.distancia - b.distancia);
  const cabo = (metros) => Math.ceil(metros * config.coberturaFolga);
  const alcance = ordenadas.filter((c) => c.distancia <= limite);
  const perto = alcance.filter((c) => cabo(c.distancia) <= limite).slice(0, CONFERIR);
  const mostrar = await Promise.all((perto.length ? perto : ordenadas.slice(0, 1)).map(async ({ x, distancia }) => ({
    nome: x.nome, metros: Math.ceil(distancia), cabo: cabo(distancia), capacidade: x.capacidade, livres: perto.length ? await portasLivres(x) : null,
  })));
  const comPorta = mostrar.find((c) => c.livres > 0);
  const semLeitura = mostrar.find((c) => c.livres === null);
  let situacao = 'tem';
  if (!perto.length && alcance.length) situacao = 'limite';
  else if (!perto.length) situacao = ordenadas[0].distancia > FORA_DA_REGIAO ? 'conferir' : 'nao';
  else if (!comPorta && !semLeitura) situacao = 'cheia';
  return { origem: 'local', situacao, limite, local, caixa: comPorta || semLeitura || mostrar[0], caixas: mostrar, semLocal };
}

// Em lotes, para não disparar dezenas de consultas juntas no IXC
async function emLotes(itens, fn, tamanho = 5) {
  const saida = [];
  for (let i = 0; i < itens.length; i += tamanho) saida.push(...await Promise.all(itens.slice(i, i + tamanho).map(fn)));
  return saida;
}

const soNumeros = (v) => String(v ?? '').replace(/\D/g, '');
const idValido = (v) => (/^[1-9]\d*$/.test(String(v ?? '')) ? String(v) : null);
const buscar = async (tabela, campo, valor, rp = 50) => (await servicos.fonte.listar(tabela, { qtype: `${tabela}.${campo}`, query: valor, oper: '=', rp })).registros
  .filter((x) => (campo === 'cep' ? soNumeros(x.cep) === soNumeros(valor) : String(x[campo]) === String(valor))); // confere: o IXC pode ignorar um filtro

/** Logins instalados no CEP: contratos com endereço próprio e contratos que usam o endereço do cliente */
async function loginsDoCep(cep) {
  const formatos = [`${cep.slice(0, 5)}-${cep.slice(5)}`, cep];
  const porCep = async (tabela) => [...new Map((await Promise.all(formatos.map((f) => buscar(tabela, 'cep', f)))).flat().map((x) => [String(x.id), x])).values()];
  const [contratos, clientes] = await Promise.all([porCep('cliente_contrato'), porCep('cliente')]);
  const proprios = contratos.filter((c) => !servicos.usaEnderecoDoCliente(c)).slice(0, VIZINHOS);
  const dosContratos = await emLotes(proprios, (c) => buscar('radusuarios', 'id_contrato', c.id));
  const dosClientes = await emLotes(clientes.slice(0, VIZINHOS), async (cl) => {
    const [logins, seus] = await Promise.all([buscar('radusuarios', 'id_cliente', cl.id), buscar('cliente_contrato', 'id_cliente', cl.id)]);
    const noCadastro = new Set(seus.filter(servicos.usaEnderecoDoCliente).map((c) => String(c.id)));
    return logins.filter((l) => noCadastro.has(String(l.id_contrato)));
  });
  return [...new Map([...dosContratos, ...dosClientes].flat().map((l) => [String(l.id), l])).values()];
}

/** tem / cheia = o CEP já é atendido; amplo = caixas distantes entre si; semDado = nenhum cliente no CEP, o que não quer dizer sem cobertura */
async function consultarCep(entrada) {
  const cep = soNumeros(entrada);
  if (cep.length !== 8) throw erro('Confira o CEP: são 8 números.');
  const limite = config.coberturaMetros;
  const { todas } = await caixasComLocal();
  let idsCaixas;
  try {
    idsCaixas = await emLotes(await loginsDoCep(cep), async (l) => {
      const fibra = (await buscar('radpop_radio_cliente_fibra', 'id_login', l.id)).find((f) => idValido(f.id_caixa_ftth));
      return idValido(fibra?.id_caixa_ftth) || idValido(l.id_caixa_ftth);
    });
  } catch { throw erro('Não consegui consultar esse CEP no IXC. Tente de novo ou use a localização da casa.', 502); }
  const contagem = new Map();
  for (const id of idsCaixas) if (id && todas.has(id)) contagem.set(id, (contagem.get(id) || 0) + 1);
  const usadas = [...contagem].map(([id, clientes]) => ({ x: todas.get(id), clientes })).sort((a, b) => b.clientes - a.clientes);
  const base = { origem: 'cep', cep: `${cep.slice(0, 5)}-${cep.slice(5)}`, limite, caixas: [], semLocal: 0 };
  if (!usadas.length) return { ...base, situacao: 'semDado' };
  // Um cadastro com CEP errado não derruba o resultado; se muitos ficam longe, o CEP cobre uma área grande
  const principal = usadas.find((u) => temLocal(u.x))?.x;
  const longe = principal ? usadas.filter((u) => temLocal(u.x) && metrosEntre(principal, u.x) > limite) : [];
  const soma = (l) => l.reduce((n, u) => n + u.clientes, 0);
  if (soma(longe) > soma(usadas) / 4) return { ...base, situacao: 'amplo' };
  const caixas = await Promise.all(usadas.filter((u) => !longe.includes(u)).slice(0, CONFERIR).map(async ({ x, clientes }) => ({
    nome: x.nome, clientes, capacidade: x.capacidade, livres: await portasLivres(x),
  })));
  const escolhida = caixas.find((c) => c.livres > 0) || caixas.find((c) => c.livres === null);
  return { ...base, situacao: escolhida ? 'tem' : 'cheia', caixa: escolhida || caixas[0], caixas };
}

module.exports = { consultarCep, consultar, lerLocal, metrosEntre, limparCache: () => { lista = null; } };
