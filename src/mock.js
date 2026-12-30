// Dados simulados no mesmo formato (nomes de campos) que o IXC devolve.
// Usados quando MODO=mock no .env.

const hoje = new Date();
const dia = (n) => {
  const d = new Date(hoje);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};
const dataHora = (n, h = '20:15:00') => `${dia(n)} ${h}`;

const clientes = [
  {
    id: '1501', razao: 'Mariana Souza', fantasia: '', cnpj_cpf: '123.456.789-00', tipo_pessoa: 'F', Sexo: 'F',
    fone: '(11) 3333-4444', telefone_celular: '(11) 98888-7777', whatsapp: '(11) 98888-7777',
    email: 'mariana@example.com', endereco: 'Rua das Flores', numero: '120', complemento: '',
    bairro: 'Centro', cep: '06010-000', cidade: '3653', uf: '4', ativo: 'S',
  },
  {
    id: '1502', razao: 'Carlos Pereira', fantasia: '', cnpj_cpf: '987.654.321-00', tipo_pessoa: 'F', Sexo: '', // sem gênero e WhatsApp: a troca de endereço pede os dois
    fone: '', telefone_celular: '(11) 97777-1111', whatsapp: '',
    email: 'carlos@example.com', endereco: 'Av. Brasil', numero: '900', complemento: 'Ap 12',
    bairro: 'Km 18', cep: '06190-000', cidade: '3653', uf: '4', ativo: 'S',
  },
  {
    id: '1503', razao: 'Paula Ramos', fantasia: '', cnpj_cpf: '111.222.333-44', tipo_pessoa: 'F', Sexo: 'F',
    fone: '', telefone_celular: '(11) 96666-2222', whatsapp: '(11) 96666-2222',
    email: 'paula@example.com', endereco: 'Rua das Palmeiras', numero: '10', complemento: '',
    bairro: 'Centro', cep: '06010-000', cidade: '3653', uf: '4', ativo: 'S',
  },
  {
    id: '1504', razao: 'Rita Lima', fantasia: '', cnpj_cpf: '222.333.444-55', tipo_pessoa: 'F', Sexo: 'F',
    fone: '', telefone_celular: '(11) 95555-3333', whatsapp: '(11) 95555-3333',
    email: 'rita@example.com', endereco: 'Rua do Sol', numero: '20', complemento: '',
    bairro: 'Centro', cep: '06010-000', cidade: '3653', uf: '4', ativo: 'S',
  },
];

const contratos = [
  { id: '1234', id_cliente: '1501', contrato: 'Internet 600 Mega', status: 'A', status_internet: 'A', data_ativacao: '2025-06-10', endereco: 'Rua das Flores', numero: '120', bairro: 'Centro' },
  { id: '1235', id_cliente: '1501', contrato: 'Internet 400 Mega', status: 'A', status_internet: 'A', data_ativacao: '2026-02-01', taxa_instalacao: '100.00', fidelidade: '12', endereco: 'Rua das Acácias', numero: '85', bairro: 'Jardim' },
  { id: '2001', id_cliente: '1502', contrato: 'Internet 400 Mega', status: 'A', status_internet: 'FA', dt_ult_des_bloq_conf: '0000-00-00 00:00:00', desbloqueio_confianca_ativo: 'N', restricao_auto_desbloqueio: 'N', data_ativacao: '2024-11-20', endereco_padrao_cliente: 'S', endereco: '', numero: '', bairro: '' },
  // Congelado no prazo, congelado com o prazo vencido e desativado
  { id: '2101', id_cliente: '1503', contrato: 'Internet 400 Mega', status: 'A', status_internet: 'CM', contrato_suspenso: 'S', data_inicial_suspensao: dia(-30), data_final_suspensao: dia(60), data_ativacao: '2025-03-10', endereco: 'Rua das Palmeiras', numero: '10', bairro: 'Centro' },
  { id: '2102', id_cliente: '1503', contrato: 'Internet 600 Mega', status: 'A', status_internet: 'CM', contrato_suspenso: 'S', data_inicial_suspensao: dia(-100), data_final_suspensao: dia(-10), data_ativacao: '2025-03-10', endereco: 'Rua das Palmeiras', numero: '12', bairro: 'Centro' },
  { id: '2103', id_cliente: '1503', contrato: 'Internet 400 Mega', status: 'I', status_internet: 'D', contrato_suspenso: 'N', data_ativacao: '2024-03-10', endereco: 'Rua das Palmeiras', numero: '14', bairro: 'Centro' },
  // Bloqueados: já usou o desbloqueio de confiança no mês passado, e com restrição do IXC
  { id: '2201', id_cliente: '1504', contrato: 'Internet 400 Mega', status: 'A', status_internet: 'CA', dt_ult_des_bloq_conf: dataHora(-new Date().getDate()), desbloqueio_confianca_ativo: 'N', restricao_auto_desbloqueio: 'N', data_ativacao: '2025-03-10', endereco: 'Rua do Sol', numero: '20', bairro: 'Centro' },
  { id: '2202', id_cliente: '1504', contrato: 'Internet 600 Mega', status: 'A', status_internet: 'CA', dt_ult_des_bloq_conf: '0000-00-00 00:00:00', desbloqueio_confianca_ativo: 'N', restricao_auto_desbloqueio: 'S', data_ativacao: '2025-03-10', endereco: 'Rua do Sol', numero: '22', bairro: 'Centro' },
];

