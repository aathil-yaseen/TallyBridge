import { useId, useState } from 'react'
import { type ImportResult, uploadFile } from '../api'
import { ButtonLink } from '../components/controls'
import { ErrorNote, PageTitle, Panel } from '../components/feedback'
import { Icon } from '../components/Icon'
import { useAction } from '../hooks'
import { href } from '../router'
import { matching } from '../store'

interface Source {
  name: string
  about: string
  sample: string
}

/** In the order in which the money moves. The names are those in the source_account table. */
const STOPS: { stop: string; sources: Source[] }[] = [
  { stop: 'Shop', sources: [{ name: 'Demo Shop', about: 'The shop’s own orders', sample: 'orders.csv' }] },
  {
    stop: 'Payment companies',
    sources: [
      { name: 'DemoPay', about: 'What DemoPay collected and paid out', sample: 'demopay-report.csv' },
      { name: 'QuickPay', about: 'What QuickPay collected and paid out', sample: 'quickpay-report.csv' },
    ],
  },
  { stop: 'Bank', sources: [{ name: 'Demo Bank', about: 'What reached the bank', sample: 'bank-statement.csv' }] },
]

export function UploadScreen({ uploadsAllowed }: { uploadsAllowed: boolean }) {
  return (
    <>
      <PageTitle title="Upload files" action={<ButtonLink look="plain" href={href('overview')}>See the result</ButtonLink>}>
        One CSV file for each source, up to 5 MB. Uploading the same file twice does no harm.
      </PageTitle>
      {!uploadsAllowed && (
        <p className="mb-6 rounded-panel border border-ink-pale bg-ink-wash px-5 py-3 text-ink">
          <strong>Uploading is switched off in this online demo.</strong> The four sample files are already loaded.
        </p>
      )}
      <Panel className="overflow-hidden">
        {STOPS.map(({ stop, sources }) => (
          <section key={stop} className="border-b border-line last:border-b-0 lg:grid lg:grid-cols-[14rem_minmax(0,1fr)]">
            <h2 className="px-4 pt-5 text-lg font-bold text-ink md:px-6 lg:py-6">{stop}</h2>
            <ul className="lg:border-l lg:border-line">
              {sources.map((source) => <SourceLine key={source.name} {...source} uploadsAllowed={uploadsAllowed} />)}
            </ul>
          </section>
        ))}
      </Panel>
    </>
  )
}

function SourceLine({ name, about, sample, uploadsAllowed }: Source & { uploadsAllowed: boolean }) {
  const [result, setResult] = useState<ImportResult | null>(null)
  const [isOver, setIsOver] = useState(false)
  const { busy, error, run } = useAction()
  const id = useId()

  const upload = (file: File | undefined) => {
    if (!file || busy || !uploadsAllowed) {
      return
    }
    void run(async () => {
      setResult(null)
      setResult(await uploadFile(name, file))
      matching.expire() // The other screens must compare everything again.
    })
  }

  return (
    <li
      onDragOver={(event) => {
        event.preventDefault() // Else the browser opens the dropped file.
        setIsOver(uploadsAllowed)
      }}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          setIsOver(false)
        }
      }}
      onDrop={(event) => {
        event.preventDefault()
        setIsOver(false)
        upload(event.dataTransfer.files[0])
      }}
      className={`relative space-y-4 border-b border-line px-4 py-5 transition-colors duration-150 last:border-b-0 md:px-6 ${isOver ? 'bg-ink-wash outline-2 -outline-offset-2 outline-ink-mark' : ''}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="min-w-0">
          <h3 className="font-bold text-ink">{name}</h3>
          <p className="text-muted">{about}</p>
          <p className="mt-1.5 flex items-center gap-1.5 text-sm text-muted"><Icon name="file" className="size-4" />Sample: {sample}</p>
        </div>
        <div className="flex w-full items-center gap-4 sm:w-auto">
          {uploadsAllowed && <span className="hidden text-sm text-muted lg:inline">Drop a file here or</span>}
          <label
            htmlFor={id}
            className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-control border border-line-strong/60 bg-surface px-4 font-semibold whitespace-nowrap text-ink transition duration-150 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink-mark hover:border-line-strong hover:bg-ink-wash has-disabled:cursor-default has-disabled:opacity-60 md:min-h-10"
          >
            <Icon name="upload" />
            {busy ? 'Uploading' : 'Choose file'}
            <span className="sr-only"> for {name}</span>
            <input
              id={id}
              type="file"
              accept=".csv,text/csv"
              disabled={busy || !uploadsAllowed}
              className="sr-only"
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = '' // Lets the user choose the same file again.
                upload(file)
              }}
            />
          </label>
        </div>
      </div>
      {busy && (
        <div className="absolute inset-x-0 bottom-0 h-1 overflow-hidden bg-ink-wash">
          <div className="h-full w-1/3 animate-travel bg-ink-mark" />
        </div>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}
      {result && <Result result={result} />}
    </li>
  )
}

function Result({ result }: { result: ImportResult }) {
  if (result.status === 'FAILED') {
    return (
      <ErrorNote>
        <p>
          {result.rowsWithErrors} of {result.totalRows} rows in {result.fileName} are bad, so none of them are used.
          Correct the file and upload it again.
        </p>
        <ul className="mt-2 space-y-1 text-text">
          {result.errors.map(({ row, error }) => <li key={row}>Row {row}: {error}</li>)}
        </ul>
      </ErrorNote>
    )
  }
  return (
    <p role="status" className="flex gap-2.5 rounded-control bg-settled-wash px-3 py-2.5 text-settled">
      <Icon name="check" className="mt-0.5 size-5" />
      {result.alreadyImported
        ? `We already have this file, as ${result.fileName}. Nothing new was saved.`
        : `Saved ${result.totalRows} rows from ${result.fileName}.`}
    </p>
  )
}
