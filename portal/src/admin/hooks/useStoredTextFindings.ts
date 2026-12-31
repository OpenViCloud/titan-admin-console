import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { api } from '@/lib/api'

// Mirrors StoredTextFindingRow (control plane). The API has no field for the value or its hash: the value is
// the customer's (titan-ops architecture/background-jobs.md#stored-text-scan).
export interface StoredTextFinding {
  id: string
  table: string
  column: string
  rowKey: string
  kind: string
  // Null on a finding recorded before rules were kept, until a pass of the scan finds it again.
  rule: string | null
  firstSeenAt: string
  acceptedAt: string | null
}

// The counts are of every finding; the list stops at the server's ceiling.
export interface StoredTextFindings {
  openCount: number
  acceptedCount: number
  findings: StoredTextFinding[]
}

export function useStoredTextFindings(accepted: boolean) {
  return useQuery({
    queryKey: ['admin', 'stored-text-findings', accepted],
    queryFn: () =>
      api.get<StoredTextFindings>('/v1/admin/stored-text-findings', { params: { accepted } }).then(r => r.data),
  })
}

export function errorCode(error: unknown): string | undefined {
  return isAxiosError(error) ? (error.response?.data as { code?: string } | undefined)?.code : undefined
}

// The scan deletes a finding it does not see again (the row was corrected or deleted), and gives a changed value that
// still breaks a rule a finding with a new id.
export function isFindingGone(error: unknown): boolean {
  return errorCode(error) === 'STORED_TEXT_FINDING_NOT_FOUND'
}

export function useAcceptStoredTextFinding() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api.post(`/v1/admin/stored-text-findings/${id}/accept`).then(() => undefined),
    onSettled: (_data, error) => {
      if (error === null || isFindingGone(error)) {
        return qc.invalidateQueries({ queryKey: ['admin', 'stored-text-findings'] })
      }
    },
  })
}