const logins = [
  { id: '3001', id_cliente: '1501', id_contrato: '1234', login: 'mariana.souza', online: 'S', ip: '100.64.10.21', mac: 'AA:BB:CC:00:11:22', ativo: 'S', ultima_conexao_inicial: dataHora(-2, '08:01:10') },
  { id: '3002', id_cliente: '1501', id_contrato: '1235', login: 'mariana.acacias', online: 'N', ip: '', mac: 'AA:BB:CC:00:11:33', ativo: 'S', ultima_conexao_final: dataHora(0, '07:42:00') },
  { id: '3003', id_cliente: '1502', id_contrato: '2001', login: 'carlos.pereira', online: 'S', ip: '100.64.10.40', mac: 'AA:BB:CC:00:22:44', ativo: 'S', ultima_conexao_inicial: dataHora(-1, '10:00:00') },
  { id: '3004', id_cliente: '1503', id_contrato: '2101', login: 'paula.ramos', online: 'N', ip: '', ativo: 'S', ultima_conexao_final: dataHora(-30, '10:00:00') },
  { id: '3005', id_cliente: '1503', id_contrato: '2102', login: 'paula.palmeiras', online: 'N', ip: '', ativo: 'S', ultima_conexao_final: dataHora(-100, '10:00:00') },
];

const fibra = [
  { id: '4001', id_login: '3001', sinal_rx: '-19.39', sinal_tx: '-21.37', causa_ultima_queda: '-', mac: 'ZTEG00112233', data_sinal: dataHora(0, '09:00:00') },
  { id: '4002', id_login: '3002', sinal_rx: '0', sinal_tx: '0', mac: 'ZTEG00112244', data_sinal: dataHora(-1, '07:40:00'), causa_ultima_queda: 'LOSi' },
  { id: '4003', id_login: '3003', sinal_rx: '-28.60', sinal_tx: '-30.10', mac: 'ZTEG00112255', data_sinal: dataHora(0, '09:00:00') },
];

// ONUs vizinhas, para sugerir VLAN, perfil e caixa da PON 0/1/7 da OLT 1
[['4101', '100', '21', '138', '1'], ['4102', '100', '21', '138', '2'], ['4103', '100', '22', '139', '1'], ['4104', '200', '21', '138', '4']]
  .forEach(([id, vlan, idPerfil, caixa, porta]) => fibra.push({
    id, id_login: `9${id}`, id_projeto: '3', id_transmissor: '1', ponid: '0/1/7', vlan, id_perfil: idPerfil, id_caixa_ftth: caixa, porta_ftth: porta, onu_tipo: 'XC220-G3', mac: `54504C47${id}0000`,
  }));

