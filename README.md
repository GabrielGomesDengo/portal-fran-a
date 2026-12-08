# Portal de Pedidos França — Dengo

Portal web para a loja da França montar pedidos à fábrica, com validação por Supply,
planejamento de produção pelo PCP (shelf life × contract date), conferência de
recebimento e OTIF pelo time de Operações, packing list, invoice e arquivo para NF no SAP.

- Plano de construção: [docs/PLANO_PORTAL_PEDIDOS_FR.md](docs/PLANO_PORTAL_PEDIDOS_FR.md)
- Dados-semente e decisões de carga: [data/seed/README.md](data/seed/README.md)

**Stack:** Vite + React 19 + TypeScript + Tailwind v4 · Supabase (Auth + Postgres + RLS) ·
ExcelJS · Vitest · Vercel.

## Rodando localmente

```bash
cp .env.example .env      # preencha VITE_SUPABASE_ANON_KEY (Supabase > Project Settings > API)
npm install
npm run dev
```

Outros comandos: `npm run build`, `npm run preview`, `npm test`, `npm run typecheck`.

## Banco (Supabase)

Projeto `portal-franca` (ref `qrmoovmqxmnbuhzjdwyd`, região São Paulo). As migrations em
`supabase/migrations/` já estão aplicadas: `001_schema.sql` (tabelas, enum de status,
função `minimo_dias_chegada` que espelha o motor TS) e `002_rls.sql` (políticas por perfil).

Carga inicial feita a partir de `data/seed/`: 292 produtos (131 ativos = portfólio dos
últimos 10 meses), parâmetros e tabela de contract date versão 1.

### Rascunho de pedido (migration 015)

A França pode montar o pedido e **salvar como rascunho** para enviar depois (botão no topo do
pedido, no carrinho e na revisão; ao sair com alterações o portal pergunta se quer salvar).
Rascunhos ficam na tela inicial com **Continuar** e **Descartar**.
No banco: o número `FR-AAMM-NNNN` e a data do pedido só nascem no envio (rascunho usa
`RASCUNHO-xxxxxxxx` e descartar não deixa buraco na numeração); rascunho só é visível para a
França e para quem o criou, então não entra nas filas nem nos indicadores; no envio o banco
confere de novo caixas fechadas (múltiplo atual) e sazonais dentro da campanha.

### Inclusão de itens em pedido enviado (migration 016)

Depois de enviar, a França pode **solicitar a inclusão** de produtos que ainda não estão no
pedido (botão no acompanhamento do pedido; caixas fechadas e motivo obrigatório). O pedido
**não muda de etapa**: cada item fica pendente até o Supply **aprovar** (pode ajustar as
caixas) ou **recusar** com motivo, linha a linha, na aba Pedido. Aprovado, vira uma linha
comum do pedido marcada como inclusão: o PCP planeja, Operações recebe e segue para packing
list e invoice como as demais.

- **Até quando:** aceita inclusão até o início do packing list. Se o pedido avança, é cancelado
  ou recusado com inclusão pendente, ela expira sozinha com o motivo.
- **Cores:** pela antecedência (dias até o embarque) congelada no dia da solicitação, com o
  número de dias no selo. Mais de 30 dias: só o selo "Inclusão". 20 a 30: amarelo pastel.
  15 a 19: laranja pastel. Menos de 15: vermelho pastel.
- **Onde aparece:** selo e linha colorida no pedido, no plano do PCP, no recebimento, no
  rastreio da França, nas listas de pedidos e no Excel (coluna "Inclusão" e aba "Inclusões").
- **Sua vez:** o Supply vê pedidos com inclusões pendentes; o PCP vê pedidos com plano concluído
  e item incluído ainda sem lote planejado.
- **Banco:** tabela `pedido_inclusao` (só leitura pela API) e funções `solicitar_inclusao`,
  `responder_inclusao` e `cancelar_inclusao`, que conferem perfil, etapa, caixas fechadas,
  sazonais e duplicidade. Todo movimento fica no histórico de ajustes do pedido.

### Manutenção das bases (admin)

Menu **Manutenção** (só admin): visão geral das bases e saúde do cadastro, importação por
Excel/CSV com prévia (novos, alterados, erros, removidos), histórico de cargas com
**desfazer** e auditoria campo a campo. No banco: `importacao`, `importacao_linha`,
`auditoria` e as funções `importar_base` / `desfazer_importacao` (migrations 008 e 009),
que só aceitam o perfil admin e gravam a carga inteira em uma transação.
As bases e seus cabeçalhos aceitos (inclusive nomes das extrações do SAP) estão em
`src/manutencao/bases.ts`.

