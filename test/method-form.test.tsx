import { describe, it, expect } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { createRef } from 'react'
import { MethodForm, type MethodFormHandle } from '../src/renderer/src/components/MethodForm'
import type { Method } from '../src/shared/methods.types'

const ctx = { search: async () => [], pickFile: async () => null, pickSave: async () => null }

const method: Method = {
  name: 'kb.demo', view: 'browse',
  params: [
    { name: 'text', type: 'string', required: true, control: 'textarea' },
    { name: 'limit', type: 'integer', control: 'integer' },
    { name: 'tags', type: 'array<string>', control: 'tags' },
  ],
}

describe('MethodForm.collect', () => {
  it('drops empty optionals and coerces types', () => {
    const ref = createRef<MethodFormHandle>()
    render(<MethodForm ref={ref} method={method} ctx={ctx} />)
    fireEvent.change(screen.getByLabelText(/text/i), { target: { value: 'hello' } })
    fireEvent.change(screen.getByLabelText(/limit/i), { target: { value: '5' } })
    expect(ref.current!.collect()).toEqual({ text: 'hello', limit: 5 })
  })
  it('throws listing missing required fields', () => {
    const ref = createRef<MethodFormHandle>()
    render(<MethodForm ref={ref} method={method} ctx={ctx} />)
    expect(() => ref.current!.collect()).toThrow(/required: text/)
  })
})
