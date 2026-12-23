// Autorização de ONU no IXC — ÚNICA parte do painel que grava.
// Processos (mesma sequência que a equipe faz na tela "Cliente fibra"):
//  - instalacao: criar o cadastro, salvar, autorizar
//  - troca e mudanca (outra primária): desautorizar e apagar o antigo, depois criar, salvar, autorizar
//  - mudanca (mesma primária): a ONU sobe sozinha; só troca a caixa e a porta no cadastro
//
// Travas:
//  - só grava a ONU e o login liberados: um par por vez, na tela (vale até concluir ou fechar o painel) ou no .env
//  - o navegador só manda as escolhas; ids e situação atual são sempre relidos do IXC
//  - nenhuma etapa é repetida sozinha, nem quando o IXC demora ou não responde
//  - cada etapa é registrada em dados/autorizacoes.jsonl antes e depois da chamada
const fs = require('fs');
const path = require('path');
const config = require('./env');
const servicos = require('./servicos');

const REGISTRO = path.join(__dirname, '..', 'dados', 'autorizacoes.jsonl');
const FIBRA = 'radpop_radio_cliente_fibra';
const NOMES = { 1: 'Criar o cadastro', 2: 'Salvar os dados', 3: 'Autorizar na OLT', desautorizar: 'Desautorizar a antiga', apagar: 'Apagar o cadastro antigo', caixa: 'Trocar caixa e porta' };
const COM_ANTIGA = ['troca', 'mudanca'];
const desautorizadas = new Set(); // cadastros antigos com desautorização confirmada pela OLT
const emAndamento = new Set();

const igual = (a, b) => String(a ?? '').trim().toLowerCase() === String(b ?? '').trim().toLowerCase();
const vazio = (v) => ['', '0', 'null', 'undefined'].includes(String(v ?? '').trim());
const recusar = (msg) => Object.assign(new Error(msg), { status: 400 });
const esperar = (ms) => new Promise((r) => { setTimeout(r, ms); });

let liberada = null; // { serial, login } liberados pela tela, só na memória

function situacao() {
  const { modo, serial, login } = config.gravacaoOnu;
  if (modo === 'teste' && serial && login) return { ativa: true, podeLiberar: false, serial, login };
  const podeLiberar = modo !== 'desligada';
  return podeLiberar && liberada ? { ativa: true, podeLiberar, ...liberada } : { ativa: false, podeLiberar, serial: '', login: '' };
}

// Libera a gravação para uma ONU e um login. Quem libera digita o final do serial, para não ser um clique distraído
async function liberar(p) {
  if (!situacao().podeLiberar) throw recusar('A gravação está travada no .env deste computador');
  const serial = String(p.serial || '').trim().toUpperCase();
  if (emAndamento.size) throw recusar('Há uma gravação em andamento. Aguarde.');
  if (!String(p.atendente || '').trim()) throw recusar('Preencha o seu nome em "Atendente", no topo da tela. Ele fica no histórico.');
  if (serial.length < 8 || !/^[1-9]\d*$/.test(String(p.idLogin ?? ''))) throw recusar('ONU ou login inválido');
  if (String(p.confirma || '').trim().toUpperCase() !== serial.slice(-4)) throw recusar('Os 4 últimos caracteres não batem com o serial da ONU');
  const { login } = await servicos.loginPorId(p.idLogin);
  if (login.atual && !ehAntiga(p, login) && serialHex(login.atual.serial) !== serialHex(serial)) throw recusar(`Este login já tem a ONU ${login.atual.serial}. Use o processo de troca ou de mudança.`);
  registrar({ evento: 'liberada', tentativa: String(p.tentativa || '').slice(0, 40), serial, login: login.login, atendente: String(p.atendente || '').slice(0, 60), modo: config.modo });
  liberada = { serial, login: login.login };
  return situacao();
}

