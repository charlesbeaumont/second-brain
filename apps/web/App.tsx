import { useEffect, useRef, useState, type MouseEvent } from 'react'
import {
  ArrowLeft,
  CircleHelp,
  RefreshCw,
  SlidersHorizontal,
} from 'lucide-react'
import { Provider, styled, useClient, useQuery, type BasedClient } from '@based'
import {
  buildEntityDirectory,
  CLUSTER_MODES,
  clusterSnippets,
  filterSnippets,
  parseSearchInput,
  sliceDateWindow,
  startOfLocalDay,
  type ClusterMode,
  type EntitySummary,
  type EntityTag,
  type SnippetView,
} from '../../packages/core/brain-view.js'
import {
  SNIPPET_KINDS,
  type EntityType,
  type ProjectScope,
  type ProjectStatus,
  type SnippetKind,
  type ThreadStatus,
} from '../../packages/core/entities.js'
import {
  applyChange,
  describeChange,
  invertChange,
  toUpdatePayload,
  type SnippetChange,
  type TagRef,
} from '../../packages/core/snippet-change.js'
import { THEME_PRESETS } from '../../packages/core/themes.js'
import { returnToDraft } from './capture-draft.js'
import { CapturePopover, type DraftTag } from './CapturePopover.js'
import { CommandMenu, type Command, type CommandGroup } from './CommandMenu.js'
import { useOffline, withSyncTimeout } from './connection.js'
import { ClusterTabs, MODE_META, SearchBar } from './FilterHeader.js'
import { EntityPickerView } from './EntityPickerView.js'
import { ManagePopover } from './ManagePopover.js'
import {
  loadMruTags,
  mruTagKey,
  recordMruTags,
  type MruTagMap,
} from './mru-store.js'
import { ShortcutsPopover } from './ShortcutsPopover.js'
import { SnippetRow, type ActivePopover } from './SnippetRow.js'
import {
  applyThemeToDocument,
  loadThemePreference,
  parseThemePreference,
  resolveActiveTheme,
  saveThemePreference,
  type ThemePreference,
} from './theme-store.js'

type OptimisticPatch = Partial<SnippetView> & { deleted?: boolean }

type UndoEntry = {
  snippetId: number
  change: SnippetChange
  inverse: SnippetChange
  saved: Promise<boolean>
}

type Notice = { text: string; canUndo: boolean }

const MAX_UNDO = 50
const NOTICE_MS = 6000

const PLURAL_ENTITY: Record<EntityType, string> = {
  person: 'People',
  project: 'Projects',
  topic: 'Topics',
}

type TauriWindowApi = {
  startDragging: () => Promise<void>
  toggleMaximize: () => Promise<void>
}

const getTauriWindow = (): TauriWindowApi | null => {
  if (typeof window === 'undefined') return null
  const tauri = (
    window as unknown as {
      __TAURI__?: { window?: { getCurrentWindow?: () => TauriWindowApi } }
    }
  ).__TAURI__
  return tauri?.window?.getCurrentWindow?.() ?? null
}

const handleWindowBorderMouseDown = (event: MouseEvent<HTMLElement>) => {
  if (event.button !== 0 || event.target !== event.currentTarget) return
  const win = getTauriWindow()
  if (!win) return
  if (event.detail === 2) {
    event.preventDefault()
    void win.toggleMaximize()
  } else if (event.detail === 1) {
    void win.startDragging()
  }
}

const scrollElementIntoSafeViewport = (
  el: HTMLElement,
  topClearance: number,
  bottomClearance: number,
) => {
  const rect = el.getBoundingClientRect()
  const safeBottom = window.innerHeight - bottomClearance
  if (rect.top < topClearance) {
    window.scrollTo(0, Math.max(0, window.scrollY + (rect.top - topClearance)))
  } else if (rect.bottom > safeBottom) {
    window.scrollTo(0, Math.max(0, window.scrollY + (rect.bottom - safeBottom)))
  }
}

const isEditableElement = (target: EventTarget | null): boolean => {
  if (!(target instanceof HTMLElement)) return false
  const tag = target.tagName
  return (
    tag === 'INPUT' ||
    tag === 'TEXTAREA' ||
    tag === 'SELECT' ||
    target.isContentEditable
  )
}

// The label popover keeps its empty filter field focused while labels are
// toggled, so undo there means the last label, not the text
const hasOwnUndo = (target: EventTarget | null): boolean =>
  isEditableElement(target) &&
  !(
    target instanceof HTMLInputElement &&
    target.value === '' &&
    target.closest('[data-label-popover]')
  )

