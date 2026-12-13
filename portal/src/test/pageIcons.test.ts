import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BRAND_MARK_SRC } from '../lib/brandIcon'

// The page head names the OpenViCloud icon, and the files it names are in public/
// (titan-ops features/public-site/design.md#brand-icon).
// Vitest runs from portal/; jsdom gives import.meta.url an http scheme, so paths start at the working directory.
const html = readFileSync(resolve(process.cwd(), 'admin.html'), 'utf8')
const publicDir = resolve(process.cwd(), 'public')

function linkHref(rel: string): string | null {
  const tags = html.match(/<link\b[^>]*>/g)
  if (tags === null) return null
  for (const tag of tags) {
    const relMatch = tag.match(/\brel="([^"]*)"/)
    const hrefMatch = tag.match(/\bhref="([^"]*)"/)
    if (relMatch !== null && hrefMatch !== null && relMatch[1] === rel) return hrefMatch[1]
  }
  return null
}

// nginx.admin.conf lets browsers and Cloudflare keep a .png for a year, so an icon whose bytes change must
// change URL. The hash is in the file name, not in a query: nginx ignores a query, so a portal that is
// not yet the new one would answer a new query URL with the old bytes, kept for a year; a new file
// name it does not have gets a 404, which nginx sends with no cache header, so Cloudflare keeps it
// only for its short default and the icon comes back by itself.
function iconFile(kind: string): string {
  const names = readdirSync(publicDir).filter((name) => new RegExp(`^${kind}(-[0-9a-f]{12})?\\.png$`).test(name))
  expect(names, kind).toHaveLength(1)
  return names[0]
}

describe('page icons', () => {
  it('each icon file is a PNG whose name carries the first 12 hex of its sha256', () => {
    for (const kind of ['favicon', 'apple-touch-icon', 'brand-mark']) {
      const name = iconFile(kind)
      const bytes = readFileSync(resolve(publicDir, name))
      expect(bytes.subarray(0, 4).toString('latin1'), name).toBe('\x89PNG')
      expect(name).toBe(`${kind}-${createHash('sha256').update(bytes).digest('hex').slice(0, 12)}.png`)
    }
  })

  it('admin.html links the favicon and the phone icon files', () => {
    expect(linkHref('icon')).toBe(`/${iconFile('favicon')}`)
    expect(linkHref('apple-touch-icon')).toBe(`/${iconFile('apple-touch-icon')}`)
  })

  it('the header image is the brand-mark file', () => {
    expect(BRAND_MARK_SRC).toBe(`/${iconFile('brand-mark')}`)
  })
})
