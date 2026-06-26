// VouchContext.tsx — global app state (root, caps, view, pending) via useReducer.
// All vouch I/O goes through ./client (the preload bridge wrapper).
import {
  createContext,
  useContext,
  useReducer,
  type Dispatch,
  type ReactNode,
} from 'react'
import type { Capabilities, KbPayload } from '../../../shared/ipc'
import * as api from './client'

// ---------------------------------------------------------------------------
// State shape
// ---------------------------------------------------------------------------
export interface VouchState {
  root: string | null
  caps: Capabilities | null
  capMethods: Set<string> | null
  gitRepo: boolean
  view: string
  pending: number | null
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------
export type Action =
  | { type: 'KB_SET'; payload: KbPayload }
  | { type: 'NAVIGATE'; view: string }
  | { type: 'PENDING'; pending: number | null }

// ---------------------------------------------------------------------------
// Reducer
// ---------------------------------------------------------------------------
const initial: VouchState = {
  root: null,
  caps: null,
  capMethods: null,
  gitRepo: false,
  view: 'dashboard',
  pending: null,
}

export function reducer(s: VouchState, a: Action): VouchState {
  switch (a.type) {
    case 'KB_SET': {
      const caps = a.payload.capabilities
      return {
        ...s,
        root: a.payload.root,
        caps,
        capMethods: caps?.methods ? new Set(caps.methods) : null,
        gitRepo: !!a.payload.gitRepo,
      }
    }
    case 'NAVIGATE':
      return { ...s, view: a.view }
    case 'PENDING':
      return { ...s, pending: a.pending }
    default:
      return s
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
/** Returns true when the connected vouch advertises the method, or when no
 *  capability advertisement is available yet (assume available). */
export function isAvailable(s: VouchState, name: string): boolean {
  return !s.capMethods || s.capMethods.has(name)
}

// ---------------------------------------------------------------------------
// Context
// ---------------------------------------------------------------------------
interface Ctx {
  state: VouchState
  dispatch: Dispatch<Action>
  navigate: (view: string) => void
  openKb: (root: string) => Promise<void>
  initKb: (root: string) => Promise<void>
  pickKb: () => Promise<void>
  refreshPending: () => void
}

const VouchCtx = createContext<Ctx | null>(null)

// ---------------------------------------------------------------------------
// Provider
// ---------------------------------------------------------------------------
export function VouchProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initial)

  const navigate = (v: string): void => dispatch({ type: 'NAVIGATE', view: v })

  // openKb / initKb just call the API; the vouch:kb push event (handled by
  // useVouchEvents) dispatches KB_SET and paints the new state.
  const openKb = async (root: string): Promise<void> => {
    await api.openKb(root)
  }

  const initKb = async (root: string): Promise<void> => {
    await api.initKb(root)
  }

  const pickKb = async (): Promise<void> => {
    const dir = await api.pickKb()
    if (dir) await openKb(dir)
  }

  // Debounced refresh — mirrors refreshPendingBadge in app.js
  let badgeTimer: ReturnType<typeof setTimeout> | null = null
  const refreshPending = (): void => {
    if (badgeTimer) clearTimeout(badgeTimer)
    badgeTimer = setTimeout(async () => {
      try {
        const items = await api.call<unknown[]>('kb.list_pending', {})
        dispatch({ type: 'PENDING', pending: items.length })
      } catch {
        // noop — older vouch may not support list_pending
      }
    }, 300)
  }

  return (
    <VouchCtx.Provider
      value={{ state, dispatch, navigate, openKb, initKb, pickKb, refreshPending }}
    >
      {children}
    </VouchCtx.Provider>
  )
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------
export function useVouch(): Ctx {
  const c = useContext(VouchCtx)
  if (!c) throw new Error('useVouch must be used inside <VouchProvider>')
  return c
}

// Exported for unit tests only
export { reducer as _reducer }
