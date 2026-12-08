import { createContext, useContext, useEffect } from 'react'

export const GuideContext = createContext(null)

export function useGuideBridge(scope, page, navigate) {
  const guide = useContext(GuideContext)
  const register = guide?.register
  const setPage = guide?.setPage
  useEffect(() => register?.(scope, navigate), [register, scope, navigate])
  useEffect(() => { setPage?.({ scope, page }) }, [setPage, scope, page])
}

export function useGuideStudentSnapshot(snapshot, accountId) {
  const guide = useContext(GuideContext)
  const publish = guide?.publishStudent
  const encoded = JSON.stringify({ snapshot, accountId })
  useEffect(() => { publish?.(JSON.parse(encoded)); return () => publish?.(null) }, [publish, encoded])
}