// O login 3001 já tem ONU instalada (caso de troca de equipamento)
Object.assign(fibra[0], { ponid: '0/1/7', id_perfil: '21', vlan: '100', onu_numero: '33', id_projeto: '5', id_transmissor: '1', id_caixa_ftth: '139', porta_ftth: '7' });

// ONU de número 0 (a primeira da PON). Na mesma PON, a primeira tentativa de autorizar falha
Object.assign(fibra[2], { id_transmissor: '1', ponid: '0/2/13', onu_numero: '0', vlan: '100', id_perfil: '21', id_projeto: '3' });

// Cenário simulado de ocorrência na PON do contrato 1235: cinco vizinhos offline e um online.
Object.assign(fibra[1], { id_transmissor: '2', ponid: '0/2/3', id_caixa_ftth: '201', porta_ftth: '1' });
for (let i = 1; i <= 6; i++) {
  const login = String(97000 + i);
  const contrato = String(87000 + i);
  logins.push({ id: login, id_cliente: '0', id_contrato: contrato, login: `simulado.incidente.${i}`, online: i === 6 ? 'S' : 'N', ativo: 'S' });
  contratos.push({ id: contrato, id_cliente: '0', contrato: 'Internet simulada', status: 'A', status_internet: 'A' });
  fibra.push({ id: String(4700 + i), id_login: login, id_transmissor: '2', ponid: '0/2/3', id_caixa_ftth: '201', porta_ftth: String(i + 1) });
}

// Donos das portas vizinhas, para a lista de portas da caixa
[['4101', 'estela.assis', 'A'], ['4102', 'fly.anhanguera', 'A'], ['4103', 'rua.acacias', 'A'], ['4104', 'opus.medical', 'P']].forEach(([id, login, status]) => {
  logins.push({ id: `9${id}`, id_cliente: '1502', id_contrato: `8${id}`, login, online: 'S', ativo: 'S' });
  contratos.push({ id: `8${id}`, id_cliente: '0', contrato: 'Internet 400 Mega', status, status_internet: 'A' });
  fibra.find((f) => f.id === id).nome = login;
});
// Login com porta reservada na caixa, ainda sem ONU
logins.push({ id: '94199', id_cliente: '1502', id_contrato: '84101', login: 'reserva.sem.onu', online: 'N', ativo: 'S', id_caixa_ftth: '138', ftth_porta: '6' });

for (let i = 1; i <= 15; i++) logins.push({ id: String(95000 + i), id_cliente: '1502', id_contrato: '2001', login: `ana.maria${i}`, online: 'S', ativo: 'S' });
logins.push({ id: '95200', id_cliente: '1502', id_contrato: '2001', login: 'teste.jms', online: 'N', ativo: 'S' });
logins.push({ id: '95100', id_cliente: '1502', id_contrato: '2001', login: 'mariaperoba', online: 'N', ativo: 'S' });

const projetos = [{ id: '3', nome: 'Osasco Centro' }, { id: '5', nome: 'Osasco Norte' }];
const perfis = [
  { id: '21', nome: 'Huawei - Router PPPoE', fabricante_modelo: 'HUAWEI', comando: 'nao-precisa-sair' },
  { id: '22', nome: '9.1-ROTEADA 600 MEGAS', fabricante_modelo: 'HUAWEI', comando: 'nao-precisa-sair' },
  { id: '30', nome: 'ZTE - Router', fabricante_modelo: 'ZTE', comando: 'nao-precisa-sair' },
];
const caixas = [
  { id: '138', id_projeto: '3', descricao: 'CTO 138 - Rua das Flores', capacidade: '8', id_transmissor: '1' },
  { id: '139', id_projeto: '5', descricao: 'CTO 139 - Rua das Acácias', capacidade: '16', id_transmissor: '1' },
  { id: '140', id_projeto: '3', descricao: 'CTO 140 - Av. Brasil', capacidade: '', id_transmissor: '1' },
  { id: '900', id_projeto: '3', descricao: 'CTO 1380 - Rua Nova', capacidade: '8', id_transmissor: '1' },
  { id: '201', id_projeto: '3', descricao: 'CTO 201 - Km 18', capacidade: '8', id_transmissor: '2' },
];

