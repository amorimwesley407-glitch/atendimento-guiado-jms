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
| `su_oss_chamado` | OS em andamento |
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
- O servidor escuta apenas em `127.0.0.1`: outras máquinas da rede não acessam.
- Dados do cliente ficam mascarados até o atendente marcar "identidade validada".

- A janela preta não mostra CPF, CNPJ nem telefone: os parâmetros das consultas
  aparecem como `***`.
- O rascunho do atendimento (para sobreviver ao F5) fica só na aba do navegador.
  Some ao fechar a aba, ao iniciar um novo atendimento ou depois de 12 h.

## Menu inicial

O painel abre no menu de tarefas: iniciar atendimento, consultar cliente,
segunda via / Pix, OS em aberto e autorizar ONU. Textos e ordem ficam em
`window.MENU`, no `public/flows.js`. Todas são somente leitura, exceto autorizar ONU, que precisa ser liberada na tela.

### Autorizar ONU

São três processos, cada um com seu passo a passo:

- **Instalação:** ONU, login, caixa/porta/perfil, conferir, autorizar.
- **Troca de roteador:** copia caixa, porta e perfil da ONU antiga. Na gravação,
  desautoriza e apaga a antiga e autoriza a nova.
- **Mudança de endereço:** se for a mesma primária, a ONU sobe sozinha e só a
  caixa e a porta mudam no IXC. Se for outra, desautoriza e apaga a antiga e
  autoriza no lugar novo.

Os textos ficam em `window.PROCESSOS_ONU`, no `public/flows.js`. Os `tipo` e a
ordem dos passos não podem mudar.

No passo Conferir, digite os 4 últimos caracteres do serial para liberar a
gravação. A liberação vale só para aquela ONU e aquele login, até concluir ou
fechar o painel. Para impedir a gravação num computador, use
`GRAVACAO_ONU=desligada` no `.env` (é o que vem no `.env.example`).

O painel relê o IXC depois de cada etapa e para se algo não bater. Nada é
repetido sozinho. A antiga só é retirada se a nova ainda estiver na lista de
pendentes. Tudo fica em `dados/autorizacoes.jsonl`, com uma cópia do cadastro
antigo antes de apagar ou alterar.

O token precisa de permissão para `botao_excluir_dispositivo_22434` e para
apagar em `radpop_radio_cliente_fibra`.

Depois de autorizar, o painel espera o login conectar (até 3 minutos) e lê o
sinal na OLT. O botão **Histórico** mostra as autorizações feitas neste
computador (lidas de `dados/autorizacoes.jsonl`).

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
- Comercial, contratos, cancelamento e ativo: telas provisórias com registro manual

## Próximas etapas

- **Etapa 2 (ações no IXC):** registrar atendimento (`su_ticket`), abrir/agendar OS,
  reboot da ONU, desbloqueio de confiança, ocorrência na região, viabilidade.
- **Etapa 3:** fluxos comercial, contratos, cancelamento e ativo completos.
- **Etapa 4:** integração com o Opa Suite (enviar mensagens direto no chat).
