// Troca do endereço na mudança. Grava no cadastro do cliente ou, se o contrato tem endereço próprio, no contrato.
// Escrita real só com GRAVACAO_ENDERECO. O endereço antigo fica guardado para poder voltar atrás.
const config = require('./env');
const servicos = require('./servicos');
const usuarios = require('./usuarios');
const { abrir } = require('./armazenamento');
const falhasOs = require('./falhas-os');

const erro = (msg, status = 400) => Object.assign(new Error(msg), { status });
const emCurso = new Set();
let travada = ''; // o IXC mexeu em algo além do endereço: ninguém grava até reiniciar o painel
const id = (v) => (/^[1-9]\d{0,14}$/.test(String(v ?? '')) ? String(v) : '');
const limpo = (v, max) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const normal = (v) => String(v ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim().toUpperCase();
const digitos = (v) => String(v ?? '').replace(/\D/g, '');
const CAMPOS = ['endereco', 'numero', 'bairro', 'cidade', 'uf', 'cep', 'complemento', 'referencia', 'bloco', 'apartamento', 'latitude', 'longitude'];

function situacao(idCliente = '', tabela = '') {
  if (!config.usarIxc) return { habilitada: true, simulada: true, mensagem: '' };
  const c = config.endereco;
  let mensagem = '';
  if (travada) mensagem = travada;
  else if (!['tela', 'teste'].includes(c.modo) || !c.token) mensagem = 'A troca do endereço pelo painel ainda não foi liberada pelo administrador.';
  else if (c.modo === 'teste' && idCliente && idCliente !== c.clienteTeste) mensagem = 'A troca do endereço está em teste, liberada só para um cliente.';
  // O contrato tem muito mais datas (vencimento, bloqueio): só libera depois de testado no IXC real
  else if (c.modo === 'tela' && tabela === 'cliente_contrato') mensagem = 'Este contrato tem endereço próprio, e a troca nele ainda não foi testada no IXC. Peça ao responsável para trocar.';
  return { habilitada: !mensagem, simulada: false, mensagem };
}

const um = async (tabela, valor) => {
  const r = (await servicos.fonte.listar(tabela, { query: valor, oper: '=', rp: 1 })).registros[0];
  return r && String(r.id) === String(valor) ? r : null;
};

async function contexto(contrato, token) {
  usuarios.exigirConsulta(token, 'contrato', contrato);
  const c = await um('cliente_contrato', contrato);
  if (!c) throw erro('Contrato não encontrado.', 404);
  usuarios.exigirConsulta(token, 'contrato', contrato, c.id_cliente);
  const idCliente = String(c.id_cliente);
  if (!servicos.usaEnderecoDoCliente(c)) return { tabela: 'cliente_contrato', registro: c, idCliente, outros: [] };
  const [registro, lista] = await Promise.all([um('cliente', idCliente),
    servicos.fonte.listar('cliente_contrato', { qtype: 'cliente_contrato.id_cliente', query: idCliente, oper: '=', rp: 200 })]);
  if (!registro) throw erro('Cadastro do cliente não encontrado.', 404);
  // Contratos em uso que apontam para o mesmo cadastro mudam junto
  const outros = lista.registros.filter((x) => String(x.id_cliente) === idCliente && String(x.id) !== contrato && !['I', 'D'].includes(x.status) && servicos.usaEnderecoDoCliente(x))
    .map((x) => ({ id: String(x.id), plano: x.contrato || '' }));
  return { tabela: 'cliente', registro, idCliente, outros };
}

// Aceita "Osasco", "Osasco SP", "Osasco - SP" e "Osasco/SP". O nome inteiro vem primeiro: há cidade que termina com duas letras
async function acharCidade(texto, ufAtual) {
  const buscar = async (nome) => {
    const por = async (oper) => (await servicos.fonte.listar('cidade', { qtype: 'cidade.nome', query: nome, oper, rp: 50 })).registros.filter((x) => normal(x.nome) === normal(nome));
    const exatas = await por('=');
    return exatas.length ? exatas : por('L');
  };
  let todas = await buscar(texto); let achadas = todas; let sigla = '';
  const partes = /^(.*?[^\s,/(-])[\s,/(-]+([a-z]{2})\)?$/i.exec(texto);
  if (!todas.length && partes) {
    sigla = partes[2].toUpperCase();
    const [cidades, estados] = await Promise.all([buscar(partes[1]), servicos.fonte.listar('uf', { qtype: 'uf.sigla', query: sigla, oper: '=', rp: 10 })]);
    const ids = estados.registros.filter((x) => normal(x.sigla) === sigla).map((x) => String(x.id));
    todas = cidades; achadas = cidades.filter((x) => ids.includes(String(x.uf)));
  } else if (todas.length > 1) achadas = todas.filter((x) => String(x.uf) === String(ufAtual));
  if (achadas.length !== 1) throw erro(todas.length > 1 ? 'Há mais de uma cidade com esse nome. Escreva também o estado, como “Osasco - SP”.' : 'Não encontrei essa cidade no IXC. Confira o nome.');
  const [x] = achadas;
  // Só leva o estado no nome quando sem ele a cidade seria outra
  return { id: String(x.id), uf: String(x.uf ?? ''), nome: x.nome, escrita: todas.length > 1 && String(x.uf) !== String(ufAtual) ? `${x.nome} - ${sigla}` : x.nome };
}

/** Confere a cidade já na tela do endereço, antes de combinar a visita */
async function conferirCidade(contrato, corpo, token) {
  const nome = limpo(corpo?.cidade, 80);
  if (!nome) throw erro('Informe a cidade.');
  const { registro } = await contexto(contrato, token);
  return { cidade: (await acharCidade(nome, registro.uf)).escrita };
}

async function lerNovo(corpo, registro) {
  const n = corpo?.novo && typeof corpo.novo === 'object' ? corpo.novo : {};
  const novo = { endereco: limpo(n.rua, 150), numero: limpo(n.numero, 20), bairro: limpo(n.bairro, 100), complemento: limpo(n.complemento, 100) };
  const cidade = limpo(n.cidade, 80); const cep = digitos(n.cep);
  if (!novo.endereco || !novo.numero || !novo.bairro || !cidade) throw erro('Confira a rua, o número, o bairro e a cidade do endereço novo.');
  if (cep.length !== 8) throw erro('Confira o CEP: são 8 números.');
  const achada = await acharCidade(cidade, registro.uf);
  const lat = Number(n.lat); const lng = Number(n.lng);
  const temLocal = n.lat != null && n.lng != null && lat > -34 && lat < 6 && lng > -74 && lng < -28;
  return {
    nomeCidade: achada.nome,
    // Referência, bloco, apartamento e localização são do lugar antigo: não podem sobrar no endereço novo
    campos: { ...novo, cep: `${cep.slice(0, 5)}-${cep.slice(5)}`, cidade: achada.id, uf: achada.uf, referencia: '', bloco: '', apartamento: '', latitude: temLocal ? String(lat) : '', longitude: temLocal ? String(lng) : '' },
  };
}

const semValor = (v) => ['', '0', '0.0', '0.000000', 'null', 'undefined'].includes(String(v ?? '').trim());
function mesmoValor(campo, a, b) {
  if (semValor(a) && semValor(b)) return true;
  if (['cep', 'whatsapp'].includes(campo)) return digitos(a) === digitos(b);
  if (['latitude', 'longitude'].includes(campo)) return !semValor(a) && !semValor(b) && Math.abs(Number(a) - Number(b)) < 0.00001;
  return normal(a) === normal(b);
}
const daTabela = (campos, registro) => Object.fromEntries(Object.entries(campos).filter(([k]) => k in registro || ['endereco', 'numero', 'bairro', 'cep', 'complemento'].includes(k)));
const diferentes = (registro, campos) => Object.keys(campos).filter((k) => !mesmoValor(k, registro[k], campos[k]));
// Mesmo CEP e número: cobre "Av." e "Avenida" quando a troca foi feita fora do painel
const confere = (registro, campos) => digitos(registro.cep) === digitos(campos.cep) && normal(registro.numero) === normal(campos.numero);

async function legivel(r) {
  const cidade = id(r.cidade) ? (await um('cidade', r.cidade).catch(() => null))?.nome : r.cidade;
  return [[r.endereco, r.numero].filter(Boolean).join(', '), r.bairro, cidade, r.cep, r.complemento, r.referencia].map((x) => String(x || '').trim()).filter(Boolean).join(' · ');
}

const lerTrocas = (contrato) => abrir().prepare('SELECT id, dados FROM trocas_endereco WHERE modo=? AND contrato=? ORDER BY id DESC').all(config.modo, contrato).map((x) => ({ ...JSON.parse(x.dados), id: x.id }));
function salvar(t) {
  const { id: chave, ...dados } = t;
  if (chave) abrir().prepare('UPDATE trocas_endereco SET estado=?, dados=? WHERE id=?').run(t.estado, JSON.stringify(dados), chave);
  else t.id = Number(abrir().prepare('INSERT INTO trocas_endereco(modo,contrato,estado,dados) VALUES(?,?,?,?)').run(config.modo, t.contrato, t.estado, JSON.stringify(dados)).lastInsertRowid);
  return t;
}
// Só dá para voltar se o endereço ainda for o que o painel gravou
const paraDesfazer = (contrato, ctx) => {
  const t = lerTrocas(contrato).find((x) => ['confirmada', 'incerta'].includes(x.estado));
  return t && t.tabela === ctx.tabela && t.alvo === String(ctx.registro.id) && confere(ctx.registro, t.novo) ? t : null;
};

// O IXC recusa editar o cadastro sem estes dados. Empresa não tem gênero.
const faltasDoCadastro = ({ tabela, registro }) => ({
  genero: tabela === 'cliente' && registro.tipo_pessoa !== 'J' && !String(registro.Sexo || '').trim(),
  whatsapp: tabela === 'cliente' && !digitos(registro.whatsapp),
});
// Só o que está vazio: dado que já existe no cadastro nunca é trocado por aqui
function completarCadastro(ctx, corpo) {
  const faltam = faltasDoCadastro(ctx); const dados = corpo.completar || {}; const campos = {};
  if (faltam.genero) {
    if (!['M', 'F'].includes(dados.genero)) throw erro('Falta o gênero no cadastro. Pergunte ao cliente e escolha.');
    campos.Sexo = dados.genero;
  }
  if (faltam.whatsapp) {
    const [, ddd, meio, fim] = /^([1-9]{2})(9?\d{4})(\d{4})$/.exec(digitos(dados.whatsapp)) || [];
    if (!ddd) throw erro('Confira o WhatsApp: DDD e número, como (11) 98888-7777.');
    campos.whatsapp = `(${ddd}) ${meio}-${fim}`;
  }
  return campos;
}

async function conferir(contrato, corpo, token) {
  const ctx = await contexto(contrato, token);
  const novo = await lerNovo(corpo, ctx.registro);
  return {
    noContrato: ctx.tabela === 'cliente_contrato', atual: await legivel(ctx.registro), novo: await legivel({ ...novo.campos, cidade: novo.nomeCidade }),
    confere: confere(ctx.registro, novo.campos), igual: !diferentes(ctx.registro, daTabela(novo.campos, ctx.registro)).length,
    faltam: faltasDoCadastro(ctx), outros: ctx.outros, podeDesfazer: Boolean(paraDesfazer(contrato, ctx)), gravacao: situacao(ctx.idCliente, ctx.tabela),
  };
}

// O IXC devolve aaaa-mm-dd, mas só entende dd/mm/aaaa na gravação: reenviar como veio estraga a data (visto no cadastro de teste em 2026-12-28)
const datasParaGravar = (registro) => Object.fromEntries(Object.entries(registro).map(([k, v]) => {
  const d = !k.includes('senha') && /^(\d{4})-(\d{2})-(\d{2})( \d{2}:\d{2}:\d{2})?$/.exec(String(v ?? ''));
  return [k, d && d[1] !== '0000' ? `${d[3]}/${d[2]}/${d[1]}${d[4] || ''}` : v];
}));

/** Grava só os campos do endereço e relê para provar que nada mais mudou */
async function gravar(ctx, campos, anotar) {
  const { tabela } = ctx; const chave = String(ctx.registro.id);
  if (!config.usarIxc) { servicos.fonte.atualizarEnderecoSimulado(tabela, chave, campos); return { estado: 'confirmada' }; }
  const antes = await um(tabela, chave);
  if (!antes || diferentes(antes, Object.fromEntries([...CAMPOS, 'Sexo', 'whatsapp'].filter((k) => k in ctx.registro).map((k) => [k, ctx.registro[k]]))).length) throw erro('O cadastro mudou no IXC agora há pouco. Confira o endereço e tente de novo.', 409);
  try {
    const { id: _, ...cadastro } = antes;
    const resposta = await servicos.fonte.requisicao(`${tabela}/${chave}`, { ...datasParaGravar(cadastro), ...campos }, { metodo: 'PUT', token: config.endereco.token });
    if (resposta?.type === 'error') { anotar('recusada', resposta.message); return { estado: 'recusada', motivo: 'O IXC recusou a troca do endereço. Nada foi alterado. Avise o administrador.' }; }
    const depois = await um(tabela, chave);
    if (!depois) throw new Error('Não consegui reler o cadastro depois de gravar');
    const extras = Object.keys(antes).filter((k) => !(k in campos) && k !== 'ultima_atualizacao' && String(antes[k] ?? '') !== String(depois[k] ?? ''));
    if (extras.length) {
      travada = 'A troca do endereço foi pausada: o IXC mudou outros dados do cadastro. O administrador precisa conferir.';
      anotar('incerta', `O IXC mudou outros campos: ${extras.join(', ')}`); // só os nomes dos campos
      return { estado: 'incerta', motivo: 'O endereço foi gravado, mas o IXC mudou outros dados do cadastro. Avise o administrador agora.' };
    }
    const faltou = diferentes(depois, campos);
    if (faltou.length) throw new Error(`O IXC não guardou como pedido: ${faltou.join(', ')}`);
    return { estado: 'confirmada' };
  } catch (e) {
    anotar('incerta', [e.message, e.detalhe].filter(Boolean).join(' — '));
    return { estado: 'incerta', motivo: 'O IXC não confirmou a troca. Confira o cadastro antes de tentar de novo.' };
  }
}

async function comTrava(contrato, corpo, token, fazer) {
  usuarios.exigirConsulta(token, 'contrato', contrato);
  if (corpo?.confirmado !== true) throw erro('Confirme a troca do endereço.');
  const ctx = await contexto(contrato, token);
  const chave = `${ctx.tabela}:${ctx.registro.id}`;
  if (emCurso.has(chave)) throw erro('Já existe uma troca em andamento para este cadastro.', 409);
  emCurso.add(chave);
  try {
    const s = situacao(ctx.idCliente, ctx.tabela);
    if (!s.habilitada) throw erro(s.mensagem, 403);
    if (ctx.outros.length && corpo.outrosConfirmados !== true) throw erro('Confirme que os outros contratos também mudam de endereço.', 409);
    return await fazer(ctx);
  } finally { emCurso.delete(chave); }
}

async function trocar(contrato, corpo, usuario, token) {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(String(corpo?.atendimento || ''))) throw erro('Identificador do atendimento inválido.');
  return comTrava(contrato, corpo, token, async (ctx) => {
    const { campos: todos } = await lerNovo(corpo, ctx.registro);
    const campos = daTabela(todos, ctx.registro);
    if (id(ctx.registro.id_condominio)) throw erro('Este cadastro está ligado a um condomínio. Peça ao responsável para trocar o endereço.', 409);
    const atual = await legivel(ctx.registro);
    if (corpo.atual !== atual) throw erro('O endereço do cadastro mudou enquanto a janela estava aberta. Confira e tente de novo.', 409);
    if (!diferentes(ctx.registro, campos).length) return { estado: 'confirmada', anterior: atual };
    const completar = completarCadastro(ctx, corpo);
    usuarios.exigirConsulta(token, 'contrato', contrato, ctx.idCliente);
    // Corrigiu o endereço no mesmo atendimento: "voltar" continua sendo para a casa antiga
    const previa = paraDesfazer(contrato, ctx);
    const mesma = previa?.atendimento === corpo.atendimento ? previa : null;
    const anterior = mesma?.anterior || Object.fromEntries(Object.keys(campos).map((k) => [k, ctx.registro[k] ?? '']));
    const troca = salvar({ contrato, estado: 'pendente', tabela: ctx.tabela, alvo: String(ctx.registro.id), atendimento: corpo.atendimento, usuario: usuario.usuario, quando: new Date().toISOString(), anterior, novo: campos });
    const r = await gravar(ctx, { ...campos, ...completar }, (estado, causa) => falhasOs.registrar({ acao: 'trocar endereço', estado, contrato, usuario: usuario.usuario, causa }));
    salvar({ ...troca, estado: r.estado });
    if (mesma && r.estado === 'confirmada') salvar({ ...mesma, estado: 'substituida' });
    return { ...r, anterior: await legivel(anterior) };
  });
}

async function desfazer(contrato, corpo, usuario, token) {
  return comTrava(contrato, corpo, token, async (ctx) => {
    const troca = paraDesfazer(contrato, ctx);
    if (!troca) throw erro('Não há troca para desfazer, ou o endereço já foi alterado depois. Confira o cadastro.', 409);
    const r = await gravar(ctx, troca.anterior, (estado, causa) => falhasOs.registrar({ acao: 'voltar endereço', estado, contrato, usuario: usuario.usuario, causa }));
    if (r.estado === 'confirmada') salvar({ ...troca, estado: 'desfeita', desfeitaPor: usuario.usuario, desfeitaEm: new Date().toISOString() });
    return r;
  });
}

function restaurarSimuladas() {
  if (config.usarIxc) return;
  for (const { dados } of abrir().prepare("SELECT dados FROM trocas_endereco WHERE modo='mock' AND estado='confirmada' ORDER BY id").all()) {
    const t = JSON.parse(dados);
    servicos.fonte.atualizarEnderecoSimulado(t.tabela, t.alvo, t.novo);
  }
}

module.exports = { situacao, conferirCidade, conferir, trocar, desfazer, restaurarSimuladas };
