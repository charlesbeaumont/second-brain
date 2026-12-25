import { useEffect, useState } from 'react'
import { Plus } from 'lucide-react'
import { styled } from '@based'
import type {
  EntitySummary,
  EntityTag,
} from '../../packages/core/brain-view.js'
import type {
  EntityType,
  ProjectScope,
  ProjectStatus,
} from '../../packages/core/entities.js'
import {
  parseThemeJson,
  THEME_PRESETS,
  type ThemeConfig,
} from '../../packages/core/themes.js'
import { chipTone } from './Chip.js'
import type { ThemePreference } from './theme-store.js'

type ManageTab = 'settings' | 'taxonomy' | 'appearance'
type TaxonomyFilter = 'all' | EntityType

const ENTITY_ORDER: Record<EntityType, number> = {
  person: 0,
  project: 1,
  topic: 2,
}

const ENTITY_LABEL: Record<EntityType, string> = {
  person: 'Person',
  project: 'Project',
  topic: 'Topic',
}

export type ManagePopoverProps = {
  allEntities: EntitySummary[]
  totalSnippets: number
  activeTheme: ThemeConfig
  themePreference: ThemePreference
  embeddedCount: number
  backfilling: boolean
  onBackfillEmbeddings: () => void
  syncStatus: {
    enabled: boolean
    cloudUrl: string | null
    hasEncryptionKey: boolean
    hasOpenRouterKey: boolean
    lastPulledSeq: number
    totalOps: number
    files: number
    bytes: number
  } | null
  syncing: boolean
  syncError: string | null
  onSyncNow: () => void
  onFullRepair: () => void
  onSaveCloudConfig: (
    url: string,
    token: string,
    encryptionKey?: string,
  ) => void
  onClearCloudConfig: () => void
  onSaveOpenRouterKey: (apiKey: string) => void
  onClearOpenRouterKey: () => void
  onUpsertEntity: (payload: {
    type: EntityType
    id?: number
    name: string
    role?: string | null
    description?: string | null
    scope?: ProjectScope
    status?: ProjectStatus
    archived?: boolean
  }) => void
  onDeleteEntity: (
    type: EntityType,
    id: number,
    mode?: 'detach' | 'archive-exclusive',
  ) => void
  onFilterTag: (tag: EntityTag) => void
  onChangeThemePreference: (pref: ThemePreference) => void
  onClose: () => void
}

const smallBtnStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  justifyContent: 'center',
  height: 28,
  padding: '0px 9px',
  borderRadius: 6,
  border: '1px solid var(--border)',
  background: 'var(--bg)',
  color: 'var(--fg-secondary)',
  fontSize: 12,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
  '&:hover': { background: 'var(--surface-hover)', color: 'var(--fg)' },
} as const

const controlStyle = {
  height: 30,
  padding: '0px 8px',
  borderRadius: 7,
  border: '1px solid var(--border)',
  background: 'var(--bg)',
  color: 'var(--fg)',
  fontSize: 12,
  outline: 'none',
} as const

const rowControlStyle = {
  height: 28,
  padding: '0px 8px',
  borderRadius: 6,
  border: '1px solid var(--border)',
  background: 'var(--surface)',
  color: 'var(--fg)',
  fontSize: 12,
  outline: 'none',
} as const

