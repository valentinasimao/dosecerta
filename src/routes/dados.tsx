import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { AppHeader, Card } from '@/components/ui'
import { dateKey } from '@/lib/calc'
import { BackupError, decryptBackup, encryptBackup, isEncryptedBackup, MIN_PASSWORD } from '@/lib/backup'
import { saveFile } from '@/lib/files'
import { isNative } from '@/lib/native/notifications'
import { downloadOffline, offlineStatus, useCatalogMeta } from '@/lib/catalog/catalog'
import { recoverWithNewKey, turnOnVault, useVaultState, vaultOfferedHere } from '@/lib/native/vaultApp'
import { deleteCopy, listCopies, storageInfo, type RecoveryCopy, type StorageInfo } from '@/lib/persist'
import {
  deleteAllData,
  exportData,
  importData,
  localRecoveryCopies,
  markBackup,
  parseBackup,
  removeLocalCopy,
  resolveVaultIssue,
  setIcsPrivate,
  setNotifyPrivate,
  useAppState,
  type BackupSummary,
} from '@/lib/store'

export const Route = createFileRoute('/dados')({
  component: Dados,
})

const fmtDate = (iso: string) => new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

function summaryText(s: BackupSummary): string {
  return `${s.profiles} ${s.profiles === 1 ? 'perfil' : 'perfis'}, ${s.meds} ${s.meds === 1 ? 'remédio' : 'remédios'}, ${s.doses} doses registradas, ${s.purchases} compras`
}

function Dados() {
  const s = useAppState()
  return (
    <main className="screen">
      <AppHeader title="Seus dados" back />
      <p className="muted small pad">
        Tudo fica só neste aparelho. O DoseCerta não envia seus remédios, doses ou compras para nenhum servidor.{' '}
        <Link to="/privacidade" className="link">Política de privacidade</Link>
      </p>
      <BackupCard lastBackupAt={s.settings.lastBackupAt} />
      <RestoreCard />
      <RecoveryCard />
      <Card>
        <h2>Privacidade nas notificações e no calendário</h2>
        <label className="check">
          <input type="checkbox" checked={s.settings.notifyPrivate !== false} onChange={(e) => setNotifyPrivate(e.target.checked)} />
          <span>Notificações sem o nome do remédio (aparecem na tela bloqueada)</span>
        </label>
        <label className="check">
          <input type="checkbox" checked={s.settings.icsPrivate !== false} onChange={(e) => setIcsPrivate(e.target.checked)} />
          <span>Eventos do calendário sem o nome do remédio (o calendário pode estar sincronizado com Google ou iCloud)</span>
        </label>
      </Card>
      <OfflineCatalogCard />
      <EncryptionCard />
      <StorageCard />
      <DeleteCard />
    </main>
  )
}

