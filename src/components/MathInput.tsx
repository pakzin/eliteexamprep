'use client'

import React from 'react'
import { MathText } from '@/components/MathText'

/**
 * Maths answer input: a plain text field with a symbol toolbar and
 * a live KaTeX preview of what the student typed, so an algebraic
 * answer can be checked visually before submitting. The submitted
 * value is still the plain text the marking engine evaluates.
 */
const SYMBOLS = ['x', 'y', '²', '³', '√', 'π', '÷', '×', '≤', '≥', '≠', '^', '(', ')', '+', '-', '/', '=']

export function MathInput({
  id,
  label,
  value,
  onChange,
  placeholder,
  disabled,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
}) {
  const inputRef = React.useRef<HTMLInputElement>(null)

  function insert(symbol: string) {
    const input = inputRef.current
    if (!input) {
      onChange(value + symbol)
      return
    }
    const start = input.selectionStart ?? value.length
    const end = input.selectionEnd ?? value.length
    const next = value.slice(0, start) + symbol + value.slice(end)
    onChange(next)
    requestAnimationFrame(() => {
      input.focus()
      input.setSelectionRange(start + symbol.length, start + symbol.length)
    })
  }

  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium">
        {label}
      </label>
      <input
        ref={inputRef}
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        autoComplete="off"
        className="mt-1 w-full max-w-md rounded-md bg-white px-3 py-2 ring-1 ring-slate-300 focus:ring-2 focus:ring-indigo-500 disabled:opacity-50"
        placeholder={placeholder}
      />
      <div className="mt-2 flex flex-wrap gap-1" aria-label="Maths symbols">
        {SYMBOLS.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => insert(s)}
            disabled={disabled}
            aria-label={`Insert ${s}`}
            className="min-h-[44px] min-w-[44px] rounded-md bg-white px-2 py-1 text-base ring-1 ring-slate-300 hover:bg-slate-100 disabled:opacity-50"
          >
            {s}
          </button>
        ))}
      </div>
      {value.trim() && (
        <p className="mt-2 text-sm text-slate-600" aria-live="polite">
          Preview: <MathText text={`$${value}$`} />
        </p>
      )}
    </div>
  )
}
