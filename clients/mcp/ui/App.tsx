import { useEffect, useRef, useState } from 'react'
import {
  useApp,
  useHostFonts,
  useHostStyleVariables,
  type App,
  type McpUiHostContext,
} from '@modelcontextprotocol/ext-apps/react'
import {
  getSnippetTags,
  rankEntities,
  type EntitySummary,
  type EntityTag,
  type SnippetView,
} from '../../../packages/core/brain-view.js'
import {
  ENTITY_TYPES,
  type EntityType,
  type SnippetKind,
} from '../../../packages/core/entities.js'
import { parseInlineMarkdown } from '../../../packages/core/markdown.js'
import type { AppViewPayload } from '../brain-client.js'

type ProtocolLog = {
  id: number
  dir: 'host→app' | 'app→server' | 'server→app'
  summary: string
}

type ActiveOverlay =
  | { kind: 'capture' }
  | { kind: 'assign'; snippetId: number }
  | { kind: 'chip'; snippetId: number; tag: EntityTag }
  | null

type AssignOption =
  | {
      key: string
      optionType: 'kind'
      kindValue: SnippetKind
      label: string
      badge: string
      active: boolean
    }
  | {
      key: string
      optionType: 'entity'
      entity: EntitySummary
      label: string
      badge: string
      active: boolean
    }

const CHIP_STYLES: Record<EntityType, { bg: string; fg: string }> = {
  person: { bg: 'var(--sb-person-bg)', fg: 'var(--sb-person-fg)' },
  project: { bg: 'var(--sb-project-bg)', fg: 'var(--sb-project-fg)' },
  topic: { bg: 'var(--sb-topic-bg)', fg: 'var(--sb-topic-fg)' },
}

const TYPE_LABELS: Record<EntityType, string> = {
  person: 'Person',
  project: 'Project',
  topic: 'Topic',
}

const KIND_OPTIONS: ReadonlyArray<{ value: SnippetKind; label: string }> = [
  { value: 'thought', label: 'Thought' },
  { value: 'decision', label: 'Decision' },
  { value: 'thread', label: 'Thread (on radar)' },
]

const extractPayload = (result: {
  structuredContent?: unknown
}): AppViewPayload | null => {
  const sc = result.structuredContent
  if (
    sc &&
    typeof sc === 'object' &&
    'snippets' in sc &&
    Array.isArray((sc as { snippets: unknown }).snippets)
  ) {
    return sc as AppViewPayload
  }
  return null
}

const formatShortDate = (ts: number | null | undefined): string => {
  if (!ts) return ''
  return new Date(ts).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
  })
}

const isEditableTarget = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  )
}

const TwinMindMark = () => (
  <svg
    width="16"
    height="16"
    viewBox="0 0 100 100"
    aria-hidden="true"
    style={{ flexShrink: 0 }}
  >
    <path d="M45 10.5 A38 38 0 0 0 45 85.5 Z" fill="var(--sb-accent)" />
    <path d="M55 89.5 A38 38 0 0 0 55 14.5 Z" fill="var(--sb-accent)" />
  </svg>
)

