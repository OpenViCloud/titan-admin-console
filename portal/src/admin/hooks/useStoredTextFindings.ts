import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '@/lib/api'

// Mirrors StoredTextFindingRow (control plane). The API sends neither the value nor its hash: the value is the
// customer's (titan-ops architecture/background-jobs.md#stored-text-scan).
export interface StoredTextFinding {
  id: string
  table: string
  column: string
  rowKey: string
  kind: string
  // Null on a finding recorded before rules were kept, until the next pass of the scan.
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

export function useAcceptStoredTextFinding() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (id: string) => api.post(`/v1/admin/stored-text-findings/${id}/accept`).then(() => undefined),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'stored-text-findings'] }),
  })
}
