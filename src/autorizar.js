// Autorização de ONU no IXC — ÚNICA parte do painel que grava.
// Segue a mesma sequência da tela "Cliente fibra": criar o cadastro, Salvar, Autorizar ONU.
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
const NOMES = { 1: 'Criar o cadastro', 2: 'Salvar os dados', 3: 'Autorizar na OLT' };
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
  if (login.atual && serialHex(login.atual.serial) !== serialHex(serial)) throw recusar(`Este login já tem a ONU ${login.atual.serial}. Troca de equipamento ainda não é feita pelo painel.`);
  registrar({ evento: 'liberada', serial, login: login.login, atendente: String(p.atendente || '').slice(0, 60), modo: config.modo });
  liberada = { serial, login: login.login };
  return situacao();
}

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
async function validar(p) {
  const s = situacao();
  if (!s.ativa) throw recusar('A gravação não está liberada para esta ONU');
  if (!igual(p.serial, s.serial)) throw recusar(`A gravação está liberada só para a ONU ${s.serial}`);
  for (const [campo, nome] of [['idOlt', 'Transmissor'], ['idLogin', 'Login'], ['idProjeto', 'Projeto'], ['idCaixa', 'Caixa'], ['porta', 'Porta'], ['idPerfil', 'Perfil'], ['vlan', 'VLAN']]) {
    if (!/^[1-9]\d*$/.test(String(p[campo] ?? ''))) throw recusar(`${nome} inválido`);
  }
  if (Number(p.vlan) > 4094) throw recusar('VLAN inválida');
  const [{ login }, perfil, { ocupadas }] = await Promise.all([
    servicos.loginPorId(p.idLogin),
    servicos.fonte.listar('radpop_radio_cliente_fibra_perfil', { query: p.idPerfil, oper: '=', rp: 1 }).then((r) => r.registros[0]),
    servicos.portasOcupadas(p.idCaixa),
  ]);
  if (!igual(login.login, s.login)) throw recusar(`A gravação está liberada só para o login ${s.login}`);
  if (!login.contrato) throw recusar('O login não está ligado a um contrato');
  if (!perfil) throw recusar('Perfil não encontrado no IXC');
  if (login.atual && serialHex(login.atual.serial) !== serialHex(p.serial)) throw recusar(`Este login já tem a ONU ${login.atual.serial}. Troca de equipamento ainda não é feita pelo painel.`);
  if (ocupadas.some((x) => Number(x.porta) === Number(p.porta) && x.idLogin !== login.id)) throw recusar(`A porta ${p.porta} foi ocupada por outro cliente`);
  const campos = {
    id_transmissor: p.idOlt, id_projeto: p.idProjeto, id_caixa_ftth: p.idCaixa, porta_ftth: p.porta,
    id_contrato: login.contrato.id, id_login: login.id, nome: login.login, id_perfil: p.idPerfil, vlan: p.vlan,
  };
  return { campos: Object.fromEntries(Object.entries(campos).map(([k, v]) => [k, String(v)])), comando: String(perfil.comando || '') };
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

const ETAPAS = {
  async 1(p, { campos }) {
    const existente = cadastroUnico(await cadastrosDoSerial(p.serial), campos);
    if (existente) criados.set(p.serial.toUpperCase(), String(existente.id));
    if (existente) return { ok: true, idFibra: existente.id, mensagem: `O cadastro ${existente.id} já existe para esta ONU. Nada foi criado.` };
    // O id da ONU pendente pode mudar a cada consulta: busca o atual pelo serial
    const pendente = (await servicos.onusNaoAutorizadas()).onus.filter((o) => igual(o.serial, p.serial) && igual(o.idOlt, p.idOlt));
    if (pendente.length !== 1) throw recusar('Esta ONU não está mais na lista de pendentes desta OLT');
    const c = await chamar('POST', 'fh_onu_nao_autorizadas_22396', { get_id: String(pendente[0].id) });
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
  registrar({ evento: 'sinal', serial: conexao.serial.toUpperCase(), idFibra: String(p.idFibra), modo: config.modo, online: conexao.online, rx: leitura.rx, tx: leitura.tx, status: leitura.status });
  return { ...leitura, online: conexao.online, desde: conexao.desde };
}

// Uma linha por tentativa, da mais nova para a mais antiga
function historico() {
  let linhas = [];
  try { linhas = fs.readFileSync(REGISTRO, 'utf8').split('\n').filter(Boolean); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  const lista = []; const ultima = new Map();
  for (const l of linhas) {
    let r;
    try { r = JSON.parse(l); } catch { continue; } // linha cortada por queda de energia
    if (r.modo !== config.modo || !r.serial) continue;
    if (r.evento === 'inicio' && r.etapa.startsWith('1')) {
      const t = { quando: r.quando, atendente: r.atendente, serial: r.serial, login: r.campos.nome, porta: r.campos.porta_ftth, vlan: r.campos.vlan, idCaixa: r.campos.id_caixa_ftth, ...r.nomes, idFibra: null, resultado: 'incompleta', mensagem: 'Parou na etapa 1' };
      lista.push(t);
      ultima.set(r.serial, t);
    }
    const t = ultima.get(r.serial);
    if (!t) continue;
    if (r.idFibra) t.idFibra = r.idFibra;
    if (r.evento === 'sinal') Object.assign(t, { online: r.online, rx: r.rx, tx: r.tx, status: r.status });
    if (r.evento === 'fim' || r.evento === 'erro') {
      const concluiu = r.evento === 'fim' && r.ok && r.etapa.startsWith('3');
      if (t.resultado === 'autorizada') continue; // um clique repetido depois não apaga o sucesso
      t.resultado = concluiu ? 'autorizada' : r.evento === 'fim' && r.ok ? 'incompleta' : 'falhou';
      t.mensagem = r.mensagem;
    }
  }
  return { total: lista.length, itens: lista.reverse().slice(0, 300) };
}

async function executar(etapa, p) {
  const serial = String(p.serial || '').toUpperCase();
  if (emAndamento.has(serial)) throw recusar('Já há uma etapa em andamento para esta ONU. Aguarde.');
  emAndamento.add(serial);
  try {
    const dados = await validar(p);
    const base = { etapa: `${etapa} - ${NOMES[etapa]}`, serial, atendente: String(p.atendente || '').slice(0, 60), modo: config.modo, campos: dados.campos, nomes: nomesDaTela(p.nomes) };
    registrar({ evento: 'inicio', ...base }); // se não conseguir registrar, não grava no IXC
    try {
      const r = await ETAPAS[etapa](p, dados);
      registrar({ evento: 'fim', ...base, ok: r.ok, idFibra: r.idFibra, mensagem: r.mensagem, resposta: r.resposta });
      if (etapa === 3 && r.ok) liberada = null; // concluiu: a próxima ONU precisa de nova liberação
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
