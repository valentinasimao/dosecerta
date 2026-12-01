/*
 * Saving a file the person asked for (backup, calendar, recovery copy).
 *
 * Browser / PWA: a normal download.
 * Native app: app web views don't support <a download> (WKWebView ignores it; Capacitor has no
 * download handler), so the file is written to the app's private CACHE folder and the system share
 * sheet opens ("Salvar em Arquivos", e-mail, iCloud Drive, Google Drive…).
 *
 * What the result means (checked in the plugin source, @capacitor/share 8.0.3 — V0.5.1 audit):
 *  - iOS: resolves only when UIActivityViewController reports completed=true; closing the sheet
 *    rejects with "Share canceled" → 'cancelado'. 'compartilhado' = the chosen destination reported
 *    completion (e.g. "Salvar em Arquivos" saved, e-mail sent/queued) — not proof it reached a cloud.
 *  - Android: rejects only when the chooser returns RESULT_CANCELED while the app was NOT stopped. If
 *    a target app was opened, it resolves even if the person then cancelled INSIDE that app — so on
 *    Android 'compartilhado' only means "handed to another app". Callers word the message accordingly.
 *
 * Temporary file: iOS deletes it as soon as the sheet completes (the destination already has its own
 * copy). Android: the receiving app may read the file after control returns to us, so it is deleted
 * after a grace period (ANDROID_GRACE_MS); anything left is removed at the next start-up
 * (cleanupExports).
 */
import { Capacitor } from '@capacitor/core'

export type SaveResult = 'baixado' | 'compartilhado' | 'cancelado' | 'erro'

/** Android: time the receiving app gets to read the shared file before it is deleted. */
export const ANDROID_GRACE_MS = 120_000

export async function saveFile(name: string, content: string, mime: string): Promise<SaveResult> {
  if (!Capacitor.isNativePlatform()) {
    browserDownload(name, content, mime)
    return 'baixado'
  }
  const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
  const { Share } = await import('@capacitor/share')
  const path = `export-${Date.now()}-${name.replace(/[^\w.-]/g, '_')}`
  let written = false
  try {
    const res = await Filesystem.writeFile({ path, data: content, directory: Directory.Cache, encoding: Encoding.UTF8 })
    written = true
    await Share.share({ title: name, files: [res.uri], dialogTitle: 'Salvar ou enviar arquivo' })
    return 'compartilhado'
  } catch (e) {
    // The share sheet rejects when the person closes it without choosing a destination.
    return /cancel/i.test(String((e as Error)?.message ?? e)) ? 'cancelado' : 'erro'
  } finally {
    if (written) {
      const remove = () => Filesystem.deleteFile({ path, directory: Directory.Cache }).catch(() => {})
      if (Capacitor.getPlatform() === 'android') setTimeout(() => void remove(), ANDROID_GRACE_MS)
      else await remove()
    }
  }
}

function browserDownload(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** Native start-up: remove export files left behind if the app was closed while the share sheet was open. */
export async function cleanupExports(): Promise<number> {
  if (!Capacitor.isNativePlatform()) return 0
  const { Filesystem, Directory } = await import('@capacitor/filesystem')
  try {
    const { files } = await Filesystem.readdir({ path: '', directory: Directory.Cache })
    const old = files.filter((f) => f.name.startsWith('export-'))
    for (const f of old) await Filesystem.deleteFile({ path: f.name, directory: Directory.Cache }).catch(() => {})
    return old.length
  } catch {
    return 0
  }
}