// O cadastro atual do login é mesmo o que o processo vai substituir?
const ehAntiga = (p, login) => COM_ANTIGA.includes(p.processo) && login.atual && login.atual.id === String(p.idAntigo);

function registrar(dados) {
  fs.mkdirSync(path.dirname(REGISTRO), { recursive: true });
  fs.appendFileSync(REGISTRO, `${JSON.stringify({ quando: new Date().toISOString(), ...dados })}\n`);
}

// Resposta do IXC para mostrar na tela, sem senhas e sem textos enormes
function resumir(resposta) {
  if (typeof resposta === 'string') return resposta.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 1500);
  return JSON.stringify(resposta, (k, v) => (/senha|password|token|secret/i.test(k) ? '***' : v), 1)?.slice(0, 1500) || '';
}

const cadastrosDoSerial = async (serial) => (await servicos.fonte.listar(FIBRA, { qtype: `${FIBRA}.mac`, query: serial, oper: '=', rp: 5 })).registros;

const lerPorId = async (id) => (await servicos.fonte.listar(FIBRA, { query: id, oper: '=', rp: 1 })).registros;

const criados = new Map(); // serial → número do cadastro criado na etapa 1

// "TPLG-D21DC700" e "54504C47D21DC700" são o mesmo serial (o fabricante em letras ou em hexadecimal)
function serialHex(v) {
  const t = String(v || '').replace(/[^0-9a-z]/gi, '').toUpperCase();
  return /^[A-Z]{4}[0-9A-F]{8}$/.test(t) ? Buffer.from(t.slice(0, 4)).toString('hex').toUpperCase() + t.slice(4) : t;
}

// Cadastro criado na etapa 1: pelo serial e, se não vier, pelo número
async function cadastroCriado(serial, campos) {
  const r = cadastroUnico(await cadastrosDoSerial(serial), campos);
  if (r) return r;
  const id = criados.get(serial.toUpperCase());
  if (!id) throw recusar('Cadastro não encontrado. Faça a etapa 1.');
  const [porId] = (await servicos.fonte.listar(FIBRA, { query: id, oper: '=', rp: 1 })).registros;
  if (!porId) {
    criados.delete(serial.toUpperCase());
    throw Object.assign(recusar(`O cadastro ${id} não existe mais no IXC: foi apagado depois da etapa 1. A OLT não foi alterada.`), { semCadastro: true });
  }
  if (serialHex(porId.mac) !== serialHex(serial)) throw recusar(`O cadastro ${id} existe, mas agora está com o serial "${porId.mac || 'vazio'}". Confira no IXC.`);
  return cadastroUnico([porId], campos);
}

