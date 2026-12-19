import { ChevronLeft, ChevronRight, ChevronUp, ChevronDown, X } from 'lucide-react'
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import {
  SPLIT_RESET_EVENT, clampRatio, clearRatio, firstPaneSize, nudgeRatio, ratioFromPx,
  readRatio, shouldStack, storageKey, writeRatio, readCollapsed, writeCollapsed, toggleCollapsed, dragCollapse, type Collapsed,
} from '../../lib/splitLayout'

interface Props {
  /** Unique name for this split; the chosen size is remembered under it. */
  id: string
  first: ReactNode
  second: ReactNode
  /** horizontal = side by side, vertical = one above the other. */
  direction?: 'horizontal' | 'vertical'
  /** Share of the space the first pane gets until the student changes it (0-1). */
  defaultRatio?: number
  /** Or: a starting size for the first pane in px (used instead of defaultRatio). */
  defaultFirstPx?: number
  /** Or: a starting size for the SECOND pane in px (handy for a side panel). */
  defaultSecondPx?: number
  /** Neither pane can be dragged smaller than these (px). */
  minFirst?: number
  minSecond?: number
  /** A side-by-side split folds into a stack when the area is narrower than this (px). 0 = never. */
  stackBelow?: number
  /** Names used on the hide / show buttons, e.g. "lesson" and "AI tutor". */
  firstLabel?: string
  secondLabel?: string
  /** Start with this panel hidden until the learner chooses otherwise (their own choice, once made, is remembered). */
  defaultCollapsed?: 'first' | 'second'
  /** When this value changes, a hidden panel is shown again (e.g. the output, the moment Run produces a result). Not remembered. */
  revealOn?: unknown
  style?: CSSProperties
}

const HANDLE = 8

// The last place the pointer was, so a shortcut acts on the split the learner is pointing at.
let lastPointer = { x: -1, y: -1 }
let pointerTracked = false
function trackPointer() {
  if (pointerTracked || typeof window === 'undefined') return
  pointerTracked = true
  window.addEventListener('pointermove', (e) => { lastPointer = { x: e.clientX, y: e.clientY } }, { passive: true, capture: true })
}
/**
 * Which split a shortcut acts on. Every split that contains the pointer is a candidate, innermost first. If one of them already
 * has the asked-for panel hidden, that one is shown again (so pressing the same shortcut twice always undoes itself, even when
 * the other panel holds splits of its own); otherwise the innermost one hides it.
 */
function targetSplit(which: 'first' | 'second'): Element | null {
  const found = lastPointer.x >= 0 ? document.elementsFromPoint(lastPointer.x, lastPointer.y).filter((e) => e.hasAttribute('data-split-id')) : []
  const fromFocus = document.activeElement?.closest('[data-split-id]')
  const list = found.length ? found : fromFocus ? [fromFocus] : []
  return list.find((e) => e.getAttribute('data-collapsed') === which) ?? list[0] ?? null
}

/**
 * Two panes with a draggable divider. Purely presentational: it only decides how much room each pane gets, so
 * the lesson, editor, results and AI tutor inside keep every behaviour they had.
 *  - drag with mouse, finger or pen; arrow keys nudge (Shift = bigger steps); double-click or Home resets
 *  - neither pane can be squeezed below its minimum, whatever is dragged or saved
 *  - the size is remembered per split; unreadable saved values fall back to the default
 *  - folds into a stack on narrow windows; the window can be resized freely
 */
