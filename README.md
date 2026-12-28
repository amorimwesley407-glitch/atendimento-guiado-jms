# Atendimento Guiado JMS

Painel local que conduz o atendente passo a passo, com base no protótipo
"Atendimento Guiado JMS". Ele **só consulta** o IXC
Provedor. A única exceção é autorizar ONU, que precisa ser liberada
a cada uso (veja abaixo).

## Como rodar

1. Tenha o **Node.js 18 ou superior** instalado (https://nodejs.org).
   Não é preciso `npm install`: o projeto não tem dependências.
2. Dê dois cliques em **`iniciar.bat`** (ou rode `node server.js` nesta pasta).
3. O painel abre em **http://localhost:3000**.

Por padrão ele sobe em **modo simulado** (`MODO=mock`), com dados de exemplo,
para testar as telas sem tocar no IXC. Para testar, busque por:

- `123.456.789-00` — cliente com 2 contratos (um online, outro offline com 38 sessões)
- `987.654.321-00` — cliente com acesso "Financeiro em atraso" e boletos vencidos
- `1234` — busca pelo número do contrato

## Ligar no IXC de verdade

1. No IXC, crie um **usuário de API** com permissão **somente de leitura** nas
   tabelas abaixo e gere o token.
2. Abra o arquivo **`.env`** (criado pelo `iniciar.bat` na primeira execução, a partir do `.env.example`) e preencha:
   ```
   MODO=ixc
   IXC_URL=https://seu-ixc.com.br
   IXC_TOKEN=ID:TOKEN      (ou só o token, com o ID em IXC_USUARIO_ID)
   ```
3. Reinicie o `iniciar.bat`.
4. Abra http://localhost:3000/api/teste-conexao — deve responder `"ok": true`.

Se o IXC só aceitar acesso de IPs liberados, libere o IP desta máquina.

**Aproveitando o projeto `mcp-isp`:** o `.env` aceita os mesmos valores
`IXC_BASE_URL` e `IXC_TOKEN` (formato `ID:TOKEN`) usados lá. Também foram
reaproveitadas daquele projeto as regras já validadas no IXC da JMS: listagem
via GET com `ixcsoft: listar`, os campos alternativos de RX/TX e de causa da
queda na tabela de fibra, a regra de "0 dBm = sem leitura", a validade da leitura óptica (48 h, porque o IXC coleta o sinal 1x por dia) e o padrão de RX entre -17 e -25 dBm.

### Permissões de leitura usadas

| Tabela IXC | Para quê |
|---|---|
| `cliente` | Busca por CPF/CNPJ e dados do titular |
| `cliente_contrato` | Contratos, plano e status de acesso |
| `radusuarios` | Login PPPoE, online/offline |
| `radacct` | Sessões e causas de desconexão (30 dias) |
| `radpop_radio_cliente_fibra` | Potência RX/TX da ONU |
| `fn_areceber` | Boletos em aberto e pagos |
| `su_oss_chamado` | OS em andamento e agenda dos técnicos |
| `funcionarios` | Nome dos técnicos na agenda e na visita marcada |
| `su_ticket` | Atendimentos em aberto |
| `get_pix` / `get_boleto` | Pix copia e cola e PDF do boleto |

### Conferir campos (depuração)

Se algum dado aparecer vazio com o IXC real, ligue `DEBUG_API=true` no `.env`,
reinicie e abra, por exemplo:

```
http://localhost:3000/api/debug/radusuarios?campo=id_contrato&valor=1234
http://localhost:3000/api/debug/radpop_radio_cliente_fibra?campo=id_login&valor=3001
```

Isso mostra o registro bruto que o IXC devolve, para ajustar o nome do campo
em `src/servicos.js`. Desligue o `DEBUG_API` depois.

## Segurança

- O token fica só no `.env`, que está no `.gitignore`. Nunca vai para o navegador.
- O topo mostra a data e a hora do computador. Se a última consulta ao IXC falhar (sem conexão,
  demora ou erro interno), aparece "IXC sem resposta". Nesse caso o painel faz uma leitura pequena
  por minuto e tira o aviso quando o IXC voltar.
- O servidor escuta apenas em `127.0.0.1`: outras máquinas da rede não acessam.
- Dados do cliente ficam mascarados até o atendente marcar "identidade validada".

- A janela preta não mostra CPF, CNPJ nem telefone: os parâmetros das consultas
  aparecem como `***`.
- O rascunho do atendimento (para sobreviver ao F5) fica só na aba do navegador.
  Some ao fechar a aba, ao iniciar um novo atendimento, ao sair ou depois de 12 h.
- Sem login, nenhuma consulta responde. O painel só atende pelos endereços
  `localhost` e `127.0.0.1` e pelos que estiverem em `PAINEL_HOSTS` no `.env`.

## Em andamento (retornos)

Quando o cliente não está em casa ou vai continuar depois, o botão **Agendar
retorno**, no rodapé do atendimento guiado, guarda o ponto do atendimento com o
dia, o horário, o telefone e o motivo. O cliente fica em **Em andamento** até
alguém finalizar. O botão aparece depois de validar a identidade e escolher o
contrato, ou direto em "Quero contratar", que não tem cadastro. Toda a equipe vê a lista. O responsável recebe um aviso 10
minutos antes, com o painel aberto.

- Fica só no painel (`dados/andamento.json`): nada é gravado no IXC.
- Esse arquivo tem nome, telefone, documento e endereço de clientes. Proteja a
  pasta `dados/` e inclua no backup.
- Ao finalizar, os dados do cliente saem do arquivo. Em `dados/atendimentos.jsonl`
  sobra só o que os gráficos usam: data, atendente, motivo, resultado, tentativas
  e os códigos do contrato e do cliente. Também ficam o motivo da ligação feita pela
  JMS, a avaliação do pós-venda (número da OS, internet e técnico) e o protocolo do
  Opa Suite que o atendente digitou. O nome e o CPF continuam só no IXC. Os atendimentos sem retorno também
  entram nesse registro ao serem finalizados.

## Cobrança

Em **Atendimento guiado > Atendimento ativo > Cobrança**, para quando a JMS liga para o
cliente. Depois de confirmar a identidade, o painel mostra os boletos vencidos, os dias
de atraso e o valor estimado. A data prometida vira um retorno em **Em andamento**: no
dia, ele abre na tela da fatura para conferir se o cliente pagou. Nada é gravado no IXC.

Multa, juros e prazos ficam em `window.REGRAS_COBRANCA`, no `public/flows.js`.
`diasPrazoSemSupervisor: 0` quer dizer que todo prazo precisa do supervisor, e
`descontoSemSupervisorPorcento: 0`, que todo desconto precisa.

**Renegociar as faturas** (tela 32) monta o acordo: faturas, valor, data e quem autorizou, com o
texto para o cliente. Se o valor, a data ou as faturas mudarem, a autorização é pedida de novo.

**Desbloqueio de confiança** (tela 47): o atendente confere no IXC se o cliente já usou. Vale
`diasDesbloqueio` dias e não pode em dois meses seguidos. O painel não libera a internet nem
grava o acordo: isso é feito no IXC. Os dois criam um retorno para conferir o pagamento.

## Comercial

Em **Atendimento guiado > Quero contratar**: cobertura, uso, planos, análise de crédito, condições
e instalação, com as mensagens prontas para o cliente. Quem já é cliente entra por **Contratação**.
O painel não consulta cobertura nem crédito e não grava nada: prospecção, cadastro, contrato e OS
são feitos no IXC.

Planos, preços e vencimentos ficam em `window.COMERCIAL`, no `public/flows.js`. Os
preços são os do site da JMS em 28/12/2026: se o site mudar, altere aqui também. O CPF digitado fica só no rascunho da aba ou,
se houver retorno agendado, em `dados/andamento.json`. No resumo ele vai mascarado.

## Atendimentos anteriores

Depois de confirmar a identidade, **Iniciar atendimento** e a análise do contrato mostram os
atendimentos do cliente já finalizados neste painel: data, motivo, resultado, atendente,
avaliação e protocolo do Opa. Retornos em aberto aparecem primeiro. Vem de `dados/`; as
conversas continuam no Opa Suite e as OS no IXC.

## Protocolo do Opa Suite

Ao encerrar, o atendente digita o protocolo e clica em **Conferir no Opa**. O painel diz se
ele existe e se é do mesmo cliente, comparando o CPF/CNPJ do Opa com o do IXC. É só um
aviso: não impede de finalizar. O painel só consulta, não lê as mensagens e não mostra
dados de outro cliente. O Opa procura no último ano.

Preencha `OPA_BASE_URL` (com https://) e `OPA_TOKEN` no `.env` e reinicie o painel. No modo
simulado, use `OPA2026001` (Mariana), `OPA2026002` (Carlos) ou `OPA2026003` (sem CPF).

## Pós-venda

Em **Atendimento guiado > Atendimento ativo > Pós-venda**, para saber como ficou uma
instalação ou reparo. O painel mostra as OS finalizadas do cliente e a conexão de agora.
Se o problema continua, abre o suporte técnico. A avaliação fica no resumo do
atendimento e em `dados/atendimentos.jsonl`. Nada é gravado no IXC.

## Cancelamento

No roteiro, **Cancelamento** tem três telas: motivo (opcional), uma alternativa e o
encerramento. O atendente informa quanto o cliente pagou de instalação (o painel mostra a
taxa que está no contrato do IXC, quando há) e a última tela calcula a multa de
fidelidade (desconto ÷ 12 × meses que faltam; o mês já começado conta como cumprido), mostra os prazos e monta a mensagem
para o cliente. Nada é gravado no IXC: o atendente registra o pedido lá.

Os valores e prazos vêm do regulamento das ofertas no site e ficam em
`window.REGRAS_CANCELAMENTO`, no `public/flows.js`.

## Endereço do contrato

Cada contrato mostra o próprio endereço. Quando, no IXC, ele está marcado para usar o
endereço padrão do cliente, o painel mostra o do cadastro e avisa de onde veio. Se o
cliente tem mais de um contrato em uso nessa situação, pede para confirmar o endereço:
pode ser um segundo ponto cadastrado sem o endereço dele.

## Usuários e perfis

Cada pessoa entra com o próprio usuário e senha. O nome dela aparece nas falas,
no resumo do atendimento e no histórico de autorizações.

| Perfil | O que pode |
|---|---|
| Atendente | Atendimento e consultas. Vê a lista de ONUs e o próprio histórico, mas não grava. |
| Suporte/NOC | Tudo do Atendente, mais liberar e gravar ONU. |
| Administrador | Tudo, mais a tela **Usuários**, pausar a gravação e ver o histórico de todos. |

- **Primeiro acesso:** com o painel sem usuários, abra `http://localhost:3000`
  no computador onde ele roda e crie o seu usuário. Ele já nasce Administrador.
  Pela rede, essa tela não funciona.
- **Seu nome, no alto da tela:** abre **Meu perfil** (foto, nome e senha),
  **Usuários** (só o Administrador) e **Sair**. A foto fica em `dados/fotos/`,
  reduzida, e só aparece para quem entrou no painel.
- **Novo usuário:** clique no seu nome → **Usuários** → Novo usuário. O painel gera uma senha
  temporária, que aparece uma vez só. A pessoa cria a própria senha ao entrar.
- **Esqueceu a senha:** o Administrador usa **Redefinir senha**. Se o único
  Administrador esquecer a dele, feche o painel e rode
  `node src/usuarios.js senha SEU_USUARIO` nesta pasta.
- **Desativar** tira a pessoa na hora, em todos os computadores.
- O login vale 12 h. Cinco senhas erradas seguidas bloqueiam o usuário por 5 minutos.
  Reiniciar o painel pede login de novo a todos.
- Os usuários ficam em `dados/usuarios.json`, só com o hash da senha. Inclua a
  pasta `dados/` no backup.

## Menu inicial

O painel abre no menu de tarefas: iniciar atendimento, consultar cliente,
agenda dos técnicos, segunda via / Pix, OS em aberto e autorizar ONU. Textos e ordem ficam em
`window.MENU`, no `public/flows.js`. No fim da consulta do cliente, o botão
**Começar atendimento guiado** abre o roteiro no motivo do contato, com o cliente
e o contrato já escolhidos. Todas são somente leitura, exceto autorizar ONU, que precisa ser liberada na tela.

### Autorizar ONU

São três processos, cada um com seu passo a passo:

- **Instalação:** ONU, login, caixa/porta/perfil, conferir, autorizar.
- **Troca de roteador:** copia caixa, porta e perfil da ONU antiga. Na gravação,
  desautoriza e apaga a antiga e autoriza a nova.
- **Mudança de endereço:** se for a mesma primária, a ONU sobe sozinha e só a
  caixa e a porta mudam no IXC. Se for outra, desautoriza e apaga a antiga e
  autoriza no lugar novo.

Se a caixa da rua não tem etiqueta, o botão "Caixa sem identificação" deixa a
caixa e a porta em branco no IXC. Na mudança com a mesma primária, isso apaga a
caixa antiga do cadastro. Para listar esses casos, busque "sem identificação" no
histórico de autorizações.

Se a velocidade no nome do perfil for diferente da do plano, a tela avisa, sem
travar. Se o nome não disser a velocidade, não há aviso.

Os textos ficam em `window.PROCESSOS_ONU`, no `public/flows.js`. Os `tipo` e a
ordem dos passos não podem mudar.

Só os perfis Suporte/NOC e Administrador gravam. No passo Conferir, digite os
4 últimos caracteres do serial para liberar a gravação. A liberação é de quem
liberou: vale só para aquela ONU e aquele login, até concluir, sair ou reiniciar
o painel. Duas pessoas não liberam a mesma ONU nem o mesmo login ao mesmo tempo.

O Administrador pode **pausar a gravação** para todos na tela Usuários. Para
impedir a gravação de vez num painel, use `GRAVACAO_ONU=desligada` no `.env`
(é o que vem no `.env.example`).

O painel relê o IXC depois de cada etapa e para se algo não bater. Nada é
repetido sozinho. A antiga só é retirada se a nova ainda estiver na lista de
pendentes. Tudo fica em `dados/autorizacoes.jsonl`, com uma cópia do cadastro
antigo antes de apagar ou alterar.

O token precisa de permissão para `botao_excluir_dispositivo_22434` e para
apagar em `radpop_radio_cliente_fibra`.

Depois de autorizar, o painel espera o login conectar (até 3 minutos) e lê o
sinal na OLT. O botão **Histórico** mostra as autorizações feitas por você
neste painel; o Administrador vê as de todos (lidas de `dados/autorizacoes.jsonl`).

As VLANs de cada OLT ficam em `window.VLANS`, no `public/flows.js`.

Permissões de leitura a mais: `radpop_radio_cliente_fibra_perfil`, `rad_caixa_ftth`, `df_projeto`, `fh_onu_nao_autorizadas` e `radpop_radio` (nome da
OLT; login e senha da OLT nunca saem do servidor).

## Ao editar os fluxos

O painel confere o `public/flows.js` ao iniciar e a cada vez que a página abre.
Opção apontando para tela inexistente, número de tela repetido ou erro de
digitação aparecem na janela preta e no topo do painel.

## Estrutura

```
server.js          servidor local e rotas /api
src/env.js         leitura do .env
src/usuarios.js    usuários, perfis, senhas e sessões
src/autorizar.js   autorização de ONU (a única parte que grava)
src/ixc.js         cliente da API do IXC (Basic + header ixcsoft:listar)
src/mock.js        dados simulados no formato do IXC
src/servicos.js    regras: busca, resumo do contrato, diagnóstico, Pix, boleto
src/validar-fluxo.js  confere a árvore de decisão
public/flows.js    ÁRVORE DE DECISÃO (telas, falas, opções) — edite aqui os procedimentos
public/app.js      motor das telas
public/styles.css  visual
```

## O que já funciona (etapa 1)

- Início → Identificação (com máscara até validar) → Resumo automático do contrato
- Motivo do contato
- Suporte técnico completo (telas 05 a 18) com diagnóstico automático,
  histórico de quedas e último evento vindos do IXC
- Financeiro: boletos em aberto, Pix copia e cola, linha digitável e PDF (telas 28 a 33)
- Encaminhamento (45) e finalização (46) com resumo pronto para colar no Opa/IXC
- Comercial (telas 19 a 25 e 27), cobrança, pós-venda e cancelamento
- Contratos: tela provisória com registro manual

## Próximas etapas

- **Etapa 2 (ações no IXC):** registrar atendimento (`su_ticket`), abrir/agendar OS,
  reboot da ONU, desbloqueio de confiança, ocorrência na região, viabilidade.
- **Etapa 3:** fluxo de contratos completo.
- **Etapa 4:** integração com o Opa Suite (enviar mensagens direto no chat).
