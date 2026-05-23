import { captureItem } from './captureItem'
import { deduplicateCapture, normalizeUrl } from './deduplicateCapture'

const MAX_BRIDGE_PAYLOAD = 50

export function initBridge(setItems) {
  function handleMessage(event) {
    if (event.origin !== window.location.origin) return
    if (!event.data || event.data.source !== 'mora-extension') return

    const payload = event.data.payload
    if (!Array.isArray(payload) || payload.length === 0) return
    if (payload.length > MAX_BRIDGE_PAYLOAD) return
    if (!payload.every(p => p !== null && typeof p === 'object')) return

    const batchOutcomes = []

    setItems(current => {
      let next = [...current]
      let changed = false
      const seenTitles = new Set(current.map(i => i.title?.toLowerCase()).filter(Boolean))
      for (const raw of payload) {
        try {
          if (!raw || typeof raw !== 'object') { batchOutcomes.push('invalid'); continue }
          const candidate = captureItem({ ...raw, origin: 'extension' }, null, seenTitles)
          if (!candidate || !candidate.url) { batchOutcomes.push('invalid'); continue }
          const { isDuplicate } = deduplicateCapture(next, candidate)
          if (isDuplicate) {
            batchOutcomes.push('duplicate')
            // Duplicate arrived with a thumbnail the existing item lacks — merge it
            if (candidate.thumbnail) {
              const candNorm = normalizeUrl(candidate.url)
              const idx = next.findIndex(
                item => !item.thumbnail && normalizeUrl(item.url) === candNorm
              )
              if (idx !== -1) {
                next[idx] = {
                  ...next[idx],
                  thumbnail: candidate.thumbnail,
                  metadata: { ...next[idx].metadata, thumbnail: candidate.thumbnail },
                }
                changed = true
              }
            }
          } else {
            batchOutcomes.push(candidate.thumbnail ? 'added' : 'partial')
            next.push(candidate)
            if (candidate.title) seenTitles.add(candidate.title.toLowerCase())
            changed = true
          }
        } catch {
          batchOutcomes.push('invalid')
        }
      }
      return changed ? next : current
    })

    setTimeout(() => {
      if (batchOutcomes.length === 0) return
      const allInvalid = batchOutcomes.every(o => o === 'invalid')
      const status = allInvalid ? 'nothing_valid'
        : batchOutcomes.includes('duplicate') ? 'duplicate'
        : batchOutcomes.includes('partial') ? 'partial'
        : 'added'
      window.postMessage({ source: 'mora-extension-feedback', status }, window.location.origin)
    }, 0)
  }

  window.addEventListener('message', handleMessage)

  // Request any items saved before app loaded or while bridge was dead (Bug 4)
  window.postMessage({ source: 'mora-app', type: 'REQUEST_PENDING' }, window.location.origin)

  return () => window.removeEventListener('message', handleMessage)
}