function BackupCard({ lastBackupAt }: { lastBackupAt?: string }) {
  const [pw, setPw] = useState('')
  const [pw2, setPw2] = useState('')
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  const [err, setErr] = useState('')
  async function create(e: React.FormEvent) {
    e.preventDefault()
    setErr('')
    setMsg('')
    if (pw.length < MIN_PASSWORD) return setErr(`Use uma senha com pelo menos ${MIN_PASSWORD} caracteres.`)
    if (pw !== pw2) return setErr('As senhas não são iguais.')
    setBusy(true)
    try {
      const file = await encryptBackup(exportData(), pw)
      // Check the file opens before handing it over.
      const back = await decryptBackup(file, pw)
      if (!parseBackup(back)) throw new Error('verificação')
      const r = await saveFile(`dosecerta-backup-${dateKey(new Date())}.dosecerta.json`, file, 'application/json')
      if (r === 'cancelado') {
        setMsg('O arquivo não foi salvo (a janela foi fechada). Nada foi registrado como backup — tente de novo e escolha onde guardar.')
      } else if (r === 'erro') {
        setErr('Não foi possível salvar o arquivo. Nada foi registrado como backup.')
      } else {
        markBackup()
        setMsg(r === 'compartilhado' ? 'Backup criado e verificado ✅ e entregue ao destino escolhido. Confira se o arquivo aparece lá (Arquivos, e-mail, nuvem) e anote a senha.' : 'Backup criado e verificado ✅ Guarde o arquivo fora do celular (e-mail, nuvem, computador) e anote a senha.')
        setPw('')
        setPw2('')
      }
    } catch (x) {
      setErr(x instanceof BackupError && x.code === 'sem-cripto' ? 'Este navegador não oferece criptografia nesta página (precisa de HTTPS).' : 'Não foi possível criar o backup.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card>
      <h2>Backup protegido por senha</h2>
      <p className="muted small">
        {lastBackupAt ? `Último backup: ${fmtDate(lastBackupAt)}.` : 'Você ainda não fez nenhum backup.'} O arquivo é criptografado
        (AES-256) com a sua senha. <b>Sem a senha, ninguém consegue abrir — nem você.</b> O DoseCerta não guarda a senha.
      </p>
      <form className="form mt" onSubmit={create}>
        <label className="field">
          <span>Senha do backup</span>
          <input type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} />
        </label>
        <label className="field">
          <span>Repita a senha</span>
          <input type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} />
        </label>
        {err && <div className="form-errors" role="alert">{err}</div>}
        <button className="btn block" type="submit" disabled={busy}>{busy ? 'Criptografando…' : 'Criar backup'}</button>
      </form>
      {msg && <p className="small mt" role="status">{msg}</p>}
      <details className="mt">
        <summary className="small">Exportar sem senha</summary>
        <p className="muted small">O arquivo fica legível por qualquer pessoa que o abrir e contém informações de saúde. Prefira o backup com senha.</p>
        <button className="btn outline" onClick={async () => {
          const r = await saveFile(`dosecerta-backup-${dateKey(new Date())}.json`, exportData(), 'application/json')
          if (r === 'baixado' || r === 'compartilhado') markBackup()
        }}>Exportar arquivo legível</button>
      </details>
    </Card>
  )
}

function RestoreCard() {
  const file = useRef<HTMLInputElement>(null)
  const [text, setText] = useState<string | null>(null)
  const [needsPw, setNeedsPw] = useState(false)
  const [pw, setPw] = useState('')
  const [json, setJson] = useState<string | null>(null)
  const [summary, setSummary] = useState<BackupSummary | null>(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)

  function reset() {
    setText(null); setNeedsPw(false); setPw(''); setJson(null); setSummary(null)
  }
  function check(content: string) {
    const parsed = parseBackup(content)
    if (!parsed) { setMsg('O arquivo abriu, mas o conteúdo não é um backup válido do DoseCerta. Nada foi alterado.'); return }
    setJson(content); setSummary(parsed.summary); setMsg('')
  }
  async function open(e: React.FormEvent) {
    e.preventDefault()
    if (!text) return
    setBusy(true)
    try {
      check(await decryptBackup(text, pw))
    } catch (x) {
      setMsg(x instanceof BackupError && x.code === 'senha' ? 'Senha incorreta, ou o arquivo foi alterado.' : 'Este arquivo não é um backup do DoseCerta.')
    } finally {
      setBusy(false)
    }
  }
  return (
    <Card>
      <h2>Restaurar ou verificar um backup</h2>
      <p className="muted small">Abra um arquivo para ver o que ele contém. Nada muda até você confirmar a restauração, e os dados atuais ficam guardados como cópia de recuperação.</p>
      <button className="btn outline mt" onClick={() => { reset(); setMsg(''); file.current?.click() }}>Escolher arquivo</button>
      <input ref={file} type="file" accept="application/json,.json" hidden onChange={async (e) => {
        const f = e.target.files?.[0]
        e.target.value = ''
        if (!f) return
        const t = await f.text()
        setText(t)
        if (isEncryptedBackup(t)) setNeedsPw(true)
        else check(t)
      }} />
      {needsPw && !summary && (
        <form className="form mt" onSubmit={open}>
          <label className="field">
            <span>Senha do backup</span>
            <input type="password" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} autoFocus />
          </label>
          <button className="btn" type="submit" disabled={busy}>{busy ? 'Abrindo…' : 'Abrir'}</button>
        </form>
      )}
      {summary && json && (
        <div className="need-box mt">
          <div className="small"><b>Backup verificado ✅</b> — {summaryText(summary)}.</div>
          <div className="row2 mt">
            <button className="btn outline" onClick={() => { reset(); setMsg('Verificação concluída. Nada foi alterado.') }}>Só verificar</button>
            <button className="btn" onClick={async () => {
              if (!confirm('Substituir os dados deste aparelho por este backup? Os dados atuais ficam guardados em "Cópias de recuperação".')) return
              const ok = await importData(json)
              reset()
              setMsg(ok ? 'Backup restaurado ✅' : 'Não foi possível guardar uma cópia dos dados atuais, então nada foi alterado. Libere espaço e tente de novo.')
            }}>Restaurar</button>
          </div>
        </div>
      )}
      {msg && <p className="small mt" role="status">{msg}</p>}
    </Card>
  )
}

