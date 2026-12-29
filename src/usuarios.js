// Usuários, perfis e sessões do painel.
// Os usuários ficam em dados/usuarios.json (senha só como hash scrypt, token do IXC criptografado). As sessões ficam só na memória:
// reiniciar o painel pede login de novo a todos.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const acesso = require('./acesso-ixc');

const ARQUIVO = path.join(__dirname, '..', 'dados', 'usuarios.json');
const FOTOS = path.join(__dirname, '..', 'dados', 'fotos');
const PERFIS = { atendente: 'Atendente', suporte: 'Suporte/NOC', admin: 'Administrador' };
const PODE = {
  incidentes: ['suporte', 'admin'],
  gravar: ['suporte', 'admin'], // liberar e gravar ONU
  admin: ['admin'], // usuários, pausa da gravação, histórico de todos, depuração
};
const DURACAO_SESSAO = 12 * 60 * 60 * 1000; // um turno
const MAX_FALHAS = 5;
const BLOQUEIO = 5 * 60 * 1000;

const recusar = (msg, status = 400) => Object.assign(new Error(msg), { status });
const sessoes = new Map(); // token → { usuario, expira }
const falhas = new Map(); // usuario → { n, ate }
let usuarios = carregar();

function carregar() {
  try {
    const lista = JSON.parse(fs.readFileSync(ARQUIVO, 'utf8'));
    if (!Array.isArray(lista)) throw new Error('formato inesperado');
    return lista;
  } catch (e) {
    if (e.code === 'ENOENT') return [];
    // Arquivo estragado: não apaga nem sobrescreve, para não perder os usuários
    throw new Error(`Não consegui ler ${ARQUIVO}: ${e.message}. Corrija ou restaure o backup.`);
  }
}

