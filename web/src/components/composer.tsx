import { Button } from '@ui-sdk/react/button'
import { Textarea } from '@ui-sdk/react/textarea'
import type { FileUIPart } from 'ai'
import { useRef, useState, useSyncExternalStore } from 'react'
import { Icon } from './icons'

const IMAGES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif']
const PDF = 'application/pdf'
const MAX_FILES = 4
const MAX_PDF_BYTES = 10 * 1024 * 1024
// Claude downsizes anything past ~1568 px on the long edge, so sending more only costs bytes on every turn.
const MAX_EDGE = 1568

type Attachment = FileUIPart & { id: string; size: number }

type Recognition = {
  lang: string
  interimResults: boolean
  continuous: boolean
  addEventListener: ((
    type: 'result',
    listener: (event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void,
  ) => void) &
    ((type: 'end' | 'error', listener: () => void) => void)
  start: () => void
  stop: () => void
}
type RecognitionCtor = new () => Recognition

const recognitionCtor = () => {
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor
    webkitSpeechRecognition?: RecognitionCtor
  }
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}

const noop = () => () => {}
const useCanDictate = () =>
  useSyncExternalStore(
    noop,
    () => recognitionCtor() !== null,
    () => false,
  )

const readAsDataUrl = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.addEventListener('load', () => resolve(reader.result as string))
    reader.addEventListener('error', () => reject(reader.error))
    reader.readAsDataURL(blob)
  })

async function shrink(file: File): Promise<{ url: string; mediaType: string; size: number }> {
  if (file.type === 'image/gif')
    return { url: await readAsDataUrl(file), mediaType: file.type, size: file.size }
  const bitmap = await createImageBitmap(file)
  const k = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height))
  if (k === 1 && file.size < 1024 * 1024)
    return { url: await readAsDataUrl(file), mediaType: file.type, size: file.size }
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(bitmap.width * k)
  canvas.height = Math.round(bitmap.height * k)
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.85),
  )
  if (!blob) return { url: await readAsDataUrl(file), mediaType: file.type, size: file.size }
  return { url: await readAsDataUrl(blob), mediaType: 'image/jpeg', size: blob.size }
}

