// Analisa somente cadastros e sessões já disponíveis no IXC. Não consulta diretamente a OLT.
const crypto = require('node:crypto');
const config = require('./env');
const servicos = require('./servicos');
const { abrir } = require('./armazenamento');

const VALIDADE = 5 * 60 * 1000;
const INTERVALO = 60 * 1000;
const LIMITE_PAGINAS = 20;
const TAMANHO_PAGINA = 500;
const MIN_OFFLINE = 3;
const MIN_PROPORCAO = 0.5;
let analise = null;
let emCurso = null;
let ultimaTentativa = 0;
let falha = '';
const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });
const idValido = (v) => /^[1-9]\d*$/.test(String(v || '')) ? String(v) : null;
const ponValida = (v) => /^\d+(?:[/-]\d+){1,3}$/.test(String(v || '')) ? String(v).replace(/-/g, '/') : null;

function gruposDaFibra(f) {
  const olt = idValido(f.idOlt ?? f.id_transmissor);
  const pon = ponValida(f.pon ?? f.ponid);
  const caixa = idValido(f.idCaixa ?? f.id_caixa_ftth);
  return [
    ...(olt ? [{ chave: `olt:${olt}`, tipo: 'OLT', idOlt: olt }] : []),
    ...(olt && pon ? [{ chave: `pon:${olt}:${pon}`, tipo: 'PON', idOlt: olt, pon }] : []),
    ...(caixa ? [{ chave: `caixa:${caixa}`, tipo: 'Caixa', idCaixa: caixa }] : []),
  ];
}

function agrupar(fibras, logins, contratos) {
  const porLogin = new Map(logins.map((l) => [String(l.id), l]));
  const porContrato = new Map(contratos.map((c) => [String(c.id), c]));
  const topologias = new Map();
  for (const f of fibras) {
    const login = String(f.id_login || '');
    if (!topologias.has(login)) topologias.set(login, new Set());
    topologias.get(login).add(gruposDaFibra(f).map((g) => g.chave).join('|'));
  }
  const vistos = new Set();
  const grupos = new Map();
  let semEstado = 0;
  for (const f of fibras) {
    const l = porLogin.get(String(f.id_login));
    const contrato = l && porContrato.get(String(l.id_contrato));
    if (!l || !contrato || contrato.status !== 'A' || contrato.status_internet !== 'A' || l.ativo === 'N' || topologias.get(String(l.id))?.size > 1) continue;
    const online = servicos.estadoSessao(l);
    if (online === null) semEstado++;
    for (const grupo of gruposDaFibra(f)) {
      const chave = `${grupo.chave}|${l.id}`;
      if (vistos.has(chave)) continue;
      vistos.add(chave);
      if (!grupos.has(grupo.chave)) grupos.set(grupo.chave, { ...grupo, total: 0, offline: 0, desconhecidos: 0 });
      const g = grupos.get(grupo.chave);
      g.total++;
      if (online === false) g.offline++;
      if (online === null) g.desconhecidos++;
    }
  }
  const itens = [...grupos.values()].map((g) => ({ ...g, proporcao: g.offline / g.total, suspeita: g.offline >= MIN_OFFLINE && g.offline / g.total >= MIN_PROPORCAO,
    nivel: g.offline >= 5 && g.offline / g.total >= 0.7 ? 'critico' : g.offline >= MIN_OFFLINE && g.offline / g.total >= MIN_PROPORCAO ? 'atencao' : 'normal' }));
  return { itens: itens.sort((a, b) => Number(b.suspeita) - Number(a.suspeita) || b.proporcao - a.proporcao || b.offline - a.offline), semEstado };
}

async function listarTudo(tabela, opcoes = {}) {
  const itens = new Map();
  for (let page = 1; page <= LIMITE_PAGINAS; page++) {
    const r = await servicos.fonte.listar(tabela, { query: '1', oper: '>=', sortorder: 'asc', rp: TAMANHO_PAGINA, page, ...opcoes });
    if (r.formato || (!r.registros.length && r.total > itens.size)) throw new Error(`Listagem incompleta de ${tabela}`);
    for (const item of r.registros) if (item.id != null) itens.set(String(item.id), item);
    if (r.totalInformado === false && r.registros.length < TAMANHO_PAGINA) return [...itens.values()];
    if (r.totalInformado !== false && itens.size >= r.total && (r.total > 0 || r.registros.length < TAMANHO_PAGINA)) return [...itens.values()];
    if (r.registros.length < TAMANHO_PAGINA) throw new Error(`Listagem incompleta de ${tabela}`);
  }
  throw new Error(`Limite de ${LIMITE_PAGINAS * TAMANHO_PAGINA} registros atingido em ${tabela}; análise indisponível para evitar conclusões parciais.`);
}

