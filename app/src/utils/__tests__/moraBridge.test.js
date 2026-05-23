// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { initBridge } from '../moraBridge'

const INSTAGRAM_CDN = 'https://scontent.cdninstagram.com/img.jpg'

function sendExtensionMessage(items) {
  window.dispatchEvent(
    new MessageEvent('message', {
      origin: window.location.origin,
      data: { source: 'mora-extension', payload: items },
    })
  )
}

function makeInstagramRaw(overrides = {}) {
  return {
    id: crypto.randomUUID(),
    url: 'https://www.instagram.com/p/abc123/',
    title: 'A great reel',
    source: 'instagram',
    type: 'post',
    description: '',
    thumbnail: '',
    selectedText: '',
    origin: 'extension',
    timestamp: Date.now(),
    ...overrides,
  }
}

describe('moraBridge — YouTube title first save', () => {
  let state
  let cleanup

  beforeEach(() => {
    state = []
    const setItems = vi.fn(updater => { state = updater(state) })
    cleanup = initBridge(setItems)
  })

  afterEach(() => { cleanup?.() })

  it('saves YouTube item with real title intact', () => {
    sendExtensionMessage([{
      id: crypto.randomUUID(),
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      title: 'Never Gonna Give You Up',
      source: 'youtube',
      type: 'video',
      thumbnail: 'https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      description: '',
      selectedText: '',
      origin: 'extension',
      timestamp: Date.now(),
    }])
    expect(state).toHaveLength(1)
    expect(state[0].title).toBe('Never Gonna Give You Up')
    expect(state[0].thumbnail).toBe('https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg')
  })

  it('falls back to YouTube Video when title is bare site name', () => {
    sendExtensionMessage([{
      id: crypto.randomUUID(),
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      title: 'YouTube',
      source: 'youtube',
      type: 'video',
      thumbnail: 'https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
      description: '',
      selectedText: '',
      origin: 'extension',
      timestamp: Date.now(),
    }])
    expect(state).toHaveLength(1)
    expect(state[0].title).toBe('YouTube Video')
    // Thumbnail must survive even when title falls back
    expect(state[0].thumbnail).toBe('https://img.youtube.com/vi/dQw4w9WgXcQ/hqdefault.jpg')
  })
})

describe('moraBridge — Instagram first-save thumbnail persistence', () => {
  let state
  let cleanup

  beforeEach(() => {
    state = []
    const setItems = vi.fn(updater => { state = updater(state) })
    cleanup = initBridge(setItems)
  })

  afterEach(() => { cleanup?.() })

  it('saves item with no thumbnail on first send', () => {
    sendExtensionMessage([makeInstagramRaw({ thumbnail: '' })])
    expect(state).toHaveLength(1)
    expect(state[0].thumbnail).toBe('')
  })

  it('merges thumbnail when duplicate re-delivered with one', () => {
    // First send: no thumbnail (extractor hit timeout)
    sendExtensionMessage([makeInstagramRaw({ thumbnail: '' })])
    expect(state[0].thumbnail).toBe('')

    // Second send: same URL, this time thumbnail resolved
    sendExtensionMessage([makeInstagramRaw({ thumbnail: INSTAGRAM_CDN })])

    expect(state).toHaveLength(1)
    expect(state[0].thumbnail).toBe(INSTAGRAM_CDN)
    expect(state[0].metadata.thumbnail).toBe(INSTAGRAM_CDN)
  })

  it('does not overwrite existing thumbnail when re-delivered', () => {
    const original = 'https://scontent.cdninstagram.com/original.jpg'
    const incoming = 'https://scontent.cdninstagram.com/incoming.jpg'

    sendExtensionMessage([makeInstagramRaw({ thumbnail: original })])
    expect(state[0].thumbnail).toBe(original)

    sendExtensionMessage([makeInstagramRaw({ thumbnail: incoming })])

    // Already has thumbnail — must not be replaced
    expect(state[0].thumbnail).toBe(original)
  })

  it('does not add second item for same URL', () => {
    sendExtensionMessage([makeInstagramRaw({ thumbnail: '' })])
    sendExtensionMessage([makeInstagramRaw({ thumbnail: INSTAGRAM_CDN })])
    expect(state).toHaveLength(1)
  })

  it('adds a genuinely different URL as a new item', () => {
    sendExtensionMessage([makeInstagramRaw({ url: 'https://www.instagram.com/p/abc123/', thumbnail: '' })])
    sendExtensionMessage([makeInstagramRaw({ url: 'https://www.instagram.com/p/xyz789/', thumbnail: INSTAGRAM_CDN })])
    expect(state).toHaveLength(2)
  })
})