// Localização das caixas, para a consulta de cobertura. A 902 está cheia; a 140 fica sem localização.
Object.assign(caixas[0], { latitude: '-23.532900', longitude: '-46.791700' });
Object.assign(caixas[1], { latitude: '-23.534200', longitude: '-46.791700' });
Object.assign(caixas[3], { latitude: '-23.531000', longitude: '-46.793500' });
Object.assign(caixas[4], { latitude: '-23.520000', longitude: '-46.760000' });
caixas.push({ id: '902', id_projeto: '3', descricao: 'CTO 902 - Rua Cheia', capacidade: '2', id_transmissor: '2', latitude: '-23.560000', longitude: '-46.820000' });
['1', '2'].forEach((porta) => fibra.push({ id: `490${porta}`, id_login: '0', id_caixa_ftth: '902', porta_ftth: porta }));

// CEP dos contratos, para a consulta de cobertura: 06030-000 tem a caixa cheia e 06040-000 cobre uma área grande
contratos.find((c) => c.id === '1234').cep = '06010-000';
contratos.find((c) => c.id === '1235').cep = '06020-000';
[['84901', '06030-000', '902'], ['84902', '06040-000', '902'], ['84903', '06040-000', '900']].forEach(([id, cep, caixa]) => {
  contratos.push({ id, id_cliente: '0', contrato: 'Internet simulada', status: 'I', status_internet: 'D', endereco: 'Rua simulada', numero: '1', cep });
  logins.push({ id: `9${id}`, id_cliente: '0', id_contrato: id, login: `cep.${id}`, online: 'N', ativo: 'N', id_caixa_ftth: caixa });
});

// Caixas com o padrão de nome da JMS
for (let cb = 1; cb <= 3; cb++) for (let sp = 1; sp <= 8; sp++) caixas.push({ id: String(500 + cb * 10 + sp), id_projeto: '3', descricao: `CB0${cb}-SP0${sp}`, capacidade: '8', id_transmissor: '1' });

function sessoes(username, quantidade, causa) {
  return Array.from({ length: quantidade }, (_, i) => ({
    radacctid: `${username}-${i}`,
    username,
    acctstarttime: dataHora(-i - 1, '19:30:00'),
    acctstoptime: dataHora(-i - 1, '21:05:00'),
    acctterminatecause: i % 3 === 0 ? 'User-Request' : causa,
  }));
}

const radacct = [
  ...sessoes('mariana.souza', 8, 'Lost-Carrier'),
  ...sessoes('mariana.acacias', 38, 'Lost-Carrier'),
  ...sessoes('carlos.pereira', 3, 'User-Request'),
];

