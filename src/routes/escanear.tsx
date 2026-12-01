import { gtinValid } from '@/lib/gtin'
import { createFileRoute, Link, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { AppHeader, Card } from '@/components/ui'
import { PresentationCard } from '@/components/catalog'
import { getItems, lookupBarcode, rowsForBarcode, titleCase, useAsync } from '@/lib/catalog/catalog'
import { addBarcode, medByBarcode, useAppState } from '@/lib/store'

export const Route = createFileRoute('/escanear')({
  validateSearch: (s: Record<string, unknown>): { codigo?: string } =>
    s.codigo != null && String(s.codigo).replace(/\D/g, '') ? { codigo: String(s.codigo).replace(/\D/g, '') } : {},
  component: Escanear,
})

type Phase = 'idle' | 'starting' | 'scanning' | 'error'

/*
 * Reads the EAN-13 barcode on the box. Uses the browser's built-in BarcodeDetector
 * (Chrome on Android) and falls back to ZXing (iPhone/Safari, desktop) — both free and on-device.
 */
function Escanear() {
  const { codigo } = Route.useSearch()
  return codigo ? <ScanResult codigo={codigo} /> : <Scanner />
}

function Scanner() {
  const navigate = useNavigate()
  const video = useRef<HTMLVideoElement>(null)
  const stopRef = useRef<() => void>(() => {})
  const [phase, setPhase] = useState<Phase>('idle')
  const [error, setError] = useState('')
  const [manual, setManual] = useState('')

  useEffect(() => () => stopRef.current(), [])

  function handle(code: string) {
    stopRef.current()
    const clean = code.replace(/\D/g, '')
    if (!clean) return
    if (navigator.vibrate) navigator.vibrate(80)
    navigate({ to: '/escanear', search: { codigo: clean } })
  }

  async function start() {
    setError('')
    setPhase('starting')
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('nocamera')
      const BD = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor }).BarcodeDetector
      const formats = ['ean_13', 'ean_8', 'upc_a', 'code_128']
      if (BD && (await BD.getSupportedFormats?.())?.includes('ean_13')) {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } })
        const v = video.current!
        v.srcObject = stream
        await v.play()
        const detector = new BD({ formats })
        let alive = true
        stopRef.current = () => { alive = false; stream.getTracks().forEach((t) => t.stop()) }
        setPhase('scanning')
        const tick = async () => {
          if (!alive) return
          try {
            const found = await detector.detect(v)
            if (found[0]?.rawValue) return handle(found[0].rawValue)
          } catch { /* frame not ready */ }
          setTimeout(tick, 200)
        }
        tick()
      } else {
        const { BrowserMultiFormatReader } = await import('@zxing/browser')
        const reader = new BrowserMultiFormatReader()
        const controls = await reader.decodeFromConstraints(
          { video: { facingMode: 'environment' } },
          video.current!,
          (result) => { if (result) handle(result.getText()) },
        )
        stopRef.current = () => controls.stop()
        setPhase('scanning')
      }
    } catch (e) {
      const name = (e as Error)?.name
      setError(
        name === 'NotAllowedError'
          ? 'Permita o acesso à câmera nas configurações do navegador, ou digite o código abaixo.'
          : 'Não foi possível abrir a câmera aqui. Digite o código abaixo.',
      )
      setPhase('error')
    }
  }

  return (
    <main className="screen">
      <AppHeader title="Escanear" />
      <Card className="scan-card">
        <div className={`scan-view${phase === 'scanning' ? ' live' : ''}`}>
          <video ref={video} playsInline muted autoPlay />
          {phase !== 'scanning' && (
            <div className="scan-placeholder">
              <div className="scan-emoji">📦</div>
              <p>Aponte a câmera para o código de barras da caixa.</p>
            </div>
          )}
          {phase === 'scanning' && <div className="scan-frame" />}
        </div>
        {phase === 'scanning' ? (
          <button className="btn outline block" onClick={() => { stopRef.current(); setPhase('idle') }}>Parar</button>
        ) : (
          <button className="btn block" onClick={start} disabled={phase === 'starting'}>
            {phase === 'starting' ? 'Abrindo câmera…' : 'Abrir câmera'}
          </button>
        )}
        {error && <p className="form-errors mt">{error}</p>}
      </Card>

      <Card>
        <h2>Ou digite o código</h2>
        <form className="searchbar" onSubmit={(e) => { e.preventDefault(); handle(manual) }}>
          <input inputMode="numeric" value={manual} onChange={(e) => setManual(e.target.value)} placeholder="789…" aria-label="Código de barras" />
          <button className="btn" type="submit">OK</button>
        </form>
        <p className="muted small">
          Procuramos o código no catálogo oficial da ANVISA/CMED. Se o remédio já está no seu tratamento, você vai
          direto para registrar a nova caixa.
        </p>
      </Card>
    </main>
  )
}

