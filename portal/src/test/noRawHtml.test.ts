import { describe, expect, it } from 'vitest'

// React escapes what it shows; these are ways around it. A stored name written through one of them would run in the
// reader's browser (titan-ops architecture/security-headers.md#security-headers). The scan reads source text: it does not
// see a library that writes HTML itself.
const RAW_HTML = /dangerouslySetInnerHTML|\.(inner|outer)HTML\s*\+?=|insertAdjacentHTML|document\.write|srcDoc|createContextualFragment/
const ALLOWED: Record<string, string> = {}

const sources = import.meta.glob<string>(
  ['/src/**/*.ts', '/src/**/*.tsx', '!/src/**/*.test.ts', '!/src/**/*.test.tsx', '!/src/test/**'],
  { query: '?raw', import: 'default', eager: true },
)

describe('no raw HTML in the app', () => {
  it('scans the app sources', () => {
    expect(Object.keys(sources)).toContain('/src/admin/main.tsx')
  })

  it('only the listed files write raw HTML', () => {
    const files = Object.entries(sources).filter(([, text]) => RAW_HTML.test(text)).map(([file]) => file)
    expect(files).toEqual(Object.keys(ALLOWED))
  })
})
