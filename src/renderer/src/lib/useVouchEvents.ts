// useVouchEvents.ts — subscribes to all vouch push-events on mount and
// unsubscribes on unmount.  Mirrors wireEvents() in src/renderer/app.js:403-420.
import { useEffect } from 'react'
import type { KbError, KbPayload, TrayFrame } from '../../../shared/ipc'
import * as api from './client'
import { useVouch } from './VouchContext'

export interface VouchEventHandlers {
  /** Called when the tray sends action "pickKb" */
  pickKb?: () => void
  /** Called when the tray sends action "view" */
  navigate?: (view: string) => void
}

/** Returns true when the vouch:kb payload represents an error rather than a
 *  successful KB open.  KbError carries an `error` string field; KbPayload
 *  carries `root`. */
function isKbError(p: KbPayload | KbError): p is KbError {
  return 'error' in p && typeof (p as KbError).error === 'string'
}

/**
 * Subscribes to push events from the vouch backend on mount and tears down
 * all subscriptions on unmount.  Must be called inside a <VouchProvider>.
 *
 * @param handlers  Optional overrides for tray-driven navigation; if omitted
 *                  the context's own navigate/pickKb actions are used.
 */
export function useVouchEvents(handlers?: VouchEventHandlers): void {
  const { dispatch, actions } = useVouch()

  useEffect(() => {
    const unsubs: Array<() => void> = []

    // vouch:kb — a KB was opened (or failed to open)
    unsubs.push(
      api.on('vouch:kb', (p) => {
        if (isKbError(p)) {
          dispatch({ type: 'KB_ERROR', error: p.error })
          return
        }
        dispatch({ type: 'KB_SET', payload: p })
      }),
    )

    // vouch:health — JSONL process health + pending count
    unsubs.push(
      api.on('vouch:health', (h) => {
        dispatch({ type: 'HEALTH', payload: h })
      }),
    )

    // vouch:proc — process lifecycle; surface an error when the process goes down
    unsubs.push(
      api.on('vouch:proc', (p) => {
        if (p && p.state === 'down') {
          dispatch({
            type: 'HEALTH',
            payload: { jsonl: false, error: 'vouch process down' },
          })
        }
      }),
    )

    // vouch:tray — tray menu actions (open KB picker or navigate to a view)
    unsubs.push(
      api.on('vouch:tray', (t: TrayFrame) => {
        if (!t) return
        if (t.action === 'pickKb') {
          if (handlers?.pickKb) {
            handlers.pickKb()
          } else {
            void actions.pickKb()
          }
        } else if (t.action === 'view' && t.view) {
          if (handlers?.navigate) {
            handlers.navigate(t.view)
          } else {
            actions.navigate(t.view)
          }
        }
      }),
    )

    return () => {
      unsubs.forEach((u) => u())
    }
    // actions and handlers are stable references; dispatch is stable from useReducer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
}
