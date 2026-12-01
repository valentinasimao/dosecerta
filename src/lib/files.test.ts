import { beforeEach, describe, expect, it, vi } from 'vitest'

const fs = { files: new Map<string, string>(), writeFile: vi.fn(), deleteFile: vi.fn() }
const share = vi.fn()
let native = true

let platform = 'ios'
vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => native, getPlatform: () => platform } }))
vi.mock('@capacitor/filesystem', () => ({
  Directory: { Cache: 'CACHE' },
  Encoding: { UTF8: 'utf8' },
  Filesystem: {
    writeFile: (o: { path: string; data: string }) => {
      fs.writeFile(o)
      fs.files.set(o.path, o.data)
      return Promise.resolve({ uri: 'file:///cache/' + o.path })
    },
    readdir: () => Promise.resolve({ files: [...fs.files.keys()].map((name) => ({ name })) }),
    deleteFile: (o: { path: string }) => {
      fs.deleteFile(o)
      fs.files.delete(o.path)
      return Promise.resolve()
    },
  },
}))
vi.mock('@capacitor/share', () => ({ Share: { share: (o: unknown) => share(o) } }))

describe('saving files in the native app (share sheet)', () => {
  beforeEach(() => {
    fs.files.clear()
    fs.writeFile.mockReset()
    fs.deleteFile.mockReset()
    share.mockReset()
    native = true
    platform = 'ios'
    vi.useRealTimers()
  })

  it('writes to the private cache, opens the share sheet, then deletes the temporary file', async () => {
    share.mockResolvedValue({})
    const { saveFile } = await import('./files')
    expect(await saveFile('dosecerta-backup.json', '{"cifrado":true}', 'application/json')).toBe('compartilhado')
    expect(fs.writeFile.mock.calls[0][0]).toMatchObject({ directory: 'CACHE', data: '{"cifrado":true}' })
    expect(share.mock.calls[0][0].files[0]).toMatch(/^file:\/\/\/cache\//)
    expect(fs.files.size).toBe(0)
  })

  it('closing the share sheet is reported as cancelled (backup not recorded) and the temp file is still deleted', async () => {
    share.mockRejectedValue(new Error('Share canceled'))
    const { saveFile } = await import('./files')
    expect(await saveFile('x.json', 'dados', 'application/json')).toBe('cancelado')
    expect(fs.deleteFile).toHaveBeenCalledTimes(1)
    expect(fs.files.size).toBe(0)
  })

  it('other failures are reported as errors and leave no temporary file', async () => {
    share.mockRejectedValue(new Error('No activity found'))
    const { saveFile } = await import('./files')
    expect(await saveFile('x.ics', 'BEGIN:VCALENDAR', 'text/calendar')).toBe('erro')
    expect(fs.files.size).toBe(0)
  })

  it('file names are sanitised for the cache folder', async () => {
    share.mockResolvedValue({})
    const { saveFile } = await import('./files')
    await saveFile('../../etc/cópia 1.json', '{}', 'application/json')
    expect(fs.writeFile.mock.calls[0][0].path).not.toContain('/')
  })

  it('start-up cleanup removes export files left by an interrupted share', async () => {
    fs.files.set('export-123-dosecerta-backup.json', 'x')
    fs.files.set('outro-arquivo', 'y')
    const { cleanupExports } = await import('./files')
    expect(await cleanupExports()).toBe(1)
    expect([...fs.files.keys()]).toEqual(['outro-arquivo'])
  })

  it('VERIF-share-ios: a completed share (resolve) and a closed sheet (reject "Share canceled") are told apart', async () => {
    const { saveFile } = await import('./files')
    share.mockResolvedValueOnce({ activityType: 'com.apple.DocumentManagerUICore.SaveToFiles' })
    expect(await saveFile('a.json', 'x', 'application/json')).toBe('compartilhado')
    share.mockRejectedValueOnce(new Error('Share canceled'))
    expect(await saveFile('a.json', 'x', 'application/json')).toBe('cancelado')
  })

  it('VERIF-tmp-android: on Android the temporary file survives a grace period for the receiving app, then is deleted', async () => {
    vi.useFakeTimers()
    platform = 'android'
    share.mockResolvedValue({})
    const { saveFile, ANDROID_GRACE_MS } = await import('./files')
    expect(await saveFile('b.json', 'x', 'application/json')).toBe('compartilhado')
    expect(fs.files.size).toBe(1)
    await vi.advanceTimersByTimeAsync(ANDROID_GRACE_MS + 10)
    expect(fs.files.size).toBe(0)
  })

  it('VERIF-tmp-startup: leftover export files (app closed during sharing) are removed at the next start-up', async () => {
    fs.files.set('export-1-old.json', 'x')
    fs.files.set('outro-arquivo', 'y')
    const { cleanupExports } = await import('./files')
    expect(await cleanupExports()).toBe(1)
    expect([...fs.files.keys()]).toEqual(['outro-arquivo'])
  })
})
