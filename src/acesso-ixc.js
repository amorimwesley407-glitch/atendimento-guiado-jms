// Acesso ao IXC no nome de quem está usando o painel. Cada pedido leva o token da própria pessoa.
// Não existe token geral: sem token no pedido, o IXC não é chamado (src/ixc.js).
const { AsyncLocalStorage } = require('node:async_hooks');
const crypto = require('node:crypto');
const config = require('./env');

const pedido = new AsyncLocalStorage();
const comToken = (token, fazer) => pedido.run({ token: token || '' }, fazer);
const tokenAtual = () => pedido.getStore()?.token || '';

const FORMATO = /^\d{1,9}:[A-Za-z0-9]{20,200}$/;
const TAMANHO_CHAVE = 32;
let chave;
const chavePronta = () => config.chaveTokens.length >= TAMANHO_CHAVE;
const lerChave = () => (chave ??= crypto.scryptSync(config.chaveTokens, 'painel-jms-token-ixc', 32));

// O nome do usuário entra na conta: o token de um não abre se for copiado para outro
function cifrar(token, usuario) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', lerChave(), iv).setAAD(Buffer.from(usuario));
  const dados = Buffer.concat([c.update(token, 'utf8'), c.final()]);
  return `v1.${Buffer.concat([iv, c.getAuthTag(), dados]).toString('base64url')}`;
}

/** Devolve '' se a chave mudou ou o arquivo foi mexido: a pessoa fica sem token, e não com o de outra */
function decifrar(guardado, usuario) {
  if (!guardado?.startsWith('v1.') || !chavePronta()) return '';
  try {
    const b = Buffer.from(guardado.slice(3), 'base64url');
    const d = crypto.createDecipheriv('aes-256-gcm', lerChave(), b.subarray(0, 12)).setAAD(Buffer.from(usuario)).setAuthTag(b.subarray(12, 28));
    return Buffer.concat([d.update(b.subarray(28)), d.final()]).toString('utf8');
  } catch { return ''; }
}

// Linha pronta para o administrador colar no .env
const linhaChave = () => `CHAVE_TOKENS=${crypto.randomBytes(32).toString('hex')}`;

module.exports = { comToken, tokenAtual, FORMATO, chavePronta, cifrar, decifrar, linhaChave };