const REASON: Record<string, string> = {
  'indexeddb-ilegivel': 'Cópia ilegível encontrada no armazenamento',
  'indexeddb-conflito': 'Versão diferente encontrada ao iniciar (não usada)',
  'localstorage-conflito': 'Versão diferente encontrada ao iniciar (não usada)',
  'antes-restaurar': 'Dados antes de restaurar um backup',
  'antes-apagar': 'Dados antes de apagar',
  'cofre-sem-chave': 'Dados criptografados que não puderam ser abertos',
  'cofre-sem-marcador': 'Cópia criptografada de uma migração interrompida (não usada)',
  recuperacao: 'Dados que não puderam ser lidos',
  'antes-importar': 'Dados antes de importar um backup',
  'antes-recuperar': 'Versão diferente encontrada ao iniciar (não usada)',
}

interface CopyRow { id: string; local: boolean; reason: string; savedAt: string; json: string }

function RecoveryCard() {
  const [rows, setRows] = useState<CopyRow[] | null>(null)
  const [msg, setMsg] = useState('')
  async function load() {
    const idb: RecoveryCopy[] = await listCopies()
    setRows([
      ...idb.map((c) => ({ id: c.id, local: false, reason: c.reason, savedAt: c.savedAt, json: c.json })),
      ...localRecoveryCopies().map((c) => ({ id: c.key, local: true, reason: c.reason, savedAt: c.savedAt, json: c.json })),
    ].sort((a, b) => b.savedAt.localeCompare(a.savedAt)))
  }
  useEffect(() => { load() }, [])
  if (rows === null) return <Card><h2>Cópias de recuperação</h2><p className="muted small">Carregando…</p></Card>
  return (
    <Card>
      <h2>Cópias de recuperação</h2>
      <p className="muted small">
        Sempre que o DoseCerta encontra dados ilegíveis ou duas versões diferentes, ou quando você restaura um backup, a versão não usada fica guardada aqui. Nada é apagado automaticamente.
      </p>
      {rows.length === 0 ? (
        <p className="small mt">Nenhuma cópia guardada.</p>
      ) : (
        <ul className="hist mt">
          {rows.map((r) => {
            const parsed = parseBackup(r.json)
            return (
              <li key={r.id} className="copy-row">
                <div>
                  <div className="small"><b>{REASON[r.reason] ?? r.reason}</b></div>
                  <div className="muted tiny">{fmtDate(r.savedAt)} · {parsed ? summaryText(parsed.summary) : 'conteúdo não pode ser restaurado automaticamente'}</div>
                  <div className="presets mt">
                    <button className="chip" onClick={() => void saveFile(`dosecerta-copia-${r.savedAt.slice(0, 10)}.json`, r.json, 'application/json')}>Baixar</button>
                    {parsed && (
                      <button className="chip" onClick={async () => {
                        if (!confirm('Restaurar esta cópia? Os dados atuais também ficam guardados aqui.')) return
                        setMsg((await importData(r.json)) ? 'Cópia restaurada ✅' : 'Não foi possível guardar os dados atuais; nada foi alterado.')
                        load()
                      }}>Restaurar</button>
                    )}
                    <button className="chip" onClick={async () => {
                      if (!confirm('Apagar esta cópia de recuperação? Não dá para desfazer.')) return
                      if (r.local) removeLocalCopy(r.id)
                      else await deleteCopy(r.id)
                      load()
                    }}>Apagar</button>
                  </div>
                </div>
              </li>
            )
          })}
        </ul>
      )}
      {msg && <p className="small mt" role="status">{msg}</p>}
    </Card>
  )
}