export const BrainApp = () => {
  const client = useClient()
  const offline = useOffline()
  const { data } = useQuery((based) => ({
    snippets: based.query('snippets'),
    entities: based.query('entities'),
  }))

  const [clusterMode, setClusterMode] = useState<ClusterMode>('date')
  const [rawQuery, setRawQuery] = useState('')
  const [pinnedTags, setPinnedTags] = useState<EntityTag[]>([])
  const [selectedEntity, setSelectedEntity] = useState<EntityTag | null>(null)
  const [showExpandedAll, setShowExpandedAll] = useState(false)
  const [daysVisible, setDaysVisible] = useState(30)
  const [captureOpen, setCaptureOpen] = useState(false)
  const [captureKey, setCaptureKey] = useState(0)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [manageOpen, setManageOpen] = useState(false)
  const [shortcutsOpen, setShortcutsOpen] = useState(false)
  const [commandsOpen, setCommandsOpen] = useState(false)
  const [focusedId, setFocusedId] = useState<number | null>(null)
  const [focusedDirectoryIndex, setFocusedDirectoryIndex] = useState(0)
  const [confirmEmptyLogbook, setConfirmEmptyLogbook] = useState(false)
  const [pinnedThreadStatus, setPinnedThreadStatus] = useState<
    Record<number, ThreadStatus>
  >({})
  const [retainedIds, setRetainedIds] = useState<number[]>([])
  const [activePopover, setActivePopover] = useState<ActivePopover>(null)
  const [optimistic, setOptimistic] = useState<Record<number, OptimisticPatch>>(
    {},
  )
  const [semanticHits, setSemanticHits] = useState<
    Array<{ id: number; score: number }>
  >([])
  const [semanticLoading, setSemanticLoading] = useState(false)
  const [backfilling, setBackfilling] = useState(false)
  const [syncStatus, setSyncStatus] = useState<{
    enabled: boolean
    cloudUrl: string | null
    hasEncryptionKey: boolean
    hasOpenRouterKey: boolean
    lastPulledSeq: number
    totalOps: number
    files: number
    bytes: number
  } | null>(null)
  const [syncing, setSyncing] = useState(false)
  const [syncError, setSyncError] = useState<string | null>(null)
  const lastPointerRef = useRef<{ x: number; y: number } | null>(null)
  const keyboardNavRef = useRef(false)
  const optimisticSeqRef = useRef<Record<number, number>>({})
  const settledSeqRef = useRef<Record<number, number>>({})
  const lastFocusSyncRef = useRef(0)
  const syncingRef = useRef(false)
  const undoStackRef = useRef<UndoEntry[]>([])

  useEffect(() => {
    if (!notice) return
    const timer = setTimeout(() => setNotice(null), NOTICE_MS)
    return () => clearTimeout(timer)
  }, [notice])

  const [themePref, setThemePref] = useState<ThemePreference>(() =>
    loadThemePreference(),
  )
  const [mruTags, setMruTags] = useState<MruTagMap>(() => loadMruTags())
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-color-scheme: dark)').matches
      : false,
  )

  const activeTheme = resolveActiveTheme(themePref, systemDark)

  useEffect(() => {
    applyThemeToDocument(activeTheme)
  }, [activeTheme])

  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof window.matchMedia !== 'function'
    )
      return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = (event: MediaQueryListEvent) =>
      setSystemDark(event.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  const applySyncedPrefs = (prefs: Record<string, unknown> | undefined) => {
    if (!prefs || !('theme' in prefs)) return
    const parsed = parseThemePreference(prefs.theme)
    if (!parsed) return
    setThemePref(parsed)
    saveThemePreference(parsed)
  }

  const updateThemePreference = (next: ThemePreference) => {
    setThemePref(next)
    saveThemePreference(next)
    void client
      .call('sync-oplog', {
        action: 'pref-set',
        prefKey: 'theme',
        prefValue: next,
      })
      .catch(() => {})
  }

  const triggerSync = (force: boolean) => {
    if (syncingRef.current || !client.connected) return
    const nowMs = Date.now()
    if (!force && nowMs - lastFocusSyncRef.current < 5_000) return
    lastFocusSyncRef.current = nowMs
    syncingRef.current = true
    setSyncing(true)
    void withSyncTimeout(client.call('sync-oplog', { action: 'sync' }))
      .then((res) => {
        const tooLarge =
          'cloud' in res && res.cloud && 'tooLarge' in res.cloud
            ? res.cloud.tooLarge
            : 0
        setSyncError(tooLarge > 0 ? `${tooLarge} too large to sync` : null)
        applySyncedPrefs(
          'prefs' in res
            ? (res.prefs as Record<string, unknown> | undefined)
            : undefined,
        )
        setSyncStatus({
          enabled: res.enabled,
          cloudUrl: res.cloudUrl,
          hasEncryptionKey: res.hasEncryptionKey,
          hasOpenRouterKey: res.hasOpenRouterKey,
          lastPulledSeq: res.lastPulledSeq,
          totalOps: res.totalOps,
          files: res.files.length,
          bytes: res.totalBytes,
        })
      })
      .catch((err) => {
        console.warn('sync-oplog failed', err)
        setSyncError(err instanceof Error ? err.message : String(err))
      })
      .finally(() => {
        syncingRef.current = false
        setSyncing(false)
      })
  }

  useEffect(() => {
    if (typeof window === 'undefined') return
    const onFocus = () => triggerSync(false)
    const onVisibility = () => {
      if (document.visibilityState === 'visible') triggerSync(false)
    }
    window.addEventListener('focus', onFocus)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('focus', onFocus)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [client])

  useEffect(() => {
    if (!manageOpen) {
      setSyncError(null)
      return
    }
    void client
      .call('sync-oplog', { action: 'status' })
      .then((res) =>
        setSyncStatus({
          enabled: res.enabled,
          cloudUrl: res.cloudUrl,
          hasEncryptionKey: res.hasEncryptionKey,
          hasOpenRouterKey: res.hasOpenRouterKey,
          lastPulledSeq: res.lastPulledSeq,
          totalOps: res.totalOps,
          files: res.files.length,
          bytes: res.totalBytes,
        }),
      )
      .catch(() => {})
  }, [client, manageOpen])

  const searchInputRef = useRef<HTMLInputElement>(null)
  const headerRef = useRef<HTMLElement>(null)
  const directoryGridRef = useRef<HTMLDivElement>(null)
  const [headerHeight, setHeaderHeight] = useState(110)
  const [scrolled, setScrolled] = useState(false)
  const [today, setToday] = useState(() => startOfLocalDay(Date.now()))

  useEffect(() => {
    const refresh = () => setToday(startOfLocalDay(Date.now()))
    const timer = window.setInterval(refresh, 60_000)
    window.addEventListener('focus', refresh)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    const el = headerRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const update = () =>
      setHeaderHeight(
        Math.max(0, Math.floor(el.getBoundingClientRect().height) - 1),
      )
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [selectedEntity, pinnedTags.length])

  // Clear settled optimistic patches ONLY after Based's live query delivers fresh data
  // (prevents select -> deselect -> select flicker between RPC resolve and WS push).
  useEffect(() => {
    if (!data?.snippets) return
    setOptimistic((prev) => {
      let changed = false
      const next = { ...prev }
      for (const idStr of Object.keys(prev)) {
        const id = Number(idStr)
        if (
          settledSeqRef.current[id] !== undefined &&
          settledSeqRef.current[id] === optimisticSeqRef.current[id]
        ) {
          delete next[id]
          changed = true
        }
      }
      return changed ? next : prev
    })
  }, [data?.snippets])

  const serverSnippets: SnippetView[] = (data?.snippets ?? []).map((s) => ({
    id: s.id,
    body: s.body,
    kind: s.kind ?? 'thought',
    status: s.status ?? 'open',
    resolvedAt: s.resolvedAt ?? null,
    archivedAt: s.archivedAt ?? null,
    unassigned: Boolean(s.unassigned),
    createdAt: s.createdAt ?? null,
    updatedAt: s.updatedAt ?? null,
    people: s.people,
    projects: s.projects,
    topics: s.topics,
  }))

  const snippets: SnippetView[] = []
  for (const snippet of serverSnippets) {
    const patch = optimistic[snippet.id]
    if (patch?.deleted) continue
    snippets.push(patch ? { ...snippet, ...patch } : snippet)
  }

  const allEntities: EntitySummary[] = []
  if (data?.entities) {
    for (const p of data.entities.people) {
      allEntities.push({
        id: p.id,
        type: 'person',
        name: p.name,
        slug: p.slug,
        role: p.role,
        archivedAt: p.archivedAt || null,
        updatedAt: p.updatedAt,
        count: p.snippets.count,
      })
    }
    for (const p of data.entities.projects) {
      allEntities.push({
        id: p.id,
        type: 'project',
        name: p.name,
        slug: p.slug,
        scope: p.scope,
        status: p.status,
        description: p.description,
        archivedAt: p.archivedAt || null,
        updatedAt: p.updatedAt,
        count: p.snippets.count,
      })
    }
    for (const t of data.entities.topics) {
      allEntities.push({
        id: t.id,
        type: 'topic',
        name: t.name,
        slug: t.slug,
        scope: t.scope,
        description: t.description,
        archivedAt: t.archivedAt || null,
        updatedAt: t.updatedAt,
        count: t.snippets.count,
      })
    }
  }

  const now = Date.now()
  const openThreadCount = snippets.filter(
    (s) => !s.archivedAt && s.kind === 'thread' && s.status === 'open',
  ).length
  const inboxCount = snippets.filter(
    (s) => !s.archivedAt && s.unassigned,
  ).length
  const archivedSnippets = snippets.filter((s) => Boolean(s.archivedAt))

  const parsedSearch = parseSearchInput(rawQuery)
  const searchQuery = parsedSearch.textQuery
  const embeddedCount = data?.entities?.embeddedCount?.count ?? 0

  useEffect(() => {
    const q = searchQuery.trim()
    if (q.length < 3 || embeddedCount === 0) {
      setSemanticHits([])
      setSemanticLoading(false)
      return
    }
    let cancelled = false
    setSemanticLoading(true)
    const timer = setTimeout(() => {
      void client
        .call('semantic-search', { q, limit: 25 })
        .then((res) => {
          if (!cancelled) {
            setSemanticHits(res.results)
            setSemanticLoading(false)
          }
        })
        .catch((err) => {
          console.warn('semantic-search failed', err)
          if (!cancelled) {
            setSemanticHits([])
            setSemanticLoading(false)
          }
        })
    }, 240)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [client, searchQuery, embeddedCount])

  const entityMode: EntityType | null =
    clusterMode === 'person' ||
    clusterMode === 'project' ||
    clusterMode === 'topic'
      ? clusterMode
      : null

  const directoryItems =
    entityMode !== null
      ? buildEntityDirectory(allEntities, snippets, entityMode, searchQuery)
      : []

  const showDirectory =
    entityMode !== null &&
    selectedEntity === null &&
    !showExpandedAll &&
    pinnedTags.length === 0 &&
    (searchQuery.length === 0 || directoryItems.length > 0)

  const retainedIdSet = new Set(retainedIds)

  // A row keeps the place its labels gave it until the label list closes
  const openedAs =
    activePopover?.kind === 'chip' ? activePopover.openedAs : null
  const placedSnippets = openedAs
    ? snippets.map((s) =>
        s.id === openedAs.id
          ? {
              ...s,
              people: openedAs.people,
              projects: openedAs.projects,
              topics: openedAs.topics,
              unassigned: openedAs.unassigned,
            }
          : s,
      )
    : snippets

  const filtered = filterSnippets(placedSnippets, {
    clusterMode,
    searchQuery,
    pinnedTags,
    selectedEntity,
    retainedIds: retainedIdSet,
  })

  const applyDateWindow =
    clusterMode === 'date' &&
    !searchQuery &&
    pinnedTags.length === 0 &&
    selectedEntity === null

  const dateSlice = applyDateWindow
    ? sliceDateWindow(filtered, daysVisible, now)
    : { visible: filtered, remainingCount: 0, nextDaysStep: daysVisible + 60 }

  const exactIds = new Set(filtered.map((s) => s.id))
  const semanticScoreById = new Map<number, number>()
  const semanticExtraSnippets: SnippetView[] = []
  if (
    searchQuery.trim().length >= 3 &&
    semanticHits.length > 0 &&
    !showDirectory
  ) {
    const byId = new Map(placedSnippets.map((s) => [s.id, s]))
    const candidateSnippets: SnippetView[] = []
    for (const hit of semanticHits) {
      if (exactIds.has(hit.id)) continue
      semanticScoreById.set(hit.id, hit.score)
      const row = byId.get(hit.id)
      if (row) candidateSnippets.push(row)
    }
    const filteredSemantic = filterSnippets(candidateSnippets, {
      clusterMode,
      searchQuery: '',
      pinnedTags,
      selectedEntity,
    })
    for (const row of filteredSemantic) semanticExtraSnippets.push(row)
  }

  const combinedSnippets =
    semanticExtraSnippets.length > 0
      ? [...dateSlice.visible, ...semanticExtraSnippets]
      : dateSlice.visible

  const pinnedThreadMap = new Map<number, ThreadStatus>(
    Object.entries(pinnedThreadStatus).map(([k, v]) => [Number(k), v]),
  )

  const clusters = showDirectory
    ? []
    : clusterSnippets(
        combinedSnippets,
        selectedEntity ? 'date' : clusterMode,
        now,
        pinnedThreadMap,
        retainedIdSet,
      )

  const popoverGroupKey =
    (activePopover?.kind === 'chip' && activePopover.groupKey) ||
    clusters.find((group) =>
      group.items.some((i) => i.id === activePopover?.snippetId),
    )?.key

  const orderedVisibleIds = [
    ...new Set(clusters.flatMap((group) => group.items.map((i) => i.id))),
  ]

  const pinTag = (tag: EntityTag) => {
    setPinnedTags((prev) =>
      prev.some((t) => t.type === tag.type && t.id === tag.id)
        ? prev
        : [...prev, tag],
    )
  }

  const unpinTag = (tag: EntityTag) => {
    setPinnedTags((prev) =>
      prev.filter((t) => !(t.type === tag.type && t.id === tag.id)),
    )
  }

  const switchMode = (mode: ClusterMode) => {
    setClusterMode(mode)
    setSelectedEntity(null)
    setShowExpandedAll(false)
    setFocusedDirectoryIndex(0)
    setConfirmEmptyLogbook(false)
    setPinnedThreadStatus({})
    setRetainedIds([])
    if (mode === 'date') setDaysVisible(30)
  }

  const retainInCurrentView = (id: number) => {
    setRetainedIds((prev) => (prev.includes(id) ? prev : [...prev, id]))
  }

  const getDirectoryColumns = (): number => {
    const grid = directoryGridRef.current
    if (!grid) return 1
    const cols = getComputedStyle(grid)
      .gridTemplateColumns.split(' ')
      .filter(Boolean).length
    return Math.max(1, cols)
  }

  const focusDirectoryByKeyboard = (nextIdx: number) => {
    keyboardNavRef.current = true
    setFocusedDirectoryIndex(nextIdx)
    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-directory-index="${nextIdx}"]`)
      if (el instanceof HTMLElement) {
        const headerBottom =
          headerRef.current?.getBoundingClientRect().bottom ?? headerHeight
        scrollElementIntoSafeViewport(el, headerBottom + 16, 60)
      }
    })
  }

  const handleDirectoryPointerMove = (idx: number, x: number, y: number) => {
    const prev = lastPointerRef.current
    if (prev && prev.x === x && prev.y === y) return
    lastPointerRef.current = { x, y }
    keyboardNavRef.current = false
    if (focusedDirectoryIndex !== idx) setFocusedDirectoryIndex(idx)
  }

  const focusRowByKeyboard = (nextId: number) => {
    keyboardNavRef.current = true
    setFocusedId(nextId)
    const scrollToEl = () => {
      const el = document.querySelector(`[data-snippet-id="${nextId}"]`)
      if (el instanceof HTMLElement) {
        const headerBottom =
          headerRef.current?.getBoundingClientRect().bottom ?? headerHeight
        scrollElementIntoSafeViewport(el, headerBottom + 56, 60)
      }
    }
    scrollToEl()
    requestAnimationFrame(scrollToEl)
  }

  const handleRowPointerMove = (snippetId: number, x: number, y: number) => {
    const prev = lastPointerRef.current
    if (prev && prev.x === x && prev.y === y) return
    lastPointerRef.current = { x, y }
    keyboardNavRef.current = false
    if (focusedId !== snippetId) setFocusedId(snippetId)
  }

  const clearOptimistic = (id: number, seq?: number) => {
    if (seq !== undefined && optimisticSeqRef.current[id] !== seq) return
    setOptimistic((prev) => {
      if (!(id in prev)) return prev
      const next = { ...prev }
      delete next[id]
      return next
    })
  }

  const sendChange = (
    snippet: SnippetView,
    change: SnippetChange,
    after: Promise<boolean> = Promise.resolve(true),
  ): Promise<boolean> => {
    const seq = (optimisticSeqRef.current[snippet.id] ?? 0) + 1
    optimisticSeqRef.current[snippet.id] = seq
    const patch = applyChange(snippet, change, Date.now())
    setOptimistic((prev) => ({
      ...prev,
      [snippet.id]: { ...(prev[snippet.id] ?? {}), ...patch },
    }))
    return after
      .then(async (ready) => {
        if (!ready) {
          clearOptimistic(snippet.id, seq)
          return false
        }
        await client.call('update-snippet', toUpdatePayload(snippet.id, change))
        settledSeqRef.current[snippet.id] = seq
        setTimeout(() => clearOptimistic(snippet.id, seq), 2500)
        return true
      })
      .catch((err) => {
        console.warn('update-snippet failed', err)
        clearOptimistic(snippet.id, seq)
        setNotice({ text: 'Not saved', canUndo: false })
        return false
      })
  }

  const updateSnippet = (snippet: SnippetView, change: SnippetChange) => {
    const inverse = invertChange(snippet, change)
    const saved = sendChange(snippet, change)
    if (!inverse) return
    const entry = { snippetId: snippet.id, change, inverse, saved }
    undoStackRef.current = [...undoStackRef.current, entry].slice(-MAX_UNDO)
    setNotice({ text: describeChange(change), canUndo: true })
    void saved.then((ok) => {
      if (ok) return
      undoStackRef.current = undoStackRef.current.filter((e) => e !== entry)
    })
  }

  const undoLast = () => {
    const entry = undoStackRef.current.at(-1)
    if (!entry) {
      setNotice({ text: 'Nothing to undo', canUndo: false })
      return
    }
    undoStackRef.current = undoStackRef.current.slice(0, -1)
    const current = snippets.find((s) => s.id === entry.snippetId)
    const written = entry.change.body
    if (
      !current ||
      (written !== undefined &&
        current.body.normalize('NFC') !== written.normalize('NFC'))
    ) {
      setNotice({ text: 'Changed since, not undone', canUndo: false })
      return
    }
    void sendChange(current, entry.inverse, entry.saved)
    setNotice({
      text: 'Undone',
      canUndo: undoStackRef.current.length > 0,
    })
    requestAnimationFrame(() => {
      if (document.querySelector(`[data-snippet-id="${current.id}"]`)) {
        focusRowByKeyboard(current.id)
      }
    })
  }

  const toggleThread = (snippet: SnippetView) => {
    if (snippet.kind !== 'thread') return
    const nextStatus = snippet.status === 'resolved' ? 'open' : 'resolved'
    setPinnedThreadStatus((prev) =>
      snippet.id in prev ? prev : { ...prev, [snippet.id]: snippet.status },
    )
    if (clusterMode === 'thread' && nextStatus === 'resolved') {
      retainInCurrentView(snippet.id)
    }
    updateSnippet(snippet, { status: nextStatus })
  }

  const changeKind = (snippet: SnippetView, kind: SnippetKind) => {
    if (clusterMode === 'thread' && kind !== 'thread') {
      retainInCurrentView(snippet.id)
    }
    updateSnippet(snippet, { kind })
  }

  const attachTag = (snippet: SnippetView, to: TagRef) => {
    if (to.id) {
      setMruTags((prev) => recordMruTags(prev, [mruTagKey(to.type, to.id!)]))
    }
    if (clusterMode === 'inbox' && snippet.unassigned) {
      retainInCurrentView(snippet.id)
    }
    updateSnippet(snippet, { add: to })
  }

  const toggleArchive = (snippet: SnippetView) => {
    const idx = orderedVisibleIds.indexOf(snippet.id)
    const nextId =
      orderedVisibleIds[idx + 1] ?? orderedVisibleIds[idx - 1] ?? null
    setActivePopover(null)
    updateSnippet(snippet, { archived: !snippet.archivedAt })
    if (focusedId === snippet.id) setFocusedId(nextId)
  }

  const emptyLogbook = () => {
    for (const item of archivedSnippets) {
      deleteSnippet(item)
    }
    setFocusedId(null)
  }

  const deleteSnippet = (snippet: SnippetView) => {
    // Undo after a permanent delete would silently revert an older action
    undoStackRef.current = []
    setNotice({ text: 'Deleted', canUndo: false })
    setOptimistic((prev) => ({ ...prev, [snippet.id]: { deleted: true } }))
    void client
      .call('delete-snippet', { id: snippet.id })
      .catch((err) => console.warn('delete-snippet failed', err))
      .finally(() => clearOptimistic(snippet.id))
  }

  const captureSnippet = (draft: {
    body: string
    kind: SnippetKind
    tags: DraftTag[]
  }) => {
    const usedKeys = draft.tags
      .filter((t) => typeof t.id === 'number')
      .map((t) => mruTagKey(t.type, t.id!))
    if (usedKeys.length > 0) {
      setMruTags((prev) => recordMruTags(prev, usedKeys))
    }
    void client
      .call('capture-snippet', {
        body: draft.body,
        kind: draft.kind,
        destinations: draft.tags.map((t) => ({
          type: t.type,
          ...(t.id ? { id: t.id } : { name: t.name }),
        })),
      })
      .catch((err) => {
        console.warn('capture-snippet failed', err)
        returnToDraft(draft)
        setCaptureKey((key) => key + 1)
        setNotice({ text: 'Not saved, kept in New', canUndo: false })
      })
  }

  const upsertEntity = (payload: {
    type: EntityType
    id?: number
    name: string
    role?: string | null
    description?: string | null
    scope?: ProjectScope
    status?: ProjectStatus
    archived?: boolean
  }) => {
    void client
      .call('upsert-entity', payload)
      .catch((err) => console.warn('upsert-entity failed', err))
  }

  const deleteEntity = (
    type: EntityType,
    id: number,
    mode: 'detach' | 'archive-exclusive' = 'detach',
  ) => {
    setPinnedTags((prev) =>
      prev.filter((t) => !(t.type === type && t.id === id)),
    )
    if (
      selectedEntity &&
      selectedEntity.type === type &&
      selectedEntity.id === id
    ) {
      setSelectedEntity(null)
    }
    void client
      .call('delete-entity', { type, id, mode })
      .catch((err) => console.warn('delete-entity failed', err))
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        if (manageOpen || captureOpen) return
        setShortcutsOpen(false)
        setActivePopover(null)
        setCommandsOpen((open) => !open)
        return
      }

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        setCommandsOpen(false)
        searchInputRef.current?.focus()
        return
      }

      if (
        (event.metaKey || event.ctrlKey) &&
        !event.shiftKey &&
        event.key.toLowerCase() === 'z' &&
        !manageOpen &&
        !captureOpen &&
        !shortcutsOpen &&
        !commandsOpen &&
        !hasOwnUndo(event.target)
      ) {
        event.preventDefault()
        undoLast()
        return
      }

      if (
        (event.metaKey || event.ctrlKey) &&
        (event.key === 'Backspace' || event.key === 'Delete') &&
        !manageOpen &&
        !captureOpen &&
        !shortcutsOpen &&
        !commandsOpen &&
        event.target !== searchInputRef.current
      ) {
        const active =
          focusedId !== null
            ? (snippets.find((s) => s.id === focusedId) ?? null)
            : null
        if (active) {
          event.preventDefault()
          if (active.archivedAt) {
            const idx = orderedVisibleIds.indexOf(active.id)
            const nextId =
              orderedVisibleIds[idx + 1] ?? orderedVisibleIds[idx - 1] ?? null
            setActivePopover(null)
            deleteSnippet(active)
            setFocusedId(nextId)
          } else {
            toggleArchive(active)
          }
          return
        }
      }

      if (event.key === 'Escape') {
        if (shortcutsOpen) {
          setShortcutsOpen(false)
          return
        }
        if (manageOpen) {
          setManageOpen(false)
          return
        }
        if (captureOpen) {
          setCaptureOpen(false)
          return
        }
        if (activePopover) {
          setActivePopover(null)
          return
        }
        if (selectedEntity) {
          setSelectedEntity(null)
          return
        }
        if (rawQuery) {
          setRawQuery('')
          return
        }
        if (pinnedTags.length > 0) {
          setPinnedTags([])
          return
        }
      }

      if (
        manageOpen ||
        captureOpen ||
        shortcutsOpen ||
        commandsOpen ||
        isEditableElement(event.target)
      )
        return
      if (event.metaKey || event.ctrlKey || event.altKey) return

      if (event.key === '?') {
        event.preventDefault()
        setShortcutsOpen(true)
        return
      }

      const modeIndex = Number(event.key) - 1
      if (
        event.key.length === 1 &&
        modeIndex >= 0 &&
        modeIndex < CLUSTER_MODES.length
      ) {
        event.preventDefault()
        switchMode(CLUSTER_MODES[modeIndex])
        return
      }

      if (event.key === '/') {
        event.preventDefault()
        searchInputRef.current?.focus()
        return
      }

      if (event.key === '#') {
        event.preventDefault()
        setRawQuery((prev) =>
          prev.endsWith('#') ? prev : prev ? `${prev} #` : '#',
        )
        searchInputRef.current?.focus()
        return
      }

      if (event.key === 'm') {
        event.preventDefault()
        setManageOpen(true)
        return
      }

      if (event.key === 'c') {
        event.preventDefault()
        setCaptureOpen(true)
        return
      }

      if (showDirectory && directoryItems.length > 0) {
        const clamped = Math.min(
          Math.max(focusedDirectoryIndex, 0),
          directoryItems.length - 1,
        )
        if (event.key === 'ArrowRight') {
          event.preventDefault()
          focusDirectoryByKeyboard(
            Math.min(clamped + 1, directoryItems.length - 1),
          )
          return
        }
        if (event.key === 'ArrowLeft') {
          event.preventDefault()
          focusDirectoryByKeyboard(Math.max(clamped - 1, 0))
          return
        }
        if (event.key === 'ArrowDown' || event.key === 'j') {
          event.preventDefault()
          const cols = getDirectoryColumns()
          focusDirectoryByKeyboard(
            Math.min(clamped + cols, directoryItems.length - 1),
          )
          return
        }
        if (event.key === 'ArrowUp' || event.key === 'k') {
          event.preventDefault()
          const cols = getDirectoryColumns()
          focusDirectoryByKeyboard(Math.max(clamped - cols, 0))
          return
        }
        if (event.key === 'a') {
          const item = directoryItems[clamped]
          if (item) {
            event.preventDefault()
            upsertEntity({
              type: item.type,
              id: item.id,
              name: item.name,
              archived: !item.archivedAt,
            })
          }
          return
        }
        if (event.key === 'Enter') {
          const item = directoryItems[clamped]
          if (item) {
            event.preventDefault()
            setSelectedEntity({
              id: item.id,
              type: item.type,
              name: item.name,
              slug: item.slug,
            })
            setRawQuery('')
          }
          return
        }
      }

      if (event.key === 'j' || event.key === 'ArrowDown') {
        if (orderedVisibleIds.length === 0) return
        event.preventDefault()
        const idx =
          focusedId !== null ? orderedVisibleIds.indexOf(focusedId) : -1
        const next =
          orderedVisibleIds[Math.min(idx + 1, orderedVisibleIds.length - 1)]
        if (next !== undefined) focusRowByKeyboard(next)
        return
      }

      if (event.key === 'k' || event.key === 'ArrowUp') {
        if (orderedVisibleIds.length === 0) return
        event.preventDefault()
        const idx =
          focusedId !== null ? orderedVisibleIds.indexOf(focusedId) : 0
        const prev = orderedVisibleIds[Math.max(idx - 1, 0)]
        if (prev !== undefined) focusRowByKeyboard(prev)
        return
      }

      const activeSnippet =
        focusedId !== null
          ? (snippets.find((s) => s.id === focusedId) ?? null)
          : null

      if (event.key === 'l' && activeSnippet) {
        event.preventDefault()
        setActivePopover({
          kind: 'chip',
          snippetId: activeSnippet.id,
          tag: null,
          openedAs: activeSnippet,
        })
        return
      }

      if (event.key === 't' && activeSnippet) {
        event.preventDefault()
        setActivePopover({ kind: 'meta', snippetId: activeSnippet.id })
        return
      }

      if (
        event.key === 'r' &&
        activeSnippet &&
        activeSnippet.kind === 'thread'
      ) {
        event.preventDefault()
        toggleThread(activeSnippet)
        return
      }

      if (event.key === 'a' && activeSnippet) {
        event.preventDefault()
        toggleArchive(activeSnippet)
        return
      }

      if (event.key.length === 1 && /^[a-z0-9]$/i.test(event.key)) {
        searchInputRef.current?.focus()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  const goTo = (mode: ClusterMode, entity: EntityTag | null = null) => {
    switchMode(mode)
    setSelectedEntity(entity)
    setRawQuery('')
    setPinnedTags([])
  }

  const commandGroups = (): CommandGroup[] => {
    const note =
      focusedId !== null && orderedVisibleIds.includes(focusedId)
        ? snippets.find((s) => s.id === focusedId)
        : undefined
    const noteCommands: Command[] = note
      ? [
          {
            id: 'labels',
            label: 'Edit labels',
            hint: 'l',
            run: () =>
              setActivePopover({
                kind: 'chip',
                snippetId: note.id,
                tag: null,
                openedAs: note,
              }),
          },
          ...(note.kind === 'thread'
            ? [
                {
                  id: 'resolve',
                  label:
                    note.status === 'resolved'
                      ? 'Put back on radar'
                      : 'Resolve thread',
                  hint: 'r',
                  run: () => toggleThread(note),
                },
              ]
            : []),
          ...SNIPPET_KINDS.filter((kind) => kind !== note.kind).map((kind) => ({
            id: `kind:${kind}`,
            label: `Change to ${kind}`,
            hint: 't',
            run: () => changeKind(note, kind),
          })),
          {
            id: 'archive',
            label: note.archivedAt ? 'Restore' : 'Archive',
            hint: 'a',
            run: () => toggleArchive(note),
          },
        ]
      : []

    return [
      { title: note?.body.split('\n')[0], commands: noteCommands },
      {
        title: 'General',
        commands: [
          {
            id: 'new',
            label: 'New',
            hint: 'c',
            run: () => setCaptureOpen(true),
          },
          { id: 'undo', label: 'Undo', hint: '⌘Z', run: undoLast },
          ...(offline
            ? []
            : [
                {
                  id: 'sync',
                  label: 'Sync now',
                  run: () => triggerSync(true),
                },
              ]),
          { id: 'theme', label: 'Switch theme…', fill: 'Theme: ' },
          {
            id: 'settings',
            label: 'Settings',
            hint: 'm',
            run: () => setManageOpen(true),
          },
          {
            id: 'shortcuts',
            label: 'Shortcuts',
            hint: '?',
            run: () => setShortcutsOpen(true),
          },
        ],
      },
      {
        title: 'Go to',
        commands: [
          ...CLUSTER_MODES.map((mode) => ({
            id: `view:${mode}`,
            label: MODE_META[mode].label,
            hint: MODE_META[mode].key,
            run: () => goTo(mode),
          })),
          ...allEntities
            .filter((entity) => !entity.archivedAt)
            .sort((a, b) => b.count - a.count)
            .map((entity) => ({
              id: `entity:${entity.type}:${entity.id}`,
              label: entity.name,
              entityType: entity.type,
              searchOnly: true,
              run: () => goTo(entity.type, entity),
            })),
          {
            id: 'theme:system',
            label: 'Theme: Follow system',
            hint: themePref.mode === 'system' ? 'active' : undefined,
            searchOnly: true,
            run: () =>
              updateThemePreference({
                mode: 'system',
                lightName: 'Ember Light',
                darkName: 'Ember Dark',
              }),
          },
          ...THEME_PRESETS.map((theme) => ({
            id: `theme:${theme.name}`,
            label: `Theme: ${theme.name}`,
            hint:
              themePref.mode === 'fixed' && themePref.theme.name === theme.name
                ? 'active'
                : undefined,
            searchOnly: true,
            run: () => updateThemePreference({ mode: 'fixed', theme }),
          })),
        ],
      },
    ]
  }

  const captureInitialTags = selectedEntity
    ? [
        selectedEntity,
        ...pinnedTags.filter(
          (t) =>
            !(t.type === selectedEntity.type && t.id === selectedEntity.id),
        ),
      ]
    : pinnedTags

  const loadingLabel = data ? null : offline ? 'Disconnected' : 'Loading...'

  const footerStatus = offline
    ? 'Disconnected'
    : loadingLabel
      ? loadingLabel
      : showDirectory && entityMode
        ? `${directoryItems.length} ${PLURAL_ENTITY[entityMode].toLowerCase()}`
        : semanticLoading
          ? `${filtered.length} exact · searching semantically...`
          : semanticExtraSnippets.length > 0
            ? `${filtered.length + semanticExtraSnippets.length} matches (${semanticExtraSnippets.length} semantic)`
            : applyDateWindow && dateSlice.remainingCount > 0
              ? `Showing ${dateSlice.visible.length} of ${filtered.length} snippets (past ${daysVisible}d)`
              : `${filtered.length} snippet${filtered.length === 1 ? '' : 's'}`

  return (
    <div
      data-tauri-drag-region
      onMouseDown={handleWindowBorderMouseDown}
      style={{ minHeight: '100dvh', paddingBottom: 68 }}
    >
      <div
        data-tauri-drag-region
        onMouseDown={handleWindowBorderMouseDown}
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          height: 32,
          zIndex: 40,
          background: 'var(--bg)',
        }}
      />
      <main
        style={{
          maxWidth: 860,
          margin: '0px auto',
          padding: '0px 24px 24px',
        }}
      >
        <header
          ref={headerRef}
          data-tauri-drag-region
          onMouseDown={handleWindowBorderMouseDown}
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 25,
            background: 'var(--bg)',
            paddingTop: 32,
            borderBottom: `1px solid ${scrolled ? 'var(--border)' : 'transparent'}`,
          }}
        >
          <SearchBar
            inputRef={searchInputRef}
            rawQuery={rawQuery}
            pinnedTags={pinnedTags}
            allEntities={allEntities}
            onQueryChange={(query) => {
              setRawQuery(query)
              setFocusedDirectoryIndex(0)
            }}
            onPinTag={pinTag}
            onUnpinTag={unpinTag}
            onClearAll={() => {
              setRawQuery('')
              setPinnedTags([])
            }}
            onSubmitTopDirectory={
              showDirectory && directoryItems[0]
                ? () => {
                    const top = directoryItems[0]!
                    setSelectedEntity({
                      id: top.id,
                      type: top.type,
                      name: top.name,
                      slug: top.slug,
                    })
                    setRawQuery('')
                  }
                : undefined
            }
          />

          <ClusterTabs
            clusterMode={clusterMode}
            openThreadCount={openThreadCount}
            inboxCount={inboxCount}
            onSelectMode={switchMode}
            onOpenCapture={() => setCaptureOpen(true)}
          />

          {selectedEntity && entityMode && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '4px 10px 8px 0px',
              }}
            >
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <styled.button
                  type="button"
                  onClick={() => setSelectedEntity(null)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    padding: '4px 8px',
                    borderRadius: 6,
                    border: 'none',
                    background: 'transparent',
                    color: 'var(--fg-secondary)',
                    fontSize: 12,
                    cursor: 'pointer',
                    '&:hover': {
                      background: 'var(--surface-hover)',
                      color: 'var(--fg)',
                    },
                  }}
                >
                  <ArrowLeft size={12} strokeWidth={1.75} />
                  <span>All {PLURAL_ENTITY[entityMode]}</span>
                </styled.button>
                <span style={{ fontSize: 14, fontWeight: 600 }}>
                  {selectedEntity.name}
                </span>
              </div>
              <span style={{ fontSize: 12, color: 'var(--fg-dim)' }}>
                {filtered.length} snippet{filtered.length === 1 ? '' : 's'}
              </span>
            </div>
          )}
        </header>

        {showDirectory && entityMode ? (
          <EntityPickerView
            type={entityMode}
            today={today}
            emptyLabel={loadingLabel}
            items={directoryItems}
            focusedIndex={Math.min(
              Math.max(focusedDirectoryIndex, 0),
              Math.max(0, directoryItems.length - 1),
            )}
            gridRef={directoryGridRef}
            showExpandedAll={showExpandedAll}
            onSelect={(tag) => {
              setSelectedEntity(tag)
              setRawQuery('')
            }}
            onHoverIndex={handleDirectoryPointerMove}
            onToggleExpandedAll={() => setShowExpandedAll((v) => !v)}
          />
        ) : (
          <div style={{ marginTop: 4 }}>
            {entityMode && showExpandedAll && !selectedEntity && (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'flex-end',
                  paddingTop: 10,
                }}
              >
                <styled.button
                  type="button"
                  onClick={() => setShowExpandedAll(false)}
                  style={{
                    padding: '3px 8px',
                    borderRadius: 6,
                    border: '1px solid var(--border)',
                    background: 'transparent',
                    color: 'var(--fg-secondary)',
                    fontSize: 11,
                    cursor: 'pointer',
                    '&:hover': {
                      background: 'var(--surface-hover)',
                      color: 'var(--fg)',
                    },
                  }}
                >
                  Back to picker
                </styled.button>
              </div>
            )}

            {clusterMode === 'logbook' && archivedSnippets.length > 0 && (
              <div style={{ paddingTop: 12, paddingBottom: 4 }}>
                {confirmEmptyLogbook ? (
                  <div
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      padding: '8px 12px',
                      borderRadius: 10,
                      border: '1px solid var(--border-strong)',
                      background: 'var(--surface)',
                      fontSize: 12,
                    }}
                  >
                    <span style={{ color: 'var(--fg-secondary)' }}>
                      Delete {archivedSnippets.length} item
                      {archivedSnippets.length === 1 ? '' : 's'} permanently?
                    </span>
                    <div style={{ display: 'inline-flex', gap: 6 }}>
                      <styled.button
                        type="button"
                        onClick={() => setConfirmEmptyLogbook(false)}
                        style={{
                          padding: '4px 10px',
                          borderRadius: 6,
                          border: '1px solid var(--border)',
                          background: 'var(--bg)',
                          color: 'var(--fg-secondary)',
                          fontSize: 12,
                          cursor: 'pointer',
                          '&:hover': {
                            background: 'var(--surface-hover)',
                            color: 'var(--fg)',
                          },
                        }}
                      >
                        Cancel
                      </styled.button>
                      <styled.button
                        type="button"
                        onClick={() => {
                          setConfirmEmptyLogbook(false)
                          emptyLogbook()
                        }}
                        style={{
                          padding: '4px 10px',
                          borderRadius: 6,
                          border: 'none',
                          background: 'var(--danger)',
                          color: '#FFFFFF',
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: 'pointer',
                          '&:hover': { opacity: 0.9 },
                        }}
                      >
                        Empty Logbook
                      </styled.button>
                    </div>
                  </div>
                ) : (
                  <styled.button
                    type="button"
                    onClick={() => setConfirmEmptyLogbook(true)}
                    style={{
                      width: '100%',
                      padding: '9px 14px',
                      borderRadius: 10,
                      border: '1px solid var(--border)',
                      background: 'var(--surface)',
                      color: 'var(--fg-secondary)',
                      fontSize: 12,
                      fontWeight: 500,
                      cursor: 'pointer',
                      '&:hover': {
                        background: 'var(--surface-hover)',
                        color: 'var(--danger)',
                        borderColor: 'var(--border-strong)',
                      },
                    }}
                  >
                    Empty Logbook
                  </styled.button>
                )}
              </div>
            )}

            {clusters.length === 0 ? (
              <div
                style={{
                  padding: '40px 0px',
                  textAlign: 'center',
                  color: 'var(--fg-dim)',
                  fontSize: 13,
                }}
              >
                {loadingLabel
                  ? loadingLabel
                  : semanticLoading
                    ? 'Searching semantically...'
                    : applyDateWindow && dateSlice.remainingCount > 0
                      ? 'No snippets in this date range.'
                      : 'No snippets match this view.'}
              </div>
            ) : (
              clusters.map((group) => (
                <section key={group.key}>
                  <styled.button
                    type="button"
                    onClick={() => {
                      if (group.entityType && group.entityId) {
                        const match = allEntities.find(
                          (e) =>
                            e.type === group.entityType &&
                            e.id === group.entityId,
                        )
                        if (match) {
                          setSelectedEntity({
                            id: match.id,
                            type: match.type,
                            name: match.name,
                            slug: match.slug,
                          })
                        }
                      }
                    }}
                    style={{
                      position: 'sticky',
                      top: headerHeight,
                      zIndex: 14,
                      background: 'var(--bg)',
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '16px 10px 6px',
                      border: 'none',
                      color: 'var(--fg-secondary)',
                      fontSize: 12,
                      fontWeight: 500,
                      cursor: group.entityType ? 'pointer' : 'default',
                      '&:hover': { color: 'var(--fg)' },
                    }}
                  >
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 8,
                      }}
                    >
                      <span>{group.label}</span>
                      {group.subtitle && (
                        <span
                          style={{
                            color: 'var(--fg-dim)',
                            fontWeight: 400,
                          }}
                        >
                          {group.subtitle}
                        </span>
                      )}
                    </span>
                    {group.entityType && (
                      <span style={{ color: 'var(--fg-dim)', fontWeight: 400 }}>
                        {group.items.length}
                      </span>
                    )}
                  </styled.button>

                  <div>
                    {group.items.map((placed) => {
                      const snippet =
                        placed.id === openedAs?.id
                          ? (snippets.find((s) => s.id === placed.id) ?? placed)
                          : placed
                      const isLeaving =
                        (clusterMode === 'inbox' && !snippet.unassigned) ||
                        (clusterMode === 'thread' &&
                          (snippet.kind !== 'thread' ||
                            snippet.status === 'resolved'))
                      return (
                        <SnippetRow
                          key={`${group.key}:${snippet.id}`}
                          snippet={snippet}
                          focused={focusedId === snippet.id}
                          today={today}
                          leaving={isLeaving}
                          scrollMarginTop={headerHeight + 48}
                          findQuery={searchQuery}
                          semanticScore={semanticScoreById.get(snippet.id)}
                          hiddenClusterEntity={
                            selectedEntity
                              ? {
                                  type: selectedEntity.type,
                                  id: selectedEntity.id,
                                }
                              : group.entityType && group.entityId
                                ? { type: group.entityType, id: group.entityId }
                                : undefined
                          }
                          allEntities={allEntities}
                          mruTags={mruTags}
                          activePopover={
                            group.key === popoverGroupKey ? activePopover : null
                          }
                          onFocus={() => setFocusedId(snippet.id)}
                          onPointerMove={(x, y) =>
                            handleRowPointerMove(snippet.id, x, y)
                          }
                          onOpenChipPopover={(tag) =>
                            setActivePopover({
                              kind: 'chip',
                              snippetId: snippet.id,
                              tag,
                              openedAs: snippet,
                              groupKey: group.key,
                            })
                          }
                          onOpenMetaPopover={() =>
                            setActivePopover({
                              kind: 'meta',
                              snippetId: snippet.id,
                            })
                          }
                          onClosePopover={() => setActivePopover(null)}
                          onToggleThread={() => toggleThread(snippet)}
                          onEditBody={(body) =>
                            updateSnippet(snippet, { body })
                          }
                          onAddTag={(to) => attachTag(snippet, to)}
                          onRemoveTag={(tag) =>
                            updateSnippet(snippet, { remove: tag })
                          }
                          onFilterTag={pinTag}
                          onChangeKind={(kind) => changeKind(snippet, kind)}
                          onToggleArchive={() => toggleArchive(snippet)}
                          onDelete={() =>
                            snippet.archivedAt
                              ? deleteSnippet(snippet)
                              : toggleArchive(snippet)
                          }
                        />
                      )
                    })}
                  </div>
                </section>
              ))
            )}

            {applyDateWindow && dateSlice.remainingCount > 0 && (
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'center',
                  padding: '20px 0px 8px',
                }}
              >
                <styled.button
                  type="button"
                  onClick={() => setDaysVisible(dateSlice.nextDaysStep)}
                  style={{
                    padding: '7px 16px',
                    borderRadius: 6,
                    border: '1px solid var(--border-strong)',
                    background: 'var(--surface)',
                    color: 'var(--fg-secondary)',
                    fontSize: 12,
                    fontWeight: 500,
                    cursor: 'pointer',
                    '&:hover': {
                      background: 'var(--surface-hover)',
                      color: 'var(--fg)',
                    },
                  }}
                >
                  Load more (+2 months · {dateSlice.remainingCount} earlier)
                </styled.button>
              </div>
            )}
          </div>
        )}
      </main>

      <footer
        style={{
          position: 'fixed',
          left: 0,
          right: 0,
          bottom: 0,
          zIndex: 25,
          background: 'var(--bg)',
        }}
      >
        <div
          style={{
            maxWidth: 860,
            margin: '0px auto',
            padding: '8px 27px 8px 34px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <span role="status" style={{ fontSize: 12, color: 'var(--fg-dim)' }}>
            {notice && !offline ? (
              <>
                {notice.text}
                {notice.canUndo && (
                  <>
                    {' · '}
                    <styled.button
                      type="button"
                      tabIndex={-1}
                      onClick={undoLast}
                      style={{
                        padding: 0,
                        border: 'none',
                        background: 'transparent',
                        color: 'var(--fg-secondary)',
                        fontSize: 12,
                        cursor: 'pointer',
                        '&:hover': { color: 'var(--fg)' },
                      }}
                    >
                      ⌘Z undo
                    </styled.button>
                  </>
                )}
              </>
            ) : (
              footerStatus
            )}
          </span>
          <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
            <styled.button
              type="button"
              tabIndex={-1}
              aria-label="Sync"
              title={
                offline ? 'Disconnected' : syncing ? 'Syncing...' : 'Sync now'
              }
              disabled={syncing || offline}
              onClick={() => triggerSync(true)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 30,
                height: 30,
                borderRadius: 6,
                border: 'none',
                background: 'transparent',
                color:
                  syncing && !offline ? 'var(--accent)' : 'var(--fg-secondary)',
                cursor: syncing ? 'default' : 'pointer',
                '&:hover': {
                  background: 'var(--surface-hover)',
                  color: 'var(--fg)',
                },
              }}
            >
              <RefreshCw
                size={14}
                strokeWidth={1.75}
                style={
                  syncing && !offline
                    ? { animation: 'sb-spin 0.9s linear infinite' }
                    : undefined
                }
              />
            </styled.button>
            <styled.button
              type="button"
              tabIndex={-1}
              aria-label="Settings"
              title="Settings (m)"
              onClick={() => setManageOpen(true)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 30,
                height: 30,
                borderRadius: 6,
                border: 'none',
                background: manageOpen
                  ? 'var(--surface-active)'
                  : 'transparent',
                color: manageOpen ? 'var(--fg)' : 'var(--fg-secondary)',
                cursor: 'pointer',
                '&:hover': {
                  background: 'var(--surface-hover)',
                  color: 'var(--fg)',
                },
              }}
            >
              <SlidersHorizontal size={15} strokeWidth={1.75} />
            </styled.button>
            <styled.button
              type="button"
              tabIndex={-1}
              aria-label="Shortcuts"
              title="Shortcuts (?)"
              onClick={() => setShortcutsOpen(true)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: 30,
                height: 30,
                borderRadius: 6,
                border: 'none',
                background: shortcutsOpen
                  ? 'var(--surface-active)'
                  : 'transparent',
                color: shortcutsOpen ? 'var(--fg)' : 'var(--fg-secondary)',
                cursor: 'pointer',
                '&:hover': {
                  background: 'var(--surface-hover)',
                  color: 'var(--fg)',
                },
              }}
            >
              <CircleHelp size={15} strokeWidth={1.75} />
            </styled.button>
          </div>
        </div>
      </footer>

      {captureOpen && (
        <CapturePopover
          key={captureKey}
          initialTags={captureInitialTags}
          allEntities={allEntities}
          onSubmit={captureSnippet}
          onClose={() => setCaptureOpen(false)}
        />
      )}

      {manageOpen && (
        <ManagePopover
          allEntities={allEntities}
          totalSnippets={snippets.length}
          activeTheme={activeTheme}
          themePreference={themePref}
          embeddedCount={embeddedCount}
          backfilling={backfilling}
          onBackfillEmbeddings={() => {
            setBackfilling(true)
            void client
              .call('backfill-embeddings')
              .catch((err) => console.warn('backfill-embeddings failed', err))
              .finally(() => setBackfilling(false))
          }}
          syncStatus={syncStatus}
          syncing={syncing && !offline}
          syncError={syncError}
          onSyncNow={() => triggerSync(true)}
          onFullRepair={() => {
            if (syncingRef.current || !client.connected) return
            syncingRef.current = true
            setSyncing(true)
            setSyncError(null)
            void withSyncTimeout(
              client.call('sync-oplog', { action: 'rebuild' }),
            )
              .then((res) =>
                setSyncStatus({
                  enabled: res.enabled,
                  cloudUrl: res.cloudUrl,
                  hasEncryptionKey: res.hasEncryptionKey,
                  hasOpenRouterKey: res.hasOpenRouterKey,
                  lastPulledSeq: res.lastPulledSeq,
                  totalOps: res.totalOps,
                  files: res.files.length,
                  bytes: res.totalBytes,
                }),
              )
              .catch((err) =>
                setSyncError(err instanceof Error ? err.message : String(err)),
              )
              .finally(() => {
                syncingRef.current = false
                setSyncing(false)
              })
          }}
          onSaveCloudConfig={(url, token, encryptionKey) => {
            setSyncing(true)
            setSyncError(null)
            void withSyncTimeout(
              client.call('sync-oplog', {
                action: 'config-save',
                url,
                token,
                ...(encryptionKey?.trim()
                  ? { encryptionKey: encryptionKey.trim() }
                  : {}),
              }),
            )
              .then((res) =>
                setSyncStatus({
                  enabled: res.enabled,
                  cloudUrl: res.cloudUrl,
                  hasEncryptionKey: res.hasEncryptionKey,
                  hasOpenRouterKey: res.hasOpenRouterKey,
                  lastPulledSeq: res.lastPulledSeq,
                  totalOps: res.totalOps,
                  files: res.files.length,
                  bytes: res.totalBytes,
                }),
              )
              .catch((err) =>
                setSyncError(err instanceof Error ? err.message : String(err)),
              )
              .finally(() => setSyncing(false))
          }}
          onClearCloudConfig={() => {
            setSyncError(null)
            void client
              .call('sync-oplog', { action: 'config-clear' })
              .then((res) =>
                setSyncStatus({
                  enabled: res.enabled,
                  cloudUrl: res.cloudUrl,
                  hasEncryptionKey: res.hasEncryptionKey,
                  hasOpenRouterKey: res.hasOpenRouterKey,
                  lastPulledSeq: res.lastPulledSeq,
                  totalOps: res.totalOps,
                  files: res.files.length,
                  bytes: res.totalBytes,
                }),
              )
              .catch((err) =>
                setSyncError(err instanceof Error ? err.message : String(err)),
              )
          }}
          onSaveOpenRouterKey={(apiKey) => {
            setSyncError(null)
            void client
              .call('sync-oplog', { action: 'openrouter-save', apiKey })
              .then((res) =>
                setSyncStatus({
                  enabled: res.enabled,
                  cloudUrl: res.cloudUrl,
                  hasEncryptionKey: res.hasEncryptionKey,
                  hasOpenRouterKey: res.hasOpenRouterKey,
                  lastPulledSeq: res.lastPulledSeq,
                  totalOps: res.totalOps,
                  files: res.files.length,
                  bytes: res.totalBytes,
                }),
              )
              .catch((err) =>
                setSyncError(err instanceof Error ? err.message : String(err)),
              )
          }}
          onClearOpenRouterKey={() => {
            setSyncError(null)
            void client
              .call('sync-oplog', { action: 'openrouter-clear' })
              .then((res) =>
                setSyncStatus({
                  enabled: res.enabled,
                  cloudUrl: res.cloudUrl,
                  hasEncryptionKey: res.hasEncryptionKey,
                  hasOpenRouterKey: res.hasOpenRouterKey,
                  lastPulledSeq: res.lastPulledSeq,
                  totalOps: res.totalOps,
                  files: res.files.length,
                  bytes: res.totalBytes,
                }),
              )
              .catch((err) =>
                setSyncError(err instanceof Error ? err.message : String(err)),
              )
          }}
          onUpsertEntity={upsertEntity}
          onDeleteEntity={deleteEntity}
          onFilterTag={pinTag}
          onChangeThemePreference={updateThemePreference}
          onClose={() => setManageOpen(false)}
        />
      )}

      {commandsOpen && (
        <CommandMenu
          groups={commandGroups()}
          onSearch={(query) => {
            setRawQuery(query)
            requestAnimationFrame(() => searchInputRef.current?.focus())
          }}
          onClose={() => setCommandsOpen(false)}
        />
      )}

      {shortcutsOpen && (
        <ShortcutsPopover onClose={() => setShortcutsOpen(false)} />
      )}
    </div>
  )
}

const App = ({ basedClient }: { basedClient: BasedClient }) => (
  <Provider client={basedClient}>
    <BrainApp />
  </Provider>
)

export default App
