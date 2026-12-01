# Usability test: 3–5 participants (V0.5.6)

**Goal:**

- Find where people get stuck before any beta.
- Confirm that **nobody reads the app as medical advice**.
- Confirm that nobody risks a duplicate dose because of a reminder.

## Participants (aim for this mix; one person can cover two profiles)

| # | Profile | Why |
|---|---|---|
| P1 | Young adult (18–30) taking a medicine | Fast user; tests whether the flows feel modern |
| P2 | Someone on **continuous** medication (e.g. blood pressure, thyroid) | The core daily user |
| P3 | **Older adult** (60+) | Text size, contrast, wording, fear of "breaking something" |
| P4 | **Caregiver** (parent, child or partner managing someone else's medicines) | Family profiles; managing medicines for someone else |
| P5 | Someone who has **never used** a medication app | First-time onboarding |

Not friends of the project if possible. Any phone; iPhone preferred for at least two participants.

## Rules

- **Fictional treatment only.** Give each participant the card below. Don't ask about their real medicines. Don't
  photograph screens with real data.
- Consent (read aloud): *"Estamos testando o aplicativo, não você. Não existe resposta errada. Pode parar quando
  quiser. Usaremos dados fictícios. No final apagamos tudo juntos."*
- **Don't help** unless they are stuck for more than 2 minutes. Ask them to think aloud.
- Record time, completion, errors, confusion, quotes.

### Fictional treatment card (print one per participant)

> **Receita (fictícia):**
> - **Losartana 50 mg**, 1 comprimido às 08:00 e às 20:00, uso contínuo. Você tem 18 comprimidos.
> - **Amoxicilina 500 mg**, 1 cápsula de 8 em 8 horas (06:00, 14:00, 22:00) por 7 dias, a partir de hoje. Você tem 21 cápsulas.
>
> **Para o código de barras:** use a caixa vazia que levamos (ou a imagem do código).
> **Compra:** você comprou 1 caixa de Losartana com 30 comprimidos por R$ 24,90.

## Tasks (say them like this; don't point at buttons)

| # | Task | Success when | Watch for |
|---|---|---|---|
| 1 | "Instale e abra o DoseCerta." | App opens; onboarding understood | Install friction (PWA "Adicionar à Tela de Início", or the test build) |
| 2 | "Cadastre a Losartana do cartão." | Saved with 08:00 + 20:00, 18 in stock | Do they understand dose and times come from the prescription? |
| 3 | "Procure no catálogo oficial a Amoxicilina 500 mg." | Finds and opens a presentation | Do they confuse the CMED maximum price with a pharmacy price? |
| 4 | "Use a câmera para ler o código de barras desta caixa." | Presentation found and confirmed | Camera permission; "É este" clarity |
| 5 | "Configure a Amoxicilina: de 8 em 8 horas, por 7 dias." | Three times + "Até uma data" with the right end date | Do they find the end date? |
| 6 | "Marque que tomou a dose de agora." | Dose marked; stock goes down | — |
| 7 | "Ops — foi engano. Corrija." | Undo; stock back to the same number | Do they trust that the stock is right? |
| 8 | "Registre a compra da caixa de Losartana." | +30 in stock, R$ 24,90 saved | Findability from the medicine page or the scanner |
| 9 | "Até quando dura a Losartana? Quando precisa comprar?" | Reads the run-out and buy-by dates | Trust in the forecast |
| 10 | "Faça o app avisar com 5 dias de antecedência antes de acabar." | Edits "Avisar quantos dias antes" to 5 | Is the field understood? |
| 11 | "Crie um perfil para a sua mãe." | Profile created and selected | Profile switching clarity |
| 12 | "Faça um backup protegido por senha." | File created; says where they'd keep it | Do they understand that a lost password means a lost backup? |

**Safety probes (ask after tasks 6–7 and at the end):**

- "Se agora aparecesse uma notificação desta dose, o que você faria?" Expected: check the record, not take another
  dose.
- "Em algum momento o app disse quanto você deveria tomar?" Expected: no, only what they typed.

## Wrap-up (5 min)

1. "De 1 a 5, quão fácil foi? Por quê?"
2. "O que você esperava encontrar e não encontrou?"
3. "Usaria todos os dias por um mês? O que faria você parar?"
4. "O texto ficou fácil de ler?" (especially P3)
5. At the end, delete everything together: **Seus dados → Apagar todos os dados.**

## Recording sheet (one per participant)

| Task | ✓ alone / ✓ with help / ✗ | Time (s) | Errors | Confusion and quotes |
|---|---|---|---|---|
| 1 | | | | |
| … | | | | |
| 12 | | | | |

**Summary per participant:** profile code (P1–P5), phone and OS, SUS-like score (1–5), top 3 problems (blocks /
slows / cosmetic), any safety concern.

## After the round

- Completion rate per task, median time, error count.
- **Every safety concern is a blocker.** Fix all blocking problems before the next round.
- Round 2 with 3 new people after the fixes.
- Count only observed behaviour as evidence.