function StorageCard() {
  const vault = useVaultState()
  const [info, setInfo] = useState<StorageInfo | null>(null)
  useEffect(() => { storageInfo().then(setInfo) }, [])
  if (!info) return null
  return (
    <Card>
      <h2>Armazenamento</h2>
      <ul className="kv small">
        <li><span>Onde</span><b>{info.backend === 'indexeddb' ? 'Banco local do navegador (IndexedDB) + cópia espelho' : 'Somente armazenamento simples do navegador'}</b></li>
        <li><span>Proteção contra limpeza automática</span><b>{info.persisted ? 'Ativa' : info.persisted === false ? 'Não concedida pelo navegador' : 'Não suportada'}</b></li>
        {info.usageBytes !== undefined && <li><span>Espaço usado</span><b>{(info.usageBytes / 1_048_576).toFixed(1)} MB (inclui o catálogo)</b></li>}
      </ul>
      {vault !== 'ativo' && (
        <p className="muted tiny mt">
          Os dados ficam no aparelho sem criptografia própria — protegidos pelo bloqueio do aparelho. Se o celular for perdido ou os dados forem apagados, só um backup recupera. Veja a política de privacidade.
        </p>
      )}
    </Card>
  )
}

function DeleteCard() {
  const [open, setOpen] = useState(false)
  const [word, setWord] = useState('')
  const navigate = useNavigate()
  return (
    <Card>
      <h2>Apagar todos os dados</h2>
      <p className="muted small">Remove deste aparelho todos os perfis, remédios, doses, estoque, compras, preços registrados, configurações, cópias de recuperação e o catálogo baixado. Não dá para desfazer.</p>
      {!open ? (
        <button className="btn danger mt" onClick={() => setOpen(true)}>Apagar todos os dados…</button>
      ) : (
        <form className="form mt" onSubmit={async (e) => {
          e.preventDefault()
          if (word.trim().toUpperCase() !== 'APAGAR') return
          const ok = await deleteAllData()
          alert(ok ? 'Todos os dados do DoseCerta foram apagados deste aparelho.' : 'Os dados foram apagados, mas o navegador não confirmou a remoção completa do banco local. Feche outras abas do DoseCerta e tente de novo.')
          navigate({ to: '/', replace: true })
        }}>
          <p className="small"><b>Faça um backup antes</b> se quiser guardar alguma coisa. Para confirmar, digite APAGAR:</p>
          <input value={word} onChange={(e) => setWord(e.target.value)} aria-label="Digite APAGAR para confirmar" />
          <div className="row2 mt">
            <button type="button" className="btn outline" onClick={() => { setOpen(false); setWord('') }}>Cancelar</button>
            <button type="submit" className="btn danger" disabled={word.trim().toUpperCase() !== 'APAGAR'}>Apagar tudo</button>
          </div>
        </form>
      )}
    </Card>
  )
}

