'use client'

import React from 'react'
import { MathText } from '@/components/MathText'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

/**
 * Maths answer input: a plain text field with a symbol toolbar and
 * a live KaTeX preview of what the student typed, so an algebraic
 * answer can be checked visually before submitting. The submitted
 * value is still the plain text the marking engine evaluates.
 *
 * The symbol toolbar uses the roving-tabindex pattern: one Tab stop
 * enters the toolbar (the active symbol), ArrowRight/ArrowLeft move
 * focus between symbols (wrapping at the ends), Home/End jump to
 * the first/last symbol, Enter/Space activate the focused symbol
 * exactly as a click does, and Escape returns focus to the text
 * input. Tab/Shift+Tab leave the toolbar — there is no trap.
 */
const SYMBOLS = ['x', 'y', '²', '³', '√', 'π', '÷', '×', '≤', '≥', '≠', '^', '(', ')', '+', '-', '/', '=']

export function MathInput({
  id,
  label,
  value,
  onChange,
  placeholder,
  disabled,
  helperText,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  disabled?: boolean
  /** Small guidance shown under the field, e.g. the unit rule for numeric answers. */
  helperText?: string
}) {
  const inputRef = React.useRef<HTMLInputElement>(null)
  // Index of the one toolbar button in the Tab order. Arrow-key
  // navigation and pointer focus keep it on the focused symbol.
  const [activeIndex, setActiveIndex] = React.useState(0)
  const buttonRefs = React.useRef<Array<HTMLButtonElement | null>>([])

  function focusSymbol(index: number) {
    const count = SYMBOLS.length
    const wrapped = ((index % count) + count) % count
    setActiveIndex(wrapped)
    buttonRefs.current[wrapped]?.focus()
  }

  function onToolbarKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (disabled) return
    switch (event.key) {
      case 'ArrowRight':
        event.preventDefault()
        focusSymbol(activeIndex + 1)
        break
      case 'ArrowLeft':
        event.preventDefault()
        focusSymbol(activeIndex - 1)
        break
      case 'Home':
        event.preventDefault()
        focusSymbol(0)
        break
      case 'End':
        event.preventDefault()
        focusSymbol(SYMBOLS.length - 1)
        break
      case 'Escape':
        event.preventDefault()
        inputRef.current?.focus()
        break
      default:
        break
    }
    // Enter/Space are intentionally unhandled: the focused native
    // button activates on them exactly as a click does.
  }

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
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <Input
        ref={inputRef}
        id={id}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        autoComplete="off"
        className="max-w-md"
        placeholder={placeholder}
      />
      {helperText && <p className="text-muted-foreground text-sm">{helperText}</p>}
      <div className="flex flex-wrap gap-1" role="group" aria-label="Maths symbols" onKeyDown={onToolbarKeyDown}>
        {SYMBOLS.map((s, i) => (
          <Button
            key={s}
            type="button"
            variant="outline"
            size="sm"
            ref={(el) => {
              buttonRefs.current[i] = el
            }}
            tabIndex={i === activeIndex ? 0 : -1}
            onFocus={() => setActiveIndex(i)}
            onClick={() => insert(s)}
            disabled={disabled}
            aria-label={`Insert ${s}`}
            className="min-h-11 min-w-11 text-base"
          >
            {s}
          </Button>
        ))}
      </div>
      {value.trim() && (
        <p className="text-muted-foreground text-sm" aria-live="polite">
          Preview: <MathText text={`$${value}$`} />
        </p>
      )}
    </div>
  )
}
