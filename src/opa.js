// Confere no Opa Suite se o protocolo digitado existe e se é do mesmo cliente. Só consulta (GET):
// não lê mensagens, não envia e não altera nada. Documentação: https://api.opasuite.com.br/
const https = require('https');
const http = require('http');
const config = require('./env');
const { clientePorId } = require('./servicos');

const LIMITE_RESPOSTA = 2 * 1024 * 1024;
const soNumeros = (v) => String(v || '').replace(/\D/g, '');
const falha = (msg, status = 502) => Object.assign(new Error(msg), { status });

// Atendimentos inventados, para o modo simulado
const SIMULADOS = [
  { _id: 'a1', protocolo: 'OPA2026001', status: 'F', date: '2026-12-20T13:10:00.000Z', id_cliente: { cpf_cnpj: '12345678900' } },
  { _id: 'a2', protocolo: 'OPA2026002', status: 'EA', date: '2026-12-21T17:40:00.000Z', id_cliente: { cpf_cnpj: '98765432100' } },
  { _id: 'a3', protocolo: 'OPA2026003', status: 'F', date: '2026-12-22T11:05:00.000Z', id_cliente: null },
];

const disponivel = () => !config.usarIxc || Boolean(config.opaUrl && config.opaToken);

function enderecoSeguro() {
  let url;
  try { url = new URL(config.opaUrl); } catch { throw falha('OPA_BASE_URL está inválido no .env. Avise o administrador.'); }
  const local = ['localhost', '127.0.0.1'].includes(url.hostname);
  // Sem https a chave viajaria aberta pela rede
  if (url.protocol !== 'https:' && !(local && url.protocol === 'http:')) throw falha('OPA_BASE_URL precisa começar com https://. Avise o administrador.');
  return url;
}

function consultar(caminho, corpo) {
  return new Promise((resolve, reject) => {
    const base = enderecoSeguro();
    const dados = corpo ? JSON.stringify(corpo) : '';
    const req = (base.protocol === 'http:' ? http : https).request({
      method: 'GET', hostname: base.hostname, port: base.port || undefined, path: `${base.pathname.replace(/\/+$/, '')}/api/v1/${caminho}`, timeout: 8000,
      headers: { Authorization: `Bearer ${config.opaToken}`, 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(dados) },
    }, (res) => {
      const partes = []; let tamanho = 0;
      res.on('data', (c) => { tamanho += c.length; if (tamanho > LIMITE_RESPOSTA) return req.destroy(falha('O Opa devolveu uma resposta grande demais.')); partes.push(c); });
      res.on('end', () => {
        // O corpo da resposta não vai para a mensagem de erro: pode ter dados de cliente
        if (res.statusCode === 404) return resolve(null);
        if ([401, 403].includes(res.statusCode)) return reject(falha('O Opa recusou a chave de acesso. Avise o administrador.'));
        if (res.statusCode !== 200) return reject(falha(`O Opa respondeu com erro (HTTP ${res.statusCode}).`));
        try { resolve(JSON.parse(Buffer.concat(partes).toString('utf8')).data ?? null); } catch { reject(falha('O Opa devolveu uma resposta que não entendi.')); }
      });
    });
    req.on('timeout', () => req.destroy(falha('O Opa demorou para responder.')));
    req.on('error', (e) => reject(e.status ? e : falha(`Não consegui falar com o Opa (${e.code || 'sem conexão'}).`)));
    req.end(dados);
  });
}

async function buscarPorProtocolo(protocolo) {
  const igual = (a) => String(a?.protocolo || '').toUpperCase() === protocolo.toUpperCase();
  if (!config.usarIxc) {
    if (/^ERRO$/i.test(protocolo)) throw falha('O Opa demorou para responder.');
    return SIMULADOS.filter(igual);
  }
  const r = await consultar('atendimento', { filter: { protocolo }, options: { limit: 5 } });
  // Só vale o protocolo exato, mesmo que o Opa devolva parecidos
  const achados = (Array.isArray(r) ? r : []).filter((a) => igual(a) && /^\w{1,40}$/.test(a._id || '')).slice(0, 3);
  // A lista traz só o código do cliente; o atendimento completo traz o CPF
  return Promise.all(achados.map(async (a) => ({ ...a, ...((await consultar(`atendimento/${a._id}`)) || {}) })));
}

// situacao: ok | outro (é de outro cliente) | semCpf (existe, mas não deu para comparar) | naoAchou
// CPF e nome nunca saem daqui
async function conferirProtocolo(digitado, idCliente) {
  const protocolo = digitado.replace(/^opa/i, 'OPA'); // o Opa grava em maiúsculas
  if (!/^[\w./-]{3,40}$/.test(protocolo)) throw falha('Digite o protocolo do Opa: letras, números, ponto, barra e traço.', 400);
  if (!disponivel()) throw falha('O Opa Suite não está configurado neste painel.', 400);
  const [achados, cliente] = await Promise.all([buscarPorProtocolo(protocolo), idCliente ? clientePorId(idCliente).catch(() => null) : null]);
  if (!achados.length) return { situacao: 'naoAchou' };
  const documento = soNumeros(cliente?.cnpj_cpf);
  const doOpa = (a) => soNumeros(a.id_cliente?.cpf_cnpj);
  const mesmo = documento && achados.find((a) => doOpa(a) === documento);
  const semCpf = achados.find((a) => !doOpa(a));
  const escolhido = mesmo || (documento ? semCpf : achados[0]);
  if (!escolhido) return { situacao: 'outro' };
  return { situacao: mesmo ? 'ok' : 'semCpf', data: escolhido.date || '', statusTexto: { F: 'Finalizado', EA: 'Em atendimento' }[escolhido.status] || '' };
}

module.exports = { conferirProtocolo, disponivel };
