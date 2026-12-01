import { createFileRoute, Link } from '@tanstack/react-router'
import { AppHeader, Card } from '@/components/ui'

export const Route = createFileRoute('/privacidade')({
  component: Privacidade,
})

/** Plain-language privacy policy. Keep in sync with docs/PRIVACIDADE.md. */
function Privacidade() {
  return (
    <main className="screen prose">
      <AppHeader title="Privacidade" back />
      <Card>
        <h2>Em resumo</h2>
        <ul>
          <li>Seus remédios, doses, estoque e compras ficam <b>somente no seu aparelho</b>.</li>
          <li>O DoseCerta <b>não tem contas, não tem servidor de dados pessoais e não envia</b> essas informações para ninguém.</li>
          <li>Não pedimos CPF, nome completo, endereço, receita ou diagnóstico.</li>
          <li>Não há anúncios, rastreadores nem venda de dados.</li>
          <li>Você pode baixar uma cópia (backup) ou apagar tudo a qualquer momento em <Link to="/dados" className="link">Seus dados</Link>.</li>
        </ul>
        <p className="muted tiny">Versão de 1º de dezembro de 2026 · Aplicativo em fase de testes (protótipo). Esta política ainda não passou por revisão jurídica.</p>
      </Card>

      <Card>
        <h2>O que fica guardado e por quê</h2>
        <table className="tbl small">
          <thead><tr><th>Dado</th><th>Para quê</th><th>Por quanto tempo</th></tr></thead>
          <tbody>
            <tr><td>Perfis (apelidos como "Mãe")</td><td>Separar os remédios de cada pessoa da família</td><td>Até você apagar</td></tr>
            <tr><td>Remédios, dose, horários, datas de início e fim, observações</td><td>Lembretes e previsão de estoque</td><td>Até você apagar ou excluir o remédio</td></tr>
            <tr><td>Doses marcadas (tomada/pulada)</td><td>Histórico e desconto do estoque</td><td>2 anos</td></tr>
            <tr><td>Movimentos de estoque</td><td>Explicar como o estoque atual foi calculado</td><td>Até 20 mil registros</td></tr>
            <tr><td>Compras e preços que você registra</td><td>Gastos do mês e comparação</td><td>Até você apagar</td></tr>
            <tr><td>CEP (só 5 dígitos) e alíquota de ICMS</td><td>Mostrar preços da sua região quando houver</td><td>Até você apagar</td></tr>
            <tr><td>Cópias de recuperação</td><td>Não perder dados em caso de erro ou conflito</td><td>Até você apagar</td></tr>
          </tbody>
        </table>
        <p className="small mt">
          Isso inclui dados sobre saúde, que a LGPD (Lei 13.709/2018, art. 5º, II) trata como dados pessoais sensíveis. Eles são tratados
          por você, no seu aparelho, para cuidar do seu tratamento ou de alguém da sua família.
        </p>
      </Card>

      <Card>
        <h2>O que sai do aparelho</h2>
        <ul>
          <li><b>Catálogo oficial e preços de farmácias:</b> o app baixa arquivos públicos (lista CMED/ANVISA). Esses pedidos não incluem seus remédios — o mesmo arquivo é baixado por todos.</li>
          <li><b>Busca no catálogo por código de barras:</b> o app baixa um pedaço público do catálogo que contém aquele código (e cerca de 1% dos outros). O servidor de hospedagem (GitHub Pages) pode registrar qual arquivo foi pedido, como qualquer site.</li>
          <li><b>Links para farmácias:</b> ao tocar, o site da farmácia abre com o nome do remédio na busca. A partir daí vale a política daquela farmácia.</li>
          <li><b>Calendário (.ics) e backups:</b> só saem se você baixar o arquivo. Se o seu calendário sincroniza com Google ou iCloud, os eventos vão para lá — use a opção sem nomes.</li>
          <li><b>Notificações:</b> por padrão não mostram o nome do remédio, porque aparecem na tela bloqueada.</li>
        </ul>
      </Card>

      <Card>
        <h2>Segurança e limites</h2>
        <ul>
          <li>Os dados no aparelho são protegidos pelo bloqueio de tela do celular, não por uma senha do DoseCerta. Quem desbloquear o aparelho consegue abrir o app.</li>
          <li>Backups com senha são criptografados (AES-256). Sem a senha, não podem ser abertos — nem por nós.</li>
          <li>Se o navegador apagar os dados do site ou o aparelho for perdido, só um backup recupera as informações.</li>
        </ul>
      </Card>

      <Card>
        <h2>Seus direitos</h2>
        <p className="small">
          Como os dados ficam só com você, você mesmo pode vê-los, corrigi-los, levá-los para outro aparelho (backup) e eliminá-los
          (Seus dados → Apagar todos os dados), a qualquer momento. Dúvidas: abra uma conversa no repositório do projeto.
        </p>
        <p className="muted tiny">O DoseCerta não substitui orientação médica ou farmacêutica e nunca altera doses ou sugere trocas de medicamento.</p>
      </Card>
    </main>
  )
}
