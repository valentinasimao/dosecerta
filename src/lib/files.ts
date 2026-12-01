/*
 * Saving a file the person asked for (backup, calendar, recovery copy).
 *
 * Browser / PWA: a normal download.
 * Native app: app web views don't support <a download> (WKWebView ignores it; Capacitor has no
 * download handler), so the file is written to the app's private CACHE folder and the system share
 * sheet opens ("Salvar em Arquivos", e-mail, iCloud Drive, Google Drive…). The temporary file is
 * deleted right after the share sheet closes, whether or not the person saved it.
 *
 * Returns what happened so the caller only records a backup as made when it really left the app.
 */
import { Capacitor } from '@capacitor/core'

export type SaveResult = 'baixado' | 'compartilhado' | 'cancelado' | 'erro'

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
    if (written) await Filesystem.deleteFile({ path, directory: Directory.Cache }).catch(() => {})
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