**Tabela mestre (arquivo único):** em Manutenção → Visão geral, "Baixar tabela mestre" gera um
Excel com os dados atuais (abas Leia-me, Produtos, Parâmetros, Contract date e Dicionário),
destacando em vermelho o que falta para os SKUs ativos. O mesmo arquivo volta por
"Importar tabela mestre": uma prévia por aba e uma carga por aba (cada uma pode ser desfeita).
Substitui a aba cadastros da planilha de volume SHIP, o PMD da França, a dinâmica do portfólio
e as tabelas de prazos/taras e contract date.

## Perfis e primeiro acesso

Quem cria conta entra como **França** e **inativo**. Um Admin ativa e define o perfil em
*Usuários*. O primeiro Admin é promovido por SQL:

```sql
update perfil_usuario set perfil = 'admin', ativo = true where email = 'seu@email';
```

## Deploy na Vercel

Produção: **https://portal-fran-a.vercel.app** (projeto `portal-fran-a` no time dengo-projects1; cada push na `main` publica sozinho).

Importar o repositório (framework Vite), cadastrar `VITE_SUPABASE_URL` e
`VITE_SUPABASE_ANON_KEY`. `vercel.json` reescreve as rotas para `index.html`. No Supabase,
adicionar a URL da Vercel em *Authentication > URL Configuration*.

## Sistema visual

- Cores com papel definido (`src/index.css`): **amarelo Dengo** só para marca, botão principal e seleção; **verde** ok, **âmbar** atenção, **vermelho** problema, **azul** informação.
- Fonte Inter, ícones Lucide (`lucide-react`), números alinhados à direita com dígitos de mesma largura (`.num`).
- Componentes base em `src/components/ui.tsx`: cabeçalho de página, KPI, selo, abas, aviso, estado vazio, barra.
- Celular: cabeçalho compacto e navegação principal na barra inferior.

## Estrutura

```
src/
  dominio/contractDate.ts   # motor shelf life × contract date (regra proporcional), testado contra 386 linhas reais
  dominio/caixas.ts         # arredondamento para múltiplos de caixa
  dominio/calendario.ts     # datas civis 'yyyy-MM-dd' sem Date
  dados/                    # acesso ao Supabase (produtos, pedidos, parâmetros, contract date)
  documentos/resumoPedido.ts# Excel "Resumo do Pedido"
  telas/pedidos/            # NovoPedido (data → itens → carrinho → envio), Pedidos, Pedido
  telas/admin/              # Portfólio, Parâmetros + contract date, Usuários
  components/               # Layout por perfil, rotas protegidas, linha do tempo do pedido
supabase/migrations/        # esquema e RLS
data/seed/                  # CSVs extraídos das planilhas atuais
```

## Estado das fases

- [x] Fase 0 — fundação: repo, Supabase, auth, perfis, portfólio, parâmetros, carga inicial
- [x] Fase 1 — pedido França: calendário 60 dias, portfólio, carrinho, envio, Excel do pedido
- [x] Fase 2 — Supply: edição completa, aprovar/ajustar/recusar, aceite da França, trilha de alterações; Admin reabre ou reprova pedido aprovado
- [x] Fase 3 — PCP: janela mínima (contract date) e máxima (estoque D+1, 7 dias antes do embarque), lotes, programa semanal, convite no Teams; plano segue editável após concluir
- [x] Fase 4 — Operações: recebimento com confirmação de lote/fabricação/quantidade (digitado ou importado do relatório de estoque do depósito da França no SAP), OTIF (volume, SKU, shelf life, on-time), KPIs, packing list e invoice em PDF/Excel, credit note
- [ ] Arquivo para NF no SAP — versão preliminar com 24 campos; aguardando a lista oficial de campos
- [ ] Notificações por e-mail — aguardando definição do provedor
- [x] Tradução FR (seletor PT | FR)
- [x] Manutenção de bases: importação com prévia e desfazer, auditoria, saúde do cadastro
- [x] Itens sazonais (Páscoa e Natal) liberados só em campanha: cadastro de campanhas (janela de pedidos e de embarque), coluna Sazonal na tabela mestre e no Portfólio, bloqueio no catálogo e no banco (migration 011)
- [ ] Fase 5 — dashboards, refino com usuários
