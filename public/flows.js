// Árvore de decisão do atendimento guiado.
// Cada tela: id, num, etapa (0 Início · 1 Identificação · 2 Contrato · 3 Motivo · 4 Procedimento · 5 Finalização),
// area, titulo, fala, tipo (opcional, para telas com dados do IXC), info, opcoes [{label, desc, next}],
// checks (todos obrigatórios), campos, botao, next (quando não há opções).
// Para mudar um procedimento, edite este arquivo — não é preciso mexer no restante do código.

window.ETAPAS = ['Início', 'Identificação', 'Contrato', 'Motivo', 'Procedimento', 'Finalização'];

// Tela inicial. "tarefa" precisa ser uma destas: atendimento, consulta, boletos, onus, os, atendimentos, andamento, agenda, dashboard.
// Pode mudar textos e ordem, ou remover itens.
window.MENU = [
  { tarefa: 'atendimento', label: 'Atendimento guiado', desc: 'Roteiro guiado, com falas e procedimentos', destaque: true },
  { tarefa: 'consulta', label: 'Iniciar atendimento', desc: 'Contrato, conexão, sinal da ONU e OS, sem o roteiro' },
  { tarefa: 'andamento', label: 'Em andamento', desc: 'Retornos combinados com o cliente, até finalizar' },
  // conta: true = fica na lista que abre ao clicar no próprio nome, no alto da tela
  { tarefa: 'dashboard', conta: true, label: 'Dashboard operacional', desc: 'Indicadores de atendimento, resolução e retornos' },
  { tarefa: 'incidentes', conta: true, label: 'Monitoramento de infraestrutura', desc: 'Possíveis falhas por OLT, PON ou caixa e acompanhamento' },
  { tarefa: 'agenda', label: 'Agenda dos técnicos', desc: 'Visitas marcadas de cada técnico, por dia' },
  { tarefa: 'boletos', label: 'Segunda via / Pix', desc: 'Boletos em aberto, Pix, linha digitável e PDF' },
  { tarefa: 'atendimentos', label: 'Atendimentos em aberto', desc: 'Atendimentos abertos no IXC, com assunto, status e dias' },
  { tarefa: 'os', label: 'OS em aberto', desc: 'Assunto, status e há quantos dias está aberta' },
  { tarefa: 'onus', label: 'Autorizar ONU', desc: 'Passo a passo: instalação, troca de roteador ou mudança de endereço' },
];

// Regras da cobrança. Multa, juros, suspensão e encerramento: regulamento das ofertas em jmstelecom.net.br (item 1.7, março/2026).
window.REGRAS_COBRANCA = {
  multaPorcento: 2,
  jurosMesPorcento: 1, // proporcional aos dias
  diasSuspensao: 15,
  diasEncerramento: 60,
  diasPrazoSemSupervisor: 0, // 0 = todo prazo precisa do supervisor. A confirmar com a JMS
  descontoSemSupervisorPorcento: 0, // 0 = todo desconto precisa do supervisor. A confirmar com a JMS
  diasDesbloqueio: 3, // desbloqueio de confiança: liberou dia 28, vale até o dia 31
};

// Regras do cancelamento, do regulamento das ofertas em jmstelecom.net.br (itens 1.4, 1.6 e 1.8, março/2026).
// Se o contrato mudar, altere os números aqui: a conta e o texto para o cliente mudam juntos.
window.REGRAS_CANCELAMENTO = {
  mesesFidelidade: 12,
  taxaInstalacao: 400, // taxa sem desconto, em reais. Desconto = taxa - o que o cliente pagou
  taxaComDesconto: 100, // o que paga quem ganhou desconto parcial
  diasUteisEfetivar: 5,
  diasDevolucao: 10,
  multaEquipamento: 500, // não devolvido ou danificado, em reais
};

// Consulta de cobertura (telas 19 e 50). A distância máxima fica em COBERTURA_METROS, no .env.
window.REGRAS_COBERTURA = {
  pedirLocalizacao: 'Para eu confirmar a cobertura, pode me enviar a localização da casa pelo WhatsApp?',
  textoCheia: 'A disponibilidade no local é confirmada pelo técnico no dia da visita.',
};

// A fala acompanha o resultado da consulta (telas 19 e 50). Pelo CEP só se sabe que a rua é atendida: não promete a casa.
function falaCobertura(st, tela, { inicio, dados }) {
  const c = st.campos?.[tela === 's19' ? 'vd_cob' : 'me_cob'];
  const escolhida = window.FLUXO[tela].opcoes[st.selecao?.[tela]];
  if (escolhida && !escolhida.cobertura) return `${c?.situacao === 'limite' ? 'Seu endereço fica no limite da nossa rede. ' : ''}Vou pedir para a equipe verificar o seu endereço e retornamos para você. ${dados}`;
  if (!c) return inicio;
  if (['tem', 'cheia'].includes(c.situacao)) return `Boa notícia: já atendemos ${c.origem === 'cep' ? 'essa rua' : 'essa região'}! ${window.REGRAS_COBERTURA.textoCheia} ${dados}`;
  if (c.situacao === 'nao') return 'Obrigado pela informação! Só um instante, já te passo o resultado da consulta.';
  return window.REGRAS_COBERTURA.pedirLocalizacao;
}

// Mudança de endereço (telas 50 a 54). Regra vista num atendimento de 28/12/2026: se passar a ter taxa, altere aqui.
window.REGRAS_MUDANCA = {
  textoCusto: 'A mudança de endereço não tem custo.',
};

// Chip (telas 63 a 69). A operadora é a Tip Brasil: linha, consumo, troca e ticket são vistos no sistema dela.
window.REGRAS_CHIP = {
  valorChip: 10, // chip físico novo, em reais, também quando o antigo deu defeito. O virtual (eSIM) não é cobrado
  diasBloqueio: 2, // a linha é bloqueada com esse atraso
  segundosAviao: 30,
  apn: 'isp.br', // dados da APN da Tip Brasil. Vazio = o painel manda confirmar com o supervisor
  prazoPortabilidade: 'até 48 horas', // Vazio = confirmar com o supervisor
};

// Venda (telas 19 a 25 e 27). A taxa de quem é reprovado no crédito e os meses de fidelidade vêm de REGRAS_CANCELAMENTO.
// Planos e preços de jmstelecom.net.br em 28/12/2026. Se o site mudar, altere aqui também: o painel não lê o site.
// Troca de plano. '' = ainda sem regra da JMS: o painel pede a resposta do supervisor em cada atendimento.
// Quando a regra for definida, preencha aqui e a pergunta some da tela.
window.REGRAS_PLANO = {
  fidelidade: '', // 'recomeca' (12 meses a partir da troca) ou 'continua' (vale a do contrato de hoje)
  multaMenor: '', // plano mais barato: 'nao' (sem multa)
  comVencido: '', // cliente com fatura vencida: 'pode' ou 'pagar' (só depois de pagar)
  custoAparelho: '', // 'nao' (trocar o aparelho não tem custo)
};

// Congelamento (o cliente pausa a internet por um tempo). '' ou 0 = ainda sem regra da JMS: o painel pede a resposta do supervisor.
window.REGRAS_CONGELAMENTO = {
  prazoMinimoDias: 30, // o IXC recusa menos que isso (Parâmetros gerais > Contratos 2). 0 = sem mínimo
  prazoMaximoDias: 0, // ex.: 90. Acima disso, só com o supervisor. 0 = confirmar sempre
  fidelidade: '', // 'aumenta' (o tempo congelado é somado no fim) ou 'igual' (não muda)
  comVencido: '', // cliente com fatura vencida: 'pode' ou 'pagar' (só depois de pagar)
  volta: 'sozinha', // no fim do prazo: 'avisa' (o cliente avisa para religar) ou 'sozinha' (volta na data)
  diasLembrete: 3, // quantos dias antes da volta o lembrete aparece em "Em andamento"
};

window.COMERCIAL = {
  // preco: valor cheio. emDia: valor pagando até o vencimento (null = o preço é sempre o mesmo). detalhe: o que explicar
  planos: [
    { nome: 'Internet 100 Mega', preco: 60, emDia: null, detalhe: 'Até 2 aparelhos' },
    { nome: 'Internet 200 Mega', preco: 99.99, emDia: 80, detalhe: 'Até 4 aparelhos' },
    { nome: 'Internet 600 Mega', preco: 119.99, emDia: 99.99, detalhe: 'Até 10 aparelhos' },
    { nome: 'Internet 800 Mega', preco: 149.99, emDia: 129.99, detalhe: 'Até 16 aparelhos' },
    { nome: 'Combo 200 Mega + chip 8 GB', preco: 125, emDia: null, detalhe: 'Wi-Fi 6, ligações e WhatsApp ilimitados' },
    { nome: 'Combo 400 Mega + chip 22 GB', preco: 140, emDia: null, detalhe: 'Wi-Fi 6, ligações e WhatsApp ilimitados' },
    { nome: 'Combo 700 Mega + chip 40 GB', preco: 200, emDia: null, detalhe: 'Wi-Fi 6, ligações e WhatsApp ilimitados' },
  ],
  vencimentos: [1, 5, 10, 15], // dias que o cliente pode escolher
  textoMulta: 'O cancelamento antes desse prazo tem multa de até R$ 400,00, proporcional aos meses que faltam.',
};

// Processos de "Autorizar ONU". Pode editar à vontade os textos: nome, desc, curto (barra de
// passos), titulo, instrucao e problema (o que fazer se der errado). Não mude os "tipo" nem a ordem.
window.PROCESSOS_ONU = {
  instalacao: {
    nome: 'Instalação', desc: 'Cliente novo, sem ONU no IXC',
    passos: [
      { tipo: 'onu', curto: 'ONU', titulo: 'Escolha a ONU', instrucao: 'Peça o serial ao técnico e escolha a ONU com o mesmo serial na lista.', problema: 'Se ela não aparece, peça ao técnico para conferir se a ONU está ligada e com fibra, espere um minuto e atualize a lista.' },
      { tipo: 'login', curto: 'Cliente', titulo: 'Localize o cliente', instrucao: 'Digite o login PPPoE e confira o nome e o endereço.', problema: 'Se o login não existe ou está sem contrato, corrija no IXC antes de seguir.' },
      { tipo: 'dados', curto: 'Caixa e perfil', titulo: 'Informe a caixa, a porta e o perfil', instrucao: 'Use a caixa e a porta que o técnico informou. O resto já vem preenchido.', problema: 'Se a porta está ocupada, peça ao técnico para conferir o número na caixa.' },
      { tipo: 'conferir', curto: 'Conferir', titulo: 'Confira antes de gravar', instrucao: 'Leia os dados com o técnico. Daqui para frente o IXC é alterado.' },
      { tipo: 'gravar', curto: 'Autorizar', titulo: 'Autorize a ONU', instrucao: 'Crie e salve o cadastro e depois autorize na OLT. O painel confere cada etapa.', problema: 'Não repita a etapa. Abra o cadastro no IXC, veja o que ficou gravado e conclua por lá.' },
      { tipo: 'final', curto: 'Finalizar', titulo: 'Confira a conexão e finalize', instrucao: 'Espere o cliente conectar e veja se o sinal está dentro do padrão antes de liberar o técnico.', problema: 'Sem conexão: confira login e senha PPPoE no roteador. Sinal ruim: peça ao técnico para limpar e refazer o conector.' },
    ],
  },
  troca: {
    nome: 'Troca de roteador', desc: 'Mesmo endereço, ONU nova no lugar da antiga',
    passos: [
      { tipo: 'login', curto: 'Cliente', titulo: 'Localize o cliente', instrucao: 'Digite o login PPPoE e confira o nome e a ONU que ele tem hoje.', problema: 'Se o login não tem ONU cadastrada, o processo certo é Instalação.' },
      { tipo: 'onu', curto: 'ONU nova', titulo: 'Escolha a ONU nova', instrucao: 'Peça ao técnico o serial da ONU nova, já ligada na fibra, e escolha na lista.', problema: 'Se ela não aparece, peça ao técnico para conferir se a ONU está ligada e com fibra, espere um minuto e atualize a lista.' },
      { tipo: 'dados', curto: 'Caixa e perfil', titulo: 'Confira a caixa, a porta e o perfil', instrucao: 'Vieram copiados da ONU antiga. Só altere se o técnico mudou a porta ou a caixa.', problema: 'Se a caixa ou a porta do IXC não bate com a do técnico, use a do técnico.' },
      { tipo: 'conferir', curto: 'Conferir', titulo: 'Confira antes de gravar', instrucao: 'Leia o serial novo com o técnico. Daqui para frente a ONU antiga sai e o cliente cai.' },
      { tipo: 'gravar', curto: 'Trocar', titulo: 'Troque a ONU', instrucao: 'Retire a antiga e, em seguida, autorize a nova. Não saia desta tela até terminar.', problema: 'Não repita a etapa. O cliente pode estar sem internet: conclua pelo IXC com os dados desta tela.' },
      { tipo: 'final', curto: 'Finalizar', titulo: 'Confira a conexão e finalize', instrucao: 'Espere o cliente conectar e veja se o sinal está dentro do padrão antes de liberar o técnico.', problema: 'Sem conexão: confira login e senha PPPoE no roteador. Sinal ruim: peça ao técnico para limpar e refazer o conector.' },
    ],
  },
  mudanca: {
    nome: 'Mudança de endereço', desc: 'Cliente já tem ONU e foi para outro endereço',
    passos: [
      { tipo: 'login', curto: 'Cliente', titulo: 'Localize o cliente', instrucao: 'Digite o login PPPoE e confira o nome e a ONU que ele tem hoje.', problema: 'Se o login não tem ONU cadastrada, o processo certo é Instalação.' },
      { tipo: 'primaria', curto: 'Primária', titulo: 'Veja se é a mesma primária', instrucao: 'Com a ONU ligada no endereço novo, veja se ela subiu sozinha. Se subiu, só muda a caixa.', problema: 'Na dúvida, compare a PON de hoje com a da caixa nova no IXC.' },
      { tipo: 'onu', curto: 'ONU', titulo: 'Escolha a ONU no endereço novo', instrucao: 'Escolha na lista a ONU que está ligada no endereço novo. Pode ser a mesma do cliente ou outra.', problema: 'Se ela não aparece, peça ao técnico para conferir se a ONU está ligada e com fibra, espere um minuto e atualize a lista.' },
      { tipo: 'dados', curto: 'Caixa nova', titulo: 'Informe a caixa e a porta novas', instrucao: 'Use a caixa e a porta que o técnico informou no endereço novo e confira o perfil.', instrucaoMesma: 'Use a caixa e a porta que o técnico informou no endereço novo.', problema: 'Se a porta está ocupada, peça ao técnico para conferir o número na caixa.' },
      { tipo: 'conferir', curto: 'Conferir', titulo: 'Confira antes de gravar', instrucao: 'Leia os dados com o técnico. Daqui para frente a ONU antiga sai e o cliente cai.', instrucaoMesma: 'Leia a caixa e a porta com o técnico. O cliente não cai.' },
      { tipo: 'gravar', curto: 'Gravar', titulo: 'Grave a mudança', instrucao: 'Retire o cadastro antigo e, em seguida, autorize no lugar novo. Não saia desta tela até terminar.', instrucaoMesma: 'Troque a caixa e a porta no cadastro do IXC.', problema: 'Não repita a etapa. Abra o cadastro no IXC, veja o que ficou gravado e conclua por lá.' },
      { tipo: 'final', curto: 'Finalizar', titulo: 'Confira a conexão e finalize', instrucao: 'Veja se o cliente está conectado e se o sinal está dentro do padrão antes de liberar o técnico.', problema: 'Sem conexão: confira login e senha PPPoE no roteador. Sinal ruim: peça ao técnico para limpar e refazer o conector.' },
    ],
  },
};

