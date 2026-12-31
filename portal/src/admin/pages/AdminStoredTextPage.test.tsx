import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { toast } from 'sonner'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { http, HttpResponse } from 'msw'
import { server } from '@/test/server'
import { renderWithProviders } from '@/test/renderWithProviders'
import { en } from '@/i18n/en'
import { vi as viMessages } from '@/i18n/vi'
import { AdminStoredTextPage } from './AdminStoredTextPage'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

const URL = '*/v1/admin/stored-text-findings'

const ROW_BUTTON = 'Mark harmless: payment_transactions.raw_content, txn-77'

const finding = (o = {}) => ({
  id: 'f1',
  table: 'payment_transactions',
  column: 'raw_content',
  rowKey: 'txn-77',
  kind: 'sql',
  rule: 'sql-union-select',
  firstSeenAt: '2026-12-31T06:19:00Z',
  acceptedAt: null,
  ...o,
})

const answer = (o = {}) => ({ openCount: 1, acceptedCount: 0, findings: [finding()], ...o })

describe('AdminStoredTextPage', () => {
  beforeEach(() => vi.clearAllMocks())

  it('shows the rule, the place and the row of a finding, and says the value is not shown', async () => {
    server.use(http.get(URL, () => HttpResponse.json(answer())))
    renderWithProviders(<AdminStoredTextPage />)
    const row = (await screen.findByText('SQL: UNION SELECT')).closest('tr')!
    expect(row).toHaveTextContent(/Dec 31, 2026/)
    expect(within(row).getByText('sql-union-select')).toBeInTheDocument()
    expect(within(row).getByText('payment_transactions.raw_content')).toBeInTheDocument()
    expect(within(row).getByText('txn-77')).toBeInTheDocument()
    expect(screen.getByRole('note')).toHaveTextContent(/never shown here/)
    expect(screen.getByRole('button', { name: 'Open (1)' })).toHaveAttribute('aria-pressed', 'true')
  })

  it('shows the kind while a finding has no rule yet, and an unknown rule as the server names it', async () => {
    server.use(http.get(URL, () => HttpResponse.json(answer({
      openCount: 2,
      findings: [finding({ rule: null }), finding({ id: 'f2', rule: 'rule-from-later' })],
    }))))
    renderWithProviders(<AdminStoredTextPage />)
    const row = (await screen.findByText('The rule has not been recorded yet')).closest('tr')!
    expect(within(row).getByText('sql')).toBeInTheDocument()
    expect(screen.getAllByText('rule-from-later')).toHaveLength(2)
  })

  it('marks a finding harmless only after the confirmation, then reads the list again', async () => {
    const accepted: string[] = []
    server.use(
      http.get(URL, () => HttpResponse.json(accepted.length === 0
        ? answer()
        : answer({ openCount: 0, acceptedCount: 1, findings: [] }))),
      http.post(`${URL}/:id/accept`, ({ params }) => {
        accepted.push(String(params.id))
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderWithProviders(<AdminStoredTextPage />)
    await userEvent.click(await screen.findByRole('button', { name: ROW_BUTTON }))
    const dialog = await screen.findByRole('dialog')
    expect(dialog).toHaveTextContent(/operations team has read the value/)
    expect(dialog).toHaveTextContent('payment_transactions.raw_content · txn-77')
    expect(accepted).toEqual([])

    await userEvent.click(within(dialog).getByRole('button', { name: 'Mark harmless' }))
    expect(await screen.findByText('No open findings.')).toBeInTheDocument()
    expect(accepted).toEqual(['f1'])
    expect(screen.getByRole('button', { name: 'Marked harmless (1)' })).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('says so and keeps the dialog open when the server fails', async () => {
    server.use(
      http.get(URL, () => HttpResponse.json(answer())),
      http.post(`${URL}/:id/accept`, () => HttpResponse.json({ code: 'INTERNAL_ERROR' }, { status: 500 })),
    )
    renderWithProviders(<AdminStoredTextPage />)
    await userEvent.click(await screen.findByRole('button', { name: ROW_BUTTON }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Mark harmless' }))
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(
      'Could not mark the finding. Try again.', { description: 'INTERNAL_ERROR' }))
    expect(screen.getByRole('dialog')).toBeInTheDocument()
  })

  it('reads the list again and closes the dialog when the finding is gone', async () => {
    let asked = false
    server.use(
      http.get(URL, () => HttpResponse.json(asked ? answer({ openCount: 0, findings: [] }) : answer())),
      http.post(`${URL}/:id/accept`, () => {
        asked = true
        return HttpResponse.json({ code: 'STORED_TEXT_FINDING_NOT_FOUND' }, { status: 404 })
      }),
    )
    renderWithProviders(<AdminStoredTextPage />)
    await userEvent.click(await screen.findByRole('button', { name: ROW_BUTTON }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Mark harmless' }))
    expect(await screen.findByText('No open findings.')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    expect(toast.error).toHaveBeenCalledWith(expect.stringMatching(/no longer there/))
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('leaves the dialog of another finding open when a late answer comes', async () => {
    let release = () => {}
    const held = new Promise<void>(resolve => { release = resolve })
    server.use(
      http.get(URL, () => HttpResponse.json(answer({ openCount: 2, findings: [finding(), finding({ id: 'f2', rowKey: 'txn-78' })] }))),
      http.post(`${URL}/:id/accept`, async () => {
        await held
        return new HttpResponse(null, { status: 204 })
      }),
    )
    renderWithProviders(<AdminStoredTextPage />)
    await userEvent.click(await screen.findByRole('button', { name: ROW_BUTTON }))
    const first = await screen.findByRole('dialog')
    await userEvent.click(within(first).getByRole('button', { name: 'Mark harmless' }))
    await userEvent.click(within(first).getByRole('button', { name: 'Cancel' }))
    await userEvent.click(screen.getByRole('button', { name: /txn-78/ }))
    release()
    await waitFor(() => expect(toast.success).toHaveBeenCalled())
    expect(screen.getByRole('dialog')).toHaveTextContent('txn-78')
  })

  it('lists the accepted findings with their date and no button', async () => {
    server.use(http.get(URL, ({ request }) => {
      const wantsAccepted = new globalThis.URL(request.url).searchParams.get('accepted') === 'true'
      return HttpResponse.json(answer({
        openCount: 0,
        acceptedCount: 1,
        findings: wantsAccepted ? [finding({ acceptedAt: '2027-01-02T07:00:00Z' })] : [],
      }))
    }))
    renderWithProviders(<AdminStoredTextPage />)
    expect(await screen.findByText('No open findings.')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Marked harmless (1)' }))
    const row = (await screen.findByText('txn-77')).closest('tr')!
    expect(row).toHaveTextContent(/Jan 2, 2027/)
    expect(screen.getByRole('columnheader', { name: 'Marked harmless on' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^Mark harmless/ })).not.toBeInTheDocument()
  })

  it('says when the list is only the newest part', async () => {
    server.use(http.get(URL, () => HttpResponse.json(answer({ openCount: 350 }))))
    renderWithProviders(<AdminStoredTextPage />)
    expect(await screen.findByText('Showing the newest 1 of 350.')).toBeInTheDocument()
  })

  it('says when the findings cannot be read', async () => {
    server.use(http.get(URL, () => new HttpResponse(null, { status: 403 })))
    renderWithProviders(<AdminStoredTextPage />)
    expect(await screen.findByText('Failed to load the findings.')).toBeInTheDocument()
  })

  it('renders in Vietnamese', async () => {
    server.use(http.get(URL, () => HttpResponse.json(answer({ findings: [finding({ rule: 'html-tag' })] }))))
    renderWithProviders(<AdminStoredTextPage />, { lang: 'vi' })
    expect(await screen.findByText('Thẻ HTML có thể chạy hoặc tải thứ khác')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Chữ đáng ngờ' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Chưa xử lý (1)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Đánh dấu vô hại: payment_transactions.raw_content, txn-77' })).toBeInTheDocument()
  })

  // rules is a Record, so the compiler does not see a rule missing from one language.
  it('names the same rules in both languages', () => {
    expect(Object.keys(viMessages.adminStoredText.rules)).toEqual(Object.keys(en.adminStoredText.rules))
  })
})
