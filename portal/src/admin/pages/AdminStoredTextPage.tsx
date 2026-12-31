import { useState } from 'react'
import { toast } from 'sonner'
import {
  errorCode,
  isFindingGone,
  useAcceptStoredTextFinding,
  useStoredTextFindings,
  type StoredTextFinding,
} from '../hooks/useStoredTextFindings'
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog'
import { useT, useFormat } from '@/i18n/LanguageContext'
import type { Messages } from '@/i18n/en'

// A rule the server names and this portal does not know yet is shown as sent.
function ruleText(finding: StoredTextFinding, t: Messages): string {
  if (finding.rule === null) {
    return t.adminStoredText.ruleNotRecorded
  }
  return t.adminStoredText.rules[finding.rule] ?? finding.rule
}

// titan-ops architecture/background-jobs.md#stored-text-scan
export function AdminStoredTextPage() {
  const t = useT()
  const [accepted, setAccepted] = useState(false)
  const [accepting, setAccepting] = useState<StoredTextFinding | null>(null)
  const { data, isLoading, isError } = useStoredTextFindings(accepted)

  return (
    <div>
      <h1 className="text-lg font-semibold mb-1">{t.adminStoredText.title}</h1>
      <p className="text-sm text-muted-foreground mb-4 max-w-3xl">{t.adminStoredText.intro}</p>
      <p role="note" className="rounded-lg border border-border bg-muted p-3 mb-4 max-w-3xl text-sm text-soft-foreground">
        {t.adminStoredText.valueHidden}
      </p>

      <div role="group" aria-label={t.adminStoredText.show} className="flex gap-2 mb-4">
        <Button variant={accepted ? 'outline' : 'secondary'} aria-pressed={!accepted} onClick={() => setAccepted(false)}>
          {t.adminStoredText.open(data?.openCount)}
        </Button>
        <Button variant={accepted ? 'secondary' : 'outline'} aria-pressed={accepted} onClick={() => setAccepted(true)}>
          {t.adminStoredText.accepted(data?.acceptedCount)}
        </Button>
      </div>

      {isLoading && <p className="text-sm text-muted-foreground">{t.common.loading}</p>}
      {isError && <p className="text-sm text-bad">{t.adminStoredText.loadFailed}</p>}
      {data !== undefined && (
        <FindingsTable data={data.findings} total={accepted ? data.acceptedCount : data.openCount} accepted={accepted} onAccept={setAccepting} />
      )}

      <AcceptDialog
        finding={accepting}
        onClose={() => setAccepting(null)}
        // An answer can come after the dialog was closed and opened for another finding: that one stays open.
        onAnswered={asked => setAccepting(current => (current === asked ? null : current))}
      />
    </div>
  )
}

function FindingsTable({ data, total, accepted, onAccept }: {
  data: StoredTextFinding[]
  total: number
  accepted: boolean
  onAccept: (finding: StoredTextFinding) => void
}) {
  const t = useT()
  const f = useFormat()

  if (data.length === 0) {
    return (
      <div className="rounded-lg border border-dashed p-10 text-center text-sm text-muted-foreground">
        {accepted ? t.adminStoredText.emptyAccepted : t.adminStoredText.emptyOpen}
      </div>
    )
  }

  return (
    <>
      {total > data.length && (
        <p className="text-sm text-muted-foreground mb-2">{t.adminStoredText.newestOnly(data.length, total)}</p>
      )}
      <div className="rounded-lg border overflow-x-auto">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t.adminStoredText.ruleBroken}</TableHead>
              <TableHead>{t.adminStoredText.where}</TableHead>
              <TableHead>{t.adminStoredText.row}</TableHead>
              <TableHead>{t.adminStoredText.firstSeen}</TableHead>
              <TableHead>{accepted ? t.adminStoredText.markedAt : ''}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map(finding => (
              <TableRow key={finding.id}>
                <TableCell className="min-w-56">
                  <p>{ruleText(finding, t)}</p>
                  {/* The server's own name for it, the same in both languages. */}
                  <Badge variant="outline">{finding.rule ?? finding.kind}</Badge>
                </TableCell>
                <TableCell className="font-mono text-xs">{finding.table}.{finding.column}</TableCell>
                <TableCell className="font-mono text-xs break-all min-w-40">{finding.rowKey}</TableCell>
                <TableCell className="whitespace-nowrap text-sm">{f.dateTime(finding.firstSeenAt)}</TableCell>
                <TableCell className="whitespace-nowrap text-sm">
                  {finding.acceptedAt === null
                    ? (
                      <Button
                        variant="outline"
                        aria-label={t.adminStoredText.markHarmlessRow(`${finding.table}.${finding.column}`, finding.rowKey)}
                        onClick={() => onAccept(finding)}
                      >
                        {t.adminStoredText.markHarmless}
                      </Button>
                    )
                    : f.dateTime(finding.acceptedAt)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  )
}

function AcceptDialog({ finding, onClose, onAnswered }: {
  finding: StoredTextFinding | null
  onClose: () => void
  onAnswered: (finding: StoredTextFinding) => void
}) {
  const t = useT()
  const accept = useAcceptStoredTextFinding()

  async function doAccept(target: StoredTextFinding) {
    try {
      await accept.mutateAsync(target.id)
      toast.success(t.adminStoredText.marked)
      onAnswered(target)
    } catch (error) {
      if (isFindingGone(error)) {
        toast.error(t.adminStoredText.gone)
        onAnswered(target)
        return
      }
      toast.error(t.adminStoredText.markFailed, { description: errorCode(error) })
    }
  }

  return (
    <Dialog open={finding !== null} onOpenChange={open => !open && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.adminStoredText.confirmTitle}</DialogTitle>
          <DialogDescription>{t.adminStoredText.confirmBody}</DialogDescription>
        </DialogHeader>
        {finding !== null && (
          <div className="text-sm space-y-1">
            <p>{ruleText(finding, t)}</p>
            <p className="font-mono text-xs text-muted-foreground break-all">
              {finding.table}.{finding.column} · {finding.rowKey}
            </p>
          </div>
        )}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{t.common.cancel}</Button>
          <Button disabled={accept.isPending} onClick={() => finding !== null && doAccept(finding)}>
            {t.adminStoredText.markHarmless}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
