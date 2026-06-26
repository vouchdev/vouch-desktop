// MethodForm.tsx — a form for a single Method, exposing collect() via ref.
//
// Ported from src/renderer/lib/form-gen.js:6-43 (buildForm/collect).
// collect() rules are VERBATIM from form-gen.js:26-40.

import { forwardRef, useImperativeHandle, useRef } from 'react'
import type { Method } from '../../../shared/methods.types'
import { pickControl, coerceValue, type FormCtx } from './controls/index'

// ---------------------------------------------------------------------------
// Public handle type — exposed via ref
// ---------------------------------------------------------------------------
export interface MethodFormHandle {
  collect: () => Record<string, unknown>
}

// ---------------------------------------------------------------------------
// MethodForm
// ---------------------------------------------------------------------------
interface MethodFormProps {
  method: Method
  ctx: FormCtx
}

export const MethodForm = forwardRef<MethodFormHandle, MethodFormProps>(
  function MethodForm({ method, ctx }, ref) {
    // Hold current values for all params, keyed by param name.
    // A ref is used so onChange callbacks are always up to date without
    // causing re-renders for every keystroke.
    const valuesRef = useRef<Record<string, unknown>>({})

    // Track rendered controls (we need one setState-driven re-render per
    // param so the controlled components get an initial value).
    // We use local React state via useState for the per-field values so
    // the controls are properly controlled.
    const params = method.params ?? []

    // Expose collect() to the parent via the forwarded ref.
    useImperativeHandle(
      ref,
      () => ({
        collect(): Record<string, unknown> {
          const out: Record<string, unknown> = {}
          const missing: string[] = []
          for (const p of params) {
            let val: unknown
            try {
              const raw = valuesRef.current[p.name]
              val = coerceValue(p, raw)
            } catch (e) {
              throw new Error(`${p.name}: ${(e as Error).message}`)
            }
            if (
              val === undefined ||
              val === '' ||
              (Array.isArray(val) && val.length === 0)
            ) {
              if (p.required) missing.push(p.name)
              continue
            }
            out[p.name] = val
          }
          if (missing.length) throw new Error(`required: ${missing.join(', ')}`)
          return out
        },
      }),
      // params is stable across the forwardRef render; this is intentional.
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [],
    )

    // One local state object to hold display values (controlled inputs need
    // React state so they re-render when the user types).
    // We use a separate useState per "key" would be messy; instead we use a
    // single object in useState and a helper.
    const [displayValues, setDisplayValues] =
      // initialise all params to undefined
      useFormValues(params.map((p) => p.name))

    function handleChange(name: string, v: unknown) {
      // Keep the ref in sync (used by collect()).
      valuesRef.current[name] = v
      // Keep display state in sync (drives controlled inputs).
      setDisplayValues(name, v)
    }

    if (params.length === 0) {
      return (
        <div className="form">
          <p className="muted small">no parameters</p>
        </div>
      )
    }

    return (
      <div className="form">
        {params.map((p) => {
          const id = `f-${method.name}-${p.name}`
          const Control = pickControl(p)
          return (
            <div key={p.name} className="field">
              <label htmlFor={id} className="field-label">
                {p.name}
                {p.required && (
                  <span className="req" title="required">
                    {' *'}
                  </span>
                )}
                <span className="ptype">{` ${p.type}`}</span>
              </label>
              <Control
                param={p}
                value={displayValues[p.name]}
                onChange={(v) => handleChange(p.name, v)}
                ctx={ctx}
                id={id}
              />
              {p.description && (
                <div className="field-help">{p.description}</div>
              )}
            </div>
          )
        })}
      </div>
    )
  },
)

// ---------------------------------------------------------------------------
// useFormValues — tiny hook managing a Record<string, unknown> in state
// so we avoid creating a useState per param.
// ---------------------------------------------------------------------------
import { useState } from 'react'

function useFormValues(names: string[]) {
  const [values, setValues] = useState<Record<string, unknown>>(() => {
    const init: Record<string, unknown> = {}
    for (const n of names) init[n] = undefined
    return init
  })

  function set(name: string, v: unknown) {
    setValues((prev) => ({ ...prev, [name]: v }))
  }

  return [values, set] as const
}
