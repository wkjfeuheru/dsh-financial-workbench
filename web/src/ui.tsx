import { type ReactNode, useEffect, useState } from 'react'
import { Icon } from './icons'

let toastHandler: ((text: string, tone?: string) => void) | null = null

export function Skeleton({ rows = 4 }: { rows?: number }) {
  return <div className="sk-rows" aria-hidden="true">{Array.from({ length: rows }, (_, i) => <div className="sk sk-line" key={i} />)}</div>
}

export function toast(text: string, tone = 'ok') {
  toastHandler?.(text, tone)
}

export function ToastHost() {
  const [items, setItems] = useState<{ id: number; text: string; tone: string }[]>([])
  useEffect(() => {
    toastHandler = (text, tone = 'ok') => {
      const id = Date.now() + Math.random()
      setItems((current) => [...current, { id, text, tone }])
      setTimeout(() => setItems((current) => current.filter((item) => item.id !== id)), 3600)
    }
    return () => { toastHandler = null }
  }, [])
  return <div className="toasts" aria-live="polite">{items.map((item) =>
    <div key={item.id} className={'toast ' + (item.tone === 'ok' ? '' : item.tone)}>
      <span className="t-ico"><Icon name={item.tone === 'error' ? 'alert' : 'checkCircle'} /></span>
      <div className="t-body">{item.text}</div>
    </div>)}</div>
}

export function Modal({ title, subtitle, children, onClose, footer }: {
  title: string; subtitle?: string; children: ReactNode; onClose: () => void; footer?: ReactNode
}) {
  return <div className="overlay" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
    <div className="modal" role="dialog" aria-modal="true">
      <div className="modal-head">
        <div><div className="mh-t">{title}</div>{subtitle ? <div className="mh-s">{subtitle}</div> : null}</div>
        <button className="mini-icon-btn" type="button" aria-label="关闭" onClick={onClose}><Icon name="x" /></button>
      </div>
      <div className="modal-body">{children}</div>
      {footer ? <div className="modal-foot">{footer}</div> : null}
    </div>
  </div>
}

export function Drawer({ title, subtitle, children, footer, onClose }: {
  title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode; onClose: () => void
}) {
  return <>
    <div className="drawer-overlay" onClick={onClose} />
    <aside className="drawer" role="dialog" aria-modal="true">
      <div className="drawer-head">
        <div><div className="dh-t">{title}</div>{subtitle ? <div className="dh-s">{subtitle}</div> : null}</div>
        <button className="mini-icon-btn" type="button" aria-label="关闭" onClick={onClose}><Icon name="x" /></button>
      </div>
      <div className="drawer-body">{children}</div>
      {footer ? <div className="drawer-foot">{footer}</div> : null}
    </aside>
  </>
}