const areceber = [
  { id: '9001', id_contrato: '1234', id_cliente: '1501', data_vencimento: dia(-60), valor: '119.90', valor_aberto: '0.00', status: 'R', linha_digitavel: '', pagamento_data: dia(-58) },
  { id: '9002', id_contrato: '1234', id_cliente: '1501', data_vencimento: dia(-30), valor: '119.90', valor_aberto: '0.00', status: 'R', linha_digitavel: '' },
  { id: '9003', id_contrato: '1234', id_cliente: '1501', data_inicial: dia(-23), data_final: dia(7), data_vencimento: dia(8), valor: '119.90', valor_aberto: '119.90', status: 'A', linha_digitavel: '23790.00009 00000.000003 00000.000000 1 00000000011990' },
  { id: '9101', id_contrato: '2001', id_cliente: '1502', data_vencimento: dia(-35), valor: '99.90', valor_aberto: '99.90', status: 'A', linha_digitavel: '23790.00009 00000.000003 00000.000000 2 00000000009990' },
  { id: '9102', id_contrato: '2001', id_cliente: '1502', data_vencimento: dia(-5), valor: '99.90', valor_aberto: '99.90', status: 'A', linha_digitavel: '23790.00009 00000.000003 00000.000000 3 00000000009990' },
  { id: '9103', id_contrato: '2001', id_cliente: '1502', data_inicial: dia(-5), data_final: dia(24), data_vencimento: dia(25), valor: '99.90', valor_aberto: '99.90', status: 'A', linha_digitavel: '23790.00009 00000.000003 00000.000000 4 00000000009990' },
  { id: '9201', id_contrato: '2201', id_cliente: '1504', data_vencimento: dia(-20), valor: '99.90', valor_aberto: '99.90', status: 'A', linha_digitavel: '' },
  { id: '9202', id_contrato: '2202', id_cliente: '1504', data_vencimento: dia(-20), valor: '119.90', valor_aberto: '119.90', status: 'A', linha_digitavel: '' },
];

const os = [
  { id: '7001', id_cliente: '1501', id_login: '3002', id_assunto: '12', status: 'AG', id_tecnico: '20', mensagem: 'Sem conexão — verificar fibra', data_abertura: dataHora(0, '08:10:00'), data_agenda: dataHora(1, '09:00:00') },
  { id: '7002', id_cliente: '1501', id_login: '3001', id_assunto: '20', status: 'A', mensagem: 'Cliente pediu ponto adicional de Wi-Fi', data_abertura: dataHora(-9, '14:00:00'), data_agenda: '0000-00-00 00:00:00' },
  { id: '6901', id_cliente: '1501', id_login: '3001', id_assunto: '20', status: 'F', mensagem: 'Troca de roteador e ajuste do Wi-Fi', data_abertura: dataHora(-4, '09:00:00'), data_fechamento: dataHora(-2, '15:30:00') },
  { id: '6902', id_cliente: '1502', id_login: '3003', id_assunto: '12', status: 'F', mensagem: 'Conector refeito', data_abertura: dataHora(-10, '09:00:00'), data_fechamento: dataHora(-8, '11:00:00') },
];

// Agenda dos técnicos: visitas de hoje, de amanhã e de depois. Uma sem técnico e uma de quem não está na lista
[['20', 0, '09:00', 'F'], ['20', 0, '13:20', 'AG'], ['23', 0, '13:30', 'EX'], ['23', 0, '14:30', 'AG'], ['31', 1, '08:30', 'AG'], ['31', 1, '10:00', 'AG'],
  ['31', 1, '11:30', 'AG'], ['20', 1, '14:00', 'AG'], ['99', 1, '15:00', 'AG'], ['0', 1, '16:00', 'AG'], ['22', 2, '09:30', 'AG']]
  .forEach(([idTecnico, d, hora, status], i) => os.push({ id: String(6800 + i), id_cliente: '0', id_assunto: i % 2 ? '20' : '12', status, id_tecnico: idTecnico, data_abertura: dataHora(-1, '10:00:00'), data_agenda: dataHora(d, `${hora}:00`), data_agenda_final: dataHora(d, `${hora.slice(0, 3)}${hora.endsWith('30') ? '59' : '30'}:00`), bairro: ['Centro', 'Jardim', ''][i % 3], id_login: ['3001', '3002', '3003', '0'][i % 4] }));
const funcionarios = ['1- ALEX PEREIRA', '1.2-FÁBIO LIMA', '1.3-MATEUS DA COSTA', '1.4-ANDRE MARTINS', '1.6-DIONES', '1.8-TIAGO DIAS', '1.9- UALISSON',
  '2.0 WEVERTON MOURA PIAUI', '2.1 MARCELO MARTINS SILVA', '2.2 JENIVAL SOARES SANTOS', '2.3 JOSÉ ROBERTO DE MOURA LUIZ', '4.3 JESSICA MARIA AGENDA']
  .map((funcionario, i) => ({ id: String([18, 19, 20, 21, 23, 25, 26, 27, 28, 29, 31, 141][i]), funcionario }));
