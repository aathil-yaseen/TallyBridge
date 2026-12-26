import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { useAction } from '../hooks'
import { Button, IconButton } from './controls'
import { ErrorNote } from './feedback'

const SHAPES = {
  drawer: 'drawer mt-auto mb-0 ml-0 max-h-[92dvh] w-full rounded-t-2xl md:my-0 md:mr-0 md:ml-auto md:h-dvh md:max-h-dvh md:w-[30rem] md:rounded-none',
  modal: 'modal mt-auto mb-0 ml-0 max-h-[92dvh] w-full rounded-t-2xl md:m-auto md:w-[30rem] md:rounded-panel',
}

/**
 * Uses the browser's own dialog. It keeps the keyboard inside, closes with Esc and hides the page from screen readers.
 * `children` and `footer` receive a function that closes the dialog with its animation.
 */
export function Dialog({ title, shape = 'drawer', locked = false, onClosed, children }: {
  title: string
  shape?: keyof typeof SHAPES
  /** While something is being sent, the dialog cannot be closed. */
  locked?: boolean
  onClosed: () => void
  children: (close: () => void) => ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const opener = useRef(document.activeElement)
  const titleId = useId()

  useEffect(() => {
    const openedBy = opener.current
    if (ref.current && !ref.current.open) {
      ref.current.showModal()
    }
    ref.current?.querySelector('textarea')?.focus() // Without a question, the browser chooses the Close button.
    return () => {
      if (openedBy instanceof HTMLElement) {
        openedBy.focus() // Back to where the user was. Does nothing if that element is gone.
      }
    }
  }, [])

  const close = () => {
    const dialog = ref.current
    if (!dialog || 'closing' in dialog.dataset) {
      return
    }
    dialog.dataset.closing = ''
    const animations = (dialog.getAnimations?.() ?? []).map((animation) => animation.finished)
    // In a hidden tab an animation never finishes, so the dialog does not wait for it for long.
    const limit = new Promise((resolve) => setTimeout(resolve, 400))
    void Promise.race([Promise.allSettled(animations), limit]).then(onClosed)
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        if (event.target === ref.current) {
          event.preventDefault()
          if (!locked) {
            close()
          }
        }
      }}
      onClose={(event) => {
        if (event.target === ref.current) {
          onClosed()
        }
      }}
      onClick={(event) => {
        if (event.target === ref.current && !locked) {
          close()
        }
      }}
      className={`fixed inset-0 overflow-hidden bg-surface p-0 shadow-raised ${SHAPES[shape]}`}
    >
      <div className="flex max-h-[inherit] flex-col md:h-full">
        <header className="flex items-start justify-between gap-3 border-b border-line py-3 pr-3 pl-4 sm:pl-5">
          <h2 id={titleId} className="self-center text-lg leading-snug font-bold text-ink">{title}</h2>
          <IconButton icon="close" label="Close" disabled={locked} onClick={close} className="text-muted hover:bg-sunken" />
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:p-5">{children(close)}</div>
      </div>
    </dialog>
  )
}

/** Asks before something is written. With `reasonLabel` it also asks why. The server checks the reason again. */
export function ConfirmDialog({ title, description, reasonLabel, confirm, onConfirm, onClosed }: {
  title: string
  description: ReactNode
  reasonLabel?: string
  confirm: string
  onConfirm: (reason: string) => Promise<void>
  onClosed: () => void
}) {
  const [reason, setReason] = useState('')
  const { busy, error, run } = useAction()
  const countId = useId()

  return (
    <Dialog title={title} shape="modal" locked={busy} onClosed={onClosed}>
      {(close) => (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault()
            void run(async () => {
              await onConfirm(reason)
              close()
            })
          }}
        >
          <div className="text-muted">{description}</div>
          {reasonLabel && (
            <div>
              <label className="block font-semibold">
                {reasonLabel}
                <textarea
                  required
                  maxLength={500}
                  rows={3}
                  value={reason}
                  aria-describedby={countId}
                  onChange={(event) => setReason(event.target.value)}
                  className="mt-1.5 block w-full rounded-control border border-line-strong/70 bg-surface p-3 font-normal"
                />
              </label>
              <p id={countId} className="mt-1 text-right text-sm text-muted tabular-nums">{reason.length} of 500 letters</p>
            </div>
          )}
          {error && <ErrorNote>{error}</ErrorNote>}
          <div className="flex flex-wrap justify-end gap-3">
            <Button look="quiet" disabled={busy} onClick={close}>Go back</Button>
            <Button type="submit" busy={busy} disabled={reasonLabel !== undefined && reason.trim() === ''}>{confirm}</Button>
          </div>
        </form>
      )}
    </Dialog>
  )
}
