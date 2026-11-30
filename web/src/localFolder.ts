import { files } from './api'

export const IMPORT_SUFFIXES = new Set([
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.md', '.markdown', '.txt', '.png', '.jpg', '.jpeg',
])

export type FolderImport = { file: File; path: string }

export type PickedFolder = { name: string; files: FolderImport[]; skipped: number }

const MAX_FILES = 200

type FileHandle = { kind: 'file'; name: string; getFile(): Promise<File> }
type DirectoryHandle = {
  kind: 'directory'
  name: string
  entries(): AsyncIterable<[string, FileHandle | DirectoryHandle]>
}

function suffixAllowed(name: string) {
  const dot = name.lastIndexOf('.')
  return dot >= 0 && IMPORT_SUFFIXES.has(name.slice(dot).toLowerCase())
}

function joinPath(prefix: string, name: string) {
  return prefix ? prefix + '/' + name : name
}

async function fromDirectoryHandle(handle: DirectoryHandle, prefix = '', picked: PickedFolder) {
  for await (const [name, entry] of handle.entries()) {
    if (name.startsWith('.')) {
      picked.skipped += 1
      continue
    }
    if (entry.kind === 'file') {
      if (picked.files.length >= MAX_FILES) {
        picked.skipped += 1
        continue
      }
      if (!suffixAllowed(name)) {
        picked.skipped += 1
        continue
      }
      const file = await entry.getFile()
      picked.files.push({ file, path: joinPath(prefix, name) })
      continue
    }
    await fromDirectoryHandle(entry, joinPath(prefix, name), picked)
  }
}

function fromFileList(list: FileList): PickedFolder {
  const files = Array.from(list)
  const root = (files[0]?.webkitRelativePath || files[0]?.name || '本机目录').replace(/\\/g, '/').split('/')[0]
  const picked: PickedFolder = { name: root || '本机目录', files: [], skipped: 0 }
  for (const file of files) {
    const relative = (file.webkitRelativePath || file.name).replace(/\\/g, '/')
    const parts = relative.split('/').filter(Boolean)
    const path = parts.slice(1).join('/') || file.name
    if (file.name.startsWith('.') || parts.some((part) => part.startsWith('.'))) {
      picked.skipped += 1
      continue
    }
    if (picked.files.length >= MAX_FILES || !suffixAllowed(file.name)) {
      picked.skipped += 1
      continue
    }
    picked.files.push({ file, path })
  }
  return picked
}

export async function pickLocalFolder(): Promise<PickedFolder | null> {
  const picker = (window as Window & { showDirectoryPicker?: () => Promise<DirectoryHandle> }).showDirectoryPicker
  if (typeof picker === 'function') {
    try {
      const handle = await picker.call(window)
      const picked: PickedFolder = { name: handle.name || '本机目录', files: [], skipped: 0 }
      await fromDirectoryHandle(handle, '', picked)
      return picked
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return null
      throw error
    }
  }
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.multiple = true
    input.setAttribute('webkitdirectory', '')
    input.setAttribute('directory', '')
    input.addEventListener('change', () => {
      resolve(input.files?.length ? fromFileList(input.files) : null)
    }, { once: true })
    input.addEventListener('cancel', () => resolve(null), { once: true })
    input.click()
  })
}

export async function importPickedFolder(workspaceId: string, picked: PickedFolder) {
  for (const item of picked.files) {
    await files.upload(workspaceId, item.file, item.path)
  }
}