export const ManagePopover = ({
  allEntities,
  totalSnippets,
  activeTheme,
  themePreference,
  embeddedCount,
  backfilling,
  onBackfillEmbeddings,
  syncStatus,
  syncing,
  syncError,
  onSyncNow,
  onFullRepair,
  onSaveCloudConfig,
  onClearCloudConfig,
  onSaveOpenRouterKey,
  onClearOpenRouterKey,
  onUpsertEntity,
  onDeleteEntity,
  onFilterTag,
  onChangeThemePreference,
  onClose,
}: ManagePopoverProps) => {
  const [tab, setTab] = useState<ManageTab>('settings')
  const [taxonomyFilter, setTaxonomyFilter] = useState<TaxonomyFilter>('all')
  const [taxonomyQuery, setTaxonomyQuery] = useState('')
  const [addOpen, setAddOpen] = useState(false)
  const [newType, setNewType] = useState<EntityType>('topic')
  const [newName, setNewName] = useState('')
  const [newRole, setNewRole] = useState('')
  const [newDescription, setNewDescription] = useState('')
  const [newScope, setNewScope] = useState<ProjectScope>('work')
  const [editingKey, setEditingKey] = useState<string | null>(null)
  const [editName, setEditName] = useState('')
  const [editRole, setEditRole] = useState('')
  const [editDescription, setEditDescription] = useState('')
  const [editScope, setEditScope] = useState<ProjectScope>('work')
  const [editStatus, setEditStatus] = useState<ProjectStatus>('active')
  const [pendingDelete, setPendingDelete] = useState<EntitySummary | null>(null)
  const [jsonText, setJsonText] = useState(() =>
    JSON.stringify(activeTheme, null, 2),
  )
  const [jsonError, setJsonError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [cloudUrlInput, setCloudUrlInput] = useState('')
  const [cloudTokenInput, setCloudTokenInput] = useState('')
  const [cloudEncKeyInput, setCloudEncKeyInput] = useState('')
  const [openRouterInput, setOpenRouterInput] = useState('')

  const peopleCount = allEntities.filter((e) => e.type === 'person').length
  const projectsCount = allEntities.filter((e) => e.type === 'project').length
  const topicsCount = allEntities.filter((e) => e.type === 'topic').length

  const needle = taxonomyQuery.trim().toLowerCase()
  const visibleEntities = allEntities
    .filter((e) => {
      if (taxonomyFilter !== 'all' && e.type !== taxonomyFilter) return false
      if (!needle) return true
      return (
        e.name.toLowerCase().includes(needle) ||
        e.slug.includes(needle) ||
        (e.role?.toLowerCase().includes(needle) ?? false)
      )
    })
    .sort(
      (a, b) =>
        ENTITY_ORDER[a.type] - ENTITY_ORDER[b.type] ||
        a.name.localeCompare(b.name),
    )

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      if (pendingDelete) {
        setPendingDelete(null)
        return
      }
      if (addOpen) {
        setAddOpen(false)
        return
      }
      if (editingKey) {
        setEditingKey(null)
        return
      }
      onClose()
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [pendingDelete, addOpen, editingKey, onClose])

  const addEntity = () => {
    const clean = newName.trim()
    if (!clean) return
    onUpsertEntity({
      type: newType,
      name: clean,
      ...(newType === 'person' && newRole.trim()
        ? { role: newRole.trim() }
        : {}),
      ...(newType !== 'person' && newDescription.trim()
        ? { description: newDescription.trim() }
        : {}),
      ...(newType === 'project'
        ? { scope: newScope, status: 'active' }
        : newType === 'topic'
          ? { scope: newScope }
          : {}),
    })
    setNewName('')
    setNewRole('')
    setNewDescription('')
    setAddOpen(false)
  }

  const startEdit = (entity: EntitySummary) => {
    setEditingKey(`${entity.type}:${entity.id}`)
    setEditName(entity.name)
    setEditRole(entity.role ?? '')
    setEditDescription(entity.description ?? '')
    setEditScope(entity.scope ?? 'work')
    setEditStatus(entity.status ?? 'active')
  }

  const saveEdit = (entity: EntitySummary) => {
    if (!editName.trim()) return
    onUpsertEntity({
      type: entity.type,
      id: entity.id,
      name: editName.trim(),
      ...(entity.type === 'person' ? { role: editRole.trim() || null } : {}),
      ...(entity.type !== 'person'
        ? { description: editDescription.trim() || null }
        : {}),
      ...(entity.type === 'project'
        ? { scope: editScope, status: editStatus }
        : entity.type === 'topic'
          ? { scope: editScope }
          : {}),
    })
    setEditingKey(null)
  }

  const selectPreset = (preset: ThemeConfig) => {
    setJsonText(JSON.stringify(preset, null, 2))
    setJsonError(null)
    onChangeThemePreference({ mode: 'fixed', theme: preset })
  }

  const applyCustomJson = () => {
    try {
      const parsed = parseThemeJson(jsonText)
      setJsonError(null)
      onChangeThemePreference({ mode: 'fixed', theme: parsed })
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : String(err))
    }
  }

  const lightPresets = THEME_PRESETS.filter((p) => p.appearance === 'light')
  const darkPresets = THEME_PRESETS.filter((p) => p.appearance === 'dark')

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(0, 0, 0, 0.35)',
        display: 'flex',
        alignItems: 'flex-start',
        justifyContent: 'center',
        padding: '64px 16px 24px',
        zIndex: 60,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.stopPropagation()
            onClose()
          }
        }}
        style={{
          width: '100%',
          maxWidth: 680,
          maxHeight: '80vh',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--surface)',
          border: '1px solid var(--border-strong)',
          borderRadius: 12,
          boxShadow: 'var(--shadow-popover)',
          overflow: 'hidden',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '12px 16px',
            borderBottom: '1px solid var(--border)',
          }}
        >
          <span
            style={{
              fontSize: 12,
              fontWeight: 600,
              letterSpacing: 0.6,
              textTransform: 'uppercase',
              color: 'var(--fg-secondary)',
            }}
          >
            Settings
          </span>
          <styled.button type="button" onClick={onClose} style={smallBtnStyle}>
            Esc
          </styled.button>
        </div>

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            padding: '8px 14px',
            borderBottom: '1px solid var(--border)',
          }}
        >
          {(
            [
              ['settings', 'Settings'],
              ['taxonomy', `Taxonomy (${allEntities.length})`],
              ['appearance', 'Appearance'],
            ] as const
          ).map(([key, label]) => {
            const active = tab === key
            return (
              <styled.button
                key={key}
                type="button"
                onClick={() => {
                  setTab(key)
                  setEditingKey(null)
                }}
                style={{
                  padding: '5px 11px',
                  borderRadius: 7,
                  border: 'none',
                  background: active ? 'var(--surface-active)' : 'transparent',
                  color: active ? 'var(--fg)' : 'var(--fg-secondary)',
                  fontSize: 12,
                  fontWeight: active ? 600 : 400,
                  cursor: 'pointer',
                  '&:hover': {
                    background: 'var(--surface-hover)',
                    color: 'var(--fg)',
                  },
                }}
              >
                {label}
              </styled.button>
            )
          })}
        </div>

        <div style={{ flex: 1, overflowY: 'auto', padding: 16 }}>
          {tab === 'settings' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
              <div
                style={{
                  padding: 14,
                  borderRadius: 10,
                  background: 'var(--bg)',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    flexWrap: 'wrap',
                  }}
                >
                  <div>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        color: 'var(--fg)',
                      }}
                    >
                      Cloudflare Sync
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        color: 'var(--fg-secondary)',
                        marginTop: 2,
                      }}
                    >
                      {syncStatus?.enabled
                        ? syncStatus.cloudUrl
                          ? `${syncStatus.cloudUrl}${syncStatus.hasEncryptionKey ? ' · Encrypted' : ''}`
                          : 'Not connected'
                        : 'Inactive in dev'}
                    </div>
                  </div>
                  <div style={{ display: 'inline-flex', gap: 6 }}>
                    {syncStatus?.enabled && syncStatus.cloudUrl && (
                      <>
                        <styled.button
                          type="button"
                          disabled={syncing}
                          onClick={onSyncNow}
                          style={{
                            ...smallBtnStyle,
                            opacity: syncing ? 0.55 : 1,
                          }}
                        >
                          {syncing ? 'Syncing...' : 'Sync now'}
                        </styled.button>
                        <styled.button
                          type="button"
                          disabled={syncing}
                          onClick={onFullRepair}
                          style={{
                            ...smallBtnStyle,
                            opacity: syncing ? 0.55 : 1,
                          }}
                        >
                          Full repair
                        </styled.button>
                        <styled.button
                          type="button"
                          onClick={onClearCloudConfig}
                          style={smallBtnStyle}
                        >
                          Disconnect
                        </styled.button>
                      </>
                    )}
                  </div>
                </div>

                {syncStatus?.enabled && !syncStatus.cloudUrl && (
                  <div
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 8,
                    }}
                  >
                    <input
                      value={cloudUrlInput}
                      onChange={(e) => setCloudUrlInput(e.target.value)}
                      placeholder="Sync URL"
                      style={{
                        width: '100%',
                        padding: '6px 10px',
                        borderRadius: 7,
                        border: '1px solid var(--border)',
                        background: 'var(--surface)',
                        color: 'var(--fg)',
                        fontSize: 12,
                        outline: 'none',
                      }}
                    />
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        type="password"
                        value={cloudTokenInput}
                        onChange={(e) => setCloudTokenInput(e.target.value)}
                        placeholder="Secret token"
                        style={{
                          flex: 1,
                          padding: '6px 10px',
                          borderRadius: 7,
                          border: '1px solid var(--border)',
                          background: 'var(--surface)',
                          color: 'var(--fg)',
                          fontSize: 12,
                          outline: 'none',
                        }}
                      />
                    </div>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <input
                        type="password"
                        value={cloudEncKeyInput}
                        onChange={(e) => setCloudEncKeyInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (
                            e.key === 'Enter' &&
                            cloudUrlInput.trim() &&
                            cloudTokenInput.trim()
                          ) {
                            onSaveCloudConfig(
                              cloudUrlInput,
                              cloudTokenInput,
                              cloudEncKeyInput,
                            )
                            setCloudTokenInput('')
                            setCloudEncKeyInput('')
                          }
                        }}
                        placeholder="Encryption key (optional)"
                        style={{
                          flex: 1,
                          padding: '6px 10px',
                          borderRadius: 7,
                          border: '1px solid var(--border)',
                          background: 'var(--surface)',
                          color: 'var(--fg)',
                          fontSize: 12,
                          outline: 'none',
                        }}
                      />
                      <styled.button
                        type="button"
                        disabled={
                          syncing ||
                          !cloudUrlInput.trim() ||
                          !cloudTokenInput.trim()
                        }
                        onClick={() => {
                          onSaveCloudConfig(
                            cloudUrlInput,
                            cloudTokenInput,
                            cloudEncKeyInput,
                          )
                          setCloudTokenInput('')
                          setCloudEncKeyInput('')
                        }}
                        style={{
                          ...smallBtnStyle,
                          background: 'var(--accent)',
                          border: 'none',
                          color: 'var(--accent-fg)',
                          fontWeight: 600,
                          opacity:
                            syncing ||
                            !cloudUrlInput.trim() ||
                            !cloudTokenInput.trim()
                              ? 0.55
                              : 1,
                        }}
                      >
                        {syncing ? 'Connecting...' : 'Connect'}
                      </styled.button>
                    </div>
                  </div>
                )}

                {syncError && (
                  <div style={{ fontSize: 12, color: 'var(--danger)' }}>
                    {syncError}
                  </div>
                )}
              </div>

              <div
                style={{
                  padding: 14,
                  borderRadius: 10,
                  background: 'var(--bg)',
                  border: '1px solid var(--border)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    flexWrap: 'wrap',
                  }}
                >
                  <div>
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 600,
                        color: 'var(--fg)',
                      }}
                    >
                      Semantic Search Index
                    </div>
                    <div
                      style={{
                        fontSize: 12,
                        color: 'var(--fg-secondary)',
                        marginTop: 2,
                      }}
                    >
                      {embeddedCount} / {totalSnippets} embedded
                      {syncStatus?.hasOpenRouterKey ? ' · Key saved' : ''}
                    </div>
                  </div>
                  <div style={{ display: 'inline-flex', gap: 6 }}>
                    <styled.button
                      type="button"
                      disabled={
                        backfilling ||
                        embeddedCount >= totalSnippets ||
                        !syncStatus?.hasOpenRouterKey
                      }
                      onClick={onBackfillEmbeddings}
                      style={{
                        ...smallBtnStyle,
                        opacity:
                          backfilling ||
                          embeddedCount >= totalSnippets ||
                          !syncStatus?.hasOpenRouterKey
                            ? 0.55
                            : 1,
                      }}
                    >
                      {backfilling
                        ? 'Embedding...'
                        : embeddedCount >= totalSnippets
                          ? 'Up to date'
                          : `Embed ${totalSnippets - embeddedCount} missing`}
                    </styled.button>
                    {syncStatus?.hasOpenRouterKey && (
                      <styled.button
                        type="button"
                        onClick={onClearOpenRouterKey}
                        style={smallBtnStyle}
                      >
                        Remove key
                      </styled.button>
                    )}
                  </div>
                </div>

                {!syncStatus?.hasOpenRouterKey && (
                  <div style={{ display: 'flex', gap: 6 }}>
                    <input
                      type="password"
                      value={openRouterInput}
                      onChange={(e) => setOpenRouterInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && openRouterInput.trim()) {
                          onSaveOpenRouterKey(openRouterInput)
                          setOpenRouterInput('')
                        }
                      }}
                      placeholder="OpenRouter API key"
                      style={{
                        flex: 1,
                        padding: '6px 10px',
                        borderRadius: 7,
                        border: '1px solid var(--border)',
                        background: 'var(--surface)',
                        color: 'var(--fg)',
                        fontSize: 12,
                        outline: 'none',
                      }}
                    />
                    <styled.button
                      type="button"
                      disabled={!openRouterInput.trim()}
                      onClick={() => {
                        onSaveOpenRouterKey(openRouterInput)
                        setOpenRouterInput('')
                      }}
                      style={{
                        ...smallBtnStyle,
                        background: 'var(--accent)',
                        border: 'none',
                        color: 'var(--accent-fg)',
                        fontWeight: 600,
                        opacity: openRouterInput.trim() ? 1 : 0.55,
                      }}
                    >
                      Save
                    </styled.button>
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'taxonomy' && (
            <>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 8,
                  marginBottom: 10,
                  flexWrap: 'wrap',
                }}
              >
                <div style={{ display: 'inline-flex', gap: 4 }}>
                  {(
                    [
                      ['all', `All (${allEntities.length})`],
                      ['person', `People (${peopleCount})`],
                      ['project', `Projects (${projectsCount})`],
                      ['topic', `Topics (${topicsCount})`],
                    ] as const
                  ).map(([key, label]) => {
                    const active = taxonomyFilter === key
                    return (
                      <styled.button
                        key={key}
                        type="button"
                        onClick={() => {
                          setTaxonomyFilter(key)
                          if (key !== 'all') setNewType(key)
                        }}
                        style={{
                          padding: '3px 9px',
                          borderRadius: 999,
                          border: active
                            ? '1px solid var(--border-strong)'
                            : '1px solid transparent',
                          background: active
                            ? 'var(--surface-active)'
                            : 'transparent',
                          color: active ? 'var(--fg)' : 'var(--fg-secondary)',
                          fontSize: 11,
                          fontWeight: active ? 600 : 400,
                          cursor: 'pointer',
                          '&:hover': {
                            background: 'var(--surface-hover)',
                            color: 'var(--fg)',
                          },
                        }}
                      >
                        {label}
                      </styled.button>
                    )
                  })}
                </div>
                <div
                  style={{
                    position: 'relative',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                  }}
                >
                  <input
                    value={taxonomyQuery}
                    onChange={(e) => setTaxonomyQuery(e.target.value)}
                    placeholder="Filter..."
                    style={{
                      ...controlStyle,
                      width: 140,
                    }}
                  />
                  <styled.button
                    type="button"
                    onClick={() => {
                      if (taxonomyFilter !== 'all') setNewType(taxonomyFilter)
                      setAddOpen((v) => !v)
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      height: 30,
                      padding: '0px 10px',
                      borderRadius: 7,
                      border: 'none',
                      background: 'var(--accent)',
                      color: 'var(--accent-fg)',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                      whiteSpace: 'nowrap',
                      '&:hover': { background: 'var(--accent-hover)' },
                    }}
                  >
                    <Plus size={13} strokeWidth={2.2} />
                    <span>Add</span>
                  </styled.button>

                  {addOpen && (
                    <div
                      data-taxonomy-add-popover
                      style={{
                        position: 'absolute',
                        top: 36,
                        right: 0,
                        width: 280,
                        padding: 12,
                        borderRadius: 10,
                        background: 'var(--surface)',
                        border: '1px solid var(--border-strong)',
                        boxShadow: 'var(--shadow-popover)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                        zIndex: 20,
                      }}
                    >
                      <div style={{ display: 'flex', gap: 6 }}>
                        <select
                          aria-label="Entity type"
                          value={newType}
                          onChange={(e) =>
                            setNewType(e.target.value as EntityType)
                          }
                          style={{
                            ...controlStyle,
                            flex: 1,
                          }}
                        >
                          <option value="person">Person</option>
                          <option value="project">Project</option>
                          <option value="topic">Topic</option>
                        </select>
                        {(newType === 'project' || newType === 'topic') && (
                          <select
                            aria-label="Scope"
                            value={newScope}
                            onChange={(e) =>
                              setNewScope(e.target.value as ProjectScope)
                            }
                            style={{
                              ...controlStyle,
                              flex: 1,
                            }}
                          >
                            <option value="work">Work</option>
                            <option value="personal">Personal</option>
                          </select>
                        )}
                      </div>
                      <input
                        autoFocus
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') addEntity()
                        }}
                        placeholder={`Add ${ENTITY_LABEL[newType].toLowerCase()}...`}
                        style={{
                          ...controlStyle,
                          width: '100%',
                          fontSize: 13,
                        }}
                      />
                      {newType === 'person' && (
                        <input
                          value={newRole}
                          onChange={(e) => setNewRole(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') addEntity()
                          }}
                          placeholder="Role (optional)"
                          style={{
                            ...controlStyle,
                            width: '100%',
                            fontSize: 13,
                          }}
                        />
                      )}
                      {newType !== 'person' && (
                        <input
                          value={newDescription}
                          onChange={(e) => setNewDescription(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') addEntity()
                          }}
                          placeholder="Description (optional)"
                          style={{
                            ...controlStyle,
                            width: '100%',
                            fontSize: 12,
                          }}
                        />
                      )}
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'flex-end',
                          gap: 6,
                        }}
                      >
                        <styled.button
                          type="button"
                          onClick={() => setAddOpen(false)}
                          style={{ ...smallBtnStyle, height: 30 }}
                        >
                          Cancel
                        </styled.button>
                        <styled.button
                          type="button"
                          onClick={addEntity}
                          disabled={!newName.trim()}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            height: 30,
                            padding: '0px 12px',
                            borderRadius: 6,
                            border: 'none',
                            background: 'var(--accent)',
                            color: 'var(--accent-fg)',
                            fontSize: 12,
                            fontWeight: 600,
                            cursor: newName.trim() ? 'pointer' : 'default',
                            opacity: newName.trim() ? 1 : 0.55,
                            '&:hover': { background: 'var(--accent-hover)' },
                          }}
                        >
                          Create
                        </styled.button>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {pendingDelete && (
                <div
                  data-delete-entity-dialog
                  style={{
                    marginBottom: 10,
                    padding: '10px 12px',
                    borderRadius: 9,
                    background: 'var(--bg)',
                    border: '1px solid var(--border-strong)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 10,
                    flexWrap: 'wrap',
                  }}
                >
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: 12,
                    }}
                  >
                    <span style={{ fontWeight: 600, color: 'var(--fg)' }}>
                      {pendingDelete.name}
                    </span>
                    <span style={{ color: 'var(--fg-dim)' }}>
                      {pendingDelete.count}{' '}
                      {pendingDelete.count === 1 ? 'snippet' : 'snippets'}
                    </span>
                  </div>
                  <div style={{ display: 'inline-flex', gap: 6 }}>
                    <styled.button
                      type="button"
                      onClick={() => {
                        onDeleteEntity(
                          pendingDelete.type,
                          pendingDelete.id,
                          'detach',
                        )
                        setPendingDelete(null)
                      }}
                      style={smallBtnStyle}
                    >
                      Detach label
                    </styled.button>
                    <styled.button
                      type="button"
                      onClick={() => {
                        onDeleteEntity(
                          pendingDelete.type,
                          pendingDelete.id,
                          'archive-exclusive',
                        )
                        setPendingDelete(null)
                      }}
                      style={{
                        ...smallBtnStyle,
                        borderColor: 'var(--danger)',
                        background: 'var(--danger-bg)',
                        color: 'var(--danger)',
                        fontWeight: 600,
                      }}
                    >
                      Archive exclusive
                    </styled.button>
                    <styled.button
                      type="button"
                      onClick={() => setPendingDelete(null)}
                      style={smallBtnStyle}
                    >
                      Cancel
                    </styled.button>
                  </div>
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                {visibleEntities.map((entity) => {
                  const key = `${entity.type}:${entity.id}`
                  const isEditing = editingKey === key
                  const tone = chipTone(entity.type)

                  if (isEditing) {
                    return (
                      <div
                        key={key}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 6,
                          minHeight: 44,
                          padding: '6px 10px',
                          borderRadius: 8,
                          background: 'var(--bg)',
                          border: '1px solid var(--border-strong)',
                        }}
                      >
                        <input
                          value={editName}
                          autoFocus
                          onChange={(e) => setEditName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') saveEdit(entity)
                            else if (e.key === 'Escape') {
                              e.stopPropagation()
                              setEditingKey(null)
                            }
                          }}
                          style={{
                            ...rowControlStyle,
                            flex: 1,
                            minWidth: 100,
                            fontSize: 13,
                          }}
                        />
                        {entity.type === 'person' && (
                          <input
                            value={editRole}
                            onChange={(e) => setEditRole(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') saveEdit(entity)
                            }}
                            placeholder="Role"
                            style={{
                              ...rowControlStyle,
                              width: 130,
                            }}
                          />
                        )}
                        {entity.type !== 'person' && (
                          <input
                            value={editDescription}
                            onChange={(e) => setEditDescription(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') saveEdit(entity)
                            }}
                            placeholder="Description"
                            style={{
                              ...rowControlStyle,
                              flex: 1,
                              minWidth: 110,
                            }}
                          />
                        )}
                        {(entity.type === 'project' ||
                          entity.type === 'topic') && (
                          <select
                            value={editScope}
                            onChange={(e) =>
                              setEditScope(e.target.value as ProjectScope)
                            }
                            style={rowControlStyle}
                          >
                            <option value="work">work</option>
                            <option value="personal">personal</option>
                          </select>
                        )}
                        {entity.type === 'project' && (
                          <select
                            value={editStatus}
                            onChange={(e) =>
                              setEditStatus(e.target.value as ProjectStatus)
                            }
                            style={rowControlStyle}
                          >
                            <option value="active">active</option>
                            <option value="paused">paused</option>
                            <option value="done">done</option>
                          </select>
                        )}
                        <styled.button
                          type="button"
                          onClick={() => saveEdit(entity)}
                          style={{
                            ...smallBtnStyle,
                            background: 'var(--accent)',
                            border: 'none',
                            color: 'var(--accent-fg)',
                            fontWeight: 600,
                          }}
                        >
                          Save
                        </styled.button>
                        <styled.button
                          type="button"
                          onClick={() => setEditingKey(null)}
                          style={smallBtnStyle}
                        >
                          Cancel
                        </styled.button>
                      </div>
                    )
                  }

                  return (
                    <div
                      key={key}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 10,
                        minHeight: 44,
                        padding: '6px 10px',
                        borderRadius: 8,
                        background: 'var(--bg)',
                        border: '1px solid var(--border)',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                          minWidth: 0,
                          flex: 1,
                        }}
                      >
                        <span
                          style={{
                            padding: '1px 7px',
                            borderRadius: 999,
                            background: tone.bg,
                            color: tone.fg,
                            fontSize: 10,
                            fontWeight: 600,
                            flexShrink: 0,
                          }}
                        >
                          {ENTITY_LABEL[entity.type]}
                        </span>
                        <styled.button
                          type="button"
                          onClick={() => {
                            onFilterTag({
                              id: entity.id,
                              type: entity.type,
                              name: entity.name,
                              slug: entity.slug,
                            })
                            onClose()
                          }}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: 'var(--fg)',
                            fontSize: 13,
                            fontWeight: 500,
                            padding: 0,
                            cursor: 'pointer',
                            textAlign: 'left',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            '&:hover': { color: 'var(--accent)' },
                          }}
                        >
                          {entity.name}
                        </styled.button>
                        {entity.role && (
                          <span
                            style={{ fontSize: 11, color: 'var(--fg-dim)' }}
                          >
                            {entity.role}
                          </span>
                        )}
                        {entity.type === 'project' && (
                          <span
                            style={{ fontSize: 11, color: 'var(--fg-dim)' }}
                          >
                            {entity.scope ?? 'work'} ·{' '}
                            {entity.status ?? 'active'}
                          </span>
                        )}
                        {entity.type === 'topic' &&
                          entity.scope === 'personal' && (
                            <span
                              style={{ fontSize: 11, color: 'var(--fg-dim)' }}
                            >
                              personal
                            </span>
                          )}
                        {entity.archivedAt ? (
                          <span
                            style={{ fontSize: 11, color: 'var(--fg-dim)' }}
                          >
                            archived
                          </span>
                        ) : null}
                        <span style={{ fontSize: 11, color: 'var(--fg-dim)' }}>
                          ({entity.count})
                        </span>
                      </div>
                      <div style={{ display: 'inline-flex', gap: 6 }}>
                        <styled.button
                          type="button"
                          onClick={() => startEdit(entity)}
                          style={smallBtnStyle}
                        >
                          Edit
                        </styled.button>
                        <styled.button
                          type="button"
                          onClick={() =>
                            onUpsertEntity({
                              type: entity.type,
                              id: entity.id,
                              name: entity.name,
                              archived: !entity.archivedAt,
                            })
                          }
                          style={smallBtnStyle}
                        >
                          {entity.archivedAt ? 'Restore' : 'Archive'}
                        </styled.button>
                        <styled.button
                          type="button"
                          onClick={() => {
                            if (entity.count > 0) setPendingDelete(entity)
                            else
                              onDeleteEntity(entity.type, entity.id, 'detach')
                          }}
                          style={{
                            ...smallBtnStyle,
                            color: 'var(--danger)',
                          }}
                        >
                          Delete
                        </styled.button>
                      </div>
                    </div>
                  )
                })}
                {visibleEntities.length === 0 && (
                  <div
                    style={{
                      padding: '20px 0px',
                      color: 'var(--fg-dim)',
                      fontSize: 13,
                    }}
                  >
                    No matching taxonomy items.
                  </div>
                )}
              </div>
            </>
          )}

          {tab === 'appearance' && (
            <div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 10,
                  marginBottom: 14,
                  padding: '8px 10px',
                  borderRadius: 8,
                  background: 'var(--bg)',
                  border: '1px solid var(--border)',
                  flexWrap: 'wrap',
                }}
              >
                <label
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 13,
                  }}
                >
                  <input
                    type="checkbox"
                    checked={themePreference.mode === 'system'}
                    onChange={(e) => {
                      if (e.target.checked) {
                        onChangeThemePreference({
                          mode: 'system',
                          lightName: 'Ember Light',
                          darkName: 'Ember Dark',
                        })
                      } else {
                        onChangeThemePreference({
                          mode: 'fixed',
                          theme: activeTheme,
                        })
                      }
                    }}
                  />
                  <span>Follow system light/dark</span>
                </label>

                {themePreference.mode === 'system' && (
                  <div
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 8,
                      fontSize: 12,
                    }}
                  >
                    <select
                      value={themePreference.lightName}
                      onChange={(e) =>
                        onChangeThemePreference({
                          ...themePreference,
                          lightName: e.target.value,
                        })
                      }
                      style={{
                        padding: '4px 6px',
                        borderRadius: 6,
                        border: '1px solid var(--border)',
                        background: 'var(--surface)',
                        color: 'var(--fg)',
                        fontSize: 12,
                      }}
                    >
                      {lightPresets.map((p) => (
                        <option key={p.name} value={p.name}>
                          Light: {p.name}
                        </option>
                      ))}
                    </select>
                    <select
                      value={themePreference.darkName}
                      onChange={(e) =>
                        onChangeThemePreference({
                          ...themePreference,
                          darkName: e.target.value,
                        })
                      }
                      style={{
                        padding: '4px 6px',
                        borderRadius: 6,
                        border: '1px solid var(--border)',
                        background: 'var(--surface)',
                        color: 'var(--fg)',
                        fontSize: 12,
                      }}
                    >
                      {darkPresets.map((p) => (
                        <option key={p.name} value={p.name}>
                          Dark: {p.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
                  gap: 8,
                  marginBottom: 16,
                }}
              >
                {THEME_PRESETS.map((preset) => {
                  const selected =
                    themePreference.mode === 'fixed' &&
                    activeTheme.name === preset.name
                  return (
                    <styled.button
                      key={preset.name}
                      type="button"
                      onClick={() => selectPreset(preset)}
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                        padding: 10,
                        borderRadius: 9,
                        border: selected
                          ? '1px solid var(--accent)'
                          : '1px solid var(--border)',
                        boxShadow: selected
                          ? 'inset 0 0 0 1px var(--accent)'
                          : 'none',
                        background: preset.bg,
                        color: preset.fg,
                        textAlign: 'left',
                        cursor: 'pointer',
                        '&:hover': {
                          borderColor: 'var(--accent)',
                          boxShadow: 'inset 0 0 0 1px var(--accent)',
                        },
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          width: '100%',
                        }}
                      >
                        <span style={{ fontSize: 12, fontWeight: 600 }}>
                          {preset.name}
                        </span>
                        <span
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: 999,
                            background: preset.accent,
                          }}
                        />
                      </div>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <span
                          style={{
                            width: 16,
                            height: 6,
                            borderRadius: 999,
                            background: preset.chips.person,
                          }}
                        />
                        <span
                          style={{
                            width: 16,
                            height: 6,
                            borderRadius: 999,
                            background: preset.chips.project,
                          }}
                        />
                        <span
                          style={{
                            width: 16,
                            height: 6,
                            borderRadius: 999,
                            background: preset.chips.topic,
                          }}
                        />
                        <span
                          style={{
                            width: 16,
                            height: 6,
                            borderRadius: 999,
                            background: preset.chips.decision,
                          }}
                        />
                      </div>
                    </styled.button>
                  )
                })}
              </div>

              <div>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    marginBottom: 6,
                  }}
                >
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      letterSpacing: 0.5,
                      textTransform: 'uppercase',
                      color: 'var(--fg-secondary)',
                    }}
                  >
                    Theme JSON
                  </span>
                  <div style={{ display: 'inline-flex', gap: 6 }}>
                    <styled.button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(jsonText)
                        setCopied(true)
                        setTimeout(() => setCopied(false), 1200)
                      }}
                      style={smallBtnStyle}
                    >
                      {copied ? 'Copied' : 'Copy JSON'}
                    </styled.button>
                    <styled.button
                      type="button"
                      onClick={applyCustomJson}
                      style={{
                        ...smallBtnStyle,
                        background: 'var(--accent)',
                        border: 'none',
                        color: 'var(--accent-fg)',
                        fontWeight: 600,
                      }}
                    >
                      Apply JSON
                    </styled.button>
                  </div>
                </div>
                <textarea
                  value={jsonText}
                  onChange={(e) => setJsonText(e.target.value)}
                  style={{
                    width: '100%',
                    height: 170,
                    padding: 10,
                    borderRadius: 8,
                    border: '1px solid var(--border-strong)',
                    background: 'var(--bg)',
                    color: 'var(--fg)',
                    fontFamily:
                      'ui-monospace, SFMono-Regular, Menlo, monospace',
                    fontSize: 11,
                    lineHeight: 1.5,
                    outline: 'none',
                  }}
                />
                {jsonError && (
                  <div
                    style={{
                      marginTop: 6,
                      fontSize: 12,
                      color: 'var(--danger)',
                    }}
                  >
                    {jsonError}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