/** What a scanned or typed code matched: the person's own medication, catalogue presentations, or nothing. */
function ScanResult({ codigo }: { codigo: string }) {
  const navigate = useNavigate()
  const s = useAppState()
  const mine = medByBarcode(codigo)
  const { data: items, loading, error } = useAsync(async () => (mine ? [] : getItems(await lookupBarcode(codigo))), [codigo, mine?.id])
  const [attach, setAttach] = useState(false)

  if (mine) {
    return (
      <Shell>
        <Card>
          <div className="muted small">Código {codigo}</div>
          <h2 className="mt">{mine.name}</h2>
          <p className="muted small">Este remédio já está no seu tratamento.</p>
          <div className="stack mt">
            <Link to="/remedio/$id" params={{ id: mine.id }} search={{ compra: true }} className="btn">Registrar nova caixa</Link>
            <Link to="/remedio/$id" params={{ id: mine.id }} className="btn outline">Ver remédio</Link>
          </div>
        </Card>
        <ScanAgain />
      </Shell>
    )
  }

  return (
    <Shell>
      <div className="muted small">Código {codigo}</div>
      {!gtinValid(codigo) && (
        <div className="notice" style={{ margin: '8px 0' }} role="status">
          O último dígito (verificador) deste código não confere. Ele pode ter sido digitado ou lido errado — confira com a caixa.
          {items && items.length > 0 && ' A lista oficial tem um código igual, mas confirme a apresentação pela descrição.'}
        </div>
      )}
      {loading && <Card><p className="muted">Procurando no catálogo oficial…</p></Card>}
      {error && <OfflineMatch codigo={codigo} />}
      {items && items.length > 0 && (
        <>
          <h2 className="section-h">{items.length === 1 ? 'Encontramos no catálogo oficial' : `${items.length} apresentações com este código — confira a caixa`}</h2>
          {items.map((it) => (
            <PresentationCard key={it.id} item={it}>
              <div className="row2 mt">
                <Link to="/catalogo/$id" params={{ id: it.id }} search={{ codigo }} className="btn outline">Detalhes</Link>
                <button className="btn" onClick={() => navigate({ to: '/novo', search: { catalogo: it.id, barcode: codigo } })}>É este</button>
              </div>
            </PresentationCard>
          ))}
          <p className="muted tiny">Confira nome, dose e quantidade com a embalagem antes de confirmar.</p>
        </>
      )}
      {items && items.length === 0 && !error && (
        <Card>
          <h2>Código não encontrado</h2>
          <p className="muted small">
            Este código não está na lista oficial da CMED. Pode ser um produto não regulado (ex.: alguns suplementos),
            importado, ou uma embalagem nova. Encontre pelo nome ou cadastre manualmente.
          </p>
          <div className="stack mt">
            <Link to="/buscar" search={{ codigo }} className="btn">Buscar pelo nome</Link>
            <Link to="/novo" search={{ barcode: codigo }} className="btn outline">Cadastrar manualmente</Link>
          </div>
        </Card>
      )}
      {!loading && s.meds.length > 0 && (
        <Card className="soft">
          {!attach ? (
            <button className="link-btn" onClick={() => setAttach(true)}>Já tenho este remédio cadastrado →</button>
          ) : (
            <>
              <h2>Adicionar este código a…</h2>
              <ul className="med-rows">
                {s.meds.map((m) => (
                  <li key={m.id}>
                    <button className="med-row as-btn" onClick={() => { addBarcode(m.id, codigo); navigate({ to: '/remedio/$id', params: { id: m.id }, search: { compra: true } }) }}>
                      <span className="med-row-main"><span className="med-row-name">{m.name}</span></span>
                      <span className="link">Escolher</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
        </Card>
      )}
      <ScanAgain />
    </Shell>
  )
}

function ScanAgain() {
  return <Link to="/escanear" className="btn outline block">Escanear outro</Link>
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="screen">
      <AppHeader title="Escanear" />
      {children}
    </main>
  )
}

interface BarcodeDetectorCtor {
  new (opts: { formats: string[] }): { detect(src: HTMLVideoElement): Promise<{ rawValue: string }[]> }
  getSupportedFormats?: () => Promise<string[]>
}

/** Offline and the presentation details aren't saved: identify the code from the search index, if possible. */
function OfflineMatch({ codigo }: { codigo: string }) {
  const { data: rows, loading } = useAsync(() => rowsForBarcode(codigo), [codigo])
  if (loading) return null
  if (!rows?.length) {
    return (
      <Card>
        <p>Não foi possível consultar o catálogo agora (sem internet?). Você pode cadastrar manualmente e vincular ao catálogo depois.</p>
        <Link to="/novo" search={{ barcode: codigo }} className="btn outline mt">Cadastrar manualmente</Link>
      </Card>
    )
  }
  return (
    <Card>
      <h2>Encontrado no catálogo salvo neste aparelho</h2>
      <ul className="hist mt">
        {rows.map((r) => (
          <li key={r.id} className="small">
            <b>{titleCase(r.produto)}</b> — {r.apresentacao} <span className="muted">({titleCase(r.laboratorio)})</span>
          </li>
        ))}
      </ul>
      <p className="muted small mt">
        Sem internet, os detalhes completos desta apresentação não estão disponíveis{' '}
        (para tê-los offline, baixe o catálogo completo em Seus dados). Você pode cadastrar agora e confirmar a apresentação depois.
      </p>
      <Link to="/novo" search={{ barcode: codigo }} className="btn mt">Cadastrar com este código</Link>
    </Card>
  )
}
