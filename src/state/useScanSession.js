import { useContext } from 'react'
import { ScanSessionContext } from './scanSessionContext.js'

export function useScanSession() {
  const context = useContext(ScanSessionContext)
  if (!context) throw new Error('useScanSession must be used within ScanSessionProvider.')
  return context
}