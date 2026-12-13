import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { BRAND_MARK_SRC } from '../lib/brandIcon'

// The page head names the OpenViCloud icon, and the files it names are in public/
// (titan-ops features/public-site/design.md#brand-icon).
// Vitest runs from portal/; jsdom gives import.meta.url an http scheme, so paths start at the working directory.
const html = readFileSync(resolve(process.cwd(), 'admin.html'), 'utf8')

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

// nginx.admin.conf lets browsers and Cloudflare keep a .png for a year without asking again, so an icon
// whose bytes change must change URL: every icon URL carries the first 12 hex of its file's sha256.
function versioned(name: string): string {
  const hash = createHash('sha256').update(readFileSync(resolve(process.cwd(), 'public', name))).digest('hex')
  return `/${name}?v=${hash.slice(0, 12)}`
}

describe('page icons', () => {
  it('admin.html links the PNG favicon and the phone icon, each at the version of its bytes', () => {
    expect(linkHref('icon')).toBe(versioned('favicon.png'))
    expect(linkHref('apple-touch-icon')).toBe(versioned('apple-touch-icon.png'))
  })

  it('the header image is at the version of its bytes', () => {
    expect(BRAND_MARK_SRC).toBe(versioned('brand-mark.png'))
  })

  it('every icon the app names is a PNG in public/', () => {
    for (const name of ['favicon.png', 'apple-touch-icon.png', 'brand-mark.png']) {
      const path = resolve(process.cwd(), 'public', name)
      expect(existsSync(path), name).toBe(true)
      expect(readFileSync(path).subarray(0, 4).toString('latin1'), name).toBe('\x89PNG')
    }
  })
})
