# Atendimento Guiado JMS

Painel local que conduz o atendente passo a passo, com base no protótipo
"Atendimento Guiado JMS". As consultas ao IXC Provedor são o padrão. A autorização de ONUs e a abertura de OS podem ser liberadas separadamente e precisam de confirmação explícita (veja abaixo).

## Como rodar

1. Tenha o **Node.js 22.13 ou superior** instalado (https://nodejs.org). O painel usa o SQLite integrado ao Node.js.
   Não é preciso `npm install`: o projeto não tem dependências.
2. Dê dois cliques em **`iniciar.bat`** (ou rode `node server.js` nesta pasta).
3. O painel abre em **http://localhost:3000**.

Por padrão ele sobe em **modo simulado** (`MODO=mock`), com dados de exemplo,
para testar as telas sem tocar no IXC. Para testar, busque por:

- `123.456.789-00` — cliente com 2 contratos (um online, outro offline com 38 sessões)
- `987.654.321-00` — cliente com acesso "Financeiro em atraso" e boletos vencidos
- `1234` — busca pelo número do contrato

## Ligar no IXC de verdade

1. No IXC, gere o token de **cada pessoa** que vai usar o painel. O usuário dela precisa ver as
   tabelas abaixo e ter permissão para o que vai gravar (OS, cliente, ONU).
2. Abra o arquivo **`.env`** (criado pelo `iniciar.bat` na primeira execução, a partir do `.env.example`) e preencha:
   ```
   MODO=ixc
   IXC_URL=https://seu-ixc.com.br
   ```
3. Reinicie o `iniciar.bat`.
4. Entre como administrador, clique no seu nome e abra **Usuários**. O painel mostra a linha `CHAVE_TOKENS=…`:
   copie para o `.env` e reinicie.
5. Em **Usuários**, cadastre o seu token e o de cada pessoa. O painel testa antes de guardar e avisa o que está sem permissão.

Tudo o que a pessoa consulta ou grava sai no IXC com o token dela. Quem não tem token entra no painel, mas não
consulta nem grava. Os tokens ficam criptografados em `dados/usuarios.json` e não voltam para a tela. `IXC_TOKEN`,
`IXC_TOKEN_GRAVACAO`, `IXC_TOKEN_OS` e `IXC_TOKEN_ENDERECO` não são mais usados: apague do `.env`.

Se o IXC só aceitar acesso de IPs liberados, libere o IP desta máquina.

**Aproveitando o projeto `mcp-isp`:** o `.env` aceita também o nome
`IXC_BASE_URL`, usado lá. Também foram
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
- A busca inicial entrega somente o ID, o nome mascarado e o documento mascarado ao navegador. O painel solicita os dados completos e os contratos depois que o atendente confirma a identidade ou a consulta interna.
- Contratos, histórico, OS finalizadas e financeiro exigem confirmação na própria sessão. Pix e PDF exigem que o boleto tenha sido apresentado numa consulta financeira autorizada. Desmarcar a identidade revoga a autorização. A confirmação continua sendo a conferência feita pelo atendente com o cliente.
- Os rascunhos novos guardam IDs e uma prévia mascarada do cadastro. Os retornos novos guardam o contato necessário e os IDs do IXC, relendo o cadastro ao retomar. Os arquivos locais ainda contêm dados de contato e observações operacionais. Proteja a pasta `dados/` com as permissões do Windows e mantenha o backup protegido.
- Se uma consulta de conexão, financeiro ou OS falhar, o resumo sinaliza que os dados estão indisponíveis e evita sugerir um diagnóstico de conexão baseado apenas na falha.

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

- Fica só no painel (`dados/atendimentos.sqlite`): nada é gravado no IXC.
- Esse banco tem nome, telefone e observações de contato. Retornos criados em versões anteriores podem conter também documento e endereço. Proteja a pasta `dados/` e inclua no backup.
- Ao finalizar, o retorno sai da fila na mesma transação que grava o histórico. No histórico
  sobra só o que os gráficos usam: data, atendente, motivo, resultado, tentativas
  e os códigos do contrato e do cliente. Também ficam o motivo da ligação feita pela
  JMS, a avaliação do pós-venda (número da OS, internet e técnico) e o protocolo do
  Opa Suite que o atendente digitou. O nome e o CPF continuam só no IXC. Os atendimentos sem retorno também
  entram nesse registro ao serem finalizados.

Na primeira abertura, o painel importa automaticamente `andamento.json` e `atendimentos.jsonl`, quando existentes, para o SQLite. Os arquivos originais são preservados como backup e não recebem novas gravações. O painel faz uma cópia diária sozinho (veja **Backup**). Para copiar a pasta `dados/` à mão, feche o painel antes. Usuários e auditoria de ONUs continuam nos seus arquivos atuais.

## Dashboard operacional

Clique no seu nome, no alto da tela, e abra **Dashboard operacional**. Os indicadores são calculados com os registros do próprio painel, separados por modo simulado ou real. O filtro inicial é hoje, no fuso de São Paulo. Escolha outro período ou um atendente para consultar os atendimentos finalizados, os motivos, os resultados e a evolução por hora ou por dia.

- A taxa de resolução usa os resultados “Resolvido” e “Resolvido e confirmado”, divididos pelo total finalizado.
- O tempo médio usa atendimentos sem retorno com início e término registrados, porque um retorno pode ter horas ou dias de espera.
- Os retornos pendentes e atrasados refletem a fila atual, filtrada pelo responsável. O total de OS abertas é a situação atual no IXC para toda a equipe.
- Os dados são atualizados a cada minuto com o dashboard aberto. Quando não há registros, os indicadores mostram a ausência de dados e o painel mantém o acesso às demais tarefas.

## Diagnóstico técnico avançado

O resumo do contrato e a tela de diagnóstico apresentam quatro níveis (normal, atenção, degradado e crítico), a próxima ação sugerida e as evidências por login. O cálculo utiliza os limites RX/TX e de sessões definidos no `.env`. Leituras ópticas antigas ou ausentes não confirmam o estado atual. As sessões PPPoE dos últimos 30 dias são um indicador de instabilidade, pois também podem incluir reinicializações. Quando existem vários logins, o painel mostra o pior nível e pede que o atendente confirme qual ponto está afetado antes de escolher o procedimento.

## Incidentes coletivos

Clique no seu nome, no alto da tela, e abra **Monitoramento de infraestrutura** para atualizar a análise do IXC. O painel agrupa sessões por OLT, PON e caixa FTTH, considerando logins de contratos ativos com acesso liberado. Três ou mais sessões offline e pelo menos metade do grupo geram uma suspeita; cinco ou mais e pelo menos 70% sinalizam atenção crítica. O denominador inclui sessões cujo estado é desconhecido, e cadastros de um mesmo login com topologias divergentes são excluídos. Os grupos podem se sobrepor.

As suspeitas são indicações para investigação do NOC, com validade de cinco minutos e intervalo mínimo de um minuto entre análises no IXC real. No modo simulado a atualização é livre. O Suporte/NOC e o Administrador podem confirmar e encerrar ocorrências, com registro no SQLite. Incidentes confirmados ficam visíveis nos contratos afetados até o encerramento. Suspeitas recentes também aparecem no resumo desses contratos. A análise é sob demanda, usa as sessões que o IXC já registrou e não dispara consultas simultâneas diretamente às OLTs. A leitura é paginada, limitada a 10 mil registros por tabela; se a resposta estiver incompleta, a análise sinaliza indisponibilidade.

No modo simulado, o contrato `1235` está ligado à PON `0/2/3` da OLT 2, com seis de sete sessões elegíveis offline. Atualize a central e depois consulte esse contrato para testar o aviso.

## Linha do tempo do cliente

A consulta do contrato apresenta retornos, atendimentos finalizados no painel, tickets do IXC e ordens de serviço, além das sessões recentes e da última leitura óptica do contrato selecionado. Use os filtros por tipo para concentrar a análise. Os dados de OS e tickets são consultados no IXC após a confirmação da identidade. Não são consultadas conversas do Opa Suite.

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

O painel não grava o acordo: isso é feito no IXC. Ele cria um retorno para conferir o pagamento.

**Desbloqueio de confiança** (tela 47): o painel lê no contrato quando ele foi usado e só mostra **Liberar agora**
para bloqueio por fatura, sem uso neste mês nem no anterior e sem restrição do IXC. O botão usa o comando oficial
`desbloqueio_confianca`, com o token de quem está usando, e confere se a internet ficou ativa. Depois aparecem o aviso
para o cliente e o retorno para conferir o pagamento. Se o IXC não confirmar, o painel não tenta de novo naquele contrato até ser reiniciado.
Os dias liberados de verdade são os dos Parâmetros gerais do IXC (Contratos 2): `diasDesbloqueio` precisa ter o mesmo número.
No IXC real vem desligado: use `GRAVACAO_DESBLOQUEIO=teste` com `DESBLOQUEIO_TESTE_CONTRATO` e, depois do teste, `GRAVACAO_DESBLOQUEIO=tela`.

## Comercial

Em **Atendimento guiado > Quero contratar**: cobertura, uso, planos, análise de crédito, condições
e instalação, com as mensagens prontas para o cliente. Quem já é cliente entra por **Contratação**.
O atendente consulta o crédito pelo procedimento vigente e registra o resultado no roteiro.
Prospecção, cadastro e contrato são feitos no IXC. Para contratos já identificados, a opção
**Instalação / verificação de assinatura** nas telas 48 e 49 simula a abertura do atendimento,
as tarefas iniciais do processo 4 e o agendamento da OS de instalação.

Planos, preços e vencimentos ficam em `window.COMERCIAL`, no `public/flows.js`. Os
preços são os do site da JMS em 28/12/2026: se o site mudar, altere aqui também. O CPF digitado fica só no rascunho da aba ou,
se houver retorno agendado, em `dados/atendimentos.sqlite`. No resumo ele vai mascarado.

## Consulta de cobertura

Nas telas 19 (venda) e 50 (mudança de endereço), a consulta vem primeiro; a resposta vem marcada e o cadastro só aparece se houver cobertura ou se a equipe for verificar.
Sem cobertura, os dados são pedidos na tela seguinte, só se o cliente quiser ser avisado. Há duas formas:

**Pelo CEP:** o painel procura no IXC os clientes desse CEP e as caixas em que estão ligados. Achou: tem
cobertura. Se ninguém é atendido no CEP, ou se ele cobre uma área grande, o painel não conclui nada e pede
a localização. No modo simulado: `06010-000` (tem), `06030-000` (caixa cheia), `06040-000` (área grande)
e `06999-000` (ninguém no CEP).

**Pela localização:** o atendente cola o que o cliente mandou, os números ou um link de mapa com o ponto
exato. O painel mede a linha reta até as caixas
do IXC e mostra as mais próximas, com as portas livres. É só leitura, e a localização não vai para
nenhum serviço de mapa.

O limite `COBERTURA_METROS` (500, no `.env`) é de cabo, que é maior que a linha reta: o painel soma a folga de
`COBERTURA_FOLGA` (1.4 = 40%, estimativa a confirmar com a rede).

- Cabo estimado dentro do limite: tem cobertura.
- Linha reta dentro do limite, mas o cabo pode passar: a equipe de rede verifica.
- Todas as próximas cheias: segue, com aviso para a rede. A certeza vem na instalação.
- Nenhuma caixa nessa distância: não tem cobertura, ou o atendente pede para verificar.

Links curtos (`maps.app.goo.gl`) não trazem a localização: o painel explica como copiar os números.
A lista de caixas é relida a cada 30 minutos; as portas, em toda consulta. Caixas sem localização no IXC
ficam fora, e o painel diz quantas são. No modo simulado, use `-23.5329, -46.7917` (tem),
`-23.5600, -46.8200` (caixa cheia) ou `-23.5000, -46.7000` (não tem).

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
atendimento e no histórico do SQLite. Nada é gravado no IXC.

## Cancelamento

No roteiro, **Cancelamento** tem três telas: motivo (opcional), uma alternativa e o
encerramento. O atendente informa quanto o cliente pagou de instalação (o painel mostra a
taxa que está no contrato do IXC, quando há) e a última tela calcula a multa de
fidelidade (desconto ÷ 12 × meses que faltam; o mês já começado conta como cumprido), mostra os prazos e monta a mensagem
para o cliente. Nada é gravado no IXC: o atendente registra o pedido lá.

Os valores e prazos vêm do regulamento das ofertas no site e ficam em
`window.REGRAS_CANCELAMENTO`, no `public/flows.js`.

## Mudança de endereço

Em **Alteração / mudança > Mudança de endereço** (telas 50 a 54): endereço novo e cobertura, condições,
quem recebe o técnico, dia e previsão de horário. **Preparar abertura de OS** abre e agenda a OS, e
**Remarcar visita** muda o horário dela. A mensagem para o cliente sai com o horário da OS.

Sem `GRAVACAO_OS` liberada (o padrão no IXC real), o painel mostra o texto pronto: o atendente abre a OS no IXC
e digita o número. 
### Troca do endereço no cadastro

A OS sai com o endereço do cadastro, então ele é trocado **antes** de abrir a OS, pelo botão **Trocar o endereço
no cadastro**. Se o contrato tem endereço próprio, a troca é no contrato. O painel avisa quando outro contrato muda
junto, guarda o endereço antigo (tabela `trocas_endereco`) e tem o botão **Voltar o endereço antigo**. O IXC recusa a edição sem gênero e
WhatsApp: quando estão vazios no cadastro, a janela da troca pede os dois (gênero só de pessoa física). O endereço de
cobrança e o endereço próprio do login não são alterados.

No IXC real vem desligado. Para liberar: permissão de editar cliente e contrato no
IXC para quem vai usar e `GRAVACAO_ENDERECO=teste` com `ENDERECO_TESTE_CLIENTE`; depois do teste, `GRAVACAO_ENDERECO=tela`. Depois de gravar, o
painel relê o cadastro inteiro: se o IXC mudou qualquer outro dado, a troca é pausada para todos até o administrador
conferir e reiniciar o painel. Desligada, o painel só confere se o endereço novo já está no cadastro.

O lembrete aparece em **Em andamento** depois da visita, para confirmar com o cliente. Se a visita for
remarcada, a mensagem muda para "remarcada" e o painel pede a confirmação de novo.

O texto sobre custo fica em `window.REGRAS_MUDANCA`, no `public/flows.js`. Outros
pedidos ainda são registrados e encaminhados.

## Chip

O atendimento pede primeiro o produto e o relato (tela 04) e depois o motivo (tela 70), que muda conforme o produto: no
`public/flows.js`, a opção com `so: [...]` só aparece para os produtos da lista.

Com o produto **Telefonia móvel**, suporte e portabilidade abrem o roteiro do chip (telas 63 a 69), sem passar pelos testes da
fibra: situação, conferência (fatura, linha, franquia e instabilidade), testes no celular, troca do chip (físico ou eSIM),
portabilidade e ticket na Tip Brasil. Se era a internet de casa, uma opção leva ao suporte certo, e vice-versa.

A troca de titular do chip usa o roteiro da troca de titularidade, sem endereço nem visita e com a linha no lugar do login. No
cancelamento do chip o painel não calcula multa: o financeiro confirma.

O painel não consulta a Tip Brasil: linha, consumo, troca e ticket são vistos no sistema dela. Valor do chip, dias do
bloqueio, dados da APN e prazo da portabilidade ficam em `window.REGRAS_CHIP`, no `public/flows.js`.

## Troca de titularidade

Em **Alteração / mudança > Troca de titularidade** (telas 55 a 62), com três caminhos: só muda o titular, novo titular
em outro endereço (começa pela cobertura e tem visita) e titular atual que se muda enquanto outra pessoa fica.

Regras: o titular antigo não paga multa; o boleto vencido precisa ser assumido pelo novo titular; do boleto a
vencer são cobrados só os dias usados (valor ÷ dias do período × dias usados, contando o dia da troca), do titular antigo ou, se ele
não quiser, do novo; sem acordo a troca não segue. O novo titular passa pela análise de crédito, e reprovado segue sem taxa. O contrato novo começa com 12 meses de fidelidade, e o antigo é cancelado por último.

Nada é gravado no IXC: o painel mostra os boletos, a ordem dos passos e os textos prontos, e o atendente faz o cadastro,
o contrato, a OS e o cancelamento lá. Com visita, o lembrete volta em **Em andamento** para cancelar o contrato antigo.

## Troca de plano

Em **Alteração / mudança > Troca de plano**, em **Contratação > Plano maior** ou na alternativa de preço do cancelamento
(telas 71 a 77): pedido, plano novo e diferença de valor, conferência, condições com a mensagem pronta, passo a passo no IXC,
OS para trocar o aparelho, quando precisa, e teste da velocidade.

O que ainda não tem regra da JMS (fidelidade, multa no plano mais barato, fatura vencida e custo do aparelho) é perguntado ao
supervisor em cada troca, com o nome de quem confirmou. Ao definir a regra, preencha `window.REGRAS_PLANO`, no
`public/flows.js`: a pergunta some da tela. O valor da próxima fatura é uma estimativa só para o atendente.

A troca não é gravada pelo painel: é feita no IXC, no mesmo contrato. Só a OS do aparelho pode ser aberta por aqui.

## Roteiros em finalização

O que ainda termina no IXC fica **bloqueado no modo real**: a opção aparece apagada, com "Em finalização", em todas as telas
que levam a ela. Para liberar um por vez, coloque `sim` no `.env` e reinicie:

| Linha | O que libera |
|---|---|
| `LIBERAR_TROCA_PLANO` | Troca de plano, da internet e do chip |
| `LIBERAR_TITULARIDADE` | Troca de titularidade, da internet e do chip |
| `LIBERAR_CONGELAMENTO` | Congelar ou descongelar |
| `LIBERAR_TV` | Produto TV / Streaming, na tela 04 |
| `LIBERAR_OUTROS` | Produto Outros, na tela 04 |
| `LIBERAR_CANCELAMENTO` | Cancelamento |
| `LIBERAR_VENDA` | Contratar internet, em endereço novo ou não, e contratar chip |
| `LIBERAR_ACORDO` | Negociação de valores |
| `LIBERAR_CREDITO` | Desconto por indisponibilidade |
| `LIBERAR_DASHBOARD` | Dashboard operacional |
| `LIBERAR_MONITORAMENTO` | Monitoramento de infraestrutura. Fechado, os avisos de possível falha nos atendimentos continuam |

O desbloqueio de confiança não tem linha própria: abre quando `GRAVACAO_DESBLOQUEIO` é ligada.
No simulado ficam abertos; use `nao` para ver como fica bloqueado. Para testar o botão de congelar no real, libere também o roteiro.

## Congelamento

Em **Alteração / mudança > Congelar ou descongelar**, ou como alternativa no cancelamento (telas 78 a 83): motivo e datas,
conferência, condições com a mensagem pronta, passo a passo no IXC, lembrete antes da volta, e religar com teste.
Quem já está congelado e quer voltar entra pela mesma opção. O painel mostra "Congelado até" a data que está no IXC e avisa
quando o prazo já acabou. Contrato desativado não segue.

O que ainda não tem regra da JMS (prazo máximo, fidelidade e fatura vencida) é perguntado ao supervisor.
Ao definir, preencha `window.REGRAS_CONGELAMENTO`, no `public/flows.js`. O mínimo de 30 dias (`prazoMinimoDias`) é o que está nos parâmetros do IXC.

O botão **Congelar agora** usa o comando oficial do IXC "Suspender temporariamente", com o token de quem está usando. Ele vale na hora
e gera o boleto dos dias usados. O IXC exige pelo menos um boleto já recebido. Se a data combinada é futura, o painel cria um lembrete para congelar no dia.
No IXC real vem desligado: use `GRAVACAO_CONGELAMENTO=teste` com `CONGELAMENTO_TESTE_CONTRATO` e, depois do teste, `GRAVACAO_CONGELAMENTO=tela`.
Se o IXC não confirmar, o painel não tenta de novo naquele contrato até ser reiniciado, para não gerar dois boletos.

No fim do prazo, o IXC religa sozinho pela tarefa "Finalizar suspensão de contrato". **Ela precisa estar ligada** em Ferramentas > Agenda de tarefas.
Se o prazo passar e o contrato continuar congelado, o painel avisa. **Religar agora** é só para voltar antes da data ou quando o IXC não religou,
e funciona só no simulado: a documentação da API não traz um comando para isso.
O valor dos dias usados é uma estimativa só para o atendente.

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

## Backup

O painel copia a pasta `dados/` uma vez por dia, ao abrir ou na primeira hora do dia seguinte. As cópias
ficam em `backups/AAAA-MM-DD` e as 30 mais novas são guardadas (`BACKUP_COPIAS`). O painel não precisa ser fechado.

Para não perder tudo se o disco falhar, preencha `BACKUP_PASTA` no `.env` com uma pasta que já exista em
**outro disco ou na rede**. O Administrador vê a última cópia e as falhas na tela **Usuários**.

As cópias têm dados de clientes: proteja também essas pastas. O `.env` não é copiado, porque tem as chaves do IXC;
guarde-o em separado.

**Para restaurar:** feche o painel, renomeie `dados` para `dados-antiga`, copie a pasta do dia desejado para o lugar
dela com o nome `dados` e abra o painel. O que foi feito depois daquela cópia não volta.

## Menu inicial

O painel abre no menu de tarefas: iniciar atendimento, consultar cliente,
agenda dos técnicos, segunda via / Pix, OS em aberto e autorizar ONU. Textos e ordem ficam em
`window.MENU`, no `public/flows.js`. Os itens com `conta: true` (Dashboard operacional e Monitoramento de infraestrutura) ficam na
lista que abre ao clicar no próprio nome. No fim da consulta do cliente, o botão
**Começar atendimento guiado** abre o roteiro no motivo do contato, com o cliente
e o contrato já escolhidos. As ações de autorização de ONU e abertura de OS usam controles de gravação independentes.

### Abertura de OS pelo roteiro

Na etapa **Agendar visita técnica (17)**, escolha **Preparar abertura de OS**. Em um encaminhamento (45) que veio do suporte técnico, a mesma opção aparece se o contrato estiver identificado. O painel prepara login, assunto, responsável e relato técnico. Selecione a data, o início e o término da visita. O formulário apresenta os compromissos registrados do técnico e verifica conflitos antes de confirmar. O número e o horário da visita são preenchidos automaticamente no roteiro. Uma OS em aberto do mesmo login e assunto pode ser reaproveitada; uma OS que já tem agendamento apresenta o horário registrado. O painel também permite agendar uma OS existente informada no roteiro, desde que pertença ao contrato.

No modo simulado, a OS criada e os agendamentos são persistidos no SQLite e aparecem nas consultas de OS, agenda e linha do tempo após reiniciar o painel. No IXC real, mantenha `GRAVACAO_OS=desligada` até validar os campos da instalação. Para habilitar, use `GRAVACAO_OS=tela`, permissão de incluir OS no IXC para quem vai usar e os valores verificados de setor, filial (fallback), origem do endereço, prioridade e tipo, além das listas de IDs de assuntos e responsáveis permitidos (veja `.env.example`). O agendamento real tem uma habilitação adicional, `IXC_OS_AGENDAMENTO=campos`, a ser usada somente após validar que a instalação aceita a criação com `status=AG`, `data_agenda` e `data_agenda_final` e o comando `su_oss_chamado_reagendar`, usado para agendar ou remarcar uma OS que já existe (o mesmo efeito de arrastar em **Agendamento de serviço**). O painel envia datas como `dd/mm/aaaa hh:mm:ss`, relê os campos após a gravação e só confirma quando os horários e o técnico coincidem. Se o IXC mudar outra data da OS, a gravação é pausada para todos até o administrador conferir e reiniciar o painel. A documentação oficial descreve a ação de agendamento e o vínculo do responsável ao setor. [Documentação de cadastro de OS](https://wiki-erp.ixcsoft.com.br/documentacao/menu-sistema/suporte/ordens-de-servicos/cadastro-de-ordem-de-servico.html) · [Agendar OS](https://wiki-erp.ixcsoft.com.br/documentacao/guias-tutoriais/estoque-e-ordem-de-servico/acoes-em-ordens-de-servicos) · [Campos da OS](https://wiki-erp.ixcsoft.com.br/documentacao/menu-ferramentas/ferramentas/query-builder/query-builder---formularios-pivot-e-campos-parte-4).

Com `GRAVACAO_ATENDIMENTO=tela` e `IXC_ATENDIMENTO_SETOR` preenchido, o painel abre também o atendimento (`su_ticket`) no IXC, no nome de quem está atendendo, e liga os dois. Se o atendimento não for confirmado, a OS não é aberta. Se só a OS falhar, a próxima tentativa usa o mesmo atendimento. O padrão é `desligada`.

Cada tentativa real é registrada no SQLite antes do envio e só é confirmada após reler o cadastro. Se o resultado for incerto, confira a OS no IXC e informe seu número manualmente. O painel evita repetir a gravação automaticamente. O relato completo da OS real fica no IXC; a auditoria local guarda identificadores, responsável, período e estado da tentativa.

Quando o IXC recusa ou não confirma uma OS, o motivo fica em `dados/falhas-os.jsonl`, sem CPF nem telefone. O Administrador vê as últimas 20 na tela **Usuários**.

### Autorizar ONU

São três processos, cada um com seu passo a passo:

- **Instalação:** ONU, login, caixa/porta/perfil, conferir, autorizar.
- **Troca de roteador:** copia caixa, porta e perfil da ONU antiga. Na gravação,
  desautoriza e apaga a antiga e autoriza a nova.
- **Mudança de endereço:** se for a mesma primária, a ONU sobe sozinha e só a
  caixa e a porta mudam no IXC. Se for outra, desautoriza e apaga a antiga e
  autoriza no lugar novo.

O número **0** é o da primeira ONU de cada PON, e não "sem número". Como a OLT retira a ONU pela posição, o painel só tira
uma ONU de número 0 se ela já teve sinal lido e se nenhum outro cadastro da mesma PON também estiver com 0. Se o IXC responder que
não achou número para a ONU nova, o botão **Tentar de novo** repete só a autorização, até duas vezes. A resposta do IXC fica no histórico.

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
(é o que vem no `.env.example`). Configurações antigas sem essa variável mantêm
o modo `tela` para preservar o funcionamento anterior, com as mesmas confirmações.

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

Para executar os testes automatizados, rode `npm test` ou `node --test` na pasta do projeto. Os testes utilizam dados simulados e arquivos temporários para verificar os fluxos, o diagnóstico, a identificação e o controle dos retornos.

Para incluir o teste de ponta a ponta no Chrome instalado no Windows, execute no PowerShell:

```powershell
$env:JMS_CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
npm.cmd test
```

O teste utiliza um perfil temporário do navegador e um servidor simulado independente.

## Estrutura

```
server.js          servidor local e rotas /api
src/env.js         leitura do .env
src/usuarios.js    usuários, perfis, senhas e sessões
src/autorizar.js   autorização de ONU
src/ordens.js      abertura confirmada de OS e controle de duplicidade
src/falhas-os.js   motivo das falhas de OS no IXC
src/backup.js      cópia diária da pasta dados/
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
- Contratos: mudança de endereço, troca de titularidade, troca de plano e congelamento

## Próximas etapas

- **Etapa 2 (ações no IXC):** registrar atendimento (`su_ticket`), validar a abertura e o agendamento reais de OS,
  reboot da ONU, ocorrência na região, viabilidade.
- **Etapa 3:** roteiros de TV e telefone fixo.
- **Etapa 4:** integração com o Opa Suite (enviar mensagens direto no chat).
