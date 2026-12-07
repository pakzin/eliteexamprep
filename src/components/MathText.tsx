'use client'

import katex from 'katex'
import React from 'react'

/** Render text containing $...$ (inline) and $$...$$ (display) LaTeX with KaTeX. */
export function renderMathHtml(input: string): string {
  // Split on $$...$$ first, then $...$ inside the remaining parts.
  const parts = input.split(/(\$\$[\s\S]+?\$\$)/g)
  return parts
    .map((part) => {
      if (part.startsWith('$$') && part.endsWith('$$')) {
        const tex = part.slice(2, -2)
        try {
          return katex.renderToString(tex, { displayMode: true, throwOnError: false })
        } catch {
          return escapeHtml(part)
        }
      }
      return part
        .split(/(\$[^$]+?\$)/g)
        .map((seg) => {
          if (seg.startsWith('$') && seg.endsWith('$') && seg.length > 2) {
            try {
              return katex.renderToString(seg.slice(1, -1), { displayMode: false, throwOnError: false })
            } catch {
              return escapeHtml(seg)
            }
          }
          return escapeHtml(seg)
        })
        .join('')
    })
    .join('')
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

export function MathText({ text, className }: { text: string; className?: string }) {
  const html = React.useMemo(() => renderMathHtml(text), [text])
  return <span className={className} dangerouslySetInnerHTML={{ __html: html }} />
}

export function MathBlock({ text, className }: { text: string; className?: string }) {
  const html = React.useMemo(() => renderMathHtml(text), [text])
  return <div className={className} dangerouslySetInnerHTML={{ __html: html }} />
}