// Confere tudo de novo no servidor; devolve o que será gravado
async function validar(etapa, p) {
  const s = situacao();
  if (!s.ativa) throw recusar('A gravação não está liberada para esta ONU');
  if (!igual(p.serial, s.serial)) throw recusar(`A gravação está liberada só para a ONU ${s.serial}`);
  for (const [campo, nome] of [['idLogin', 'Login'], ['idCaixa', 'Caixa'], ['porta', 'Porta'],
    ...(etapa === 'caixa' ? [] : [['idOlt', 'Transmissor'], ['idProjeto', 'Projeto'], ['idPerfil', 'Perfil'], ['vlan', 'VLAN']])]) {
    if (!/^[1-9]\d*$/.test(String(p[campo] ?? ''))) throw recusar(`${nome} inválido`);
  }
  if (etapa !== 'caixa' && Number(p.vlan) > 4094) throw recusar('VLAN inválida');
  const [{ login }, perfil, { ocupadas }] = await Promise.all([
    servicos.loginPorId(p.idLogin),
    etapa === 'caixa' ? null : servicos.fonte.listar('radpop_radio_cliente_fibra_perfil', { query: p.idPerfil, oper: '=', rp: 1 }).then((r) => r.registros[0]),
    servicos.portasOcupadas(p.idCaixa),
  ]);
  if (!igual(login.login, s.login)) throw recusar(`A gravação está liberada só para o login ${s.login}`);
  if (!login.contrato) throw recusar('O login não está ligado a um contrato');
  if (etapa !== 'caixa' && !perfil) throw recusar('Perfil não encontrado no IXC');
  if (login.qtdOnus > 1) throw recusar(`Este login tem ${login.qtdOnus} cadastros em Cliente fibra. Resolva no IXC antes.`);
  if (['desautorizar', 'apagar', 'caixa'].includes(etapa)) {
    if (!ehAntiga(p, login)) throw recusar('O cadastro antigo deste login mudou. Comece o processo de novo.');
  } else if (login.atual && ehAntiga(p, login)) throw recusar(`O cadastro antigo ${login.atual.id} ainda existe no IXC. Ele precisa ser apagado antes.`);
  else if (login.atual && serialHex(login.atual.serial) !== serialHex(p.serial)) throw recusar(`Este login já tem a ONU ${login.atual.serial}. Use o processo de troca ou de mudança.`);
  if (ocupadas.some((x) => Number(x.porta) === Number(p.porta) && x.idLogin !== login.id)) throw recusar(`A porta ${p.porta} foi ocupada por outro cliente`);
  if (etapa === 'caixa') {
    const campos = { id_caixa_ftth: String(p.idCaixa), porta_ftth: String(p.porta) };
    if (/^[1-9]\d*$/.test(String(p.idProjeto ?? ''))) campos.id_projeto = String(p.idProjeto);
    return { campos, login };
  }
  const campos = {
    id_transmissor: p.idOlt, id_projeto: p.idProjeto, id_caixa_ftth: p.idCaixa, porta_ftth: p.porta,
    id_contrato: login.contrato.id, id_login: login.id, nome: login.login, id_perfil: p.idPerfil, vlan: p.vlan,
  };
  return { campos: Object.fromEntries(Object.entries(campos).map(([k, v]) => [k, String(v)])), comando: String(perfil.comando || ''), login };
}

const comparar = (campos, registro) => Object.entries(campos).map(([campo, esperado]) => ({
  campo, esperado, gravado: String(registro?.[campo] ?? ''), ok: igual(esperado, registro?.[campo]),
}));

function cadastroUnico(lista, campos) {
  if (lista.length > 1) throw recusar(`O IXC tem ${lista.length} cadastros com este serial. Resolva no IXC antes.`);
  const r = lista[0] || null;
  if (r && !vazio(r.id_login) && !igual(r.id_login, campos.id_login)) throw recusar(`Este serial já está no cadastro ${r.id}, de outro login`);
  return r;
}

// Faz a chamada que grava. Erro ou demora não é repetido: quem decide é a releitura do cadastro
async function chamar(metodo, caminho, corpo) {
  try {
    const r = await servicos.fonte.gravar(metodo, caminho, corpo);
    return { resposta: resumir(r), recusada: r?.type === 'error' };
  } catch (e) {
    return { resposta: e.message, recusada: false, falhou: true };
  }
}

// ONU nova esperando autorização, com o id do momento (ele pode mudar a cada consulta)
async function pendenteAgora(p) {
  const achadas = (await servicos.onusNaoAutorizadas()).onus.filter((o) => igual(o.serial, p.serial) && igual(o.idOlt, p.idOlt));
  if (achadas.length !== 1) throw recusar('Esta ONU não está mais na lista de pendentes desta OLT');
  return achadas[0];
}

const semSenhas = (r) => Object.fromEntries(Object.entries(r).filter(([k]) => !/senha|password|token/i.test(k)));