export const McpBrainApp = () => {
  const [payload, setPayload] = useState<AppViewPayload | null>(null)
  const [hostContext, setHostContext] = useState<McpUiHostContext | null>(null)
  const [filterText, setFilterText] = useState('')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [overlay, setOverlay] = useState<ActiveOverlay>(null)
  const [protocolOpen, setProtocolOpen] = useState(false)
  const [logs, setLogs] = useState<ProtocolLog[]>([])
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const [overlayQuery, setOverlayQuery] = useState('')
  const [overlayIndex, setOverlayIndex] = useState(0)
  const [listFocusMode, setListFocusMode] = useState(false)
  const [createType, setCreateType] = useState<EntityType>('project')
  const [captureBody, setCaptureBody] = useState('')
  const [captureKind, setCaptureKind] = useState<SnippetKind>('thought')
  const [captureTags, setCaptureTags] = useState<EntityTag[]>([])
  const [captureTagQuery, setCaptureTagQuery] = useState('')
  const [capturing, setCapturing] = useState(false)

  const overlayInputRef = useRef<HTMLInputElement>(null)
  const overlayListRef = useRef<HTMLDivElement>(null)
  const captureAreaRef = useRef<HTMLTextAreaElement>(null)

  const pushLog = (dir: ProtocolLog['dir'], summary: string) => {
    setLogs((prev) => [
      ...prev.slice(-19),
      { id: Date.now() + Math.random(), dir, summary },
    ])
  }

  const { app, isConnected, error } = useApp({
    appInfo: { name: 'Second Brain', version: '0.1.0' },
    capabilities: {},
    onAppCreated: (instance: App) => {
      instance.onhostcontextchanged = (partial) => {
        setHostContext((prev) => ({ ...(prev ?? {}), ...partial }))
        if (partial.displayMode) {
          pushLog('host→app', `displayMode → ${partial.displayMode}`)
        }
      }
      instance.ontoolinput = (params) => {
        pushLog(
          'host→app',
          `tool-input ${JSON.stringify(params.arguments ?? {}).slice(0, 90)}`,
        )
      }
      instance.ontoolresult = (result) => {
        const next = extractPayload(result)
        if (next) {
          const toPlace =
            next.view === 'assign'
              ? (next.snippets.find((s) => s.unassigned) ?? next.snippets[0])
              : undefined
          setPayload(next)
          setFilterText('')
          setSelectedId(toPlace?.id ?? null)
          setOverlayQuery('')
          setOverlayIndex(0)
          setOverlay(toPlace ? { kind: 'assign', snippetId: toPlace.id } : null)
          setStatusMsg(null)
          pushLog(
            'host→app',
            `tool-result "${next.title}" (${next.snippets.length} snippets)`,
          )
        }
      }
      instance.ontoolcancelled = () => {
        pushLog('host→app', 'tool-cancelled')
      }
    },
  })

  useEffect(() => {
    if (!app || !isConnected) return
    const initial = app.getHostContext()
    if (initial) setHostContext((prev) => ({ ...initial, ...(prev ?? {}) }))
  }, [app, isConnected])

  useHostStyleVariables(app, hostContext)
  useHostFonts(app, hostContext)

  useEffect(() => {
    if (!overlay) return
    if (overlay.kind === 'capture') {
      captureAreaRef.current?.focus()
    } else {
      setListFocusMode(false)
      overlayInputRef.current?.focus()
    }
  }, [overlay])

  const runServerTool = async (name: string, args: Record<string, unknown>) => {
    if (!app) return null
    pushLog(
      'app→server',
      `tools/call ${name} ${JSON.stringify(args).slice(0, 80)}`,
    )
    const result = await app.callServerTool({ name, arguments: args })
    const next = extractPayload(result)
    pushLog(
      'server→app',
      `${name} ok${next ? ` (${next.snippets.length} snippets)` : ''}`,
    )
    return next
  }

  const patchSnippetLocally = (updated: SnippetView) => {
    setPayload((prev) =>
      prev
        ? {
            ...prev,
            snippets: prev.snippets.map((s) =>
              s.id === updated.id ? updated : s,
            ),
          }
        : prev,
    )
  }

  const toggleThread = async (snippet: SnippetView) => {
    if (!payload || snippet.kind !== 'thread') return
    const nextStatus = snippet.status === 'resolved' ? 'open' : 'resolved'
    setBusyId(snippet.id)
    patchSnippetLocally({ ...snippet, status: nextStatus })
    try {
      const next = await runServerTool('update_snippet', {
        id: snippet.id,
        status: nextStatus,
      })
      if (next?.snippets[0]) patchSnippetLocally(next.snippets[0])
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? err.message : 'Failed to update thread',
      )
    } finally {
      setBusyId(null)
    }
  }

  const pivotToEntity = async (tag: EntityTag) => {
    setOverlay(null)
    setStatusMsg(`Loading ${tag.name}…`)
    try {
      const next = await runServerTool('get_context', {
        entity: tag.name,
        type: tag.type,
        includeSemantic: true,
      })
      if (next) {
        setPayload(next)
        setFilterText('')
        setSelectedId(null)
      }
      setStatusMsg(null)
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? err.message : 'Failed to load context',
      )
    }
  }

  const toggleTagOnSnippet = async (
    snippet: SnippetView,
    target: { type: EntityType; id?: number; name: string },
    keepListPosition = false,
  ) => {
    const currentTags = getSnippetTags(snippet)
    const existing = currentTags.find(
      (t) =>
        t.type === target.type &&
        (target.id !== undefined
          ? t.id === target.id
          : t.name.toLowerCase() === target.name.toLowerCase()),
    )
    setBusyId(snippet.id)
    try {
      const next = await runServerTool('update_snippet', {
        id: snippet.id,
        ...(existing
          ? { remove: { type: existing.type, name: existing.name } }
          : { add: { type: target.type, name: target.name } }),
      })
      if (next?.snippets[0]) {
        patchSnippetLocally(next.snippets[0])
        if (next.entities.length > 0) {
          setPayload((prev) =>
            prev ? { ...prev, entities: next.entities } : prev,
          )
        }
      }
      if (!keepListPosition) {
        setOverlayQuery('')
        setOverlayIndex(0)
        setListFocusMode(false)
        overlayInputRef.current?.focus()
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to update tag')
    } finally {
      setBusyId(null)
    }
  }

  const moveChipOnSnippet = async (
    snippet: SnippetView,
    from: EntityTag,
    to: { type: EntityType; name: string },
  ) => {
    setBusyId(snippet.id)
    setOverlay(null)
    try {
      const next = await runServerTool('update_snippet', {
        id: snippet.id,
        move: {
          from: { type: from.type, name: from.name },
          to: { type: to.type, name: to.name },
        },
      })
      if (next?.snippets[0]) {
        patchSnippetLocally(next.snippets[0])
        if (next.entities.length > 0) {
          setPayload((prev) =>
            prev ? { ...prev, entities: next.entities } : prev,
          )
        }
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to move tag')
    } finally {
      setBusyId(null)
    }
  }

  const changeKindOnSnippet = async (
    snippet: SnippetView,
    kind: SnippetKind,
    keepOverlayOpen = true,
  ) => {
    setBusyId(snippet.id)
    if (!keepOverlayOpen) setOverlay(null)
    patchSnippetLocally({
      ...snippet,
      kind,
      ...(kind !== 'thread' ? { status: 'open', resolvedAt: null } : {}),
    })
    try {
      const next = await runServerTool('update_snippet', {
        id: snippet.id,
        kind,
      })
      if (next?.snippets[0]) patchSnippetLocally(next.snippets[0])
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Failed to change kind')
    } finally {
      setBusyId(null)
    }
  }

  const deleteSnippet = async (snippet: SnippetView) => {
    setOverlay(null)
    setPayload((prev) =>
      prev
        ? {
            ...prev,
            snippets: prev.snippets.filter((s) => s.id !== snippet.id),
          }
        : prev,
    )
    if (selectedId === snippet.id) setSelectedId(null)
    try {
      await runServerTool('delete_snippet', { id: snippet.id })
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? err.message : 'Failed to delete snippet',
      )
    }
  }

  const openAssignOverlay = (snippetId: number) => {
    setOverlayQuery('')
    setOverlayIndex(0)
    setListFocusMode(false)
    setOverlay({ kind: 'assign', snippetId })
  }

  const openCaptureOverlay = () => {
    setCaptureBody('')
    setCaptureKind('thought')
    setCaptureTagQuery('')
    setCaptureTags(payload?.focusEntity ? [payload.focusEntity] : [])
    setOverlay({ kind: 'capture' })
  }

  const submitCapture = async () => {
    const body = captureBody.trim()
    if (!body || !app) return
    setCapturing(true)
    const people = captureTags
      .filter((t) => t.type === 'person')
      .map((t) => t.name)
    const projects = captureTags
      .filter((t) => t.type === 'project')
      .map((t) => t.name)
    const topics = captureTags
      .filter((t) => t.type === 'topic')
      .map((t) => t.name)
    const item: Record<string, unknown> = { body, kind: captureKind }
    if (people.length > 0) item.people = people
    if (projects.length > 0) item.projects = projects
    if (topics.length > 0) item.topics = topics

    try {
      const next = await runServerTool('capture_snippets', {
        items: [item],
        createMissing: true,
      })
      setOverlay(null)
      setCaptureBody('')
      if (next && payload) {
        const existingIds = new Set(payload.snippets.map((s) => s.id))
        setPayload({
          ...payload,
          snippets: [
            ...next.snippets.filter((s) => !existingIds.has(s.id)),
            ...payload.snippets,
          ],
          entities: next.entities.length > 0 ? next.entities : payload.entities,
        })
        setStatusMsg('Captured verbatim')
      } else if (next) {
        setPayload(next)
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Capture failed')
    } finally {
      setCapturing(false)
    }
  }

  const toggleDisplayMode = async () => {
    if (!app) return
    const targetMode =
      hostContext?.displayMode === 'fullscreen' ? 'inline' : 'fullscreen'
    pushLog('app→server', `requestDisplayMode → ${targetMode}`)
    try {
      const res = await app.requestDisplayMode({ mode: targetMode })
      setHostContext((prev) => ({ ...(prev ?? {}), displayMode: res.mode }))
    } catch (err) {
      setStatusMsg(
        err instanceof Error ? err.message : 'Display mode change failed',
      )
    }
  }

  const snippets = payload?.snippets ?? []
  const entities = payload?.entities ?? []
  const needle = filterText.trim().toLowerCase()
  const visibleSnippets = needle
    ? snippets.filter((s) => {
        if (s.body.toLowerCase().includes(needle)) return true
        return getSnippetTags(s).some((t) =>
          t.name.toLowerCase().includes(needle),
        )
      })
    : snippets

  const selectedSnippet =
    selectedId !== null
      ? (visibleSnippets.find((s) => s.id === selectedId) ?? null)
      : null

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (overlay) {
          event.preventDefault()
          setOverlay(null)
          return
        }
        if (filterText) {
          setFilterText('')
          return
        }
        if (selectedId !== null) setSelectedId(null)
        return
      }
      if (overlay || isEditableTarget(event.target)) return
      if (event.metaKey || event.ctrlKey || event.altKey) return

      if (event.key === 'c') {
        event.preventDefault()
        openCaptureOverlay()
        return
      }
      if (event.key === 'j' || event.key === 'ArrowDown') {
        if (visibleSnippets.length === 0) return
        event.preventDefault()
        const idx =
          selectedId !== null
            ? visibleSnippets.findIndex((s) => s.id === selectedId)
            : -1
        const next =
          visibleSnippets[Math.min(idx + 1, visibleSnippets.length - 1)]
        if (next) setSelectedId(next.id)
        return
      }
      if (event.key === 'k' || event.key === 'ArrowUp') {
        if (visibleSnippets.length === 0) return
        event.preventDefault()
        const idx =
          selectedId !== null
            ? visibleSnippets.findIndex((s) => s.id === selectedId)
            : 0
        const prev = visibleSnippets[Math.max(idx - 1, 0)]
        if (prev) setSelectedId(prev.id)
        return
      }
      if ((event.key === 'l' || event.key === 't') && selectedSnippet) {
        event.preventDefault()
        openAssignOverlay(selectedSnippet.id)
        return
      }
      if (
        event.key === 'r' &&
        selectedSnippet &&
        selectedSnippet.kind === 'thread'
      ) {
        event.preventDefault()
        void toggleThread(selectedSnippet)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  const canFullscreen =
    hostContext?.availableDisplayModes?.includes('fullscreen')
  const isFullscreen = hostContext?.displayMode === 'fullscreen'
  const overlaySnippet =
    overlay && overlay.kind !== 'capture'
      ? (snippets.find((s) => s.id === overlay.snippetId) ?? null)
      : null

  const scrollOverlayOptionIntoView = (index: number) => {
    requestAnimationFrame(() => {
      const btn = overlayListRef.current?.querySelector(
        `[data-opt-idx="${index}"]`,
      )
      if (btn instanceof HTMLElement) btn.scrollIntoView({ block: 'nearest' })
    })
  }

  if (error) {
    return (
      <div className="sb-root">
        <div className="sb-empty">
          MCP App connection error: {error.message}
        </div>
      </div>
    )
  }

  return (
    <div className={isFullscreen ? 'sb-root fullscreen' : 'sb-root inline'}>
      <header className="sb-header">
        <div className="sb-title-block">
          <TwinMindMark />
          <span className="sb-title">{payload?.title ?? 'Second Brain'}</span>
          {payload?.subtitle && (
            <span className="sb-subtitle">{payload.subtitle}</span>
          )}
        </div>
        <div className="sb-controls">
          <input
            className="sb-filter"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder="Filter…"
          />
          <button type="button" className="sb-btn" onClick={openCaptureOverlay}>
            + New
          </button>
          {canFullscreen && app && (
            <button
              type="button"
              className="sb-btn"
              onClick={() => void toggleDisplayMode()}
            >
              {isFullscreen ? 'Inline' : 'Expand'}
            </button>
          )}
        </div>
      </header>

      <div className="sb-scroll">
        {payload?.view === 'entities' ? (
          <div className="sb-entity-grid">
            {entities
              .filter((e) => !needle || e.name.toLowerCase().includes(needle))
              .map((entity) => {
                const tone = CHIP_STYLES[entity.type]
                return (
                  <button
                    key={`${entity.type}:${entity.id}`}
                    type="button"
                    className="sb-entity-card"
                    onClick={() =>
                      void pivotToEntity({
                        id: entity.id,
                        type: entity.type,
                        name: entity.name,
                        slug: entity.slug,
                      })
                    }
                  >
                    <span className="sb-entity-name">{entity.name}</span>
                    <span
                      className="sb-chip"
                      style={{ background: tone.bg, color: tone.fg }}
                    >
                      {entity.type} · {entity.count}
                    </span>
                  </button>
                )
              })}
          </div>
        ) : !isConnected && !payload ? (
          <div className="sb-empty">Connecting to host…</div>
        ) : visibleSnippets.length === 0 ? (
          <div className="sb-empty">No snippets in this view.</div>
        ) : (
          <div className="sb-list">
            {visibleSnippets.map((snippet) => {
              const isThread = snippet.kind === 'thread'
              const isResolved = isThread && snippet.status === 'resolved'
              const tags = getSnippetTags(snippet)
              const score = payload?.semanticScores?.[snippet.id]
              const isSelected = selectedId === snippet.id

              return (
                <div
                  key={snippet.id}
                  className={isSelected ? 'sb-row selected' : 'sb-row'}
                  onClick={() => setSelectedId(snippet.id)}
                >
                  <div className="sb-left">
                    {isThread ? (
                      <button
                        type="button"
                        className="sb-dot-btn"
                        disabled={busyId === snippet.id}
                        title={
                          isResolved ? 'Put back on radar' : 'Resolve thread'
                        }
                        onClick={(e) => {
                          e.stopPropagation()
                          void toggleThread(snippet)
                        }}
                      >
                        <span
                          className={isResolved ? 'sb-dot resolved' : 'sb-dot'}
                        />
                      </button>
                    ) : (
                      <span className="sb-dot-spacer" />
                    )}

                    <div
                      className={isResolved ? 'sb-body resolved' : 'sb-body'}
                    >
                      {parseInlineMarkdown(snippet.body).map((token, idx) => {
                        if (token.type === 'text')
                          return <span key={idx}>{token.text}</span>
                        if (token.type === 'link') {
                          return (
                            <a
                              key={idx}
                              href={token.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={token.url}
                              onClick={(e) => {
                                e.stopPropagation()
                                if (app) {
                                  e.preventDefault()
                                  void app.openLink({ url: token.url })
                                }
                              }}
                              className="sb-link"
                            >
                              {token.label}
                            </a>
                          )
                        }
                        if (token.type === 'bold')
                          return <strong key={idx}>{token.text}</strong>
                        if (token.type === 'italic')
                          return <em key={idx}>{token.text}</em>
                        if (token.type === 'strike') {
                          return (
                            <span
                              key={idx}
                              style={{ textDecoration: 'line-through' }}
                            >
                              {token.text}
                            </span>
                          )
                        }
                        return (
                          <code key={idx} className="sb-code">
                            {token.text}
                          </code>
                        )
                      })}
                      {snippet.createdAt ? (
                        <span className="sb-date">
                          {formatShortDate(snippet.createdAt)}
                        </span>
                      ) : null}
                    </div>
                  </div>

                  <div className="sb-right">
                    {typeof score === 'number' && (
                      <span className="sb-chip sb-chip-semantic">
                        {Math.round(score * 100)}%
                      </span>
                    )}
                    {snippet.kind === 'decision' && (
                      <button
                        type="button"
                        className="sb-chip sb-chip-clickable sb-chip-decision"
                        onClick={(e) => {
                          e.stopPropagation()
                          setSelectedId(snippet.id)
                          openAssignOverlay(snippet.id)
                        }}
                      >
                        decision
                      </button>
                    )}
                    {tags.map((tag) => {
                      const tone = CHIP_STYLES[tag.type]
                      return (
                        <button
                          key={`${tag.type}:${tag.id}`}
                          type="button"
                          className="sb-chip sb-chip-clickable"
                          style={{ background: tone.bg, color: tone.fg }}
                          onClick={(e) => {
                            e.stopPropagation()
                            setSelectedId(snippet.id)
                            if (e.altKey) {
                              void pivotToEntity(tag)
                            } else {
                              setOverlayQuery('')
                              setOverlayIndex(0)
                              setListFocusMode(false)
                              setCreateType(tag.type)
                              setOverlay({
                                kind: 'chip',
                                snippetId: snippet.id,
                                tag,
                              })
                            }
                          }}
                        >
                          {tag.name}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {protocolOpen && (
        <div className="sb-proto-log">
          {logs.length === 0 ? (
            <div className="sb-proto-line">Waiting for host events…</div>
          ) : (
            logs.map((entry) => (
              <div key={entry.id} className="sb-proto-line">
                <span className="sb-proto-dir">{entry.dir}</span>
                <span>{entry.summary}</span>
              </div>
            ))
          )}
        </div>
      )}

      <footer className="sb-footer">
        <button
          type="button"
          className="sb-proto-toggle"
          onClick={() => setProtocolOpen((v) => !v)}
        >
          {protocolOpen ? '▾' : '▸'} MCP Apps ({logs.length})
        </button>

        {selectedSnippet ? (
          <div className="sb-row-actions">
            <button
              type="button"
              className="sb-btn"
              onClick={() => openAssignOverlay(selectedSnippet.id)}
            >
              Assign (l)
            </button>
          </div>
        ) : (
          <span className="sb-status">
            {statusMsg ?? `${visibleSnippets.length} shown`}
          </span>
        )}
      </footer>

      {overlay?.kind === 'capture' && (
        <div className="sb-backdrop" onClick={() => setOverlay(null)}>
          <div className="sb-modal" onClick={(e) => e.stopPropagation()}>
            <div className="sb-modal-head">
              <span className="sb-modal-title">New capture</span>
              <button
                type="button"
                className="sb-btn"
                onClick={() => setOverlay(null)}
              >
                Esc
              </button>
            </div>
            <textarea
              ref={captureAreaRef}
              className="sb-textarea"
              value={captureBody}
              onChange={(e) => setCaptureBody(e.target.value)}
              placeholder="Capture verbatim thought, decision, or active thread…"
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.stopPropagation()
                  setOverlay(null)
                } else if (
                  e.key === 'Enter' &&
                  (e.metaKey || e.ctrlKey || !e.shiftKey)
                ) {
                  e.preventDefault()
                  void submitCapture()
                }
              }}
            />
            <div className="sb-modal-bar">
              <div className="sb-pills">
                {(['thought', 'decision', 'thread'] as const).map((k) => (
                  <button
                    key={k}
                    type="button"
                    className={captureKind === k ? 'sb-pill active' : 'sb-pill'}
                    onClick={() => setCaptureKind(k)}
                  >
                    {k}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="sb-btn sb-btn-primary"
                disabled={capturing || !captureBody.trim()}
                onClick={() => void submitCapture()}
              >
                {capturing ? 'Saving…' : 'Capture'}
              </button>
            </div>
            <div className="sb-tag-picker">
              <div className="sb-pills">
                {captureTags.map((tag) => {
                  const tone = CHIP_STYLES[tag.type]
                  return (
                    <button
                      key={`${tag.type}:${tag.id}`}
                      type="button"
                      className="sb-chip sb-chip-clickable"
                      style={{ background: tone.bg, color: tone.fg }}
                      onClick={() =>
                        setCaptureTags((prev) =>
                          prev.filter(
                            (t) => !(t.type === tag.type && t.id === tag.id),
                          ),
                        )
                      }
                    >
                      {tag.name} ×
                    </button>
                  )
                })}
                <input
                  className="sb-inline-input"
                  value={captureTagQuery}
                  onChange={(e) => setCaptureTagQuery(e.target.value)}
                  placeholder="+ Add label (optional)…"
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && captureTagQuery.trim()) {
                      e.preventDefault()
                      const match = rankEntities(entities, captureTagQuery)[0]
                      if (
                        match &&
                        !captureTags.some(
                          (t) => t.type === match.type && t.id === match.id,
                        )
                      ) {
                        setCaptureTags((prev) => [
                          ...prev,
                          {
                            id: match.id,
                            type: match.type,
                            name: match.name,
                            slug: match.slug,
                          },
                        ])
                      }
                      setCaptureTagQuery('')
                    }
                  }}
                />
              </div>
              {captureTagQuery.trim() && (
                <div className="sb-suggest-row">
                  {rankEntities(entities, captureTagQuery)
                    .filter(
                      (e) =>
                        !captureTags.some(
                          (t) => t.type === e.type && t.id === e.id,
                        ),
                    )
                    .slice(0, 6)
                    .map((e) => (
                      <button
                        key={`${e.type}:${e.id}`}
                        type="button"
                        className="sb-pill"
                        onClick={() => {
                          setCaptureTags((prev) => [
                            ...prev,
                            {
                              id: e.id,
                              type: e.type,
                              name: e.name,
                              slug: e.slug,
                            },
                          ])
                          setCaptureTagQuery('')
                        }}
                      >
                        + {e.name}
                      </button>
                    ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {overlay?.kind === 'assign' &&
        overlaySnippet &&
        (() => {
          const currentTags = getSnippetTags(overlaySnippet)
          const attached = new Set(currentTags.map((t) => `${t.type}:${t.id}`))
          const trimmed = overlayQuery.trim()
          const lowerQ = trimmed.toLowerCase()
          const exactEntity = entities.some(
            (e) => e.name.toLowerCase() === lowerQ || e.slug === lowerQ,
          )

          const kindMatches: AssignOption[] = KIND_OPTIONS.filter(
            (k) =>
              !lowerQ ||
              k.value.includes(lowerQ) ||
              k.label.toLowerCase().includes(lowerQ) ||
              'kind'.startsWith(lowerQ),
          ).map((k) => ({
            key: `kind:${k.value}`,
            optionType: 'kind',
            kindValue: k.value,
            label: k.label,
            badge: 'Kind',
            active: overlaySnippet.kind === k.value,
          }))

          const rankedEntities = rankEntities(entities, overlayQuery)
          const sortedEntities = trimmed
            ? rankedEntities
            : [...rankedEntities].sort((a, b) => {
                const aOn = attached.has(`${a.type}:${a.id}`) ? 1 : 0
                const bOn = attached.has(`${b.type}:${b.id}`) ? 1 : 0
                if (aOn !== bOn) return bOn - aOn
                return b.count - a.count || a.name.localeCompare(b.name)
              })

          const entityOptions: AssignOption[] = sortedEntities
            .slice(0, 24)
            .map((entity) => ({
              key: `${entity.type}:${entity.id}`,
              optionType: 'entity',
              entity,
              label: entity.name,
              badge: TYPE_LABELS[entity.type],
              active: attached.has(`${entity.type}:${entity.id}`),
            }))

          // When typing, show matching kinds right alongside matching entities; when empty, show active/top mixed entities + kinds
          const options: AssignOption[] = trimmed
            ? [...kindMatches, ...entityOptions]
            : [
                ...entityOptions.slice(0, 12),
                ...kindMatches,
                ...entityOptions.slice(12),
              ]

          const idx =
            options.length > 0 ? Math.min(overlayIndex, options.length - 1) : 0

          const activateOption = (
            opt: AssignOption,
            keepListFocus: boolean,
          ) => {
            if (opt.optionType === 'kind') {
              void changeKindOnSnippet(overlaySnippet, opt.kindValue, true)
              if (!keepListFocus) {
                setOverlayQuery('')
                setOverlayIndex(0)
                overlayInputRef.current?.focus()
              }
            } else {
              void toggleTagOnSnippet(overlaySnippet, opt.entity, keepListFocus)
            }
          }

          return (
            <div className="sb-backdrop" onClick={() => setOverlay(null)}>
              <div
                className="sb-modal sb-modal-sm"
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation()
                    setOverlay(null)
                    return
                  }
                  if (e.key === 'ArrowDown') {
                    e.preventDefault()
                    const next = Math.min(
                      idx + 1,
                      Math.max(options.length - 1, 0),
                    )
                    setListFocusMode(true)
                    setOverlayIndex(next)
                    scrollOverlayOptionIntoView(next)
                    return
                  }
                  if (e.key === 'ArrowUp') {
                    e.preventDefault()
                    if (idx === 0) {
                      setListFocusMode(false)
                      overlayInputRef.current?.focus()
                    } else {
                      const prev = Math.max(idx - 1, 0)
                      setListFocusMode(true)
                      setOverlayIndex(prev)
                      scrollOverlayOptionIntoView(prev)
                    }
                    return
                  }
                  if (e.key === 'Backspace' && listFocusMode) {
                    e.preventDefault()
                    setListFocusMode(false)
                    setOverlayQuery('')
                    setOverlayIndex(0)
                    overlayInputRef.current?.focus()
                    return
                  }
                  if (e.key === ' ' && (listFocusMode || !overlayQuery)) {
                    e.preventDefault()
                    const pick = options[idx]
                    if (pick) activateOption(pick, true)
                    return
                  }
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    const pick = options[idx]
                    if (pick) activateOption(pick, listFocusMode)
                    else if (trimmed) {
                      void toggleTagOnSnippet(
                        overlaySnippet,
                        { type: createType, name: trimmed },
                        false,
                      )
                    }
                    return
                  }
                  if (
                    listFocusMode &&
                    e.key.length === 1 &&
                    !e.metaKey &&
                    !e.ctrlKey &&
                    !e.altKey
                  ) {
                    setListFocusMode(false)
                    overlayInputRef.current?.focus()
                  }
                }}
              >
                <input
                  ref={overlayInputRef}
                  className="sb-modal-search"
                  value={overlayQuery}
                  onFocus={() => setListFocusMode(false)}
                  onChange={(e) => {
                    setOverlayQuery(e.target.value)
                    setOverlayIndex(0)
                    setListFocusMode(false)
                  }}
                  placeholder="Assign person, project, topic, or kind…"
                />
                <div ref={overlayListRef} className="sb-modal-list">
                  {options.map((opt, i) => {
                    const tone =
                      opt.optionType === 'entity'
                        ? CHIP_STYLES[opt.entity.type]
                        : {
                            bg: 'var(--sb-decision-bg)',
                            fg: 'var(--sb-decision-fg)',
                          }
                    return (
                      <button
                        key={opt.key}
                        data-opt-idx={i}
                        type="button"
                        className={
                          i === idx ? 'sb-check-row active' : 'sb-check-row'
                        }
                        onMouseEnter={() => setOverlayIndex(i)}
                        onClick={() => activateOption(opt, listFocusMode)}
                      >
                        <span className="sb-check-left">
                          <span
                            className={
                              opt.optionType === 'kind'
                                ? opt.active
                                  ? 'sb-box radio checked'
                                  : 'sb-box radio'
                                : opt.active
                                  ? 'sb-box checked'
                                  : 'sb-box'
                            }
                          >
                            {opt.active ? '✓' : ''}
                          </span>
                          <span
                            className={
                              opt.active
                                ? 'sb-check-name bold'
                                : 'sb-check-name'
                            }
                          >
                            {opt.label}
                          </span>
                        </span>
                        <span
                          className="sb-chip"
                          style={{ background: tone.bg, color: tone.fg }}
                        >
                          {opt.badge}
                        </span>
                      </button>
                    )
                  })}
                  {trimmed &&
                    !exactEntity &&
                    !KIND_OPTIONS.some((k) => k.value === lowerQ) && (
                      <div className="sb-create-row">
                        <div className="sb-pills">
                          {ENTITY_TYPES.map((t) => (
                            <button
                              key={t}
                              type="button"
                              className={
                                createType === t ? 'sb-pill active' : 'sb-pill'
                              }
                              onClick={() => setCreateType(t)}
                            >
                              {TYPE_LABELS[t]}
                            </button>
                          ))}
                        </div>
                        <button
                          type="button"
                          className="sb-btn"
                          onClick={() =>
                            void toggleTagOnSnippet(
                              overlaySnippet,
                              { type: createType, name: trimmed },
                              false,
                            )
                          }
                        >
                          + Create {createType}: &quot;{trimmed}&quot;
                        </button>
                      </div>
                    )}
                </div>
                <div className="sb-modal-foot">
                  <button
                    type="button"
                    className="sb-text-danger"
                    onClick={() => void deleteSnippet(overlaySnippet)}
                  >
                    Delete
                  </button>
                  <span>↑↓ · Enter/Space · ⌫ search</span>
                  <button
                    type="button"
                    className="sb-btn"
                    onClick={() => setOverlay(null)}
                  >
                    Done
                  </button>
                </div>
              </div>
            </div>
          )
        })()}

      {overlay?.kind === 'chip' &&
        overlaySnippet &&
        (() => {
          const sourceTag = overlay.tag
          const trimmed = overlayQuery.trim()
          const exactEntity = entities.some(
            (e) =>
              e.name.toLowerCase() === trimmed.toLowerCase() ||
              e.slug === trimmed.toLowerCase(),
          )
          const ranked = rankEntities(entities, overlayQuery).filter(
            (e) => !(e.type === sourceTag.type && e.id === sourceTag.id),
          )
          const candidates = (
            trimmed
              ? ranked
              : [...ranked].sort(
                  (a, b) =>
                    (a.type === sourceTag.type ? 0 : 1) -
                      (b.type === sourceTag.type ? 0 : 1) ||
                    b.count - a.count ||
                    a.name.localeCompare(b.name),
                )
          ).slice(0, 16)
          const idx =
            candidates.length > 0
              ? Math.min(overlayIndex, candidates.length - 1)
              : 0

          return (
            <div className="sb-backdrop" onClick={() => setOverlay(null)}>
              <div
                className="sb-modal sb-modal-sm"
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    e.stopPropagation()
                    setOverlay(null)
                  } else if (e.key === 'ArrowDown') {
                    e.preventDefault()
                    const next = Math.min(
                      idx + 1,
                      Math.max(candidates.length - 1, 0),
                    )
                    setOverlayIndex(next)
                    scrollOverlayOptionIntoView(next)
                  } else if (e.key === 'ArrowUp') {
                    e.preventDefault()
                    const prev = Math.max(idx - 1, 0)
                    setOverlayIndex(prev)
                    scrollOverlayOptionIntoView(prev)
                  } else if (e.key === 'Enter') {
                    e.preventDefault()
                    const pick = candidates[idx]
                    if (pick)
                      void moveChipOnSnippet(overlaySnippet, sourceTag, pick)
                    else if (trimmed) {
                      void moveChipOnSnippet(overlaySnippet, sourceTag, {
                        type: createType,
                        name: trimmed,
                      })
                    }
                  }
                }}
              >
                <input
                  ref={overlayInputRef}
                  className="sb-modal-search"
                  value={overlayQuery}
                  onChange={(e) => {
                    setOverlayQuery(e.target.value)
                    setOverlayIndex(0)
                  }}
                  placeholder={`Move ${sourceTag.name} to any person, project, topic…`}
                />
                <div ref={overlayListRef} className="sb-modal-list">
                  {candidates.map((entity, i) => {
                    const tone = CHIP_STYLES[entity.type]
                    return (
                      <div
                        key={`${entity.type}:${entity.id}`}
                        data-opt-idx={i}
                        className={
                          i === idx ? 'sb-check-row active' : 'sb-check-row'
                        }
                        onMouseEnter={() => setOverlayIndex(i)}
                      >
                        <button
                          type="button"
                          className="sb-move-btn"
                          onClick={() =>
                            void moveChipOnSnippet(
                              overlaySnippet,
                              sourceTag,
                              entity,
                            )
                          }
                        >
                          <span className="sb-dim">Move to</span>
                          <span className="sb-check-name bold">
                            {entity.name}
                          </span>
                          <span
                            className="sb-chip"
                            style={{ background: tone.bg, color: tone.fg }}
                          >
                            {TYPE_LABELS[entity.type]}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="sb-btn"
                          onClick={() => {
                            void toggleTagOnSnippet(
                              overlaySnippet,
                              entity,
                              false,
                            )
                            setOverlay(null)
                          }}
                        >
                          + Add
                        </button>
                      </div>
                    )
                  })}
                  {trimmed && !exactEntity && (
                    <div className="sb-create-row">
                      <div className="sb-pills">
                        {ENTITY_TYPES.map((t) => (
                          <button
                            key={t}
                            type="button"
                            className={
                              createType === t ? 'sb-pill active' : 'sb-pill'
                            }
                            onClick={() => setCreateType(t)}
                          >
                            {TYPE_LABELS[t]}
                          </button>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="sb-btn"
                        onClick={() =>
                          void moveChipOnSnippet(overlaySnippet, sourceTag, {
                            type: createType,
                            name: trimmed,
                          })
                        }
                      >
                        Move to new {createType}: &quot;{trimmed}&quot;
                      </button>
                    </div>
                  )}
                </div>
                <div className="sb-chip-actions">
                  <button
                    type="button"
                    className="sb-menu-item danger"
                    onClick={() => {
                      void toggleTagOnSnippet(overlaySnippet, sourceTag, false)
                      setOverlay(null)
                    }}
                  >
                    Remove {sourceTag.name}
                  </button>
                  <button
                    type="button"
                    className="sb-menu-item"
                    onClick={() => void pivotToEntity(sourceTag)}
                  >
                    <span>Open context: {sourceTag.name}</span>
                    <span>&gt;</span>
                  </button>
                </div>
              </div>
            </div>
          )
        })()}
    </div>
  )
}