// Grava num arquivo temporário e troca: uma queda de energia não deixa o arquivo pela metade
function salvar() {
  fs.mkdirSync(path.dirname(ARQUIVO), { recursive: true, mode: 0o700 });
  const tmp = `${ARQUIVO}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(usuarios, null, 1), { mode: 0o600 });
  fs.renameSync(tmp, ARQUIVO);
}

function hash(senha, sal = crypto.randomBytes(16).toString('hex')) {
  return { sal, hash: crypto.scryptSync(String(senha), sal, 64).toString('hex') };
}

function senhaConfere(u, senha) {
  const esperado = Buffer.from(u.hash, 'hex');
  const veio = crypto.scryptSync(String(senha), u.sal, 64);
  return esperado.length === veio.length && crypto.timingSafeEqual(esperado, veio);
}

// Fácil de ditar por telefone, e o usuário troca no primeiro acesso
function senhaTemporaria() {
  const letras = 'abcdefghjkmnpqrstuvwxyz';
  const sorteio = (n, base) => Array.from(crypto.randomBytes(n), (b) => base[b % base.length]).join('');
  return `jms-${sorteio(4, '23456789')}-${sorteio(4, letras)}`;
}

const normalizar = (u) => String(u || '').trim().toLowerCase();
const achar = (usuario) => usuarios.find((u) => u.usuario === normalizar(usuario));
const tokenDe = (u) => (u?.tokenIxc ? acesso.decifrar(u.tokenIxc, u.usuario) : '');
const publico = (u) => ({ usuario: u.usuario, nome: u.nome, perfil: u.perfil, perfilNome: PERFIS[u.perfil], ativo: u.ativo, trocarSenha: Boolean(u.trocarSenha), foto: u.foto || null, criadoEm: u.criadoEm, ultimoAcesso: u.ultimoAcesso || null, temToken: Boolean(tokenDe(u)) });
const pode = (u, acao) => Boolean(u && PODE[acao]?.includes(u.perfil));

function validarUsuario(usuario) {
  if (!/^[a-z0-9._-]{3,30}$/.test(usuario)) throw recusar('Usuário: de 3 a 30 letras minúsculas, números, ponto, hífen ou sublinhado, sem espaço');
}
function validarNome(nome) {
  const n = String(nome || '').trim().replace(/\s+/g, ' ');
  if (n.length < 2 || n.length > 60) throw recusar('Nome: de 2 a 60 caracteres');
  return n;
}
function validarPerfil(perfil) {
  if (!PERFIS[perfil]) throw recusar('Perfil inválido');
  return perfil;
}
function validarSenha(senha, u) {
  const s = String(senha || '');
  if (s.length < 8) throw recusar('A senha precisa ter pelo menos 8 caracteres');
  if (s.length > 200) throw recusar('Senha longa demais');
  if (u && normalizar(s) === u.usuario) throw recusar('A senha não pode ser igual ao usuário');
  return s;
}

const existeAlgum = () => usuarios.length > 0;

function novo({ usuario, nome, perfil, senha, trocarSenha }) {
  const u = normalizar(usuario);
  validarUsuario(u);
  if (achar(u)) throw recusar('Já existe um usuário com esse nome');
  return { usuario: u, nome: validarNome(nome), perfil: validarPerfil(perfil), ativo: true, trocarSenha, ...hash(senha), criadoEm: new Date().toISOString() };
}

// Só quando ainda não há ninguém: quem cria vira Administrador
function criarPrimeiro({ usuario, nome, senha }) {
  if (existeAlgum()) throw recusar('O primeiro acesso já foi feito. Entre com o seu usuário.', 403);
  const u = novo({ usuario, nome, perfil: 'admin', senha: 'temporaria', trocarSenha: false });
  Object.assign(u, hash(validarSenha(senha, u)));
  usuarios.push(u);
  salvar();
  return entrarSemSenha(u);
}

function entrarSemSenha(u) {
  const token = crypto.randomBytes(32).toString('base64url');
  sessoes.set(token, { usuario: u.usuario, expira: Date.now() + DURACAO_SESSAO, consultas: new Map() });
  u.ultimoAcesso = new Date().toISOString();
  salvar();
  return { token, usuario: publico(u) };
}

function entrar(usuario, senha) {
  const nome = normalizar(usuario).slice(0, 60);
  const f = falhas.get(nome) || { n: 0, ate: 0 };
  if (f.ate > Date.now()) throw recusar(`Muitas tentativas erradas. Tente de novo em ${Math.ceil((f.ate - Date.now()) / 60000)} minuto(s).`, 429);
  const u = achar(nome);
  // Mesmo sem o usuário, calcula um hash: a resposta demora igual e não revela quem existe
  const ok = u ? senhaConfere(u, senha) : (hash(senha), false);
  if (!ok || !u.ativo) {
    const n = (f.ate ? 0 : f.n) + 1; // bloqueio vencido: recomeça a contar
    if (falhas.size > 1000) falhas.clear();
    falhas.set(nome, n >= MAX_FALHAS ? { n: 0, ate: Date.now() + BLOQUEIO } : { n, ate: 0 });
    throw recusar(ok && !u.ativo ? 'Este usuário está desativado. Fale com o administrador.' : 'Usuário ou senha incorretos', 401);
  }
  falhas.delete(nome);
  return entrarSemSenha(u);
}

function sair(token) { sessoes.delete(token); }

// Usuário da sessão, sempre relido da lista: desativar ou mudar o perfil vale na hora
function daSessao(token) {
  const s = token && sessoes.get(token);
  if (!s) return null;
  const u = achar(s.usuario);
  if (s.expira < Date.now() || !u || !u.ativo) { sessoes.delete(token); return null; }
  return publico(u);
}

// Cada sessão guarda somente os identificadores autorizados durante as consultas.
function registrarConsulta(token, idCliente, contratos) {
  if (!daSessao(token)) throw recusar('Sua sessão terminou. Entre novamente.', 401);
  const consultas = sessoes.get(token).consultas;
  consultas.set(String(idCliente), { contratos: new Set(contratos.map((c) => String(c.id))), boletos: new Map() });
}

function exigirConsulta(token, tipo, id, idCliente) {
  if (!daSessao(token)) throw Object.assign(recusar('Sua sessão terminou. Entre de novo.', 401), { sessao: false });
  const consultas = sessoes.get(token)?.consultas;
  const chave = String(id);
  const candidatas = idCliente === undefined ? consultas?.values() : [consultas?.get(String(idCliente))];
  const permitida = consultas && (tipo === 'cliente' ? consultas.has(chave) : [...candidatas].some((c) => c && (
    tipo === 'contrato' ? c.contratos.has(chave) : [...c.boletos.values()].some((ids) => ids.has(chave)))));
  if (!permitida) throw Object.assign(recusar('Confirme a identidade do cliente antes desta consulta.', 403), { identificacaoNecessaria: true });
}

function registrarBoletos(token, idContrato, financeiro) {
  exigirConsulta(token, 'contrato', idContrato);
  const contrato = String(idContrato);
  for (const c of sessoes.get(token)?.consultas.values() || []) {
    if (c.contratos.has(contrato)) c.boletos.set(contrato, new Set(financeiro.abertos.map((b) => String(b.id))));
  }
}

function revogarConsulta(token, idCliente) {
  sessoes.get(token)?.consultas.delete(String(idCliente));
}

function encerrarSessoesDe(usuario, exceto) {
  for (const [t, s] of sessoes) if (s.usuario === usuario && t !== exceto) sessoes.delete(t);
}

function trocarSenha(usuario, atual, nova, token) {
  const u = achar(usuario);
  if (!u || !senhaConfere(u, atual)) throw recusar('A senha atual está errada');
  if (atual === nova) throw recusar('A senha nova precisa ser diferente da atual');
  Object.assign(u, hash(validarSenha(nova, u)), { trocarSenha: false });
  salvar();
  encerrarSessoesDe(u.usuario, token); // outras abas e computadores precisam entrar de novo
  return publico(u);
}

// ---------- o próprio perfil ----------
// O navegador já manda a foto cortada e reduzida, sempre em JPEG
const MAX_FOTO = 60 * 1024;
const arquivoFoto = (u) => path.join(FOTOS, `${u.usuario}.jpg`);

function lerFoto(base64) {
  const b = typeof base64 === 'string' && /^[A-Za-z0-9+/]+={0,2}$/.test(base64) ? Buffer.from(base64, 'base64') : null;
  if (!b || b.length < 100 || b.readUIntBE(0, 3) !== 0xffd8ff) throw recusar('Foto inválida. Escolha outra imagem.');
  if (b.length > MAX_FOTO) throw recusar('Foto grande demais. Escolha outra imagem.');
  return b;
}

// Nome e foto são da própria pessoa. Usuário e perfil de acesso só o administrador muda
// foto: imagem em base64, null para tirar, ausente para manter
function mudarPerfil(usuario, { nome, foto }) {
  const u = achar(usuario);
  const novoNome = nome === undefined ? u.nome : validarNome(nome);
  const imagem = foto ? lerFoto(foto) : null;
  if (imagem) {
    fs.mkdirSync(FOTOS, { recursive: true, mode: 0o700 });
    fs.writeFileSync(`${arquivoFoto(u)}.tmp`, imagem, { mode: 0o600 });
    fs.renameSync(`${arquivoFoto(u)}.tmp`, arquivoFoto(u));
    u.foto = Date.now(); // muda o endereço da imagem, para o navegador não mostrar a antiga
  } else if (foto === null) {
    fs.rmSync(arquivoFoto(u), { force: true });
    delete u.foto;
  }
  u.nome = novoNome;
  salvar();
  return publico(u);
}

function fotoDe(usuario) {
  const u = achar(usuario);
  if (!u?.foto) return null;
  try { return fs.readFileSync(arquivoFoto(u)); } catch { return null; }
}

// ---------- administração ----------
// O número do usuário no IXC ajuda a ver se o token é da pessoa certa. O token em si nunca sai daqui
const listar = () => usuarios.map((u) => ({ ...publico(u), idIxc: tokenDe(u).split(':')[0], tokenIlegivel: Boolean(u.tokenIxc && !tokenDe(u)) })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

function criar(dados) {
  const senha = senhaTemporaria();
  const u = novo({ ...dados, senha, trocarSenha: true });
  usuarios.push(u);
  salvar();
  return { usuario: publico(u), senhaTemporaria: senha };
}

// Confere o que dá sem o IXC. Um usuário do IXC por pessoa: é o que faz o histórico sair no nome certo
function validarToken(token, usuario) {
  const t = String(token || '').trim();
  if (!acesso.chavePronta()) throw recusar('Falta a CHAVE_TOKENS no .env. Veja o aviso no alto da tela de usuários.', 409);
  if (!acesso.FORMATO.test(t)) throw recusar('Token do IXC inválido. Copie inteiro, com o número e os dois-pontos, como 76:a1b2c3…');
  const dono = usuarios.find((x) => x.usuario !== normalizar(usuario) && tokenDe(x).split(':')[0] === t.split(':')[0]);
  if (dono) throw recusar(`Este token é do mesmo usuário do IXC já cadastrado para ${dono.nome}. Cada pessoa precisa do próprio.`);
  return t;
}
function guardarToken(alvo, token) {
  const u = achar(alvo);
  if (!u) throw recusar('Usuário não encontrado', 404);
  if (token === null) delete u.tokenIxc; else u.tokenIxc = acesso.cifrar(validarToken(token, u.usuario), u.usuario);
  salvar();
  return publico(u);
}
const tokenIxc = (usuario) => tokenDe(achar(usuario));

function alterar(quem, alvo, mudancas) {
  const u = achar(alvo);
  if (!u) throw recusar('Usuário não encontrado', 404);
  const proprio = u.usuario === quem.usuario;
  if (proprio && (('ativo' in mudancas && !mudancas.ativo) || ('perfil' in mudancas && mudancas.perfil !== u.perfil))) {
    throw recusar('Você não pode desativar nem mudar o seu próprio perfil. Peça a outro administrador.');
  }
  let senha;
  if ('nome' in mudancas) u.nome = validarNome(mudancas.nome);
  if ('perfil' in mudancas) u.perfil = validarPerfil(mudancas.perfil);
  if ('ativo' in mudancas) u.ativo = mudancas.ativo === true;
  if (mudancas.redefinirSenha === true) {
    senha = senhaTemporaria();
    Object.assign(u, hash(senha), { trocarSenha: true });
    falhas.delete(u.usuario);
  }
  salvar();
  if (!u.ativo || senha) encerrarSessoesDe(u.usuario);
  return { usuario: publico(u), ...(senha ? { senhaTemporaria: senha } : {}) };
}

// Para quando o único administrador esquece a senha:  node src/usuarios.js senha <usuario>
// Feche o painel antes: aberto, ele guardaria por cima a lista antiga.
if (require.main === module) {
  const [cmd, alvo] = process.argv.slice(2);
  const u = cmd === 'senha' && achar(alvo);
  if (!u) {
    console.log('Uso (com o painel fechado): node src/usuarios.js senha <usuario>');
    console.log(`Usuários: ${usuarios.map((x) => x.usuario).join(', ') || 'nenhum'}`);
    process.exit(1);
  }
  const senha = senhaTemporaria();
  Object.assign(u, hash(senha), { trocarSenha: true, ativo: true });
  salvar();
  console.log(`Senha temporária de ${u.usuario}: ${senha}`);
  console.log('Abra o painel e entre com ela. A senha será trocada no primeiro acesso.');
}

module.exports = { PERFIS, pode, existeAlgum, criarPrimeiro, entrar, sair, daSessao, registrarConsulta, exigirConsulta, registrarBoletos, revogarConsulta, trocarSenha, mudarPerfil, fotoDe, listar, criar, alterar, validarToken, guardarToken, tokenIxc };