export function SplitPane({
  id, first, second, direction = 'horizontal', defaultRatio = 0.5, defaultFirstPx, defaultSecondPx,
  minFirst = 200, minSecond = 200, stackBelow = 0, firstLabel, secondLabel, defaultCollapsed, revealOn, style,
}: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [dragging, setDragging] = useState(false)
  const [version, setVersion] = useState(0) // bumps when layouts are reset
  // A hidden pane is only hidden, never removed: what is typed or running inside it is kept.
  const [collapsed, setCollapsedState] = useState<Collapsed>(() => readCollapsed(id, defaultCollapsed ?? null))
  const setCollapsed = (v: Collapsed) => { setCollapsedState(v); writeCollapsed(id, v) }
  const [hot, setHot] = useState(false)          // the pointer is on the divider
  const [focused, setFocused] = useState(false)  // the divider has keyboard focus
  const collapsedRef = useRef<Collapsed>(collapsed)
  collapsedRef.current = collapsed
  const toggle = (which: 'first' | 'second') => setCollapsed(toggleCollapsed(collapsedRef.current, which))
  const toggleRef = useRef(toggle)
  toggleRef.current = toggle
  const firstReveal = useRef(true)
  useEffect(() => {
    if (firstReveal.current) { firstReveal.current = false; return }
    if (revealOn !== undefined && revealOn !== null) setCollapsedState(null)   // shown, not saved: the next visit starts as the default again
  }, [revealOn])

  // Alt+[ hides / shows the first panel, Alt+] the second, of the split the pointer is over.
  useEffect(() => {
    trackPointer()
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (!e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
      const which = e.code === 'BracketLeft' ? 'first' : e.code === 'BracketRight' ? 'second' : null
      if (!which || targetSplit(which) !== box.current) return
      e.preventDefault(); e.stopPropagation()
      toggleRef.current(which)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const stacked = direction === 'horizontal' && shouldStack(size.w, stackBelow)
  const eff: 'horizontal' | 'vertical' = stacked ? 'vertical' : direction
  const total = Math.max(0, (eff === 'horizontal' ? size.w : size.h) - HANDLE)
  // A stacked layout has less to give each pane, so relax the minimums rather than overflow.
  const mA = stacked ? Math.min(minFirst, 140) : minFirst
  const mB = stacked ? Math.min(minSecond, 140) : minSecond
  const key = storageKey(id, eff)

  const startRatio = (): number => {
    if (defaultFirstPx !== undefined && total > 0) return ratioFromPx(defaultFirstPx, total)
    if (defaultSecondPx !== undefined && total > 0) return 1 - ratioFromPx(defaultSecondPx, total)
    return defaultRatio
  }
  const initial = useCallback((): number => {
    const saved = readRatio(key)
    if (saved !== null) return saved
    return startRatio()
  }, [key, defaultFirstPx, defaultSecondPx, defaultRatio, total])

  const [ratio, setRatio] = useState<number>(() => readRatio(storageKey(id, direction)) ?? defaultRatio)

  // Measure the area (and keep measuring as the window or neighbouring panes change).
  useLayoutEffect(() => {
    const el = box.current
    if (!el) return
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    read()
    if (typeof ResizeObserver === 'undefined') { window.addEventListener('resize', read); return () => window.removeEventListener('resize', read) }
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // Pick up the saved/default size when the orientation changes (stacking) or once the real size is known.
  const sized = total > 0
  const seeded = useRef<string>('')
  useEffect(() => {
    if (!sized) return
    const token = `${key}|${version}`
    if (seeded.current === token) return
    seeded.current = token
    setRatio(initial())
  }, [sized, key, version, initial])

  useEffect(() => {
    const onReset = () => { clearRatio(storageKey(id, 'horizontal')); clearRatio(storageKey(id, 'vertical')); writeCollapsed(id, null); setCollapsedState(null); setVersion((v) => v + 1) }
    window.addEventListener(SPLIT_RESET_EVENT, onReset)
    return () => window.removeEventListener(SPLIT_RESET_EVENT, onReset)
  }, [id])

  const commit = (r: number) => { const c = clampRatio(r, total, mA, mB); setRatio(c); return c }
  const reset = () => { setCollapsed(null); clearRatio(key); setRatio(clampRatio(startRatio(), total, mA, mB)) }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== undefined && e.button !== 0) return
    e.currentTarget.setPointerCapture?.(e.pointerId)
    setDragging(true)
    e.preventDefault()
  }
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging || !box.current || !(total > 0)) return
    const rect = box.current.getBoundingClientRect()
    const pos = eff === 'horizontal' ? e.clientX - rect.left : e.clientY - rect.top
    const hide = dragCollapse(pos - HANDLE / 2, total, mA, mB)
    if (hide) {                                    // pulled right to the edge: close that panel
      setDragging(false)
      try { e.currentTarget.releasePointerCapture?.(e.pointerId) } catch { /* already released */ }
      setCollapsed(hide)
      return
    }
    commit((pos - HANDLE / 2) / total)
  }
  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return
    setDragging(false)
    try { e.currentTarget.releasePointerCapture?.(e.pointerId) } catch { /* already released */ }
    writeRatio(key, clampRatio(ratio, total, mA, mB))
  }
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 96 : 24
    const back = eff === 'horizontal' ? 'ArrowLeft' : 'ArrowUp'
    const fwd = eff === 'horizontal' ? 'ArrowRight' : 'ArrowDown'
    if (e.key === '[') { e.preventDefault(); toggle('first') }
    else if (e.key === ']') { e.preventDefault(); toggle('second') }
    else if (collapsed && (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape')) { e.preventDefault(); setCollapsed(null) }
    else if (collapsed) return
    else if (e.key === back || e.key === fwd) {
      e.preventDefault()
      writeRatio(key, commit(nudgeRatio(ratio, e.key === back ? -step : step, total, mA, mB)))
    } else if (e.key === 'Home') { e.preventDefault(); reset() }
  }

  const px = total > 0 ? firstPaneSize(ratio, total, mA, mB) : null
  const horizontal = eff === 'horizontal'
  const pane: CSSProperties = { minWidth: 0, minHeight: 0, overflow: 'hidden', display: 'flex', flexDirection: 'column', position: 'relative' }
  const percent = Math.round(clampRatio(ratio, total, mA, mB) * 100)

  const nameA = firstLabel ?? (horizontal ? 'left panel' : 'top panel')
  const nameB = secondLabel ?? (horizontal ? 'right panel' : 'bottom panel')
  const IconA = horizontal ? ChevronLeft : ChevronUp
  const IconB = horizontal ? ChevronRight : ChevronDown
  const IconRestoreA = horizontal ? ChevronRight : ChevronDown   // pane A is hidden: the arrow points back toward it
  const IconRestoreB = horizontal ? ChevronLeft : ChevronUp
  const grip: CSSProperties = {
    width: 18, height: 18, padding: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer',
    background: 'var(--bg-elevated)', color: 'var(--text-secondary)', border: '1px solid var(--border-strong)', borderRadius: 5,
  }
  const keyA = 'Alt+['
  const keyB = 'Alt+]'
  const reveal = hot || focused
  const hideBtn = (which: 'first' | 'second') => {
    const name = which === 'first' ? nameA : nameB
    const Icon = which === 'first' ? IconA : IconB
    const tip = `Hide the ${name} (${which === 'first' ? keyA : keyB})`
    return <button key={which} type="button" tabIndex={-1} style={grip} aria-label={`Hide the ${name}`} title={tip} onClick={() => toggle(which)}><Icon size={12} /></button>
  }
  const showBtn = (which: 'first' | 'second') => {
    const name = which === 'first' ? nameA : nameB
    const Icon = which === 'first' ? IconRestoreA : IconRestoreB
    return <button type="button" tabIndex={-1} style={{ ...grip, background: 'var(--accent)', color: 'white', border: '1px solid var(--accent)' }} aria-label={`Show the ${name}`} title={`Show the ${name} (${which === 'first' ? keyA : keyB})`} onClick={() => setCollapsed(null)}><Icon size={12} /></button>
  }

  return (
    <div ref={box} data-split-id={id} data-collapsed={collapsed ?? 'none'} style={{ display: 'flex', flexDirection: horizontal ? 'row' : 'column', flex: 1, minWidth: 0, minHeight: 0, height: '100%', width: '100%', overflow: 'hidden', ...style }}>
      <div style={{ ...pane, ...(collapsed === 'first' ? { display: 'none' } : { flex: collapsed === 'second' ? '1 1 0' : px !== null ? `0 0 ${px}px` : `0 0 ${ratio * 100}%` }) }}>{first}</div>
      <div style={{ position: 'relative', flex: `0 0 ${HANDLE}px`, display: 'flex' }} onPointerEnter={() => setHot(true)} onPointerLeave={() => setHot(false)}>
        <div
          role="separator"
          aria-orientation={horizontal ? 'vertical' : 'horizontal'}
          aria-label="Resize panels (arrow keys to adjust, Home to reset)"
          aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}
          tabIndex={0}
          title={collapsed ? undefined : 'Drag to resize · drag to the edge to hide · double-click to reset'}
          onPointerDown={collapsed ? undefined : onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag}
          onDoubleClick={reset} onKeyDown={onKeyDown}
          style={{
            flex: 1, cursor: collapsed ? 'default' : horizontal ? 'col-resize' : 'row-resize', touchAction: 'none', userSelect: 'none',
            background: dragging ? 'var(--accent)' : 'var(--border)', opacity: dragging ? 0.9 : 0.55, transition: dragging ? 'none' : 'opacity 120ms, background 120ms',
            outline: 'none',
          }}
          onMouseEnter={(e) => { if (!dragging) e.currentTarget.style.opacity = '1' }}
          onMouseLeave={(e) => { if (!dragging) e.currentTarget.style.opacity = '0.55' }}
          onFocus={(e) => { setFocused(true); e.currentTarget.style.opacity = '1'; e.currentTarget.style.background = 'var(--accent)' }}
          onBlur={(e) => { setFocused(false); e.currentTarget.style.opacity = '0.55'; e.currentTarget.style.background = 'var(--border)' }}
        />
        {/* a quiet mark shows there is something here; the buttons appear only when the divider is pointed at or focused */}
        <div aria-hidden="true" style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', pointerEvents: 'none', width: horizontal ? 3 : 28, height: horizontal ? 28 : 3, borderRadius: 2, background: 'var(--text-muted)', opacity: reveal || collapsed ? 0 : 0.35, transition: 'opacity 120ms' }} />
        <div style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%)', zIndex: 5, display: 'flex', flexDirection: horizontal ? 'column' : 'row', gap: 4, opacity: reveal || collapsed ? 1 : 0, pointerEvents: reveal || collapsed ? 'auto' : 'none', transition: 'opacity 120ms' }}>
          {collapsed === 'first' ? showBtn('first') : collapsed === 'second' ? showBtn('second') : <>{hideBtn('first')}{hideBtn('second')}</>}
        </div>
      </div>
      <div style={{ ...pane, ...(collapsed === 'second' ? { display: 'none' } : { flex: '1 1 0' }) }}>{second}</div>
    </div>
  )
}

