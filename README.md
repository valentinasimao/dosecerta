# DoseCerta

**Nunca fique sem seus remédios.** DoseCerta organiza os horários, calcula quando cada remédio vai acabar,
avisa antes e ajuda a comparar preços.

## O que já funciona

| Tela | O que faz |
|---|---|
| **Início** (`#/`) | Doses de hoje (tomei / pular / desfazer), próxima dose, estoque de cada remédio com previsão de quando acaba |
| **Buscar** (`#/buscar`) | Busca pelos seus remédios (nome ou princípio ativo), melhor preço por unidade que você registrou, atalhos para a busca de Consulta Remédios, Drogasil, Droga Raia, Drogaria São Paulo, Pague Menos e Google Shopping, Farmácia Popular |
| **Escanear** (`#/escanear`) | Lê o código de barras da caixa pela câmera (BarcodeDetector no Android, ZXing no iPhone). Remédio conhecido → registrar nova caixa; desconhecido → cadastro com o código preenchido |
| **Alertas** (`#/alertas`) | Doses atrasadas, remédios para comprar, próximas doses, notificações e exportação para o calendário (.ics) |
| Remédio (`#/remedio/:id`) | Estoque, data em que acaba e data limite de compra, registrar compra (soma ao estoque) ou preço visto, ajustar estoque, histórico de preços com R$/unidade |
| Perfis (`#/perfis`) | Vários perfis (família), ver todos juntos, backup/restauração em JSON |
| Sobre (`#/sobre`) | Landing page original |

Todos os dados ficam **no aparelho** (localStorage) — sem servidor, sem custo, sem dados de saúde saindo do celular.
`src/lib/store.ts` é o único lugar a trocar quando entrarem contas (Supabase).

O app só registra o tratamento como prescrito: não altera doses nem sugere substituições.

## Como o estoque é calculado

`src/lib/calc.ts → forecast()` percorre a agenda a partir de agora, tirando uma dose de cada vez do estoque. Doses de hoje
já marcadas não contam de novo; as não marcadas (mesmo atrasadas) contam. O resultado é a primeira dose que o estoque não cobre,
os dias até lá e a data limite de compra (essa data menos os dias de aviso). Marcar "Tomei" tira a dose do estoque; registrar
uma compra soma.

## Rodar

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # testes do cálculo de estoque e agenda
npm run typecheck
npm run build      # gera dist/
```

## Publicar (grátis)

O build usa caminhos relativos e rotas com `#`, então a mesma pasta `dist/` funciona em qualquer hospedagem estática:

- **GitHub Pages** (já configurado): cada push na `main` roda os testes, gera o build e publica em
  `valentinasimao.github.io/dosecerta` (`.github/workflows/deploy-pages.yml`).
- **Cloudflare Pages**: build command `npm run build`, output `dist`.
- **Netlify**: `netlify.toml` já configurado; liga também o cadastro (Netlify Forms) e os preços ao vivo
  (`netlify/functions/prices.ts`, precisa de `SCALESERP_API_KEY`).

É um PWA: no Android, "Instalar app"; no iPhone, Compartilhar → Adicionar à Tela de Início. Funciona offline.

## Lembretes

- Notificações: enquanto o app está aberto ou em segundo plano (`src/lib/reminders.ts`).
- Calendário (.ics): alarme diário para cada dose e lembrete de compra — funciona com o app fechado.
- Push de verdade com o app fechado precisa de servidor (fase de lançamento).

## Estrutura

```
src/lib/types.ts         modelo de dados
src/lib/store.ts         dados no aparelho + ações (tomar dose, compra, perfis, backup)
src/lib/calc.ts          previsão de estoque, agenda do dia, formatação  (calc.test.ts)
src/lib/ics.ts           exportação para calendário
src/lib/reminders.ts     notificações
src/lib/pharmacies.ts    links de busca das farmácias
src/components/          cabeçalho, formulário de remédio, formulário de preço
src/routes/              telas (rotas por arquivo, TanStack Router)
public/sw.js             service worker (offline)
public/manifest.webmanifest, public/icons/
```

## Próximos passos

1. **Catálogo**: importar a lista de preços da CMED (tem EAN, apresentação e preço máximo ao consumidor) — o scanner passa a
   reconhecer qualquer caixa e a busca mostra o teto de preço.
2. Contas e sincronização entre aparelhos (Supabase) com consentimento LGPD.
3. Fontes de preço autorizadas / parcerias com farmácias.