// VLAN de cada OLT, usada ao autorizar ONU.
// "olt" é o número no começo do nome da OLT no IXC (ex.: "3° OLT HUAWEI ... OSASCO" → 3).
window.VLANS = [
  { vlan: '100', regiao: 'Osasco (1ª OLT)', olt: 1 },
  { vlan: '101', regiao: 'Osasco (3ª OLT)', olt: 3 },
  { vlan: '103', regiao: 'Jaguaré', olt: 4 },
  { vlan: '104', regiao: 'Barueri', olt: 2 },
  { vlan: '105', regiao: 'Veloso', olt: 5 },
  { vlan: '106', regiao: 'Pirituba', olt: 6 },
];

// Técnicos que aparecem sempre na agenda, na ordem da tela. O nome é igual ao do IXC.
// Quem não está aqui só aparece no dia em que tiver visita marcada.
window.TECNICOS = [
  '1- ALEX PEREIRA',
  '1.2-FÁBIO LIMA',
  '1.3-MATEUS DA COSTA',
  '1.4-ANDRE MARTINS',
  '1.6-DIONES',
  '1.8-TIAGO DIAS',
  '1.9- UALISSON',
  '2.0 WEVERTON MOURA PIAUI',
  '2.1 MARCELO MARTINS SILVA',
  '2.2 JENIVAL SOARES SANTOS',
  '2.3 JOSÉ ROBERTO DE MOURA LUIZ',
  '4.3 JESSICA MARIA AGENDA',
];

const CHIP = 'Telefonia móvel';
const SEM_CHIP = ['Internet', 'TV / Streaming', 'Outros'];
// Verificações que mudam conforme o produto
const CHECKS_CONTRATO_NOVO = {
  internet: ['Cadastro do novo titular conferido no IXC', 'Contrato novo criado e assinado', 'Login passado para o contrato novo', 'Boleto vencido já está no nome do novo titular, ou não havia'],
  chip: ['Cadastro do novo titular conferido no IXC', 'Contrato novo criado e assinado', 'Linha passada para o novo titular na Tip Brasil', 'Boleto vencido já está no nome do novo titular, ou não havia'],
};
const CANCELAR_ANTIGO = ['Contrato antigo cancelado no IXC com o motivo “Troca de titularidade”, sem multa', 'Boleto a vencer trocado pelo valor dos dias usados, no nome de quem vai pagar, ou não havia', 'Atendimento “Troca de titularidade-login” registrado para os dois titulares', 'Os dois titulares foram avisados'];
const CHECKS_FIM_TROCA = { internet: ['Internet funcionando no contrato novo', ...CANCELAR_ANTIGO], chip: ['Linha funcionando no nome do novo titular', ...CANCELAR_ANTIGO] };