/**
 * The common "learning window beside the workspace" layout (Python, Excel). The lesson gets the larger share by
 * default; with no lesson open the workspace simply fills the screen.
 */
export function LessonWorkspace({ id, hasLesson, lesson, workspace }: { id: string; hasLesson: boolean; lesson: ReactNode; workspace: ReactNode }) {
  if (!hasLesson) return <div style={{ height: '100%', display: 'flex', overflow: 'hidden' }}><div style={{ flex: 1, minWidth: 0 }}>{workspace}</div></div>
  return (
    <SplitPane id={id} firstLabel="lesson" secondLabel="workspace" defaultRatio={0.36} minFirst={260} minSecond={380} stackBelow={820}
      first={lesson}
      second={<div style={{ flex: 1, minHeight: 0, minWidth: 0 }}>{workspace}</div>} />
  )
}

/**
 * A main area with an optional side panel (the AI tutor, a data profile...). With no panel the main area simply
 * fills the space; with one, a draggable divider sits between them.
 */
export function AsideSplit({ id, main, aside, asidePx = 290, minAside = 240, minMain = 340, stackBelow = 640, overlay = false, open = true, onClose, title = 'AI tutor' }: {
  id: string; main: ReactNode; aside: ReactNode | null | false; asidePx?: number; minAside?: number; minMain?: number; stackBelow?: number
  /** Show the side panel as a drawer over the page instead of squeezing the main area (it never takes space from your work). */
  overlay?: boolean
  /** With `overlay`: whether the drawer is showing. The drawer stays mounted while closed, so a conversation is not lost. */
  open?: boolean
  onClose?: () => void
  title?: string
}) {
  const fill: CSSProperties = { flex: 1, minWidth: 0, minHeight: 0, height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }
  if (!aside) return <div style={fill}>{main}</div>
  if (overlay) return <Drawer id={id} main={main} aside={aside} width={asidePx} open={open} onClose={onClose} title={title} />
  return (
    <SplitPane id={id} firstLabel="main area" secondLabel="side panel" defaultSecondPx={asidePx} minFirst={minMain} minSecond={minAside} stackBelow={stackBelow}
      first={<div style={{ flex: 1, minHeight: 0, minWidth: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>{main}</div>}
      second={<div style={{ flex: 1, minHeight: 0 }}>{aside}</div>} />
  )
}

/** A panel that slides over the right edge of the page. Closed, it is hidden (not removed); Escape inside it, or the X, closes it. */
function Drawer({ id, main, aside, width, open, onClose, title }: { id: string; main: ReactNode; aside: ReactNode; width: number; open: boolean; onClose?: () => void; title: string }) {
  return (
    <div data-drawer-id={id} style={{ position: 'relative', flex: 1, minWidth: 0, minHeight: 0, height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
      <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>{main}</div>
      <div
        role="complementary" aria-label={title} aria-hidden={!open}
        onKeyDown={(e) => { if (e.key === 'Escape' && onClose) { e.stopPropagation(); onClose() } }}
        style={{
          position: 'absolute', top: 0, right: 0, bottom: 0, width: `min(${Math.max(width, 340)}px, 94%)`, zIndex: 30,
          display: open ? 'flex' : 'none', flexDirection: 'column', background: 'var(--bg-surface)',
          borderLeft: '1px solid var(--border-strong)', boxShadow: '-12px 0 32px rgba(0,0,0,0.28)',
        }}
      >
        {onClose && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '6px 10px', borderBottom: '1px solid var(--border)', flexShrink: 0 }}>
            <span style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-secondary)' }}>{title}</span>
            <button type="button" onClick={onClose} aria-label={`Close the ${title}`} title={`Close the ${title} (Esc)`} style={{ display: 'flex', padding: 4, background: 'transparent', border: 'none', color: 'var(--text-muted)', cursor: 'pointer' }}><X size={15} /></button>
          </div>
        )}
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>{aside}</div>
      </div>
    </div>
  )
}
