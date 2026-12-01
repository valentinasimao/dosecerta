import { createFileRoute, useNavigate } from '@tanstack/react-router'
import { useEffect, useRef, useState } from 'react'
import { AppHeader, Card } from '@/components/ui'
import { getState } from '@/lib/store'

export const Route = createFileRoute('/escanear')({
  component: Escanear,
})

type Phase = 'idle' | 'starting' | 'scanning' | 'error'

/*
 * Reads the EAN-13 barcode on the box. Uses the browser's built-in BarcodeDetector
 * (Chrome on Android) and falls back to ZXing (iPhone/Safari, desktop) — both free and on-device.
 */
function Escanear() {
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
    const known = getState().meds.find((m) => m.barcode === clean)
    if (known) navigate({ to: '/remedio/$id', params: { id: known.id }, search: { compra: true } })
    else navigate({ to: '/novo', search: { barcode: clean } })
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
          <video ref={video} playsInline muted />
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
          Se o remédio já está cadastrado, você vai direto para registrar a nova caixa. Se não, abrimos o cadastro com o
          código preenchido.
        </p>
      </Card>
    </main>
  )
}

interface BarcodeDetectorCtor {
  new (opts: { formats: string[] }): { detect(src: HTMLVideoElement): Promise<{ rawValue: string }[]> }
  getSupportedFormats?: () => Promise<string[]>
}