funcionarios.push({ id: '22', funcionario: '1.5-TÉCNICO DE APOIO' }, { id: '99', funcionario: 'TÉCNICO TERCEIRIZADO' });

const tickets = [
  { id: '8101', protocolo: '202612230001', id_cliente: '1501', id_assunto: '12', titulo: 'Sem conexão', su_status: 'N', menssagem: 'Cliente relata internet caindo à noite', data_criacao: dataHora(0, '09:20:00') },
  { id: '8102', protocolo: '202612200014', id_cliente: '1502', id_assunto: '20', titulo: 'Wi-Fi fraco', su_status: 'EP', menssagem: 'Sinal fraco no quarto, avaliar repetidor', data_criacao: dataHora(-3, '15:40:00') },
  { id: '8103', protocolo: '202612150007', id_cliente: '1501', id_assunto: '0', titulo: 'Dúvida na fatura', su_status: 'P', menssagem: 'Aguardando retorno do financeiro', data_criacao: dataHora(-8, '10:05:00') },
  { id: '8104', protocolo: '202612100003', id_cliente: '1502', id_assunto: '12', titulo: 'Sem conexão', su_status: 'S', menssagem: 'Resolvido', data_criacao: dataHora(-13, '11:00:00') },
];

// Nomes de campo supostos: a documentação do IXC não descreve o retorno desta tabela
const onusPendentes = [
  { id: '51', id_olt: '1', mac: '54504C47AA0001', ponid: '0/1/7', onu_tipo: 'XC220-G3', data: dataHora(0, '08:45:00') },
  { id: '52', id_olt: '2', mac: 'ZTEGAA000002', ponid: '0/2/3', onu_tipo: 'F670L', data: dataHora(0, '09:10:00') },
  { id: '53', id_olt: '1', mac: '54504C47AA0013', ponid: '0/2/13', onu_tipo: 'XC220-G3', data: dataHora(0, '09:20:00') },
];
const olts = [
  { id: '1', descricao: '1° OLT OSASCO', login: 'admin', senha: 'nao-pode-vazar' },
  { id: '2', descricao: '6° OLT PIRITUBA', login: 'admin', senha: 'nao-pode-vazar' },
];

const assuntos = [{ id: '7', assunto: 'Mudança de endereço' }, { id: '12', assunto: 'Reparo - sem conexão' }, { id: '20', assunto: 'Visita técnica - Wi-Fi' }, { id: '27', assunto: 'Troca de equipamento' }, { id: '133', assunto: 'Verificação de assinatura', tipo: 'A' }, { id: '134', assunto: 'Instalação fibra', tipo: 'A' }];

const tabelas = {
  fh_onu_nao_autorizadas: onusPendentes,
  radpop_radio: olts,
  radpop_radio_cliente_fibra_perfil: perfis,
  rad_caixa_ftth: caixas,
  df_projeto: projetos,
  su_oss_assunto: assuntos,
  uf: [{ id: '4', sigla: 'SP', nome: 'São Paulo' }, { id: '17', sigla: 'MG', nome: 'Minas Gerais' }],
  cidade: [{ id: '3653', nome: 'Osasco', uf: '4' }, { id: '3500', nome: 'Barueri', uf: '4' }, { id: '3828', nome: 'São Paulo', uf: '4' }, { id: '3387', nome: 'Carapicuíba', uf: '4' }],
  cliente: clientes,
  cliente_contrato: contratos,
  radusuarios: logins,
  radpop_radio_cliente_fibra: fibra,
  radacct,
  fn_areceber: areceber,
  funcionarios,
  su_oss_chamado: os,
  su_ticket: tickets,
};

