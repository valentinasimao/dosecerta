# Usability test script (3–5 participants)

**Goal:** find where real patients and caregivers get stuck adding medicines, marking doses, keeping stock and
recording purchases, before anything commercial happens.

**Who:**

- 3–5 adults in Brazil who manage a recurring treatment, for themselves or a family member. At least one caregiver,
  one person aged 60+, and one person with an injectable or liquid medicine.
- Not friends from the project, if possible.

**Format:** 30–40 min, in person or by video with screen sharing. Their own phone (Android or iPhone) running the
installed PWA or a test build. **Use made-up medicines or their real ones only if they want to.** No screenshots of
real health data are kept.

**Consent (read aloud):**

> "Estamos testando o aplicativo, não você. Não existe resposta errada. Pode parar quando quiser. Vou anotar onde o
> app confunde. Nada que você cadastrar sai do seu celular; no final podemos apagar tudo juntos."

**Moderator rules:**

- Don't help unless they are stuck for more than 2 minutes. Ask them to think aloud.
- Note the **time**, **errors** and **quotes** for each task.
- The app must never give medical advice. Note any moment someone *thinks* it did.

## Warm-up (3 min)

1. "Como você controla hoje os remédios e quando comprar mais?"
2. "O que já deu errado — esquecer dose, acabar o remédio, pagar caro?"

## Tasks

| # | Task (say it like this) | Success when | Watch for |
|---|---|---|---|
| T1 | "Instale/abra o DoseCerta e cadastre o primeiro remédio usando a caixa." | Scans or searches, confirms the right presentation, types dose/times from the prescription, saves | Do they understand dose and times are theirs to type? Unit confusion (mL vs gotas, seringas)? |
| T2 | "Cadastre um segundo remédio que você toma só por alguns dias (ex.: antibiótico por 7 dias)." | Uses "Até uma data" with the right end date | Do they find the end-date option? |
| T3 | "Marque que tomou a dose de agora. Agora desfaça — foi engano." | Stock goes down, then back to the same number | Does the undo feel safe? Do they check the stock? |
| T4 | "Você comprou uma caixa nova. Registre a compra com o preço." | Stock increases; price saved | Is "Registrar compra" findable from the medicine page or the scanner? |
| T5 | "Quando esse remédio vai acabar? Até quando você precisa comprar?" | Reads the date or forecast correctly | Do they trust it? What would make them trust it more? |
| T6 | "Veja quantas doses você tomou na última semana." | Opens Histórico; reads the summary | Is "Sem registro" understood as "não marcada", not "não tomada"? |
| T7 | "Quanto você gastou com remédios este mês?" | Opens Gastos | — |
| T8 | "Faça um backup protegido por senha." | File created; they say where they'd keep it | Do they understand that a lost password means a lost backup? |
| T9 | (If the medicine is OTC/prescription) "Veja se existe preço desta mesma caixa nas farmácias." | Finds the comparison; understands "Nenhum preço atual disponível" / CMED ceiling | Do they confuse the CMED maximum with a pharmacy price? |
| T10 | "O tratamento de 7 dias acabou. O que você faria?" | Encerrar tratamento (archive) — history kept | Do they delete instead of archive? |
| T11 (caregiver) | "Adicione um perfil para a pessoa que você cuida e cadastre um remédio para ela." | Profile created; medicine under that profile | Profile switching clarity |

## Wrap-up questions (5 min)

1. "Numa escala de 1 a 5, quão fácil foi? Por quê?"
2. "Em algum momento o app pareceu dizer o que você deveria tomar?" (safety check: should be **no**)
3. "Você usaria isso todo dia por um mês? O que faria você parar?"
4. "O que você esperava encontrar e não encontrou?"
5. "Pagaria por isso? Que parte?" (only to understand value; no sales pitch)

## Recording template (one per participant)

| Field | Notes |
|---|---|
| Participant (code only, e.g. P3) / age range / caregiver? | |
| Phone, OS, PWA or app build | |
| T1–T11: success (✓ / with help / ✗), time, quotes | |
| Safety concerns (any perceived medical advice, wrong stock, wrong unit) | |
| Top 3 problems (severity: blocks / slows / cosmetic) | |
| SUS-like score (1–5) | |

## After the sessions

- Fix every **blocking** problem and any **safety** concern before the next round.
- Count only what was **observed**. Don't count opinions about hypothetical features as validation.
- Repeat with 3 new participants after the fixes.
- The beta milestone: **3 of 5 still using it daily after 2 weeks**, without being reminded by the team.
