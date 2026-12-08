'use client'

import { useField } from '@payloadcms/ui'
import React from 'react'
import { MathBlock } from '@/components/MathText'

/**
 * Live KaTeX preview field for question text / worked solutions.
 * Replaces the default textarea for the `text` field: the author types
 * LaTeX and sees the rendered maths underneath, updating as they type.
 */
export default function KatexField(props: {
  field?: { label?: string; required?: boolean }
  path?: string
}) {
  const { value, setValue } = useField<string>({ potentiallyStalePath: props.path })
  const text = typeof value === 'string' ? value : ''
  // Programmatic label association: the label must point at the
  // textarea (previously a sibling <label> with no htmlFor, so
  // assistive tech did not name the field).
  const fieldId = `katex-${(props.path ?? 'field').replace(/[^a-zA-Z0-9_-]/g, '-')}`
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <label htmlFor={fieldId} style={{ fontWeight: 600 }}>
        {props.field?.label ?? 'Text'}
        {props.field?.required ? ' *' : ''}
      </label>
      <textarea
        id={fieldId}
        value={text}
        onChange={(e) => setValue(e.target.value)}
        rows={5}
        style={{ width: '100%', padding: 10, border: '1px solid #ccc', borderRadius: 4, fontFamily: 'monospace' }}
        placeholder="e.g. Solve $x^2 - 5x + 6 = 0$ for $x$."
      />
      <div style={{ border: '1px solid #e5e7eb', borderRadius: 4, padding: 12, background: '#fff' }}>
        <div style={{ fontSize: 12, color: '#6b7280', marginBottom: 6 }}>Live KaTeX preview</div>
        {text.trim() ? (
          <MathBlock text={text} />
        ) : (
          <span style={{ color: '#9ca3af' }}>Type LaTeX above to see a preview.</span>
        )}
      </div>
    </div>
  )
}