const semAcento = (v) => v.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function comparar(valor, oper, alvo) {
  const v = String(valor ?? '');
  const a = String(alvo ?? '');
  switch (oper) {
    case '=': return v === a;
    case '!=': return v !== a;
    case '>=': return v >= a;
    case '<=': return v <= a;
    case '>': return v > a;
    case '<': return v < a;
    case 'L': return semAcento(v).includes(semAcento(a)); // o IXC também ignora acento
    default: return v === a;
  }
}

async function listar(tabela, { qtype, query, oper = '=', grid = [], rp = 100, page = 1, sortorder = 'desc' } = {}) {
  const base = tabelas[tabela] || [];
  const campo = (qtype || `${tabela}.id`).split('.').pop();
  let res = base.filter((r) => comparar(r[campo], oper, query));
  for (const g of grid) {
    const c = g.TB.split('.').pop();
    res = res.filter((r) => comparar(r[c], g.OP, g.P));
  }
  // O IXC ordena no servidor; aqui basta pelo id, quando é numérico
  if (tabela === 'su_oss_chamado' || tabela === 'su_ticket') res = [...res].sort((a, b) => (sortorder === 'asc' ? a.id - b.id : b.id - a.id));
  if (tabela === 'radusuarios') res = [...res].sort((a, b) => a.login.localeCompare(b.login));
  const inicio = (Number(page) - 1) * Number(rp);
  return { total: res.length, registros: res.slice(inicio, inicio + Number(rp)) };
}

async function getPix(idAreceber) {
  const b = areceber.find((x) => x.id === String(idAreceber));
  if (!b) throw new Error('Boleto não encontrado (mock)');
  return {
    type: 'success',
    pix: { qrCode: { qrcode: `00020101021226MOCKPIXJMS${b.id}5204000053039865406${b.valor_aberto}5802BR5915JMS TELECOM6006OSASCO62070503***6304ABCD` } },
  };
}

async function getBoletoBase64() {
  // PDF mínimo de exemplo
  const pdf = '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 120]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>endobj 4 0 obj<</Length 58>>stream\nBT /F1 14 Tf 20 60 Td (Boleto de exemplo - modo mock) Tj ET\nendstream endobj 5 0 obj<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF';
  return Buffer.from(pdf).toString('base64');
}

async function listarPorGrid(tabela, grid) {
  if (tabela === 'fh_onu_nao_autorizadas') await new Promise((r) => { setTimeout(r, 1500); }); // a OLT demora a responder
  return listar(tabela, { qtype: `${tabela}.id`, query: '', oper: '!=', grid });
}

// Imita as três etapas da autorização, só na memória
let proximoIdFibra = 34900;
const agoraLocal = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace('T', ' ');
async function gravar(metodo, caminho, corpo) {
  if (caminho === 'fh_onu_nao_autorizadas_22396') {
    const o = onusPendentes.find((x) => x.id === corpo.get_id);
    if (!o) return { type: 'error', message: 'ONU não encontrada' };
    const id = String(proximoIdFibra++);
    fibra.push({ id, id_transmissor: o.id_olt, mac: o.mac, ponid: o.ponid, onu_tipo: o.onu_tipo, id_login: '0', onu_numero: '', comandos: '' });
    return { type: 'success', message: 'Registro criado (simulado)', id };
  }
  if (metodo === 'PUT') {
    Object.assign(fibra.find((x) => x.id === caminho.split('/')[1]), corpo);
    return { type: 'success', message: 'Registro atualizado (simulado)' };
  }
  if (caminho === 'botao_excluir_dispositivo_22434') {
    const f = fibra.find((x) => x.id === corpo.id);
    if (f.onu_numero !== '0') f.onu_numero = '';
    const l = logins.find((x) => x.id === f.id_login); if (l) l.online = 'N'; // o cliente cai
    return 'ONU desautorizada com sucesso! Number of ONTs that can be deleted: 1, success: 1 (simulado)';
  }
  if (metodo === 'DELETE') {
    fibra.splice(fibra.findIndex((x) => x.id === caminho.split('/')[1]), 1);
    return { type: 'success', message: 'Registro deletado (simulado)' };
  }
  const nova = fibra.find((x) => x.id === corpo.id);
  if (nova.ponid === '0/2/13') {
    nova.onu_numero = '0';
    if (!nova._tentou) { nova._tentou = true; return 'Falha ao autorizar ONU! OLT-1(config-if-gpon-0/2)# Error: N\uFFFDo foi poss\uFFFDvel encontrar um n\uFFFDmero de ONU dispon\uFFFDvel. Verifique a disponibilidade na OLT.'; }
  } else nova.onu_numero = '52';
  setTimeout(() => Object.assign(logins.find((l) => l.id === nova.id_login), { online: 'S', ultima_conexao_inicial: agoraLocal() }), 3000).unref();
  onusPendentes.splice(onusPendentes.findIndex((x) => x.mac === fibra.find((f) => f.id === corpo.id).mac), 1);
  return { type: 'success', message: 'Dispositivo gravado (simulado)' };
}