const kb = (bytes: number) =>
  bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`

export function Composer({
  busy,
  onSend,
  onStop,
}: {
  busy: boolean
  onSend: (text: string, files: FileUIPart[]) => void
  onStop?: () => void
}) {
  const [input, setInput] = useState('')
  const [files, setFiles] = useState<Attachment[]>([])
  const [problem, setProblem] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)
  const [listening, setListening] = useState(false)
  const picker = useRef<HTMLInputElement>(null)
  const recognition = useRef<Recognition | null>(null)
  const canDictate = useCanDictate()

  const add = async (list: FileList | File[]) => {
    const incoming = Array.from(list)
    const ok = incoming.filter(
      (f) => IMAGES.includes(f.type) || (f.type === PDF && f.size <= MAX_PDF_BYTES),
    )
    const room = MAX_FILES - files.length
    setProblem(
      ok.length < incoming.length
        ? 'Solo imágenes (PNG, JPG, WebP, GIF) o PDF de hasta 10 MB.'
        : ok.length > room
          ? `Hasta ${MAX_FILES} archivos por pregunta.`
          : null,
    )
    const read = await Promise.all(
      ok.slice(0, Math.max(room, 0)).map(async (file): Promise<Attachment> => {
        const { url, mediaType, size } =
          file.type === PDF
            ? { url: await readAsDataUrl(file), mediaType: PDF, size: file.size }
            : await shrink(file)
        return { type: 'file', id: crypto.randomUUID(), filename: file.name, mediaType, url, size }
      }),
    )
    setFiles((current) => [...current, ...read].slice(0, MAX_FILES))
  }

  const stopDictation = () => recognition.current?.stop()

  const submit = (value: string) => {
    const text = value.trim() || (files.length ? 'Revisa lo que adjunté.' : '')
    if (busy || !text) return
    stopDictation()
    onSend(
      text,
      files.map(({ id: _id, size: _size, ...part }) => part),
    )
    setInput('')
    setFiles([])
    setProblem(null)
  }

  const toggleDictation = () => {
    if (recognition.current) return stopDictation()
    const Ctor = recognitionCtor()
    if (!Ctor) return
    const r = new Ctor()
    r.lang = 'es-CL'
    r.interimResults = true
    r.continuous = true
    const before = input.trimEnd()
    r.addEventListener('result', (event) => {
      const heard = Array.from(event.results, (result) => result[0]?.transcript ?? '').join('')
      setInput(before ? `${before} ${heard.trimStart()}` : heard.trimStart())
    })
    const done = () => {
      recognition.current = null
      setListening(false)
    }
    r.addEventListener('end', done)
    r.addEventListener('error', done)
    recognition.current = r
    setListening(true)
    r.start()
  }

  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- the whole box takes dropped and pasted files; the clip button is the keyboard path
    <form
      className="composer-form"
      data-dragging={dragging || undefined}
      onSubmit={(event) => {
        event.preventDefault()
        submit(input)
      }}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        setDragging(true)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false)
      }}
      onDrop={(event) => {
        event.preventDefault()
        setDragging(false)
        void add(event.dataTransfer.files)
      }}
      onPaste={(event) => {
        if (event.clipboardData.files.length) {
          event.preventDefault()
          void add(event.clipboardData.files)
        }
      }}
    >
      {files.length > 0 && (
        <ul className="attachments">
          {files.map((f) => (
            <li key={f.id} className="attachment">
              {f.mediaType.startsWith('image/') ? (
                <img src={f.url} alt="" width={36} height={36} />
              ) : (
                <span className="attachment-icon">
                  <Icon name="file" size={16} />
                </span>
              )}
              <span className="attachment-text">
                <span className="attachment-name">{f.filename}</span>
                <span className="attachment-size">{kb(f.size)}</span>
              </span>
              <button
                type="button"
                className="attachment-remove"
                aria-label={`Quitar ${f.filename}`}
                onClick={() => setFiles((current) => current.filter((x) => x.id !== f.id))}
              >
                <Icon name="close" size={12} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="composer-row">
        <button
          type="button"
          className="composer-icon"
          aria-label="Adjuntar imagen o PDF"
          title="Adjuntar imagen o PDF"
          disabled={busy || files.length >= MAX_FILES}
          onClick={() => picker.current?.click()}
        >
          <Icon name="clip" size={16} />
        </button>
        <input
          ref={picker}
          type="file"
          hidden
          multiple
          accept={[...IMAGES, PDF].join(',')}
          onChange={(event) => {
            if (event.target.files) void add(event.target.files)
            event.target.value = ''
          }}
        />
        <Textarea
          aria-label="Pregunta"
          placeholder={listening ? 'Te escucho…' : 'Pregunta qué pasa si…'}
          value={input}
          onValueChange={(value) => setInput(value)}
          submitShortcut="enter"
          onSubmit={(value) => submit(value)}
          autoResize
          rows={1}
        />
        {canDictate && (
          <button
            type="button"
            className="composer-icon mic"
            data-listening={listening || undefined}
            aria-pressed={listening}
            aria-label={listening ? 'Dejar de dictar' : 'Dictar con el micrófono'}
            title="Dictar con el micrófono (usa el reconocimiento de voz del navegador)"
            disabled={busy}
            onClick={toggleDictation}
          >
            <Icon name="mic" size={16} />
          </button>
        )}
        {busy && onStop ? (
          <Button type="button" className="send stop" onClick={onStop}>
            Detener
          </Button>
        ) : (
          <Button type="submit" className="send" disabled={!input.trim() && !files.length}>
            Preguntar
          </Button>
        )}
      </div>
      {problem && <output className="composer-problem">{problem}</output>}
    </form>
  )
}
