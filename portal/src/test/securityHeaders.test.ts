import { createHash } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// titan-ops architecture/security-headers.md#security-headers. What nginx answers with these files is probed on the built
// image by .github/workflows (step "Serve the image and probe its headers").
const root = join(__dirname, '..', '..')
const template = readFileSync(join(root, 'security-headers.conf.template'), 'utf8')

function policy(conf: string): Record<string, string[]> {
  const found = conf.match(/Content-Security-Policy "([^"]*)" always;/)
  if (found === null) {
    throw new Error('no Content-Security-Policy in the file')
  }
  return Object.fromEntries(found[1].split(';').map(part => {
    const [name, ...sources] = part.trim().split(/\s+/)
    return [name, sources]
  }))
}

function render(config: string | null) {
  const dir = mkdtempSync(join(tmpdir(), 'security-headers-'))
  copyFileSync(join(root, 'security-headers.conf.template'), join(dir, 'security-headers.conf.template'))
  const path = join(dir, 'config.json')
  if (config !== null) {
    writeFileSync(path, config)
  }
  const run = spawnSync('sh', [join(root, 'render-security-headers.sh')], {
    env: { ...process.env, CONFIG_JSON: path, NGINX_DIR: dir }, encoding: 'utf8',
  })
  expect(run.status, run.stderr).toBe(0)
  return { conf: readFileSync(join(dir, 'security-headers.conf'), 'utf8'), stderr: run.stderr }
}

describe('the page policy', () => {
  it('runs the inline script of admin.html by its hash, and no other inline script', () => {
    const page = readFileSync(join(root, 'admin.html'), 'utf8')
    const hashes = [...page.matchAll(/<script>([\s\S]*?)<\/script\b[^>]*>/gi)]
      .map(([, body]) => `'sha256-${createHash('sha256').update(body).digest('base64')}'`)
    expect(hashes).toHaveLength(1)
    expect(policy(template)['script-src']).toEqual(["'self'", ...hashes, 'https://static.cloudflareinsights.com'])
  })

  it("takes the API and Keycloak origins from the environment's config.json", () => {
    const { conf } = render(JSON.stringify({
      keycloakUrl: 'https://auth.example.com/auth', keycloakRealm: 'titan', apiBaseUrl: 'https://api.example.com',
    }, null, 2))
    expect(policy(conf)['connect-src']).toEqual(["'self'", 'https://api.example.com', 'https://auth.example.com'])
    expect(policy(conf)['frame-src']).toEqual(["'self'", 'https://auth.example.com'])
    expect(conf).not.toMatch(/@[A-Z]+@/)
  })

  it('allows nothing else', () => {
    const { conf } = render('{"keycloakUrl":"https://auth.example.com/auth","apiBaseUrl":"https://api.example.com"}')
    const rest = Object.entries(policy(conf)).filter(([name]) => name !== 'script-src')
    expect(rest.map(([name, sources]) => `${name} ${sources.join(' ')}`)).toEqual([
      "default-src 'self'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      "connect-src 'self' https://api.example.com https://auth.example.com",
      "frame-src 'self' https://auth.example.com",
      "frame-ancestors 'self'",
      "form-action 'self'",
      "base-uri 'none'",
      "object-src 'none'",
    ])
  })

  it('starts with its own origin only, and says so, when the config names no API', () => {
    for (const config of [null, '{}', '{"apiBaseUrl":"https://api.example.com; script-src *","keycloakUrl":"x"}']) {
      const { conf, stderr } = render(config)
      expect(policy(conf)['connect-src']).toEqual(["'self'"])
      expect(stderr).toContain('no apiBaseUrl or keycloakUrl')
    }
  })

  it('is included by the nginx config', () => {
    expect(readFileSync(join(root, 'nginx.admin.conf'), 'utf8')).toContain('include /etc/nginx/security-headers.conf;')
  })
})