async function analisar() {
  const [fibras, logins, contratos, olts, caixas] = await Promise.all([
    listarTudo('radpop_radio_cliente_fibra'), listarTudo('radusuarios'),
    listarTudo('cliente_contrato', { qtype: 'cliente_contrato.status', query: 'A', oper: '=' }),
    listarTudo('radpop_radio'), listarTudo('rad_caixa_ftth'),
  ]);
  const nomesOlt = new Map(olts.map((x) => [String(x.id), x.descricao]));
  const nomesCaixa = new Map(caixas.map((x) => [String(x.id), x.descricao]));
  const dados = agrupar(fibras, logins, contratos);
  return { ...dados, consultadoEm: new Date().toISOString(), itens: dados.itens.map((g) => ({ ...g, nome: g.tipo === 'Caixa' ? nomesCaixa.get(g.idCaixa) || `Caixa ${g.idCaixa}` : `${nomesOlt.get(g.idOlt) || `OLT ${g.idOlt}`}${g.pon ? ` · PON ${g.pon}` : ''}` })) };
}

const recentes = () => analise && Date.now() - Date.parse(analise.consultadoEm) <= VALIDADE;
function registrados() {
  return abrir().prepare('SELECT dados FROM incidentes WHERE modo=? ORDER BY rowid DESC').all(config.modo).map((x) => JSON.parse(x.dados));
}

function analiseDisponivel(registros) {
  if (!analise) return null;
  const encerrados = new Set(registros.filter((x) => x.estado === 'encerrado' && x.encerradoEm >= analise.consultadoEm).map((x) => x.chave));
  return { ...analise, itens: analise.itens.map((g) => encerrados.has(g.chave) ? { ...g, suspeita: false, encerradoDepois: true } : g) };
}

function estado() {
  const registros = registrados();
  return { analise: analiseDisponivel(registros), atualizada: Boolean(recentes()), erro: falha, consultando: Boolean(emCurso), registrados: registros, criterios: { minimoOffline: MIN_OFFLINE, proporcao: MIN_PROPORCAO, validadeMinutos: VALIDADE / 60000 }, novaAnaliseEm: ultimaTentativa ? new Date(ultimaTentativa + INTERVALO).toISOString() : null };
}

async function atualizar() {
  if (emCurso) { await emCurso; return { ...estado(), atualizacao: falha ? 'falhou' : 'realizada' }; }
  // O mock não consulta o IXC, então pode ser atualizado livremente para testar a interface.
  const espera = INTERVALO - (Date.now() - ultimaTentativa);
  if (config.usarIxc && espera > 0) return { ...estado(), atualizacao: 'aguarde', aguardeSegundos: Math.ceil(espera / 1000) };
  ultimaTentativa = Date.now();
  emCurso = analisar().then((d) => { analise = d; falha = ''; }).catch((e) => { falha = e.message; }).finally(() => { emCurso = null; });
  await emCurso;
  return { ...estado(), atualizacao: falha ? 'falhou' : 'realizada' };
}

function confirmar(corpo, usuario) {
  const registros = registrados();
  const grupo = recentes() && !falha && analiseDisponivel(registros).itens.find((x) => x.chave === corpo.chave && x.suspeita);
  if (!grupo) throw erro('Atualize a análise antes de confirmar esta suspeita.', 409);
  const db = abrir();
  const existente = registros.find((x) => x.chave === grupo.chave && x.estado === 'confirmado');
  if (existente) return existente;
  const item = { ...grupo, id: crypto.randomUUID(), estado: 'confirmado', confirmadoEm: new Date().toISOString(), confirmadoPor: usuario.nome, observacao: String(corpo.observacao || '').trim().slice(0, 300) };
  db.prepare('INSERT INTO incidentes(modo,id,chave,estado,dados) VALUES (?,?,?,?,?)').run(config.modo, item.id, item.chave, item.estado, JSON.stringify(item));
  return item;
}

function encerrar(id, corpo, usuario) {
  const item = registrados().find((x) => x.id === id);
  if (!item) throw erro('Incidente não encontrado.', 404);
  if (item.estado === 'encerrado') return item;
  const nota = String(corpo.observacao || '').trim().slice(0, 300);
  if (!nota) throw erro('Informe como o incidente foi encerrado.');
  const novo = { ...item, estado: 'encerrado', encerradoEm: new Date().toISOString(), encerradoPor: usuario.nome, encerramento: nota };
  abrir().prepare('UPDATE incidentes SET estado=?, dados=? WHERE modo=? AND id=?').run(novo.estado, JSON.stringify(novo), config.modo, id);
  return novo;
}

function doContrato(conexao) {
  const chaves = new Set(conexao.flatMap((l) => l.fibra ? gruposDaFibra(l.fibra).map((g) => g.chave) : []));
  if (!chaves.size) return [];
  const registros = registrados();
  const confirmados = registros.filter((x) => x.estado === 'confirmado' && chaves.has(x.chave));
  const suspeitas = recentes() && !falha ? analiseDisponivel(registros).itens.filter((x) => x.suspeita && chaves.has(x.chave) && !confirmados.some((c) => c.chave === x.chave)).map((x) => ({ ...x, estado: 'suspeita', consultadoEm: analise.consultadoEm })) : [];
  return [...confirmados, ...suspeitas];
}

module.exports = { listarTudo, agrupar, gruposDaFibra, atualizar, estado, confirmar, encerrar, doContrato };