async function lerPotencia(idFibra) {
  const f = fibra.find((x) => x.id === String(idFibra));
  Object.assign(f, { sinal_rx: '-19.40', sinal_tx: '-21.90', data_sinal: new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 19).replace('T', ' ') });
  logins.find((l) => l.id === f.id_login).online = 'S';
  return 'ONT optical information (simulado): Rx optical power(dBm) : -19.40; OLT Rx ONT optical power(dBm) : -21.90';
}

function registrarOsSimulada(registro) {
  if (!os.some((x) => String(x.id) === String(registro.id))) os.push({ ...registro });
}

function atualizarOsSimulada(id, campos) {
  const registro = os.find((x) => String(x.id) === String(id));
  if (registro) Object.assign(registro, campos);
}

function atualizarEnderecoSimulado(tabela, id, campos) {
  const registro = tabelas[tabela].find((x) => String(x.id) === String(id));
  if (registro) Object.assign(registro, campos);
}

// Como o IXC: suspende na hora, cancela o boleto do período e gera outro só com os dias usados
function congelarSimulado(id, inicio, fim) {
  Object.assign(contratos.find((x) => x.id === id), { contrato_suspenso: 'S', status_internet: 'CM', data_inicial_suspensao: inicio, data_final_suspensao: fim });
  const dias = (a, b) => Math.round((new Date(b) - new Date(a)) / 86400000);
  const b = areceber.find((x) => x.id_contrato === id && x.status === 'A' && x.data_inicial && x.data_inicial <= inicio && x.data_final >= inicio);
  if (!b) return;
  b.status = 'C';
  const usados = dias(b.data_inicial, inicio); if (!usados) return;
  const valor = (Number(b.valor) * usados / (dias(b.data_inicial, b.data_final) + 1)).toFixed(2);
  areceber.push({ ...b, id: String(Math.max(...areceber.map((x) => Number(x.id))) + 1), status: 'A', valor, valor_aberto: valor, data_final: inicio });
}
const religarSimulado = (id) => Object.assign(contratos.find((x) => x.id === id), { contrato_suspenso: 'N', status_internet: 'A' });
// O dia é o do Brasil, como no IXC
const desbloquearSimulado = (id) => Object.assign(contratos.find((x) => x.id === id), { status_internet: 'A', desbloqueio_confianca_ativo: 'S',
  dt_ult_des_bloq_conf: new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'medium' }).format(new Date()) });

function registrarAtendimentoSimulado(registro) {
  const existente = tickets.find(t => String(t.id) === String(registro.id));
  if (existente) Object.assign(existente, registro);
  else tickets.push({ ...registro });
}

module.exports = { registrarAtendimentoSimulado, listar, gravar, lerPotencia, listarPorGrid, getPix, getBoletoBase64, registrarOsSimulada, atualizarOsSimulada, atualizarEnderecoSimulado, congelarSimulado, religarSimulado, desbloquearSimulado };