/** Native app: encrypted storage status, the experimental switch (test builds) and key-loss recovery. */
function EncryptionCard() {
  const vault = useVaultState()
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState('')
  if (!isNative()) return null
  if (vault === 'sem-chave') {
    return (
      <Card>
        <h2>Dados criptografados sem chave</h2>
        <p className="small">
          Os dados deste aparelho estão criptografados, mas a chave de segurança não está disponível — isso acontece, por exemplo,
          depois de trocar de celular sem um backup criptografado do aparelho, ou de redefinir o celular. <b>Nada foi apagado.</b>
        </p>
        <p className="small mt">Para continuar, restaure um backup do DoseCerta (acima). Os dados antigos ficam guardados, ainda criptografados, caso a chave volte.</p>
        <button className="btn mt" disabled={busy} onClick={async () => {
          if (!confirm('Começar com uma nova chave? Os dados antigos continuam guardados (criptografados). Depois, restaure seu backup.')) return
          setBusy(true)
          await recoverWithNewKey()
          resolveVaultIssue()
          setBusy(false)
          setMsg('Nova chave criada. Agora restaure seu backup do DoseCerta em “Restaurar ou verificar um backup”.')
        }}>Começar com nova chave</button>
        {msg && <p className="small mt" role="status">{msg}</p>}
      </Card>
    )
  }
  return (
    <Card>
      <h2>Criptografia neste aparelho</h2>
      {vault === 'ativo' ? (
        <p className="small">✅ Os dados guardados neste aparelho estão criptografados (AES-256), com a chave no armazenamento seguro do sistema (Keychain/Keystore).</p>
      ) : (
        <p className="small">Os dados estão protegidos pelo bloqueio do aparelho, sem criptografia própria do DoseCerta.</p>
      )}
      <p className="muted tiny mt">
        Criptografia e bloqueio do app (digital/rosto) são proteções diferentes: o bloqueio protege a tela; a criptografia protege os arquivos.
        Se a chave se perder (ex.: celular novo sem backup do aparelho), os dados criptografados não podem ser abertos — por isso mantenha um backup do DoseCerta com senha. Se você perder a senha do backup, ele também não pode ser aberto, por ninguém.
      </p>
      {vault === 'desligado' && vaultOfferedHere() && (
        <div className="notice mt" style={{ margin: '12px 0 0' }}>
          <b>Experimental (versão de teste).</b> Use apenas com dados fictícios. Faça um backup antes.
          <button className="btn block mt" disabled={busy} onClick={async () => {
            if (!confirm('Criptografar os dados deste aparelho? (experimental — faça um backup antes)')) return
            setBusy(true)
            const r = await turnOnVault()
            setBusy(false)
            setMsg(r.ok ? 'Dados criptografados ✅' : `Não foi possível (${r.step}): ${r.error}. Nada foi alterado.`)
          }}>Criptografar dados (teste)</button>
        </div>
      )}
      {msg && <p className="small mt" role="status">{msg}</p>}
    </Card>
  )
}

/** Web: optional full catalogue download for offline use. Native: already inside the app. */
function OfflineCatalogCard() {
  const meta = useCatalogMeta()
  const [prog, setProg] = useState<[number, number] | null>(null)
  const [msg, setMsg] = useState('')
  const [, force] = useState(0)
  if (isNative()) {
    return (
      <Card>
        <h2>Catálogo sem internet</h2>
        <p className="small">O catálogo oficial vem dentro do aplicativo: busca e códigos de barras funcionam sem internet. Ele é atualizado junto com o app.</p>
      </Card>
    )
  }
  const st = offlineStatus(meta ?? null)
  if (!meta || !st) return null
  return (
    <Card>
      <h2>Catálogo sem internet</h2>
      <ul className="kv small">
        <li><span>Busca por nome</span><b>salva após a primeira busca</b></li>
        <li><span>Códigos de barras</span><b>{st.ean ? 'salvos ✓' : 'ainda não'}</b></li>
        <li><span>Detalhes de todas as apresentações</span><b>{st.detalhe ? 'salvos ✓' : 'não'}</b></li>
      </ul>
      {!st.detalhe && (
        <>
          <p className="muted small mt">Baixar os detalhes de todas as 26 mil apresentações permite ver bula regulatória, preço máximo e cadastrar pelo código de barras sem internet. São cerca de 9 MB (prefira Wi-Fi) e ocupam cerca de 40 MB no aparelho. Só é baixado de novo quando a lista oficial mudar.</p>
          <button className="btn outline block mt" disabled={!!prog} onClick={async () => {
            setMsg('')
            const okE = await downloadOffline('ean')
            const okD = okE && (await downloadOffline('detalhe', (d, t) => setProg([d, t])))
            setProg(null)
            setMsg(okD ? 'Catálogo completo salvo neste aparelho ✅' : 'O download foi interrompido. O que já foi baixado fica salvo; tente de novo para completar.')
            force((x) => x + 1)
          }}>{prog ? `Baixando… ${prog[0]}%` : 'Baixar catálogo completo (≈9 MB)'}</button>
        </>
      )}
      <p className="muted tiny mt">Versão da lista oficial: {meta.versao.slice(0, 8)}.</p>
      {msg && <p className="small mt" role="status">{msg}</p>}
    </Card>
  )
}