const ETAPAS = {
  // Tira a ONU antiga da OLT. O cliente fica sem internet a partir daqui
  async desautorizar(p, { login }) {
    await pendenteAgora(p); // sem a nova pronta para entrar, não derruba a antiga
    const [antigo] = await lerPorId(p.idAntigo);
    if (!antigo || !igual(antigo.id_login, login.id)) throw recusar('O cadastro antigo não foi encontrado para este login');
    registrar({ evento: 'copia-do-antigo', tentativa: p.tentativa, modo: config.modo, registro: semSenhas(antigo) }); // para refazer à mão, se precisar
    if (vazio(antigo.onu_numero)) {
      desautorizadas.add(String(antigo.id));
      return { ok: true, mensagem: `O cadastro ${antigo.id} já estava sem número de ONU. Nada a desautorizar.` };
    }
    const c = await chamar('POST', 'botao_excluir_dispositivo_22434', { id: String(antigo.id) });
    const [lido] = await lerPorId(antigo.id);
    const texto = c.resposta || '';
    const confirmou = /desautorizad|success\s*:\s*[1-9]|exclu[ií]d[ao]? com sucesso/i.test(texto) && !/failure|falha|\berro\b/i.test(texto);
    const ok = !c.recusada && !c.falhou && (confirmou || (lido && vazio(lido.onu_numero)));
    if (ok) desautorizadas.add(String(antigo.id));
    return {
      ...c, ok, incerta: !ok && !c.recusada,
      mensagem: ok ? `ONU antiga (${antigo.mac}) desautorizada. O cliente está sem internet até a nova entrar.`
        : c.recusada ? 'O IXC recusou a desautorização. A antiga continua como estava.'
          : 'Não deu para confirmar se a antiga foi desautorizada. Confira no IXC.',
    };
  },

  async apagar(p, { login }) {
    const [antigo] = await lerPorId(p.idAntigo);
    if (!antigo) return { ok: true, mensagem: `O cadastro ${p.idAntigo} já não existe no IXC.` };
    if (!igual(antigo.id_login, login.id)) throw recusar('O cadastro antigo não é deste login');
    if (!desautorizadas.has(String(antigo.id)) && !vazio(antigo.onu_numero) && p.confirmado !== true) throw recusar('A ONU antiga ainda não foi desautorizada');
    const c = await chamar('DELETE', `${FIBRA}/${antigo.id}`, {});
    const [lido] = await lerPorId(antigo.id);
    const ok = !lido;
    if (ok) desautorizadas.delete(String(antigo.id));
    return { ...c, ok, mensagem: ok ? `Cadastro antigo ${antigo.id} apagado.` : `O cadastro antigo ${antigo.id} continua no IXC.` };
  },

  // Mudança na mesma primária: a ONU já subiu, só corrige onde ela está ligada
  async caixa(p, { campos, login }) {
    const [atual] = await lerPorId(p.idAntigo);
    if (!atual || !igual(atual.id_login, login.id) || serialHex(atual.mac) !== serialHex(p.serial)) throw recusar('O cadastro mudou. Comece o processo de novo.');
    const { id, ...resto } = atual;
    registrar({ evento: 'copia-do-antigo', tentativa: p.tentativa, modo: config.modo, registro: semSenhas(atual) });
    const c = await chamar('PUT', `${FIBRA}/${id}`, { ...resto, ...campos });
    const conferencia = comparar(campos, (await lerPorId(id))[0]);
    const ok = conferencia.every((x) => x.ok) && !c.recusada;
    return { ...c, ok, idFibra: id, conferencia, mensagem: ok ? 'Caixa e porta trocadas e conferidas no IXC.' : 'O que ficou gravado não bate com o que foi pedido.' };
  },

  async 1(p, { campos }) {
    const existente = cadastroUnico(await cadastrosDoSerial(p.serial), campos);
    if (existente) criados.set(p.serial.toUpperCase(), String(existente.id));
    if (existente) return { ok: true, idFibra: existente.id, mensagem: `O cadastro ${existente.id} já existe para esta ONU. Nada foi criado.` };
    const pendente = await pendenteAgora(p);
    const c = await chamar('POST', 'fh_onu_nao_autorizadas_22396', { get_id: String(pendente.id) });
    let novo = null;
    for (let i = 0; i < 3 && !novo; i++) { if (i) await esperar(1500); [novo] = await cadastrosDoSerial(p.serial); }
    if (novo) criados.set(p.serial.toUpperCase(), String(novo.id));
    return {
      ...c, ok: Boolean(novo) && !c.recusada, idFibra: novo?.id,
      mensagem: novo ? `Cadastro ${novo.id} criado no IXC. A OLT ainda não foi configurada por esta tela.` : 'O IXC não criou o cadastro com este serial.',
    };
  },

  async 2(p, { campos, comando }) {
    const atual = await cadastroCriado(p.serial, campos);
    if (!vazio(atual.onu_numero)) throw recusar(`O cadastro ${atual.id} já tem número de ONU (${atual.onu_numero}): ela já foi autorizada`);
    // O IXC espera o cadastro inteiro: parte do que está gravado e troca só os campos escolhidos
    const { id, ...resto } = atual;
    const c = await chamar('PUT', `${FIBRA}/${id}`, { ...resto, ...campos, ...(comando ? { comandos: comando } : {}) });
    const [lido] = await lerPorId(id);
    const conferencia = [...comparar(campos, lido), { campo: 'comandos', esperado: 'preenchido', gravado: lido?.comandos ? 'preenchido' : 'vazio', ok: Boolean(lido?.comandos) }];
    const ok = conferencia.every((x) => x.ok) && !c.recusada;
    return { ...c, ok, idFibra: id, conferencia, mensagem: ok ? 'Dados salvos e conferidos no IXC.' : 'O que ficou gravado não bate com o que foi pedido.' };
  },

  async 3(p, { campos }) {
    const atual = await cadastroCriado(p.serial, campos);
    if (!vazio(atual.onu_numero)) throw recusar(`O cadastro ${atual.id} já tem número de ONU (${atual.onu_numero}): ela já foi autorizada`);
    if (!atual.comandos || comparar(campos, atual).some((x) => !x.ok)) throw recusar('O cadastro mudou desde a etapa 2. Salve de novo antes de autorizar.');
    const c = await chamar('POST', 'botao_gravar_dispositivo_22408', { id: String(atual.id) });
    let lido = null;
    for (let i = 0; i < 3 && vazio(lido?.onu_numero); i++) { if (i) await esperar(2000); [lido] = await lerPorId(atual.id); }
    const numero = vazio(lido?.onu_numero) ? null : lido.onu_numero;
    const ok = Boolean(numero) && !c.recusada;
    return {
      ...c, ok, idFibra: atual.id,
      mensagem: ok ? `ONU autorizada: número ${numero} na PON. Confira se o cliente conectou.`
        : c.recusada ? 'O IXC recusou a autorização.'
          : 'Não deu para confirmar. Não tente de novo: abra o cadastro no IXC e veja se a ONU foi autorizada.',
    };
  },
};