window.FLUXO = {
  s01: {
    num: '01', etapa: 0, area: 'Início', titulo: 'Iniciar atendimento',
    fala: 'Olá! Sou {atendente}, da JMS Telecom. Tudo bem? Como posso ajudar você?',
    opcoesTitulo: 'Quem está entrando em contato?',
    salvarComo: 'ativo', // só a ligação feita pela JMS muda o caminho (tela 40)
    opcoes: [
      { valor: 'nao', label: 'Já sou cliente', desc: 'Localizar cadastro existente', next: 's02' },
      { valor: 'nao', label: 'Quero contratar', desc: 'Iniciar atendimento comercial', next: 's19' },
      { valor: 'sim', label: 'Atendimento ativo', desc: 'Cobrança, pós-venda ou retorno programado', next: 's40' },
      { valor: 'nao', label: 'Não consegui identificar', desc: 'Acolher e encaminhar sem expor dados', next: 's45' },
    ],
    botao: 'Avançar',
  },

  s02: {
    num: '02', etapa: 1, area: 'Identificação', titulo: 'Identificação do cliente', tipo: 'identificacao',
    fala: 'Para localizar seu contrato com segurança, pode me informar seu nome e confirmar o CPF ou CNPJ do titular?',
    botao: 'Próximo', next: 's03',
  },

  s03: {
    num: '03', etapa: 2, area: 'Contrato', titulo: 'Análise automática do contrato', tipo: 'resumo',
    fala: 'Agradeço, {primeiroNome}. Vou consultar seu contrato e a situação dos serviços para ajudar da melhor forma.',
    botao: 'Próximo', next: (st) => ({ cobranca: 's34', posvenda: 's41' }[st.ativo] || 's04'),
  },

  s04: {
    num: '04', etapa: 3, area: 'Motivo', titulo: 'Produto e relato do cliente', tipo: 'produto',
    fala: 'Me conte o que está acontecendo ou o que você precisa. Vou acompanhar com você até encontrarmos uma solução.',
    produtos: [
      { label: 'Internet', desc: 'Serviço de banda larga' },
      { label: 'Telefonia móvel', desc: 'Chip / serviço móvel' },
      { label: 'TV / Streaming', desc: 'Aplicativos e serviços', roteiro: 'tv' },
      { label: 'Outros', desc: 'Outro produto ou contrato', roteiro: 'outros' },
    ],
    botao: 'Continuar', next: 's70',
  },

  // "so": a opção só aparece para esses produtos. Sem "so", aparece para todos
  s70: {
    num: '70', etapa: 3, area: 'Motivo', titulo: 'Motivo do contato', tipo: 'motivo',
    fala: 'Entendi. Vou seguir com você no caminho certo para resolver isso.',
    opcoesTitulo: 'O que o cliente precisa?',
    opcoes: [
      { label: 'Suporte técnico', desc: 'Diagnóstico', next: (st) => (st.produto === 'Telefonia móvel' ? 's63' : 's05') },
      { label: 'Financeiro', desc: 'Boleto, cobrança, pagamento', next: 's29' },
      { label: 'Alteração / mudança', desc: 'Plano, endereço, titular ou suspensão', next: 'pendente_contratos', so: ['Internet', 'TV / Streaming', 'Outros'] },
      { label: 'Portabilidade ou troca de chip', desc: 'Trazer o número, chip perdido ou com defeito', next: 's63', so: ['Telefonia móvel'] },
      { label: 'Troca de titular do chip', desc: 'Passar a linha para o nome de outra pessoa', next: 's55', so: ['Telefonia móvel'] },
      { label: 'Outra alteração do chip', desc: 'Plano da linha: registrar e encaminhar', next: 's45', roteiro: 'plano', so: ['Telefonia móvel'] },
      { label: 'Cancelamento', desc: 'Encerrar contrato', next: 's42' },
      { label: 'Contratação', desc: 'Plano maior, mais Wi-Fi ou outro endereço', next: 's25', so: ['Internet', 'TV / Streaming', 'Outros'] },
      { label: 'Contratar um chip', desc: 'Linha nova: registrar e encaminhar', next: 's45', roteiro: 'venda', so: ['Telefonia móvel'] },
      { label: 'Informações / reclamação', desc: 'Central ou encaminhamento', next: 's45' },
      { label: 'Instalação / verificação de assinatura', desc: 'Iniciar instalação do contrato selecionado', next: 's48', so: ['Internet'] },
    ],
    botao: 'Iniciar procedimento',
  },

  s48: {
    num: '48', etapa: 4, area: 'Instalação', titulo: 'Verificar assinatura do contrato', tipo: 'assinaturaInstalacao',
    fala: 'Vou conferir a assinatura do contrato para dar continuidade à instalação.',
    botao: 'Agendar instalação', next: 's49',
  },
  s49: {
    num: '49', etapa: 4, area: 'Instalação', titulo: 'Agendar instalação', tipo: 'visita',
    fala: 'Vamos combinar um horário para a instalação da fibra.',
    campos: [{ id: 'os_numero', label: 'Número da OS de instalação' }, { id: 'os_janela', label: 'Data e horário confirmado' }],
    checks: ['Cliente confirmou o horário e acesso ao local', 'Agendamento confirmado na agenda'],
    botao: 'Confirmar instalação', next: 's46', resultadoSugerido: 'Encaminhado / agendado',
  },

  // ---------------- SUPORTE TÉCNICO ----------------
  s05: {
    num: '05', etapa: 4, area: 'Suporte técnico', titulo: 'Qual é o problema?',
    fala: 'Entendi. Para direcionar os testes, qual dessas situações descreve melhor o que está acontecendo?',
    opcoesTitulo: 'Selecione a situação',
    salvarComo: 'situacao',
    opcoes: [
      { valor: 'sem_conexao', label: 'Sem conexão', desc: 'Internet não funciona', next: 's06' },
      { valor: 'lentidao', label: 'Lentidão', desc: 'Conexão funciona, mas está lenta', next: 's06' },
      { valor: 'quedas', label: 'Quedas / oscilações', desc: 'Desconecta e volta', next: 's06' },
      { valor: 'velocidade', label: 'Teste de velocidade', desc: 'Resultado abaixo do esperado', next: 's06' },
      { valor: 'jogos', label: 'Jogos', desc: 'Travamentos ou latência', next: 's06' },
      { valor: 'tv', label: 'TV / aplicativo', desc: 'Falha em serviço específico', next: 's06' },
      { valor: 'wifi', label: 'Senha ou nome do Wi-Fi', desc: 'Alterar rede', next: 's16' },
      { valor: 'outro', label: 'Outro problema', desc: 'Analisar e encaminhar', next: 's45' },
      { valor: 'chip', label: 'É a internet do celular (chip)', desc: 'Abrir o suporte do chip', next: 's63', produto: 'Telefonia móvel' },
    ],
    botao: 'Executar análise',
  },

  s06: {
    num: '06', etapa: 4, area: 'Suporte técnico', titulo: 'Diagnóstico automático', tipo: 'diagnostico',
    fala: 'Vou verificar sua conexão e se existe alguma ocorrência que possa estar afetando o serviço.',
    opcoesTitulo: 'Resultado sugerido pelo sistema',
    opcoes: [
      { valor: 'ocorrencia', label: 'Ocorrência de rede', desc: 'Direcionar para informação e acompanhamento', next: 's07' },
      { valor: 'restricao', label: 'Restrição financeira', desc: 'Explicar e direcionar ao financeiro', next: 's29' },
      { valor: 'offline', label: 'Sem sinal / sessão offline', desc: 'Identificar causa e verificar equipamento', next: 's08' },
      {
        valor: 'conectado', label: 'Conectado ou instável', desc: 'Executar testes do sintoma selecionado',
        next: (st) => ({ sem_conexao: 's08', lentidao: 's10', quedas: 's13', velocidade: 's12', jogos: 's14', tv: 's15' }[st.situacao] || 's10'),
      },
      { valor: 'optica', label: 'Falha óptica / sem telemetria', desc: 'Avaliar causa; não presumir funcionamento', next: 's08' },
    ],
    botao: 'Continuar',
  },

  s07: {
    num: '07', etapa: 4, area: 'Suporte técnico', titulo: 'Ocorrência de rede identificada',
    fala: 'Identificamos uma ocorrência na sua região. Nossa equipe já está acompanhando. Vou registrar seu contato e manter você informado sobre a normalização.',
    aviso: 'Nesta versão, confira a ocorrência no IXC (OS de estrutura / logins afetados). A consulta automática entra na próxima etapa.',
    campos: [{ id: 'ocorrencia', label: 'Ocorrência / região', placeholder: 'Ex.: Osasco setor 03 — em tratamento' }],
    checks: ['Protocolo vinculado à ocorrência', 'Canal para receber atualização confirmado'],
    opcoesTitulo: 'Próxima ação',
    opcoes: [
      { label: 'Acompanhar ocorrência', desc: 'Criar retorno e avisar após normalização', next: 's45' },
      { label: 'Sintoma diferente da ocorrência', desc: 'Retomar diagnóstico individual', next: 's10' },
    ],
    botao: 'Registrar acompanhamento',
  },

  s08: {
    num: '08', etapa: 4, area: 'Suporte técnico', titulo: 'Sem conexão — identificar a causa', tipo: 'semConexao',
    fala: 'Pode verificar se o equipamento está ligado à tomada e me informar quais luzes estão acesas ou piscando?',
    opcoesTitulo: 'O que foi observado?',
    opcoes: [
      { label: 'Sem nenhuma luz', desc: 'Verificar tomada e fonte sem abrir o aparelho', next: 's09' },
      { label: 'Luz LOS vermelha / piscando', desc: 'Verificar cabo visualmente, sem desconectar a fibra', next: 's17' },
      { label: 'Luzes normais, sem internet', desc: 'Verificar reinício e conexão', next: 's09' },
      { label: 'Não consegue verificar', desc: 'Encaminhar com relato e contexto', next: 's45' },
    ],
    botao: 'Continuar',
  },

  s09: {
    num: '09', etapa: 4, area: 'Suporte técnico', titulo: 'Reiniciar e testar o equipamento',
    fala: 'Se estiver tudo seguro, desligue o equipamento da tomada por 30 segundos e ligue novamente. Aguarde as luzes estabilizarem. Vou acompanhar por aqui.',
    checks: ['Cliente confirmou o reinício', 'Conexão conferida novamente (botão "Atualizar dados" no resumo)'],
    opcoesTitulo: 'A conexão voltou?',
    opcoes: [
      { label: 'Sim, voltou a funcionar', desc: 'Confirmar com teste real do cliente', next: 's18' },
      { label: 'Não voltou', desc: 'Agendar reparo com causa registrada', next: 's17' },
      { label: 'Não foi possível executar', desc: 'Registrar motivo e seguir com avaliação', next: 's45' },
    ],
    botao: 'Registrar resultado',
  },

  s10: {
    num: '10', etapa: 4, area: 'Suporte técnico', titulo: 'Identificar onde ocorre o problema',
    fala: 'Isso acontece em todos os aparelhos, apenas em um deles ou somente em um aplicativo? Em qual horário costuma acontecer?',
    campos: [{ id: 'dispositivo', label: 'Dispositivo / horário', placeholder: 'Ex.: TV e celular · à noite' }],
    opcoesTitulo: 'Abrangência e tipo de falha',
    opcoes: [
      { label: 'Todos os dispositivos', desc: 'Investigar conexão e uso', next: 's12' },
      { label: 'Somente Wi-Fi / cômodo distante', desc: 'Diagnosticar cobertura Wi-Fi', next: 's11' },
      { label: 'Somente via cabo ou teste de velocidade', desc: 'Verificar equipamento e teste', next: 's12' },
      { label: 'Quedas reais da conexão', desc: 'Identificar causa das desconexões', next: 's13' },
      { label: 'Somente jogo', desc: 'Diagnóstico de jogos', next: 's14' },
      { label: 'Somente TV ou aplicativo', desc: 'Comparar outros serviços', next: 's15' },
    ],
    botao: 'Continuar',
  },

  s11: {
    num: '11', etapa: 4, area: 'Suporte técnico', titulo: 'Diagnóstico de Wi-Fi',
    fala: 'Você está conectado à sua própria rede? Pode testar próximo ao roteador e me dizer se o funcionamento melhora?',
    aviso: 'Telemetria do roteador (sinal, canal, dispositivos) depende do ACS e entra numa próxima etapa.',
    checks: ['Rede correta, bandas e sinal verificados', 'Nome sem caracteres problemáticos; Wi-Fi visível', 'IPv6 conforme perfil; repetidor e compatibilidade verificados'],
    checksOpcionais: true,
    opcoesTitulo: 'Resultado',
    opcoes: [
      { label: 'Melhorou próximo ao roteador', desc: 'Avaliar cobertura ou ponto adicional', next: 's18' },
      { label: 'Continua ruim / teste possível por cabo', desc: 'Executar teste controlado', next: 's12' },
      { label: 'Falha não resolvida / acesso indisponível', desc: 'Agendar avaliação técnica', next: 's17' },
      { label: 'Normalizou após ajuste', desc: 'Confirmar resolução', next: 's18' },
    ],
    botao: 'Registrar resultado',
  },

  s12: {
    num: '12', etapa: 4, area: 'Suporte técnico', titulo: 'Teste de velocidade controlado',
    fala: 'Vamos fazer um teste em um aparelho compatível, preferencialmente ligado por cabo, sem downloads em andamento. Pode me informar o resultado?',
    info: (st) => [['Plano contratado', st.resumo?.contrato?.plano || '—']],
    campos: [
      { id: 'meio', label: 'Meio de conexão', placeholder: 'Cabo Ethernet / Wi-Fi próximo' },
      { id: 'aparelho', label: 'Dispositivo e capacidade', placeholder: 'Ex.: Notebook · porta gigabit' },
      { id: 'resultado_teste', label: 'Download / upload medidos', placeholder: 'Ex.: 580 / 290 Mbps' },
    ],
    opcoesTitulo: 'Resultado do teste',
    opcoes: [
      { label: 'Compatível com o serviço', desc: 'Explicar e validar funcionamento', next: 's18' },
      { label: 'Abaixo do esperado', desc: 'Registrar evidências e agendar avaliação', next: 's17' },
      { label: 'Teste inviável / aparelho limitado', desc: 'Orientar, documentar e avaliar alternativa', next: 's45' },
    ],
    botao: 'Registrar teste',
  },

  s13: {
    num: '13', etapa: 4, area: 'Suporte técnico', titulo: 'Quedas e oscilações', tipo: 'quedas',
    fala: 'Quando acontece, todos os dispositivos perdem a internet ou apenas o Wi-Fi de algum aparelho? Vou comparar com os registros da conexão.',
    opcoesTitulo: 'O que o diagnóstico indica?',
    opcoes: [
      { label: 'Queda da sessão / sinal óptico', desc: 'Investigar falha física ou rede; abrir OS', next: 's17' },
      { label: 'Sessão estável / Wi-Fi instável', desc: 'Revisar cobertura e configurações', next: 's11' },
      { label: 'Eventos de energia ou reinício', desc: 'Verificar equipamento e alimentação', next: 's09' },
      { label: 'Sem evidência suficiente', desc: 'Registrar horários e encaminhar', next: 's45' },
    ],
    botao: 'Registrar diagnóstico',
  },

  s14: {
    num: '14', etapa: 4, area: 'Suporte técnico', titulo: 'Problema com jogos',
    fala: 'Em qual jogo e dispositivo isso acontece? Você percebe travamento, atraso nos comandos ou perda da conexão?',
    campos: [
      { id: 'jogo', label: 'Jogo / servidor', placeholder: 'Nome e região do servidor' },
      { id: 'disp_jogo', label: 'Dispositivo e tipo de conexão', placeholder: 'PC / console / celular · cabo ou Wi-Fi' },
      { id: 'sintoma_jogo', label: 'Horário / sintoma', placeholder: 'Latência, perda, travamento' },
      { id: 'comparacao', label: 'Outros jogos e aplicativos', placeholder: 'Resultado da comparação' },
    ],
    opcoesTitulo: 'Próximo teste',
    opcoes: [
      { label: 'Wi-Fi / celular', desc: 'Testar por cabo quando possível ou próximo na banda 5 GHz', next: 's11' },
      { label: 'Cabo / problema em vários serviços', desc: 'Teste de conexão e velocidade', next: 's12' },
      { label: 'Cabo / problema apenas no jogo', desc: 'Encaminhar detalhes ao TI/NOC', next: 's45' },
      { label: 'Teste normalizou', desc: 'Confirmar com cliente', next: 's18' },
    ],
    botao: 'Registrar evidências',
  },

  s15: {
    num: '15', etapa: 4, area: 'Suporte técnico', titulo: 'TV, IPTV e aplicativos',
    fala: 'Vamos verificar se outros aplicativos, como vídeos ou navegação, funcionam no mesmo aparelho. Assim conseguimos identificar se a falha é da conexão ou do serviço.',
    campos: [
      { id: 'app', label: 'Aplicativo / dispositivo', placeholder: 'Nome e equipamento' },
      { id: 'erro_app', label: 'Mensagem de erro', placeholder: 'Registrar se existir' },
    ],
    opcoesTitulo: 'Outros aplicativos funcionam?',
    opcoes: [
      { label: 'Sim, apenas este falha', desc: 'Orientar suporte do serviço; oferecer ajuda', next: 's46' },
      { label: 'Não, outros também falham', desc: 'Retomar diagnóstico da internet', next: 's10' },
      { label: 'Fornecedor aponta falha de internet', desc: 'Registrar evidência; avaliar visita ou suporte conjunto', next: 's17' },
      { label: 'Voltou a funcionar', desc: 'Confirmar resolução', next: 's18' },
    ],
    botao: 'Continuar',
  },

  s16: {
    num: '16', etapa: 4, area: 'Suporte técnico', titulo: 'Alterar nome ou senha do Wi-Fi',
    fala: 'Posso ajudar nessa alteração. Os aparelhos poderão precisar se conectar novamente após a mudança. Vamos confirmar os dados e fazer com segurança.',
    aviso: 'Nesta versão a alteração é feita manualmente no ACS/roteador. Não registre a nova senha aqui — envie ao cliente só por canal seguro.',
    campos: [{ id: 'nova_rede', label: 'Novo nome da rede', placeholder: 'Sem acentos' }],
    checks: ['Identidade e autorização do titular validadas'],
    opcoesTitulo: 'Ação',
    opcoes: [
      { label: 'Alteração aplicada com autorização', desc: 'Confirmar reconexão e compartilhar por canal seguro', next: 's18' },
      { label: 'Sem acesso remoto', desc: 'Agendar visita técnica ou orientar procedimento autorizado', next: 's17' },
    ],
    botao: 'Registrar configuração',
  },

  s17: {
    num: '17', etapa: 4, area: 'Suporte técnico', titulo: 'Agendar visita técnica', tipo: 'visita',
    fala: 'Ainda não conseguimos resolver à distância. Vou agendar uma visita para nossa equipe investigar e solucionar o problema. Qual período fica melhor para você?',
    aviso: 'Confira a agenda, combine a data e o horário com o cliente e abra a OS com o agendamento. Se já existir uma OS, você pode agendá-la pelo painel.',
    info: (st) => [
      ['Tipo / causa provável', 'Reparo · falha ainda não resolvida'],
      ['Endereço', st.resumo?.contrato?.endereco || '—'],
    ],
    campos: [
      { id: 'os_numero', label: 'Número da OS criada no IXC', placeholder: 'Ex.: 123456' },
      { id: 'os_janela', label: 'Data e horário confirmado', placeholder: 'Ex.: 22/12 · 09:00 às 10:00' },
    ],
    checks: ['Cliente confirmou o horário e o acesso ao local', 'OS criada com relato, testes e responsável', 'Agendamento confirmado na agenda'],
    botao: 'Confirmar visita', next: 's46', resultadoSugerido: 'Encaminhado / agendado',
  },

  s18: {
    num: '18', etapa: 4, area: 'Suporte técnico', titulo: 'Confirmar se o problema foi resolvido',
    fala: 'Pode testar agora da forma que estava usando quando ocorreu o problema? Quero confirmar com você se está funcionando normalmente.',
    opcoesTitulo: 'Resultado confirmado pelo cliente',
    opcoes: [
      { label: 'Sim, funciona normalmente', desc: 'Registrar solução e finalizar', next: 's46', resultado: 'Resolvido e confirmado' },
      { label: 'Melhorou, mas ainda apresenta falha', desc: 'Retomar diagnóstico do sintoma', next: 's10' },
      { label: 'Não foi resolvido', desc: 'Agendar visita ou encaminhar', next: 's17' },
      { label: 'Não conseguiu testar', desc: 'Criar acompanhamento, sem marcar como resolvido', next: 's45' },
    ],
    botao: 'Registrar resultado',
  },

  // ---------------- FINANCEIRO ----------------
  s29: {
    num: '29', etapa: 4, area: 'Financeiro', titulo: 'Identificar a solicitação financeira', tipo: 'financeiro',
    fala: 'Vou conferir as informações do seu contrato e ajudar com o pagamento ou a dúvida financeira que você tiver.',
    opcoesTitulo: 'Selecione o motivo',
    opcoes: [
      { label: 'Segunda via / Pix', desc: 'Selecionar boleto e enviar', next: 's30' },
      { label: 'Pagamento já realizado', desc: 'Conferir comprovante e baixa', next: 's31' },
      { label: 'Negociação de valores', desc: 'Montar um acordo', next: 's32' },
      { label: 'Pediu desbloqueio', desc: 'Conferir se pode usar o desbloqueio de confiança', next: 's47' },
      { label: 'Desconto por indisponibilidade', desc: 'Conferir ocorrência e calcular crédito', next: 's33' },
      { label: 'Dificuldade para acessar fatura', desc: 'Orientar central do cliente', next: 's28' },
    ],
    botao: 'Continuar',
  },

  s30: {
    num: '30', etapa: 4, area: 'Financeiro', titulo: 'Enviar segunda via e orientar Pix', tipo: 'segundaVia',
    fala: 'Encontrei a fatura. Vou enviar por aqui. Você pode pagar pelo Pix copia e cola, pelo aplicativo do seu banco — confira se o recebedor é a JMS antes de confirmar.',
    checks: ['Boleto vigente ou Pix oficial enviado ao cliente', 'Cliente confirmou recebimento', 'Orientação de autoatendimento oferecida'],
    botao: 'Concluir envio', next: (st) => (st.ativo === 'cobranca' ? 's36' : 's46'), resultadoSugerido: 'Pedido concluído',
  },

  s31: {
    num: '31', etapa: 4, area: 'Financeiro', titulo: 'Conferir pagamento e comprovante', tipo: 'financeiroInfo',
    fala: 'Vou conferir o pagamento para evitar qualquer cobrança indevida. Pode enviar o comprovante por aqui, por favor?',
    campos: [{ id: 'comprovante', label: 'Valor, data e identificação do comprovante', placeholder: 'Ex.: R$ 119,90 · 18/12 · Pix' }],
    opcoesTitulo: 'Resultado',
    opcoes: [
      { label: 'Baixa confirmada', desc: 'Informar normalização ou prazo real', next: 's46' },
      { label: 'Aguardando compensação', desc: 'Informar prazo registrado e criar acompanhamento', next: 's45' },
      { label: 'Inconsistência no pagamento', desc: 'Ex.: Pix para chave errada — encaminhar conciliação ao financeiro', next: 's45' },
    ],
    botao: 'Registrar resultado',
  },

  s32: {
    num: '32', etapa: 4, area: 'Financeiro', titulo: 'Renegociar as faturas', tipo: 'acordo',
    fala: 'Quero entender sua situação e verificar uma alternativa que ajude você a regularizar os valores. Que valor e que data ficam possíveis para você?',
    aviso: 'Prazo, desconto, parcelamento e retirada de multa ou juros precisam da autorização do supervisor. O painel não grava o acordo: faça no IXC.',
    opcoesTitulo: 'O cliente aceitou?',
    opcoes: [
      { label: 'Aceitou', desc: 'Gerar no IXC, enviar e agendar a conferência', agendar: true, next: 's46',
        checks: ['Acordo gerado no IXC, com o mesmo valor e a mesma data', 'Pix ou boleto do acordo enviado', 'Cliente confirmou que recebeu'] },
      { label: 'Precisa do supervisor', desc: 'Encaminhar para análise, sem prometer valor nem prazo', next: 's45' },
      { label: 'Não aceitou', desc: 'Registrar e finalizar', next: 's46' },
    ],
    botao: 'Registrar negociação',
  },

  s47: {
    num: '47', etapa: 4, area: 'Financeiro', titulo: 'Desbloqueio de confiança', tipo: 'desbloqueio',
    fala: 'Entendi. Vou verificar se o desbloqueio de confiança está disponível para o seu contrato. Só um momento.',
    aviso: 'Não prometa o desbloqueio antes de conferir. Ele é só para emergência e não pode ser usado em dois meses seguidos.',
    opcoesTitulo: 'Resultado',
    // quando: situação do contrato em que a opção aparece (situacaoDesbloqueio, no app.js)
    opcoes: [
      { label: 'Internet liberada', desc: 'Agendar a conferência do pagamento', quando: ['liberado'], agendar: true, next: 's46',
        checks: ['Aviso com a data enviado ao cliente'] },
      { label: 'Não consegui liberar', desc: 'Encaminhar ao supervisor', quando: ['pode', 'outro'], next: 's45' },
      { label: 'Vai enviar o comprovante', desc: 'Conferir o pagamento para liberar', quando: ['usado', 'restrito'], next: 's31' },
      { label: 'Quer renegociar', desc: 'Montar um acordo', next: 's32' },
      { label: 'Vai pagar depois ou não aceitou', desc: 'Registrar e finalizar', quando: ['pode', 'usado', 'restrito'], next: 's46' },
      { label: 'Continua sem internet', desc: 'O contrato não está bloqueado: testar no suporte', quando: ['normal'], next: 's05' },
    ],
    botao: 'Registrar resultado',
  },

  s33: {
    num: '33', etapa: 4, area: 'Financeiro', titulo: 'Crédito por indisponibilidade',
    fala: 'Vou verificar o período em que o serviço ficou indisponível e apurar o crédito aplicável para que a cobrança esteja correta.',
    campos: [
      { id: 'periodo', label: 'Período informado pelo cliente', placeholder: 'Início e fim' },
      { id: 'evidencia', label: 'Evidência de interrupção / OS', placeholder: 'Dados do sistema' },
    ],
    opcoesTitulo: 'Resultado',
    opcoes: [
      { label: 'Crédito confirmado', desc: 'Aplicar ou encaminhar autorização; enviar fatura', next: 's45' },
      { label: 'Divergência de informações', desc: 'Abrir análise sem desconsiderar o relato', next: 's45' },
    ],
    botao: 'Registrar apuração',
  },

  s28: {
    num: '28', etapa: 4, area: 'Central do cliente', titulo: 'Acesso e autoatendimento',
    fala: 'Você pode consultar seus boletos, pagamentos e solicitar atendimento pela Central do Cliente. Vou enviar o acesso oficial e, se quiser, acompanhar seu primeiro acesso.',
    checks: ['Link oficial do site ou aplicativo enviado', 'Acesso confirmado ou recuperação segura de senha orientada'],
    opcoesTitulo: 'O cliente conseguiu acessar?',
    opcoes: [
      { label: 'Sim', desc: 'Registrar orientação e finalizar', next: 's46', resultado: 'Pedido concluído' },
      { label: 'Não', desc: 'Ajudar na recuperação ou encaminhar', next: 's45' },
    ],
    botao: 'Registrar orientação',
  },

  // ---------------- ENCAMINHAMENTO E FINALIZAÇÃO ----------------
  s45: {
    num: '45', etapa: 4, area: 'Acompanhamento', titulo: 'Registrar encaminhamento ou retorno', tipo: 'encaminhamento',
    fala: 'Vou registrar tudo o que verificamos e encaminhar para a equipe responsável. Você não precisará repetir o relato. Vou informar o protocolo e a próxima atualização prevista.',
    campos: [
      { id: 'responsavel', label: 'Responsável', placeholder: 'TI/NOC · técnico · financeiro · comercial · supervisor' },
      { id: 'proxima_acao', label: 'Próxima ação e prazo real', placeholder: 'Ex.: retorno até 22/12 às 14h' },
      { id: 'canal', label: 'Canal de atualização', placeholder: 'Confirmar com o cliente' },
    ],
    checks: ['Tarefa ou OS criada com responsável', 'Cliente informado do protocolo e próximo passo'],
    botao: 'Salvar e acompanhar', next: 's46', resultadoSugerido: 'Encaminhado / agendado',
  },

  s46: {
    num: '46', etapa: 5, area: 'Finalização', titulo: 'Encerrar o atendimento', tipo: 'finalizacao',
    fala: 'Antes de concluir, ficou alguma dúvida ou existe mais alguma coisa em que eu possa ajudar? Obrigado por falar com a JMS. Estamos à disposição.',
    opcoesTitulo: 'Resultado obrigatório',
    opcoes: [
      { label: 'Resolvido e confirmado', desc: 'Finalizar como resolvido', next: null },
      { label: 'Encaminhado / agendado', desc: 'Manter tarefa de acompanhamento aberta', next: null },
      { label: 'Pedido concluído', desc: 'Venda, envio, cancelamento ou solicitação registrada', next: null },
      { label: 'Cliente trouxe outra necessidade', desc: 'Voltar à identificação do motivo', next: 's04' },
    ],
    checks: ['Resumo registrado no IXC/Opa e protocolo enviado ao cliente'],
    botao: 'Finalizar atendimento',
  },

  // ---------------- FLUXOS DAS PRÓXIMAS ETAPAS ----------------
  pendente_contratos: {
    num: '26', etapa: 4, area: 'Contratos', titulo: 'O que o cliente quer mudar?',
    fala: 'Claro, posso ajudar com isso. O que você gostaria de mudar no seu contrato? Nada será alterado sem a sua confirmação.',
    campos: [{ id: 'contratual', label: 'Detalhes do pedido (opcional)', placeholder: 'Ex.: quer suspender durante uma viagem em janeiro' }],
    opcoesTitulo: 'Tipo de alteração',
    opcoes: [
      { label: 'Mudança de endereço', desc: 'Levar a internet para outro endereço', next: 's50', resultado: '' },
      { label: 'Troca de titularidade', desc: 'Passar a internet para o nome de outra pessoa, com ou sem mudança de endereço', next: 's55', resultado: '' },
      { label: 'Troca de plano', desc: 'Mais velocidade ou um valor menor, no mesmo contrato', next: 's71', resultado: '' },
      { label: 'Congelar ou descongelar', desc: 'Pausar a internet por um tempo, ou voltar a usar', next: 's78', resultado: '' },
      { label: 'Outra alteração', desc: 'Registrar e encaminhar', next: 's45', resultado: '' },
    ],
    botao: 'Continuar',
  },

  // ---------------- CONGELAMENTO (congela pelo painel quando GRAVACAO_CONGELAMENTO está liberada) ----------------
  s78: {
    num: '78', etapa: 4, area: 'Congelamento', titulo: 'Motivo e datas', tipo: 'congelaPedido',
    fala: 'Claro, posso ajudar. A partir de qual dia você quer pausar a internet, e quando pretende voltar a usar?',
    opcoesTitulo: 'O que o cliente quer?',
    opcoes: [
      { valor: 'congelar', label: 'Congelar', desc: 'Conferir as faturas e as condições', next: 's79', resultado: '' },
      { valor: 'voltar', label: 'Já está congelado e quer voltar agora', desc: 'Antes da data, ou se o prazo acabou e não religou', next: 's83', resultado: '' },
      { label: 'Vai mudar de endereço', desc: 'Abrir a mudança de endereço', next: 's50', resultado: '' },
      { label: 'Prefere cancelar', desc: 'Seguir com o cancelamento', next: 's42', resultado: '' },
      { label: 'Desistiu do pedido', desc: 'Registrar e finalizar. Nada muda', next: 's46', resultado: 'Pedido concluído' },
    ],
    botao: 'Continuar',
  },

  s79: {
    num: '79', etapa: 4, area: 'Congelamento', titulo: 'Conferir antes de congelar', tipo: 'congelaConferir',
    fala: 'Vou conferir as faturas e as condições do seu contrato. Só um momento, por favor.',
    opcoesTitulo: 'Próximo passo',
    opcoes: [
      { valor: 'segue', label: 'Tudo conferido', desc: 'Combinar as condições com o cliente', next: 's80', resultado: '' },
      { valor: 'pagar', label: 'Pagar a fatura vencida antes', desc: 'Enviar o Pix ou o boleto. Depois de pagar, o pedido pode seguir', next: 's30', resultado: '' },
      { valor: 'espera', label: 'O supervisor vai responder depois', desc: 'Registrar e combinar o retorno', next: 's45', resultado: '' },
      { valor: 'desistiu', label: 'Não vai congelar', desc: 'Não foi autorizado ou o cliente desistiu', next: 's46', resultado: 'Pedido concluído' },
    ],
    botao: 'Continuar',
  },

  s80: {
    num: '80', etapa: 4, area: 'Congelamento', titulo: 'Combinar as condições', tipo: 'congelaCondicoes',
    fala: 'Vou enviar as condições por escrito. Confira as datas e como fica a cobrança. Está tudo certo?',
    opcoesTitulo: 'Resposta do cliente',
    opcoes: [
      { label: 'Aceitou', desc: 'Congelar o contrato', next: 's81', resultado: '', checks: ['Cliente recebeu as condições e aceitou'] },
      { label: 'Vai pensar', desc: 'Registrar. Para falar depois, use "Agendar retorno"', next: 's46', resultado: 'Encaminhado / agendado' },
      { label: 'Não quer', desc: 'Registrar e finalizar. Nada muda', next: 's46', resultado: 'Pedido concluído' },
    ],
    botao: 'Registrar resposta',
  },

  s81: {
    num: '81', etapa: 4, area: 'Congelamento', titulo: 'Congelar o contrato', tipo: 'congelaIxc',
    fala: 'Estou registrando o congelamento. A sua internet para de funcionar na data combinada. Guarde o aparelho e a fonte, porque você vai usar na volta.',
    opcoesTitulo: 'Depois de congelar',
    opcoes: [
      { valor: 'lembrete', label: 'Criar lembrete', desc: 'Aparece em "Em andamento" na data certa', next: 's82', agendar: true },
      { label: 'Finalizar sem lembrete', desc: 'Só se outra pessoa já vai acompanhar', next: 's46', resultado: 'Pedido concluído' },
    ],
    botao: 'Continuar',
  },

  s82: {
    num: '82', etapa: 4, area: 'Congelamento', titulo: 'Falar com o cliente antes da volta', tipo: 'congelaVolta',
    fala: 'Olá, {primeiroNome}! Aqui é da JMS. O prazo do seu congelamento está terminando, e a sua internet volta sozinha na data combinada. Está tudo certo para voltar?',
    aviso: 'Se o cliente não responder, use “Agendar retorno” para tentar de novo. Na data, a internet volta e a cobrança recomeça.',
    opcoesTitulo: 'Resposta do cliente',
    opcoes: [
      { valor: 'data', label: 'Vai voltar na data', desc: 'O IXC religa sozinho. Registrar e finalizar', next: 's46', resultado: 'Pedido concluído' },
      { valor: 'agora', label: 'Quer voltar agora', desc: 'Antes da data, ou se o prazo acabou e não religou', next: 's83', resultado: '' },
      { label: 'Quer mais tempo', desc: 'Combinar outra data. Precisa de nova confirmação', next: 's78', resultado: '' },
      { label: 'Quer mudar de endereço', desc: 'Abrir a mudança de endereço', next: 's50', resultado: '' },
      { label: 'Quer cancelar', desc: 'Seguir com o cancelamento', next: 's42', resultado: '' },
    ],
    botao: 'Registrar resposta',
  },

  s83: {
    num: '83', etapa: 4, area: 'Congelamento', titulo: 'Religar e testar', tipo: 'congelaReligar',
    fala: 'Vou religar a sua internet. Pode ligar o aparelho na tomada, esperar alguns minutos e testar para mim?',
    opcoesTitulo: 'Como ficou?',
    opcoes: [
      { label: 'Internet funcionando', desc: 'Finalizar o atendimento', next: 's46', resultado: 'Resolvido e confirmado',
        checks: ['Próxima fatura conferida, só com os dias depois da volta', 'Cliente testou e confirmou que está funcionando'] },
      { label: 'Não voltou a funcionar', desc: 'Abrir o suporte técnico', next: 's05', resultado: '' },
    ],
    botao: 'Registrar conferência',
  },

  // ---------------- TROCA DE PLANO (mesmo contrato; o painel orienta e a troca é feita no IXC) ----------------
  s71: {
    num: '71', etapa: 4, area: 'Troca de plano', titulo: 'O que o cliente procura?', tipo: 'melhoria',
    fala: 'Claro, posso ajudar com isso. Você quer mais velocidade ou um valor menor? E como está a sua internet hoje?',
    campos: [{ id: 'vd_necessidade', label: 'O que o cliente precisa (opcional)', placeholder: 'Ex.: mais velocidade para trabalhar' }],
    opcoesTitulo: 'Pedido do cliente',
    opcoes: [
      { label: 'Quer mais velocidade', desc: 'Escolher o plano novo', next: 's72', resultado: '' },
      { label: 'Quer pagar menos', desc: 'Escolher o plano novo', next: 's72', resultado: '' },
      { label: 'A internet está com problema', desc: 'Ir para o suporte antes de trocar o plano', next: 's05', resultado: '' },
      { label: 'Prefere manter como está', desc: 'Registrar e finalizar', next: 's46', resultado: 'Pedido concluído' },
    ],
    botao: 'Continuar',
  },

  s72: {
    num: '72', etapa: 4, area: 'Troca de plano', titulo: 'Escolher o plano novo', tipo: 'planoEscolha',
    fala: 'Vou mostrar as opções e comparar com o seu plano de hoje. O contrato continua o mesmo, só muda o plano.',
    opcoesTitulo: 'Resposta do cliente',
    opcoes: [
      { valor: 'escolheu', label: 'Escolheu um plano', desc: 'Conferir antes de trocar', next: 's73', resultado: '' },
      { label: 'Vai pensar', desc: 'Registrar. Para falar depois, use "Agendar retorno"', next: 's46', resultado: 'Encaminhado / agendado' },
      { label: 'Não quer', desc: 'Registrar e finalizar. O plano não muda', next: 's46', resultado: 'Pedido concluído' },
    ],
    botao: 'Registrar escolha',
  },

  s73: {
    num: '73', etapa: 4, area: 'Troca de plano', titulo: 'Conferir antes de trocar', tipo: 'planoConferir',
    fala: 'Vou conferir algumas informações do seu contrato para passar as condições certas. Só um momento, por favor.',
    opcoesTitulo: 'Próximo passo',
    opcoes: [
      { valor: 'segue', label: 'Tudo conferido', desc: 'Combinar as condições com o cliente', next: 's74', resultado: '' },
      { valor: 'pagar', label: 'Pagar a fatura vencida antes', desc: 'Enviar o Pix ou o boleto. Depois de pagar, a troca pode seguir', next: 's30', resultado: '' },
      { valor: 'espera', label: 'O supervisor vai responder depois', desc: 'Registrar e combinar o retorno', next: 's45', resultado: '' },
      { valor: 'desistiu', label: 'O cliente não quer seguir', desc: 'Registrar e finalizar', next: 's46', resultado: 'Pedido concluído' },
    ],
    botao: 'Continuar',
  },

  s74: {
    num: '74', etapa: 4, area: 'Troca de plano', titulo: 'Combinar as condições', tipo: 'planoCondicoes',
    fala: 'Vou enviar as condições da troca por escrito. Confira o plano, o valor e a fidelidade. Está tudo certo?',
    opcoesTitulo: 'Resposta do cliente',
    opcoes: [
      { label: 'Aceitou', desc: 'Fazer a troca no IXC', next: 's75', resultado: '', checks: ['Cliente recebeu as condições e aceitou'] },
      { label: 'Vai pensar', desc: 'Registrar. Para falar depois, use "Agendar retorno"', next: 's46', resultado: 'Encaminhado / agendado' },
      { label: 'Não quer', desc: 'Registrar e finalizar. O plano não muda', next: 's46', resultado: 'Pedido concluído' },
    ],
    botao: 'Registrar resposta',
  },

  s75: {
    num: '75', etapa: 4, area: 'Troca de plano', titulo: 'Fazer a troca no IXC', tipo: 'planoIxc',
    fala: 'Estou fazendo a troca e vou enviar o contrato para você assinar. Assim que assinar, me avise por aqui.',
    aviso: 'A troca é no mesmo contrato. Não crie um contrato novo.',
    checks: ['Plano trocado no contrato', 'Cliente assinou', 'Atendimento “Alteração de contrato” registrado', 'Velocidade ajustada para o plano novo', 'Próxima fatura conferida'],
    botao: 'Continuar', next: (st) => (st.campos?.pl_aparelho === 'troca' ? 's76' : 's77'),
  },

  s76: {
    num: '76', etapa: 4, area: 'Troca de plano', titulo: 'Agendar a troca do aparelho', tipo: 'visita',
    fala: 'Para usar a velocidade nova, precisamos trocar o seu aparelho. Qual dia e horário ficam melhores para receber o técnico?',
    aviso: 'Confira a agenda, combine o horário com o cliente e abra a OS. O horário é uma previsão.',
    info: (st) => [['Plano novo', st.campos?.pl_nome || '—'], ['Endereço', st.resumo?.contrato?.endereco || '—']],
    campos: [
      { id: 'os_numero', label: 'Número da OS criada no IXC', placeholder: 'Ex.: 123456' },
      { id: 'os_janela', label: 'Data e horário confirmado', placeholder: 'Ex.: 22/12 · 09:00 às 10:00' },
    ],
    checks: ['Cliente confirmou o horário e o acesso ao local', 'OS de troca de aparelho criada', 'Agendamento confirmado na agenda'],
    opcoesTitulo: 'Depois da visita',
    opcoes: [
      { label: 'Criar lembrete para conferir', desc: 'Volta em "Em andamento" depois da visita, para testar com o cliente', next: 's77', agendar: true },
      { label: 'O aparelho já foi trocado', desc: 'Conferir a velocidade agora', next: 's77', resultado: '' },
      { label: 'Finalizar sem lembrete', desc: 'Só se outra pessoa já vai acompanhar', next: 's46', resultado: 'Encaminhado / agendado' },
    ],
    botao: 'Confirmar visita',
  },

  s77: {
    num: '77', etapa: 4, area: 'Troca de plano', titulo: 'Conferir a velocidade nova', tipo: 'planoFim',
    fala: 'A troca do plano foi feita. Pode reiniciar o aparelho da internet e fazer um teste de velocidade, perto dele, para confirmar?',
    info: (st) => [['Plano novo', st.campos?.pl_nome || '—'], ...(st.campos?.pl_aparelho === 'troca' ? [['OS do aparelho', st.campos?.os_numero || '—']] : [])],
    opcoesTitulo: 'Como ficou?',
    opcoes: [
      { label: 'Está tudo certo', desc: 'Finalizar o atendimento', next: 's46', resultado: 'Resolvido e confirmado', checks: ['Cliente testou e confirmou que está funcionando', 'Cliente sabe quando vem a próxima fatura'] },
      { label: 'Continua na velocidade antiga', desc: 'Voltar e conferir o ajuste da velocidade', next: 's75', resultado: '' },
      { label: 'A internet está com problema', desc: 'Abrir o suporte técnico', next: 's05', resultado: '' },
      { label: 'O aparelho ainda não foi trocado', desc: 'Combinar outro dia', next: 's76', resultado: '', aparelho: true },
    ],
    botao: 'Registrar conferência',
  },

  // ---------------- MUDANÇA DE ENDEREÇO (a OS abre pelo painel quando GRAVACAO_OS está liberada; o endereço do cadastro é trocado pelo painel quando GRAVACAO_ENDERECO está liberada) ----------------
  s50: {
    num: '50', etapa: 4, area: 'Mudança de endereço', titulo: 'Endereço novo e cobertura', tipo: 'mudancaEndereco',
    aviso: 'Se a internet também vai para o nome de outra pessoa, volte e escolha “Troca de titularidade”.',
    fala: (st) => falaCobertura(st, 's50', {
      inicio: 'Vamos cuidar da sua mudança. Qual é o CEP do endereço novo? Vou verificar se temos cobertura no local.',
      dados: 'Para continuar, me passe o endereço novo completo, com o número da casa, o bairro e a cidade.',
    }),
    info: (st) => [['Endereço atual', st.resumo?.contrato?.endereco || st.contrato?.endereco || '—']],
    camposTitulo: 'Endereço novo',
    campos: [
      { id: 'me_endereco', label: 'Rua', placeholder: 'Ex.: Rua das Flores', obrigatorio: true },
      { id: 'me_numero', label: 'Número', placeholder: 'Ex.: 120 ou S/N', obrigatorio: true },
      { id: 'me_bairro', label: 'Bairro', placeholder: 'Ex.: Centro', obrigatorio: true },
      { id: 'me_cidade', label: 'Cidade', placeholder: 'Ex.: Osasco', obrigatorio: true },
      { id: 'me_cep', label: 'CEP', placeholder: 'Ex.: 06000-000', obrigatorio: true, digitos: [8, 8], falta: 'Confira o CEP: são 8 números.' },
      { id: 'me_complemento', label: 'Complemento ou referência (opcional)', placeholder: 'Ex.: casa 2, perto do mercado' },
    ],
    opcoesTitulo: 'Próximo passo',
    opcoes: [
      { cobertura: 'tem', label: 'Tem cobertura', desc: 'Explicar as condições da mudança', next: 's51', resultado: '' },
      { cobertura: 'nao', label: 'Não tem cobertura', desc: 'Ver o que o cliente prefere fazer', next: 's54', resultado: '' },
      { label: 'Precisa verificar', desc: 'Encaminhar à equipe responsável, sem prometer', next: 's45', resultado: '' },
    ],
    botao: 'Continuar',
  },

  s51: {
    num: '51', etapa: 4, area: 'Mudança de endereço', titulo: 'Explicar as condições', tipo: 'mudancaCondicoes',
    fala: () => `Boa notícia: atendemos a região do endereço novo. ${window.REGRAS_COBERTURA.textoCheia} ${window.REGRAS_MUDANCA.textoCusto} Você só precisa levar o aparelho da internet, com a fonte de energia. O técnico faz o cabeamento no local. Podemos marcar?`,
    aviso: 'Se o cliente também quiser trocar de plano, ou se houver dúvida sobre valores, confirme com o responsável antes de prometer.',
    info: (st) => [['Plano atual', st.contrato?.plano || '—'], ['Endereço novo', [st.campos?.me_endereco, st.campos?.me_numero, st.campos?.me_bairro].filter(Boolean).join(', ') || '—']],
    opcoesTitulo: 'Resposta do cliente',
    opcoes: [
      { label: 'Aceitou', desc: 'Combinar a visita', next: 's52', resultado: '',
        checks: ['Cliente sabe do custo informado', 'Cliente sabe que precisa levar o aparelho e a fonte'] },
      { label: 'Vai pensar', desc: 'Registrar. Para falar depois, use "Agendar retorno"', next: 's46', resultado: 'Encaminhado / agendado' },
      { label: 'Não quer mais mudar', desc: 'Registrar e finalizar', next: 's46', resultado: 'Pedido concluído' },
    ],
    botao: 'Registrar resposta',
  },

  s52: {
    num: '52', etapa: 4, area: 'Mudança de endereço', titulo: 'Combinar a visita', tipo: 'mudancaVisita',
    fala: 'Quem vai receber o técnico, e qual é o telefone dessa pessoa? Vou combinar o dia com você. O horário é uma previsão, e o técnico entra em contato antes de chegar.',
    campos: [
      { id: 'me_recebe', label: 'Quem vai receber o técnico', placeholder: 'Nome da pessoa', obrigatorio: true },
      { id: 'me_telefone', label: 'Telefone dessa pessoa, com DDD', placeholder: '(11) 90000-0000', obrigatorio: true, digitos: [10, 13], falta: 'Informe o telefone com DDD.' },
      { id: 'me_obs', label: 'Observação para o técnico (opcional)', placeholder: 'Ex.: só pode depois das 13h' },
      { id: 'os_numero', label: 'Número da OS', placeholder: 'Preenchido ao abrir a OS pelo painel', obrigatorio: true, digitos: [1, 15], falta: 'Confira o número da OS: use só números.' },
    ],
    checks: ['OS de mudança de endereço aberta, com o mesmo dia e horário', 'Mensagem enviada e confirmada pelo cliente'],
    opcoesTitulo: 'Depois da visita',
    opcoes: [
      { label: 'Criar lembrete para conferir', desc: 'Volta em "Em andamento" depois da visita, para confirmar com o cliente', next: 's53', agendar: true },
      { label: 'Finalizar sem lembrete', desc: 'Só se outra pessoa já vai acompanhar', next: 's46', resultado: 'Encaminhado / agendado' },
    ],
    botao: 'Confirmar visita',
  },

  s53: {
    num: '53', etapa: 4, area: 'Mudança de endereço', titulo: 'Conferir a mudança depois da visita', tipo: 'mudancaConferencia',
    fala: 'Olá, {primeiroNome}! Aqui é da JMS. Quero saber se deu tudo certo com a mudança. A internet está funcionando bem no endereço novo?',
    aviso: 'Confira a OS no IXC antes de falar com o cliente.',
    info: (st) => [['Visita combinada', st.campos?.me_combinado || '—'], ['OS', st.campos?.me_os || '—'], ['Endereço novo', [st.campos?.me_endereco, st.campos?.me_numero, st.campos?.me_bairro].filter(Boolean).join(', ') || '—'], ['Endereço no contrato', st.resumo?.contrato?.endereco || '—']],
    opcoesTitulo: 'Como ficou?',
    opcoes: [
      { label: 'Mudança concluída', desc: 'Internet funcionando no endereço novo', next: 's46', resultado: 'Resolvido e confirmado',
        checks: ['Cliente confirmou que a internet está funcionando', 'Cliente confirmou que o endereço novo está certo'] },
      { label: 'Visita remarcada ou não realizada', desc: 'Combinar outro dia e avisar o cliente', next: 's52', resultado: '' },
      { label: 'Internet com problema', desc: 'Abrir o suporte técnico', next: 's05', resultado: '' },
      { valor: 'desistiu', label: 'Cliente desistiu da mudança', desc: 'Voltar o endereço antigo e finalizar', next: 's46', resultado: 'Pedido concluído',
        checks: ['OS de mudança cancelada no IXC'] },
    ],
    botao: 'Registrar conferência',
  },

  s54: {
    num: '54', etapa: 4, area: 'Mudança de endereço', titulo: 'Endereço novo sem cobertura', tipo: 'mudancaSemCobertura',
    fala: 'Neste momento não temos cobertura no endereço novo. Quero ver com você o que fica melhor para o seu contrato.',
    aviso: 'Não prometa data de cobertura nem isenção de multa. Se o cliente perguntar sobre valores, confirme com o responsável.',
    camposTitulo: 'Endereço novo, para o responsável analisar',
    campos: [
      { id: 'me_endereco', label: 'Rua', placeholder: 'Ex.: Rua das Flores', obrigatorio: true },
      { id: 'me_numero', label: 'Número', placeholder: 'Ex.: 120 ou S/N', obrigatorio: true },
      { id: 'me_bairro', label: 'Bairro', placeholder: 'Ex.: Centro', obrigatorio: true },
      { id: 'me_cidade', label: 'Cidade', placeholder: 'Ex.: Osasco', obrigatorio: true },
    ],
    opcoesTitulo: 'O que o cliente prefere?',
    opcoes: [
      { pedeDados: true, label: 'Falar com o responsável', desc: 'Encaminhar para analisar as opções', next: 's45', resultado: '' },
      { label: 'Manter no endereço atual', desc: 'Registrar e finalizar, sem alterar o contrato', next: 's46', resultado: 'Pedido concluído' },
      { label: 'Cancelar o contrato', desc: 'Abrir o procedimento de cancelamento', next: 's42', resultado: '' },
    ],
    botao: 'Registrar escolha',
  },

  // ---------------- TROCA DE TITULARIDADE (o painel guia e confere: cadastro, contrato, OS e cancelamento são feitos no IXC) ----------------
  // Regras da JMS: o titular antigo não paga multa; o boleto vencido precisa ser assumido pelo novo; do boleto a vencer
  // cobra só os dias usados, do antigo ou, se ele não quiser, do novo; sem acordo a troca não segue; o crédito reprovado não cobra taxa.
  s55: {
    num: '55', etapa: 4, area: 'Troca de titularidade', titulo: 'Quem será o novo titular?',
    fala: (st) => (st.produto === CHIP ? 'Claro, posso ajudar com a troca. O número da linha continua o mesmo. Quem será o novo titular?'
      : 'Claro, posso ajudar com a troca. A internet vai continuar no mesmo endereço ou vai para outro lugar? E quem será o novo titular?'),
    aviso: (st) => (st.produto === CHIP ? 'Confira se este contrato é só do chip. Se o chip vier junto com a internet, a troca muda o contrato inteiro: fale com o supervisor. ' : '') + 'O titular antigo não paga multa na troca. É feito um contrato novo para o novo titular, e o antigo é cancelado por último.',
    info: (st) => [['Titular atual', st.cliente?.nome || '—'], ['Contrato', [st.contrato?.id, st.contrato?.plano].filter(Boolean).join(' · ') || '—'], ...(st.produto === CHIP ? [] : [['Endereço atual', st.resumo?.contrato?.endereco || st.contrato?.endereco || '—']])],
    checks: ['O titular atual confirmou que quer passar o contrato'],
    opcoesTitulo: 'Como vai ficar?',
    salvarComo: 'titularidade',
    opcoes: [
      { valor: 'mesmo', label: 'Só muda o titular', desc: 'A internet continua no mesmo endereço', next: 's57', resultado: '', so: SEM_CHIP },
      { valor: 'outro', label: 'Novo titular em outro endereço', desc: 'Muda o nome e o endereço: começa pela cobertura', next: 's56', resultado: '', so: SEM_CHIP },
      { valor: 'fica', label: 'Titular atual se muda e outra pessoa fica', desc: 'Primeiro a troca. No fim, a internet do titular atual no endereço novo', next: 's57', resultado: '', so: SEM_CHIP },
      { valor: 'mesmo', label: 'Passar a linha para outra pessoa', desc: 'O número continua o mesmo', next: 's57', resultado: '', so: [CHIP] },
    ],
    botao: 'Continuar',
  },

  s56: {
    num: '56', etapa: 4, area: 'Troca de titularidade', titulo: 'Endereço do novo titular e cobertura', tipo: 'mudancaEndereco',
    fala: (st) => falaCobertura(st, 's56', {
      inicio: 'Qual é o CEP do endereço onde a internet vai ficar? Vou verificar se temos cobertura no local.',
      dados: 'Para continuar, me passe o endereço completo, com o número da casa, o bairro e a cidade.',
    }),
    info: (st) => [['Endereço atual', st.resumo?.contrato?.endereco || st.contrato?.endereco || '—']],
    camposTitulo: 'Endereço novo',
    campos: [
      { id: 'me_endereco', label: 'Rua', placeholder: 'Ex.: Rua das Flores', obrigatorio: true },
      { id: 'me_numero', label: 'Número', placeholder: 'Ex.: 120 ou S/N', obrigatorio: true },
      { id: 'me_bairro', label: 'Bairro', placeholder: 'Ex.: Centro', obrigatorio: true },
      { id: 'me_cidade', label: 'Cidade', placeholder: 'Ex.: Osasco', obrigatorio: true },
      { id: 'me_cep', label: 'CEP', placeholder: 'Ex.: 06000-000', obrigatorio: true, digitos: [8, 8], falta: 'Confira o CEP: são 8 números.' },
      { id: 'me_complemento', label: 'Complemento ou referência (opcional)', placeholder: 'Ex.: casa 2, perto do mercado' },
    ],
    opcoesTitulo: 'Próximo passo',
    opcoes: [
      { cobertura: 'tem', label: 'Tem cobertura', desc: 'Seguir com a troca de titularidade', next: 's57', resultado: '' },
      { cobertura: 'nao', label: 'Não tem cobertura', desc: 'Ver o que o cliente prefere fazer', next: 's54', resultado: '' },
      { label: 'Precisa verificar', desc: 'Encaminhar à equipe responsável, sem prometer', next: 's45', resultado: '' },
    ],
    botao: 'Continuar',
  },

  s57: {
    num: '57', etapa: 4, area: 'Troca de titularidade', titulo: 'Boleto em aberto e novo titular', tipo: 'titularNovo',
    fala: (st) => `Agora preciso ${st.produto === CHIP ? 'do número da linha e ' : ''}dos dados do novo titular: nome completo, CPF ou CNPJ, data de nascimento, telefone${st.produto === CHIP ? ', e-mail e endereço completo' : ' e e-mail'}.`, // com boleto em aberto, o painel troca pela pergunta do boleto
    opcoesTitulo: 'Próximo passo',
    opcoes: [
      { valor: 'segue', pedeDados: true, label: 'Seguir com a troca', desc: 'Boletos combinados, ou não há boleto', next: 's58', resultado: '' },
      { valor: 'para', label: 'Ninguém quer assumir o boleto', desc: 'A troca não segue. Registrar e finalizar', next: 's46', resultado: 'Pedido concluído',
        checks: ['Cliente avisado de que a troca não segue com o boleto em aberto'] },
    ],
    camposTitulo: 'Dados do novo titular',
    campos: [
      { id: 'ch_numero', label: 'Número da linha, com DDD', placeholder: '(11) 90000-0000', obrigatorio: true, digitos: [10, 13], falta: 'Informe o número da linha com DDD.', so: [CHIP] },
      { id: 'tt_nome', label: 'Nome completo', placeholder: 'Nome do novo titular', obrigatorio: true },
      { id: 'tt_documento', label: 'CPF ou CNPJ', placeholder: 'Confirme com o novo titular', obrigatorio: true, resumo: 'mascarado' },
      { id: 'tt_nascimento', label: 'Data de nascimento, se for pessoa física', placeholder: 'Ex.: 20/05/1990', resumo: 'fora' },
      { id: 'tt_telefone', label: 'Telefone com DDD', placeholder: '(11) 90000-0000', obrigatorio: true, digitos: [10, 13], falta: 'Informe o telefone com DDD.' },
      { id: 'tt_email', label: 'E-mail (opcional)', placeholder: 'Para enviar o contrato e os boletos', resumo: 'fora' },
      { id: 'tt_endereco', label: 'Endereço completo, com CEP', placeholder: 'Ex.: Rua das Flores, 120, Centro, Osasco, 06000-000', obrigatorio: true, resumo: 'fora', so: [CHIP] },
    ],
    botao: 'Continuar',
  },

  s58: {
    num: '58', etapa: 4, area: 'Troca de titularidade', titulo: 'Análise de crédito do novo titular', tipo: 'titularCredito',
    fala: 'Obrigado pelos dados. Só um instante, vou consultar as condições do contrato novo.',
    aviso: 'O painel não faz a consulta de crédito. Consulte do jeito que a JMS já faz e marque o resultado. Não comente o resultado da análise com o cliente.',
    info: (st) => [['Novo titular', st.campos?.tt_nome || '—'], ['CPF ou CNPJ', st.campos?.tt_documento || '—']],
    opcoesTitulo: 'Resultado da consulta',
    opcoes: [
      { valor: 'aprovado', label: 'Aprovado', desc: 'Seguir para as condições do contrato novo', next: 's59', resultado: '' },
      { valor: 'reprovado', label: 'Reprovado', desc: 'Seguir do mesmo jeito, sem cobrar taxa', next: 's59', resultado: '' },
      { valor: 'revisao', label: 'Precisa de revisão', desc: 'Encaminhar ao responsável, sem julgar o cliente', next: 's45', resultado: '' },
      { valor: 'desistiu', label: 'O cliente não quer seguir', desc: 'Registrar e finalizar', next: 's46', resultado: 'Pedido concluído' },
    ],
    botao: 'Registrar resultado',
  },

  s59: {
    num: '59', etapa: 4, area: 'Troca de titularidade', titulo: 'Combinar o contrato novo', tipo: 'titularCondicoes',
    fala: 'Vou confirmar com o novo titular o plano, o vencimento e as condições. O contrato novo começa com uma fidelidade nova. Está tudo certo?',
    opcoesTitulo: 'Resposta do novo titular',
    opcoes: [
      { label: 'Aceitou', desc: 'Fazer o contrato novo', next: 's60', resultado: '', checks: ['Novo titular recebeu as condições e aceitou'] },
      { label: 'Vai pensar', desc: 'Registrar. Para falar depois, use "Agendar retorno"', next: 's46', resultado: 'Encaminhado / agendado' },
      { label: 'Não quer', desc: 'Registrar e finalizar. O contrato atual não muda', next: 's46', resultado: 'Pedido concluído' },
    ],
    botao: 'Registrar resposta',
  },

  s60: {
    num: '60', etapa: 4, area: 'Troca de titularidade', titulo: 'Fazer o contrato novo no IXC', tipo: 'titularContrato',
    fala: 'Estou preparando o contrato novo e vou enviar para a assinatura do novo titular. Assim que assinar, me avise por aqui.',
    aviso: 'Não cancele o contrato antigo agora. Ele é o último passo.',
    camposTitulo: 'Contrato novo',
    campos: [{ id: 'tt_contrato', label: 'Número do contrato novo', placeholder: 'Ex.: 23254', obrigatorio: true, digitos: [1, 15], falta: 'Confira o número do contrato: use só números.' }],
    checks: (st) => (st.produto === CHIP ? CHECKS_CONTRATO_NOVO.chip : CHECKS_CONTRATO_NOVO.internet),
    botao: 'Continuar', next: (st) => (st.titularidade === 'outro' ? 's61' : 's62'),
  },

  s61: {
    num: '61', etapa: 4, area: 'Troca de titularidade', titulo: 'Combinar a visita no endereço novo', tipo: 'titularVisita',
    fala: 'Quem vai receber o técnico, e qual é o telefone dessa pessoa? O horário é uma previsão, e o técnico entra em contato antes de chegar.',
    aviso: 'Abra a OS no IXC, no contrato novo, com o assunto “Mudança de endereço”. O contrato antigo só é cancelado depois da visita.',
    camposTitulo: 'Quem recebe e a OS',
    campos: [
      { id: 'me_recebe', label: 'Quem vai receber o técnico', placeholder: 'Nome da pessoa', obrigatorio: true },
      { id: 'me_telefone', label: 'Telefone dessa pessoa, com DDD', placeholder: '(11) 90000-0000', obrigatorio: true, digitos: [10, 13], falta: 'Informe o telefone com DDD.' },
      { id: 'me_obs', label: 'Observação para o técnico (opcional)', placeholder: 'Ex.: só pode depois das 13h' },
      { id: 'tt_os', label: 'Número da OS', placeholder: 'Ex.: 142737', obrigatorio: true, digitos: [1, 15], falta: 'Confira o número da OS: use só números.' },
    ],
    checks: ['OS aberta no contrato novo, com o mesmo dia e horário', 'Mensagem enviada e confirmada pelo cliente'],
    opcoesTitulo: 'E agora?',
    opcoes: [
      { label: 'Criar lembrete para depois da visita', desc: 'Volta em "Em andamento" para conferir e cancelar o contrato antigo', next: 's62', agendar: true },
      { label: 'A visita já foi feita', desc: 'Internet funcionando no endereço novo', next: 's62', resultado: '' },
    ],
    botao: 'Confirmar visita',
  },

  s62: {
    num: '62', etapa: 4, area: 'Troca de titularidade', titulo: 'Cancelar o contrato antigo', tipo: 'titularFim',
    fala: (st) => `O contrato novo está pronto. Vou encerrar o contrato antigo, sem multa pela troca de titularidade. ${st.produto === CHIP ? 'A linha' : 'A internet'} está funcionando normalmente?`,
    aviso: 'Só cancele depois de conferir que o contrato novo está ativo e o serviço está funcionando.',
    checks: (st) => (st.produto === CHIP ? CHECKS_FIM_TROCA.chip : CHECKS_FIM_TROCA.internet),
    opcoesTitulo: 'Falta alguma coisa?',
    opcoes: [
      { valor: 'fim', label: 'Troca concluída', desc: 'Finalizar o atendimento', next: 's46', resultado: 'Resolvido e confirmado' },
      { valor: 'instalar', label: 'Titular antigo quer internet em outro endereço', desc: 'Abrir uma contratação nova para ele: começa pela cobertura', next: 's19', resultado: '', so: SEM_CHIP },
    ],
    botao: 'Continuar',
  },

  // ---------------- CHIP (nada é gravado: o atendente confere e resolve no sistema da Tip Brasil) ----------------
  s63: {
    num: '63', etapa: 4, area: 'Chip', titulo: 'O que está acontecendo com o chip?', tipo: 'chip',
    fala: 'Só para eu ajudar certo: é a internet do celular, pelo chip, ou a internet da sua casa? E qual é o número da linha?',
    aviso: 'Confirme se é o chip mesmo. Muita gente chama no suporte do chip para falar da internet de casa.',
    opcoesTitulo: 'Selecione a situação',
    opcoes: [
      { pedeDados: true, label: 'Sem internet ou internet lenta', desc: 'Dados móveis não funcionam', next: 's64', resultado: '' },
      { pedeDados: true, label: 'Sem sinal', desc: 'O celular não acha a rede', next: 's64', resultado: '' },
      { pedeDados: true, label: 'Não faz ou não recebe ligação', desc: 'A chamada cai ou não completa', next: 's64', resultado: '' },
      { pedeDados: true, label: 'Linha bloqueada', desc: 'Atraso, ou já pagou e não voltou', next: 's64', resultado: '' },
      { pedeDados: true, label: 'Trocou de celular e parou', desc: 'Conferir o chip e a configuração', next: 's64', resultado: '' },
      { pedeDados: true, label: 'Perdeu, quebrou ou quer trocar o chip', desc: 'Chip físico ou virtual (eSIM)', next: 's66', resultado: '' },
      { pedeDados: true, label: 'Portabilidade', desc: 'Trazer ou levar o número', next: 's67', resultado: '' },
      { label: 'Quer contratar um chip', desc: 'Registrar e encaminhar', next: 's45', roteiro: 'venda', resultado: '' },
      { label: 'É a internet de casa', desc: 'Abrir o suporte da internet', next: 's05', resultado: '', produto: 'Internet' },
    ],
    camposTitulo: 'Linha',
    campos: [{ id: 'ch_numero', label: 'Número da linha, com DDD', placeholder: '(11) 90000-0000', obrigatorio: true, digitos: [10, 13], falta: 'Informe o número da linha com DDD.' }],
    botao: 'Continuar',
  },

  s64: {
    num: '64', etapa: 4, area: 'Chip', titulo: 'Conferir antes dos testes', tipo: 'chipConferir',
    fala: 'Vou conferir a sua linha, a fatura e o consumo do plano. Só um instante.',
    opcoesTitulo: 'O que você encontrou?',
    opcoes: [
      { label: 'Está tudo certo', desc: 'Seguir para os testes no celular', next: 's65', resultado: '',
        checks: ['Linha ativa na Tip Brasil', 'Franquia de internet conferida na Tip Brasil: ainda tem saldo', 'Tip Brasil sem instabilidade'] },
      { label: 'Fatura atrasada', desc: 'Ir para o financeiro', next: 's29', resultado: '' },
      { label: 'Fatura paga, mas a linha não voltou', desc: 'Conferir a liberação e seguir para os testes', next: 's65', resultado: '',
        checks: ['Pagamento já aparece no IXC', 'Linha liberada na Tip Brasil'] },
      { label: 'A franquia de internet acabou', desc: 'Explicar ao cliente e finalizar', next: 's46', resultado: 'Resolvido e confirmado',
        checks: ['Cliente sabe que a internet do plano acabou, e que ilimitado é só WhatsApp e ligações'] },
      { label: 'Tip Brasil com instabilidade', desc: 'Registrar e avisar o cliente quando voltar', next: 's45', resultado: '' },
    ],
    botao: 'Continuar',
  },

  s65: {
    num: '65', etapa: 4, area: 'Chip', titulo: 'Testes no celular', tipo: 'chipTestes',
    fala: 'Vamos fazer alguns testes rápidos no seu celular. Vou passar um de cada vez, e você me diz se voltou.',
    opcoesTitulo: 'Resultado',
    opcoes: [
      { label: 'Voltou a funcionar', desc: 'Confirmar com o cliente e finalizar', next: 's46', resultado: 'Resolvido e confirmado', checks: ['Cliente confirmou que voltou a funcionar'] },
      { label: 'Não resolveu: abrir ticket na Tip Brasil', desc: 'Depois de fazer todos os testes', next: 's68', resultado: '',
        checks: ['Modo avião ligado e desligado', 'Celular reiniciado', 'Chip retirado e colocado de novo, ou é chip virtual', 'Testado em outro celular, ou o cliente não tem outro', 'Configuração da APN conferida', 'Print da tela do celular recebido, ou o cliente não conseguiu enviar'] },
      { label: 'O problema é o chip', desc: 'Trocar por um novo', next: 's66', resultado: '' },
    ],
    botao: 'Registrar resultado',
  },

  s66: {
    num: '66', etapa: 4, area: 'Chip', titulo: 'Trocar o chip', tipo: 'chipTroca',
    fala: () => `O número continua o mesmo, e o chip antigo para de funcionar assim que a troca é feita. O chip físico novo custa R$ ${window.REGRAS_CHIP.valorChip.toFixed(2).replace('.', ',')}, e o virtual não tem custo. O seu chip é físico ou virtual?`,
    aviso: 'Pergunte primeiro se é chip físico ou virtual (eSIM). Se foi perda ou roubo, bloqueie a linha na Tip Brasil antes da troca.',
    opcoesTitulo: 'Como será o chip novo?',
    opcoes: [
      { pedeDados: true, label: 'Chip físico', desc: 'Com custo. Combinar a entrega e criar um lembrete para conferir', next: 's69', agendar: true,
        checks: ['Cliente aceitou o valor do chip novo', 'Cliente sabe que o número continua e que o chip antigo para', 'Troca feita na Tip Brasil e entrega combinada'] },
      { label: 'Chip virtual (eSIM)', desc: 'Sem custo. Gerar e enviar o QR Code', next: 's69', resultado: '',
        checks: ['Cliente sabe que o número continua e que o chip antigo para', 'QR Code gerado na Tip Brasil e enviado', 'Cliente leu o QR Code conectado a um Wi-Fi'] },
      { label: 'O cliente não quer trocar', desc: 'Registrar e finalizar', next: 's46', resultado: 'Pedido concluído' },
    ],
    camposTitulo: 'Entrega',
    campos: [
      { id: 'ch_entrega', label: 'Endereço da entrega', placeholder: 'Ex.: Rua das Flores, 120, Centro', obrigatorio: true },
      { id: 'ch_quando', label: 'Dia e período combinados', placeholder: 'Ex.: hoje à tarde', obrigatorio: true },
      { id: 'ch_recebe', label: 'Quem recebe (opcional)', placeholder: 'Nome e telefone' },
    ],
    botao: 'Continuar',
  },

  s67: {
    num: '67', etapa: 4, area: 'Chip', titulo: 'Portabilidade', tipo: 'chipPortabilidade',
    fala: () => `Você quer trazer o seu número para a JMS ou já fez o pedido? O número continua o mesmo${window.REGRAS_CHIP.prazoPortabilidade ? `, e a troca leva ${window.REGRAS_CHIP.prazoPortabilidade}` : ''}. O chip da outra operadora para de funcionar quando a troca acontece.`,
    aviso: 'Entregue o chip da JMS antes de a linha antiga parar. Sem ele, o cliente fica sem telefone.',
    info: () => [['Prazo da portabilidade', window.REGRAS_CHIP.prazoPortabilidade || 'Confirmar com o supervisor']],
    opcoesTitulo: 'Qual é a situação?',
    opcoes: [
      { pedeDados: true, label: 'Quer trazer o número para a JMS', desc: 'Fazer o pedido e criar um lembrete para conferir', next: 's69', agendar: true,
        checks: ['A linha está no nome de quem vai contratar', 'Pedido de portabilidade feito na Tip Brasil', 'Entrega do chip combinada para antes da troca', 'Cliente sabe quando a linha antiga vai parar'] },
      { pedeDados: true, label: 'Ficou sem sinal e ainda não recebeu o chip', desc: 'Entregar com prioridade e criar um lembrete', next: 's69', agendar: true,
        checks: ['Entrega do chip combinada com prioridade', 'Cliente informado do horário da entrega'] },
      { label: 'Já está com o chip da JMS e não funciona', desc: 'Fazer os testes no celular', next: 's65', resultado: '' },
      { label: 'Quer levar o número para outra operadora', desc: 'Registrar e encaminhar', next: 's45', resultado: '' },
    ],
    camposTitulo: 'Dados',
    campos: [
      { id: 'ch_operadora', label: 'Operadora de onde vem o número', placeholder: 'Ex.: Claro', obrigatorio: true },
      { id: 'ch_entrega', label: 'Endereço da entrega do chip', placeholder: 'Ex.: Rua das Flores, 120, Centro', obrigatorio: true },
      { id: 'ch_quando', label: 'Dia e período combinados', placeholder: 'Ex.: amanhã de manhã', obrigatorio: true },
    ],
    botao: 'Continuar',
  },

  s68: {
    num: '68', etapa: 4, area: 'Chip', titulo: 'Abrir ticket na Tip Brasil', tipo: 'chipTicket',
    fala: 'Fizemos todos os testes. Vou abrir um chamado com a operadora e acompanho para você. Assim que eu tiver a resposta, entro em contato.',
    camposTitulo: 'Ticket',
    campos: [
      { id: 'ch_ticket', label: 'Número do ticket na Tip Brasil', placeholder: 'Copie do sistema da Tip Brasil', obrigatorio: true },
      { id: 'ch_prazo', label: 'Previsão de resposta', placeholder: 'Ex.: até amanhã às 12h', obrigatorio: true },
    ],
    checks: ['Ticket aberto na Tip Brasil, com o print, se houver', 'Cliente informado da previsão de resposta'],
    opcoesTitulo: 'Acompanhamento',
    opcoes: [
      { label: 'Criar lembrete para conferir', desc: 'Volta em "Em andamento" para falar com o cliente', next: 's69', agendar: true },
      { label: 'Finalizar sem lembrete', desc: 'Só se outra pessoa já vai acompanhar', next: 's46', resultado: 'Encaminhado / agendado' },
    ],
    botao: 'Continuar',
  },

  s69: {
    num: '69', etapa: 4, area: 'Chip', titulo: 'Conferir se o chip funcionou', tipo: 'chipFim',
    fala: 'Olá, {primeiroNome}! Aqui é da JMS. Quero saber do seu chip: a internet e as ligações estão funcionando?',
    info: (st) => [['Linha', st.campos?.ch_numero || '—'], ['Ticket na Tip Brasil', st.campos?.ch_ticket || '—'], ['Entrega combinada', st.campos?.ch_quando || '—']],
    opcoesTitulo: 'Como ficou?',
    opcoes: [
      { label: 'Está funcionando', desc: 'Finalizar o atendimento', next: 's46', resultado: 'Resolvido e confirmado', checks: ['Cliente confirmou internet e ligações'] },
      { label: 'Ainda não funciona', desc: 'Repetir os testes no celular', next: 's65', resultado: '' },
      { label: 'Não recebeu o chip', desc: 'Combinar outra entrega', next: 's66', resultado: '' },
    ],
    botao: 'Registrar',
  },

  // ---------------- COMERCIAL (o painel não grava: prospecção, cadastro, contrato e OS são feitos no IXC) ----------------
  s19: {
    num: '19', etapa: 4, area: 'Comercial', titulo: 'Consultar a cobertura', tipo: 'cobertura',
    fala: (st) => falaCobertura(st, 's19', {
      inicio: 'Que bom que entrou em contato! Qual é o CEP do endereço onde você quer a internet? Vou verificar se temos cobertura.',
      dados: 'Para continuar, me passe seu nome, o telefone e o endereço completo, com o número.',
    }),
    camposTitulo: 'Dados do cliente',
    campos: [
      { id: 'vd_nome', label: 'Nome', placeholder: 'Nome completo', obrigatorio: true },
      { id: 'vd_telefone', label: 'Telefone com DDD', placeholder: '(11) 90000-0000', obrigatorio: true, minDigitos: 10 },
      { id: 'vd_endereco', label: 'Rua e número', placeholder: 'Ex.: Rua das Flores, 120', obrigatorio: true },
      { id: 'vd_bairro', label: 'Bairro e cidade', placeholder: 'Ex.: Centro, Osasco', obrigatorio: true },
      { id: 'vd_cep', label: 'CEP', placeholder: 'Ex.: 06000-000', obrigatorio: true, digitos: [8, 8], falta: 'Confira o CEP: são 8 números.' },
      { id: 'vd_complemento', label: 'Complemento ou referência (opcional)', placeholder: 'Ex.: casa 2, perto do mercado' },
    ],
    opcoesTitulo: 'Próximo passo',
    salvarComo: 'venda',
    opcoes: [
      { valor: 'novo', cobertura: 'tem', label: 'Tem cobertura', desc: 'Entender o uso e apresentar os planos', next: 's21', resultado: '' },
      { valor: 'novo', cobertura: 'nao', label: 'Não tem cobertura', desc: 'Registrar o interesse', next: 's20', resultado: '' },
      { valor: 'novo', label: 'Precisa de análise', desc: 'Encaminhar para a equipe de rede, sem prometer', next: 's45', resultado: '' },
    ],
    botao: 'Continuar',
  },

  s20: {
    num: '20', etapa: 4, area: 'Comercial', titulo: 'Endereço sem cobertura', tipo: 'semCobertura',
    fala: 'Neste momento ainda não temos disponibilidade nesse endereço. Posso registrar seu interesse para que nossa equipe avise se a cobertura chegar à sua região?',
    aviso: 'Não prometa data nem expansão da rede.',
    camposTitulo: 'Dados para avisar o cliente',
    campos: [
      { id: 'vd_nome', label: 'Nome', placeholder: 'Nome completo', obrigatorio: true },
      { id: 'vd_telefone', label: 'Telefone com DDD', placeholder: '(11) 90000-0000', obrigatorio: true, minDigitos: 10 },
      { id: 'vd_endereco', label: 'Rua e número', placeholder: 'Ex.: Rua das Flores, 120', obrigatorio: true },
      { id: 'vd_bairro', label: 'Bairro e cidade', placeholder: 'Ex.: Centro, Osasco', obrigatorio: true },
    ],
    opcoesTitulo: 'O cliente aceita ser avisado?',
    opcoes: [
      { pedeDados: true, label: 'Sim, quer ser avisado', desc: 'Registrar o interesse no IXC', next: 's46', resultado: 'Pedido concluído',
        checks: ['Interesse registrado na prospecção do IXC, com nome, telefone e endereço'] },
      { label: 'Não', desc: 'Agradecer e finalizar', next: 's46', resultado: 'Pedido concluído' },
    ],
    botao: 'Registrar resposta',
  },

  s21: {
    num: '21', etapa: 4, area: 'Comercial', titulo: 'Entender o uso da internet', tipo: 'uso',
    fala: 'O serviço será para sua casa ou empresa? Quantas pessoas e aparelhos costumam usar a internet, e o que vocês mais fazem online?',
    botao: 'Ver planos', next: 's22',
  },

  s22: {
    num: '22', etapa: 4, area: 'Comercial', titulo: 'Apresentar os planos', tipo: 'planos',
    fala: 'Com base no que me contou, vou mostrar as opções que atendem você. Posso explicar o que está incluso e comparar os valores.',
    opcoesTitulo: 'Resposta do cliente',
    opcoes: [
      { valor: 'escolheu', label: 'Escolheu um plano', desc: 'Seguir com o plano marcado', next: 's23', resultado: '' },
      { label: 'Vai pensar', desc: 'Registrar. Para ligar depois, use "Agendar retorno"', next: 's46', resultado: 'Encaminhado / agendado' },
      { label: 'Não quer', desc: 'Agradecer e finalizar, sem insistir', next: 's46', resultado: 'Pedido concluído' },
    ],
    botao: 'Registrar escolha',
  },

  s23: {
    num: '23', etapa: 4, area: 'Comercial', titulo: 'Consultar a análise de crédito', tipo: 'credito',
    fala: 'Para seguir com a contratação, preciso do CPF ou CNPJ do titular. Vou consultar as condições da instalação e já informo tudo antes de você decidir.',
    aviso: 'O painel não faz a consulta de crédito. Consulte do jeito que a JMS já faz e marque o resultado.',
    opcoesTitulo: 'Resultado da consulta',
    salvarComo: 'credito',
    opcoes: [
      { valor: 'aprovado', label: 'Aprovado', desc: 'Instalação grátis', next: 's24', resultado: '' },
      { valor: 'reprovado', label: 'Reprovado', desc: 'Pode contratar pagando a taxa de instalação', next: 's24', resultado: '' },
      { valor: 'revisao', label: 'Precisa de revisão', desc: 'Encaminhar ao responsável, sem julgar o cliente', next: 's45', resultado: '' },
      { valor: 'desistiu', label: 'O cliente não quer seguir', desc: 'Registrar e finalizar', next: 's46', resultado: 'Pedido concluído' },
    ],
    botao: 'Registrar resultado',
  },

  s24: {
    num: '24', etapa: 4, area: 'Comercial', titulo: 'Confirmar os dados e as condições', tipo: 'condicoes',
    fala: 'Antes de concluir, vou confirmar seu cadastro, os valores e as condições do contrato, para que fique tudo claro para você.',
    checks: ['Dados e endereço conferidos com o cliente', 'Cliente recebeu as condições e aceitou', 'Cadastro feito no IXC e contrato enviado para assinatura'],
    botao: 'Agendar a instalação', next: 's27',
  },

  s27: {
    num: '27', etapa: 4, area: 'Comercial', titulo: 'Agendar a instalação', tipo: 'instalacao',
    fala: 'Seu cadastro está pronto. Vamos escolher o dia da instalação e confirmar juntos o que foi contratado.',
    checks: ['Contrato assinado pelo cliente', 'OS de instalação criada no IXC, com o mesmo dia e período', 'Resumo enviado e confirmado pelo cliente'],
    botao: 'Concluir venda', next: 's46', resultadoSugerido: 'Pedido concluído',
  },

  s25: {
    num: '25', etapa: 4, area: 'Comercial', titulo: 'Plano maior ou mais cobertura', tipo: 'melhoria',
    fala: 'Pelo seu uso, pode existir uma opção mais adequada. Primeiro vou confirmar que não há falha no serviço atual e depois explico as alternativas, sem compromisso.',
    campos: [{ id: 'vd_necessidade', label: 'O que o cliente precisa (opcional)', placeholder: 'Ex.: mais velocidade para trabalhar, Wi-Fi no quarto' }],
    opcoesTitulo: 'O que atende o cliente?',
    salvarComo: 'venda',
    opcoes: [
      { valor: 'upgrade', label: 'Há uma falha para resolver', desc: 'Ir para o suporte antes de oferecer plano', next: 's05', resultado: '' },
      { valor: 'upgrade', label: 'Plano maior', desc: 'Trocar o plano no mesmo contrato', next: 's72', resultado: '' },
      { valor: 'upgrade', label: 'Wi-Fi não chega em todo lugar', desc: 'Encaminhar um ponto adicional, informando o custo antes', next: 's45', resultado: '' },
      { valor: 'novo', label: 'Internet em outro endereço', desc: 'Nova contratação: começa pela cobertura', next: 's19', resultado: '' },
      { valor: 'upgrade', label: 'Prefere manter como está', desc: 'Registrar e finalizar', next: 's46', resultado: 'Pedido concluído' },
    ],
    botao: 'Continuar',
  },

  // ---------------- ATENDIMENTO ATIVO E COBRANÇA (a JMS liga para o cliente) ----------------
  s40: {
    num: '40', etapa: 0, area: 'Atendimento ativo', titulo: 'Ligação da JMS para o cliente',
    fala: 'Olá! Sou {atendente}, da JMS Telecom. Tudo bem? Posso confirmar com quem estou falando?',
    aviso: 'Só fale de contrato ou fatura depois de confirmar a identidade. Se outra pessoa atender, não diga o assunto nem deixe recado sobre dívida.',
    campos: [{ id: 'ativo_procurado', label: 'Se não falou com o titular: nome ou contrato procurado', placeholder: 'Ex.: João Silva, contrato 1234' }],
    opcoesTitulo: 'Motivo da ligação',
    salvarComo: 'ativo',
    opcoes: [
      { valor: 'cobranca', label: 'Cobrança', desc: 'Cliente com boleto vencido', next: 's02' },
      { valor: 'posvenda', label: 'Pós-venda', desc: 'Instalação: 8 dias depois. Reparo: 2 dias depois', next: 's02' },
      { valor: 'retorno', label: 'Outro retorno', desc: 'Continuar um assunto que o cliente já abriu', next: 's02' },
      { valor: 'semcontato', label: 'Ninguém atendeu ou não é o titular', desc: 'Registrar a tentativa ou agendar outra ligação', next: 's46', resultado: 'Encaminhado / agendado' },
    ],
    botao: 'Continuar',
  },

  s34: {
    num: '34', etapa: 4, area: 'Cobrança', titulo: 'Falar da fatura em atraso', tipo: 'cobranca',
    fala: (st) => {
      const qtd = st.resumo?.financeiro.vencidos.length;
      const falhou = (st.resumo?.avisos || []).some((a) => a.startsWith('Financeiro'));
      if (!st.resumo || falhou) return 'Obrigado pela confirmação, {primeiroNome}. Só um momento, vou conferir as informações do seu contrato.';
      if (!qtd) return 'Obrigado pela confirmação, {primeiroNome}. Conferi aqui e não há fatura vencida no seu contrato.';
      return `Obrigado pela confirmação, {primeiroNome}. Vi que há ${qtd === 1 ? 'uma fatura em atraso' : `${qtd} faturas em atraso`} e quero ajudar você a regularizar. Como fica melhor para você?`;
    },
    opcoesTitulo: 'Qual foi a resposta?',
    opcoes: [
      { label: 'Pode pagar agora', desc: 'Enviar Pix ou segunda via', next: 's30' },
      { label: 'Precisa de prazo', desc: 'Combinar uma data', next: 's35' },
      { label: 'Já pagou', desc: 'Conferir comprovante e baixa', next: 's31' },
      { label: 'Tem dificuldade para pagar', desc: 'Montar um acordo', next: 's32' },
      { label: 'Pediu desbloqueio', desc: 'Conferir se pode usar o desbloqueio de confiança', next: 's47' },
      { label: 'Não quis conversar ou a ligação caiu', desc: 'Registrar a tentativa, sem insistir', next: 's46', resultado: 'Encaminhado / agendado' },
    ],
    botao: 'Registrar resposta',
  },

  s35: {
    num: '35', etapa: 4, area: 'Cobrança', titulo: 'Combinar a data do pagamento', tipo: 'compromisso',
    fala: 'Entendi. Qual data seria possível para você? Vou verificar as condições e confirmar o que podemos combinar.',
    aviso: 'Não prometa liberar a internet até a data combinada. Isso depende do supervisor.',
    opcoesTitulo: 'Resultado',
    opcoes: [
      { label: 'Data combinada e autorizada', desc: 'Agendar a conferência do pagamento', agendar: true, next: 's46' },
      { label: 'Precisa do supervisor', desc: 'Encaminhar para análise, sem prometer prazo', next: 's45' },
      { label: 'Prefere outra opção', desc: 'Negociar valores ou vencimento', next: 's32' },
    ],
    botao: 'Salvar compromisso',
  },

  s36: {
    num: '36', etapa: 4, area: 'Cobrança', titulo: 'Orientar o Pix do boleto',
    fala: 'Para o pagamento ser identificado mais fácil, recomendamos usar o Pix gerado no próprio boleto, pelo aplicativo ou site. Posso mostrar como localizar essa opção?',
    info: [
      ['Qual Pix usar', 'O que vem na própria fatura, não uma chave salva no banco'],
      ['Como pagar', 'Copiar o código e colar em "Pix copia e cola" no aplicativo do banco'],
      ['Antes de confirmar', 'Conferir se o recebedor é a JMS e se o valor está certo'],
    ],
    opcoesTitulo: 'Resultado',
    opcoes: [
      { label: 'Entendeu e consegue acessar', desc: 'Registrar orientação e finalizar', next: 's46', resultado: 'Pedido concluído' },
      { label: 'Precisa de ajuda para acessar', desc: 'Orientar a Central do Cliente', next: 's28' },
      { label: 'Já fez um Pix que não apareceu', desc: 'Conferir comprovante e baixa', next: 's31' },
    ],
    botao: 'Registrar orientação',
  },

  // ---------------- PÓS-VENDA ----------------
  s41: {
    num: '41', etapa: 4, area: 'Pós-venda', titulo: 'Avaliar a instalação ou o reparo', tipo: 'posVenda',
    fala: 'Obrigado pela confirmação, {primeiroNome}. Quero saber como ficou o serviço que fizemos. A internet está funcionando bem? E o atendimento do técnico, foi bom?',
    campos: [{ id: 'pv_obs', label: 'O que o cliente contou (opcional)', placeholder: 'Ex.: no quarto o Wi-Fi ainda chega fraco' }],
    opcoesTitulo: 'Resultado da ligação',
    opcoes: [
      { valor: 'satisfeito', label: 'Satisfeito e sem pendências', desc: 'Agradecer e finalizar', next: 's46', resultado: 'Resolvido e confirmado' },
      { valor: 'problema', label: 'O problema continua', desc: 'Abrir o suporte técnico agora', next: 's05' },
      { valor: 'reclamacao', label: 'Insatisfeito com o atendimento', desc: 'Encaminhar ao supervisor', next: 's45' },
      { valor: 'outro', label: 'Tem outro assunto', desc: 'Voltar aos motivos de atendimento', next: 's04' },
      { valor: 'interrompido', label: 'Não conseguiu conversar', desc: 'Registrar. Para tentar de novo, use "Agendar retorno"', next: 's46', resultado: 'Encaminhado / agendado' },
    ],
    botao: 'Registrar avaliação',
  },

  // ---------------- CANCELAMENTO ----------------
  // O pedido não pode ser dificultado: o motivo é opcional e a alternativa é oferecida uma vez só
  s42: {
    num: '42', etapa: 4, area: 'Cancelamento', titulo: 'Entender o pedido de cancelamento',
    fala: 'Entendo sua solicitação. Vou ajudar com o cancelamento. Se você quiser, pode me contar o motivo, para eu ver se consigo oferecer alguma solução.',
    aviso: 'O motivo é opcional. Se o cliente não quiser informar, siga direto com o pedido.',
    campos: [{ id: 'motivo_cancel', label: 'O que o cliente contou (opcional)', placeholder: 'Ex.: internet cai à noite, vai mudar de cidade' }],
    opcoesTitulo: 'Motivo informado',
    salvarComo: 'motivoCancelamento',
    opcoes: [
      { valor: 'tecnico', label: 'Falha técnica ou atendimento', desc: 'Oferecer solução, se o cliente quiser', next: 's43' },
      { valor: 'preco', label: 'Preço, benefícios ou concorrência', desc: 'Oferecer alternativa, se o cliente quiser', next: 's43' },
      { valor: 'mudanca', label: 'Mudança de endereço', desc: 'Verificar cobertura, se o cliente quiser', next: 's43', so: SEM_CHIP },
      { valor: 'pausa', label: 'Viagem, obra ou tempo sem usar', desc: 'Oferecer o congelamento, se o cliente quiser', next: 's43', so: SEM_CHIP },
      { valor: 'outro', label: 'Outro motivo ou não quer informar', desc: 'Seguir com o pedido, sem insistir', next: 's44', resultado: 'Pedido concluído' },
    ],
    botao: 'Continuar pedido',
  },

  s43: {
    num: '43', etapa: 4, area: 'Cancelamento', titulo: 'Oferecer uma alternativa',
    fala: 'Se você quiser, posso verificar uma alternativa para resolver essa situação. Caso prefira cancelar, seguimos com o seu pedido normalmente.',
    aviso: 'Ofereça uma vez só. Se o cliente quiser cancelar, siga na hora.',
    info: (st) => [{
      tecnico: ['Problema técnico', 'Fazer o diagnóstico e priorizar o reparo'],
      preco: ['Preço ou benefícios', 'Apresentar um plano compatível, só com condição autorizada'],
      mudanca: ['Mudança de endereço', 'Consultar a cobertura no endereço novo'],
      pausa: ['Tempo sem usar', 'Congelar o contrato até o cliente voltar'],
    }[st.motivoCancelamento] || ['Alternativa', 'Conforme o motivo informado']],
    campos: [{ id: 'alternativa_cancel', label: 'Alternativa oferecida', placeholder: 'Ex.: visita técnica amanhã de manhã' }],
    opcoesTitulo: 'Qual é a decisão do cliente?',
    opcoes: [
      { label: 'Deseja cancelar', desc: 'Seguir na hora, sem nova tentativa', next: 's44', resultado: 'Pedido concluído' },
      { label: 'Quer avaliar a alternativa', desc: 'Abrir o procedimento do motivo informado', next: (st) => (st.produto === CHIP ? (st.motivoCancelamento === 'tecnico' ? 's63' : 's45') : { tecnico: 's05', mudanca: 's50', preco: 's71', pausa: 's78' }[st.motivoCancelamento] || 'pendente_contratos'), resultado: 'Encaminhado / agendado' },
      { label: 'Aceitou a solução e quer manter', desc: 'Confirmar a condição combinada e finalizar', next: 's46', resultado: 'Resolvido e confirmado' },
    ],
    botao: 'Registrar decisão',
  },

  s44: {
    num: '44', etapa: 4, area: 'Cancelamento', titulo: 'Registrar o cancelamento', tipo: 'cancelamento',
    fala: 'Vou dar sequência ao seu cancelamento e explicar como fica o encerramento, os valores e a devolução do equipamento. Depois envio o protocolo.',
    campos: [
      { id: 'canc_equipamento', label: 'Como o equipamento será devolvido', placeholder: 'Ex.: cliente leva na loja até 03/01', so: SEM_CHIP },
      { id: 'canc_protocolo', label: 'Protocolo do pedido no IXC', placeholder: 'Ex.: 20261224001' },
    ],
    checks: ['Cancelamento registrado no IXC e protocolo enviado ao cliente', 'Cliente informado dos valores, do prazo e da devolução do equipamento, se houver'],
    botao: 'Registrar cancelamento', next: 's46', resultadoSugerido: 'Pedido concluído',
  },
};