// Nomes só para o histórico ficar legível; o que vale para gravar são os ids
function nomesDaTela(n) {
  return Object.fromEntries(['cliente', 'olt', 'pon', 'caixa', 'perfil'].map((k) => [k, String(n?.[k] || '').slice(0, 120)]));
}

// Fim da autorização: lê conexão e sinal e guarda no histórico
async function sinal(p) {
  if (!/^[1-9]\d*$/.test(String(p.idFibra ?? ''))) throw recusar('Cadastro inválido');
  const [conexao, leitura] = await Promise.all([
    servicos.conexaoDaOnu(p.idFibra),
    servicos.sinalAgora(p.idFibra).catch((e) => ({ rx: null, tx: null, status: 'atencao', erro: e.message })),
  ]);
  registrar({ evento: 'sinal', tentativa: String(p.tentativa || '').slice(0, 40) || undefined, serial: conexao.serial.toUpperCase(), idFibra: String(p.idFibra), modo: config.modo, online: conexao.online, rx: leitura.rx, tx: leitura.tx, status: leitura.status });
  return { ...leitura, online: conexao.online, desde: conexao.desde, contrato: conexao.contrato };
}

// Uma linha por tentativa, da mais nova para a mais antiga
function historico() {
  let linhas = [];
  try { linhas = fs.readFileSync(REGISTRO, 'utf8').split('\n').filter(Boolean); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const lista = []; const ultima = new Map();
  for (const l of linhas) {
    let r;
    try { r = JSON.parse(l); } catch { continue; } // linha cortada por queda de energia
    if (r.modo !== config.modo || (!r.serial && !r.tentativa)) continue;
    const chave = r.tentativa || r.serial; // registros antigos não têm tentativa
    if (r.evento === 'inicio' && (r.tentativa ? !ultima.has(chave) : r.etapa.startsWith('1'))) {
      const t = { quando: r.quando, atendente: r.atendente, processo: r.processo || 'instalacao', serial: r.serial, login: r.login || r.campos.nome, porta: r.campos.porta_ftth, idCaixa: r.campos.id_caixa_ftth, ...r.nomes, idFibra: null, resultado: 'incompleta', mensagem: '' };
      lista.push(t);
      ultima.set(chave, t);
    }
    const t = ultima.get(chave);
    if (!t) continue;
    if (r.idFibra) t.idFibra = r.idFibra;
    if (r.evento === 'sinal') Object.assign(t, { online: r.online, rx: r.rx, tx: r.tx, status: r.status });
    if (r.evento === 'fim' || r.evento === 'erro') {
      const concluiu = r.evento === 'fim' && r.ok && /^(3|caixa)/.test(r.etapa);
      if (t.resultado === 'autorizada') continue; // um clique repetido depois não apaga o sucesso
      t.resultado = concluiu ? 'autorizada' : r.evento === 'fim' && r.ok ? 'incompleta' : 'falhou';
      t.mensagem = t.resultado === 'incompleta' ? `Parou depois de: ${r.mensagem}` : r.mensagem;
    }
  }
  return { total: lista.length, itens: lista.reverse().slice(0, 300) };
}

async function executar(etapa, p) {
  const serial = String(p.serial || '').toUpperCase();
  if (emAndamento.has(serial)) throw recusar('Já há uma etapa em andamento para esta ONU. Aguarde.');
  emAndamento.add(serial);
  try {
    const dados = await validar(etapa, p);
    const base = { etapa: `${etapa} - ${NOMES[etapa]}`, serial, atendente: String(p.atendente || '').slice(0, 60), modo: config.modo, processo: String(p.processo || 'instalacao'), tentativa: String(p.tentativa || '').slice(0, 40) || undefined, login: dados.login.login, idAntigo: p.idAntigo || undefined, confirmadoNaMao: p.confirmado === true || undefined, campos: dados.campos, nomes: nomesDaTela(p.nomes) };
    registrar({ evento: 'inicio', ...base }); // se não conseguir registrar, não grava no IXC
    try {
      const r = await ETAPAS[etapa](p, dados);
      registrar({ evento: 'fim', ...base, ok: r.ok, idFibra: r.idFibra, mensagem: r.mensagem, resposta: r.resposta });
      if ((etapa === '3' || etapa === 'caixa') && r.ok) liberada = null; // concluiu: a próxima ONU precisa de nova liberação
      return { etapa, ...r };
    } catch (e) {
      registrar({ evento: 'erro', ...base, mensagem: e.message });
      if (e.semCadastro) return { etapa, ok: false, semCadastro: true, mensagem: e.message };
      throw e;
    }
  } finally {
    emAndamento.delete(serial);
  }
}

module.exports = { executar, liberar, sinal, historico, situacao };
