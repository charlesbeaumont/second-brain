import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronRight, X } from 'lucide-react'
import { styled } from '@based'
import type { EntitySummary } from '../../packages/core/brain-view.js'
import type {
  EntityType,
  ProjectScope,
  ProjectStatus,
} from '../../packages/core/entities.js'
import {
  familyOf,
  findPresetByName,
  parseThemeJson,
  presetFor,
  THEME_FAMILIES,
  type ThemeConfig,
  type ThemeFamily,
} from '../../packages/core/themes.js'
import { TypeLabel } from './Chip.js'
import { systemPreference, type ThemePreference } from './theme-store.js'
import { pointerMoved } from './use-dismiss.js'

const TABS = ['Labels', 'Appearance', 'Sync'] as const
type Tab = (typeof TABS)[number]

const LABEL_FILTERS = [
  ['all', 'All'],
  ['person', 'People'],
  ['project', 'Projects'],
  ['topic', 'Topics'],
] as const

const ENTITY_ORDER: Record<EntityType, number> = {
  person: 0,
  project: 1,
  topic: 2,
}

export type LabelPayload = {
  type: EntityType
  id?: number
  name: string
  role?: string | null
  description?: string | null
  scope?: ProjectScope
  status?: ProjectStatus
  archived?: boolean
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
  onUpsertEntity: (payload: LabelPayload) => void
  onDeleteEntity: (
    type: EntityType,
    id: number,
    mode?: 'detach' | 'archive-exclusive',
  ) => void
  onChangeThemePreference: (pref: ThemePreference) => void
  onClose: () => void
}

const quietButton = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 4,
  padding: '4px 8px',
  borderRadius: 6,
  border: 'none',
  background: 'transparent',
  color: 'var(--fg-secondary)',
  fontSize: 12,
  cursor: 'pointer',
  whiteSpace: 'nowrap',
  '&:hover': { background: 'var(--surface-active)', color: 'var(--fg)' },
} as const

const primaryButton = {
  ...quietButton,
  background: 'var(--accent)',
  color: 'var(--accent-fg)',
  fontWeight: 500,
  '&:hover': { background: 'var(--accent-hover)' },
} as const

const field = {
  minWidth: 0,
  padding: '6px 8px',
  borderRadius: 6,
  border: '1px solid var(--border)',
  background: 'var(--bg)',
  color: 'var(--fg)',
  fontSize: 13,
  outline: 'none',
} as const

const LabelForm = ({
  entity,
  initialType,
  onSubmit,
  onCancel,
}: {
  entity?: EntitySummary
  initialType: EntityType
  onSubmit: (payload: LabelPayload) => void
  onCancel: () => void
}) => {
  const [type, setType] = useState<EntityType>(entity?.type ?? initialType)
  const [name, setName] = useState(entity?.name ?? '')
  const [detail, setDetail] = useState(
    (entity?.type === 'person' ? entity.role : entity?.description) ?? '',
  )
  const [scope, setScope] = useState<ProjectScope>(entity?.scope ?? 'work')
  const [status, setStatus] = useState<ProjectStatus>(
    entity?.status ?? 'active',
  )
  const submit = () => {
    if (!name.trim()) return
    const text = detail.trim() || (entity ? null : undefined)
    onSubmit({
      type,
      ...(entity ? { id: entity.id } : {}),
      name: name.trim(),
      ...(text === undefined
        ? {}
        : type === 'person'
          ? { role: text }
          : { description: text }),
      ...(type === 'person' ? {} : { scope }),
      ...(type === 'project' ? { status } : {}),
    })
  }

  return (
    <div
      data-label-form
      onKeyDown={(e) => {
        if (e.key === 'Enter' && e.target instanceof HTMLInputElement) {
          e.preventDefault()
          e.stopPropagation()
          submit()
        }
      }}
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: 6,
        padding: 8,
        margin: '2px 0px',
        borderRadius: 6,
        background: 'var(--surface-hover)',
      }}
    >
      {!entity && (
        <select
          aria-label="Type"
          value={type}
          onChange={(e) => setType(e.target.value as EntityType)}
          style={{ ...field, fontSize: 12 }}
        >
          <option value="person">Person</option>
          <option value="project">Project</option>
          <option value="topic">Topic</option>
        </select>
      )}
      <input
        autoFocus
        aria-label="Name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Name"
        style={{ ...field, flex: '1 1 150px' }}
      />
      <input
        aria-label={type === 'person' ? 'Role' : 'Description'}
        value={detail}
        onChange={(e) => setDetail(e.target.value)}
        placeholder={type === 'person' ? 'Role' : 'Description'}
        style={{ ...field, flex: '1 1 130px' }}
      />
      {type !== 'person' && (
        <select
          aria-label="Scope"
          value={scope}
          onChange={(e) => setScope(e.target.value as ProjectScope)}
          style={{ ...field, fontSize: 12 }}
        >
          <option value="work">Work</option>
          <option value="personal">Personal</option>
        </select>
      )}
      {type === 'project' && entity && (
        <select
          aria-label="Status"
          value={status}
          onChange={(e) => setStatus(e.target.value as ProjectStatus)}
          style={{ ...field, fontSize: 12 }}
        >
          <option value="active">Active</option>
          <option value="paused">Paused</option>
          <option value="done">Done</option>
        </select>
      )}
      <div style={{ display: 'flex', gap: 4, marginLeft: 'auto' }}>
        <styled.button type="button" onClick={onCancel} style={quietButton}>
          Cancel
        </styled.button>
        <styled.button
          type="button"
          disabled={!name.trim()}
          onClick={submit}
          style={{ ...primaryButton, opacity: name.trim() ? 1 : 0.5 }}
        >
          {entity ? 'Save' : 'Create'}
        </styled.button>
      </div>
    </div>
  )
}

type LabelsProps = Pick<
  ManagePopoverProps,
  'allEntities' | 'onUpsertEntity' | 'onDeleteEntity'
>

const Labels = ({
  allEntities,
  onUpsertEntity,
  onDeleteEntity,
}: LabelsProps) => {
  const [filter, setFilter] = useState<'all' | EntityType>('all')
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  // 'new' or `${type}:${id}`
  const [editing, setEditing] = useState<string | null>(null)
  const [deleting, setDeleting] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  const needle = query.trim().toLowerCase()
  const shown = allEntities
    .filter(
      (e) =>
        (filter === 'all' || e.type === filter) &&
        (!needle ||
          e.name.toLowerCase().includes(needle) ||
          e.slug.includes(needle) ||
          e.role?.toLowerCase().includes(needle)),
    )
    .sort(
      (a, b) =>
        (a.archivedAt ? 1 : 0) - (b.archivedAt ? 1 : 0) ||
        ENTITY_ORDER[a.type] - ENTITY_ORDER[b.type] ||
        a.name.localeCompare(b.name),
    )
  const active = Math.min(activeIndex, shown.length - 1)
  const keyOf = (e: EntitySummary) => `${e.type}:${e.id}`

  useEffect(() => {
    if (!editing && !deleting) inputRef.current?.focus({ preventScroll: true })
  }, [editing, deleting])

  const close = () => {
    setEditing(null)
    setDeleting(null)
  }

  return (
    <div
      onKeyDown={(e) => {
        if (e.key === 'Escape' && (editing || deleting)) {
          e.preventDefault()
          e.stopPropagation()
          close()
          return
        }
        if (editing || deleting) return
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault()
          const next = Math.max(
            0,
            Math.min(
              active + (e.key === 'ArrowDown' ? 1 : -1),
              shown.length - 1,
            ),
          )
          setActiveIndex(next)
          listRef.current
            ?.querySelectorAll('[data-label-row]')
            [next]?.scrollIntoView({ block: 'nearest' })
        } else if (e.key === 'Enter' && e.target === inputRef.current) {
          e.preventDefault()
          if (shown[active]) setEditing(keyOf(shown[active]))
        }
      }}
      style={{
        display: 'flex',
        flexDirection: 'column',
        minHeight: 0,
        flex: 1,
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: 2,
          padding: '10px 16px 6px 18px',
        }}
      >
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActiveIndex(0)
          }}
          placeholder="Find a label…"
          style={{
            flex: '1 1 140px',
            minWidth: 0,
            padding: '4px 0px',
            border: 'none',
            background: 'transparent',
            color: 'var(--fg)',
            fontSize: 13,
            outline: 'none',
          }}
        />
        {LABEL_FILTERS.map(([key, label]) => (
          <styled.button
            key={key}
            type="button"
            aria-pressed={filter === key}
            onClick={() => {
              setFilter(key)
              setActiveIndex(0)
              close()
              inputRef.current?.focus()
            }}
            style={{
              ...quietButton,
              color: filter === key ? 'var(--fg)' : 'var(--fg-dim)',
            }}
          >
            {label}
          </styled.button>
        ))}
        <styled.button
          type="button"
          onClick={() => {
            close()
            setEditing('new')
          }}
          style={quietButton}
        >
          + New
        </styled.button>
      </div>

      <div
        ref={listRef}
        style={{
          minHeight: 0,
          flex: 1,
          overflowY: 'auto',
          padding: '0px 8px 10px',
        }}
      >
        {editing === 'new' && (
          <LabelForm
            initialType={filter === 'all' ? 'topic' : filter}
            onCancel={close}
            onSubmit={(payload) => {
              onUpsertEntity(payload)
              close()
            }}
          />
        )}
        {shown.map((entity, index) => {
          const key = keyOf(entity)
          if (editing === key) {
            return (
              <LabelForm
                key={key}
                entity={entity}
                initialType={entity.type}
                onCancel={close}
                onSubmit={(payload) => {
                  onUpsertEntity(payload)
                  close()
                }}
              />
            )
          }
          const isActive = index === active
          const isDeleting = deleting === key
          const meta = [
            entity.role,
            entity.type !== 'person' && entity.scope === 'personal'
              ? 'Personal'
              : null,
            entity.status === 'paused'
              ? 'Paused'
              : entity.status === 'done'
                ? 'Done'
                : null,
            entity.archivedAt ? 'Archived' : null,
          ].filter(Boolean)
          return (
            <div
              key={key}
              data-label-row
              aria-current={isActive}
              onMouseMove={(e) => {
                if (pointerMoved(e) && !deleting) setActiveIndex(index)
              }}
              onClick={() => {
                if (!isDeleting) setEditing(key)
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                flexWrap: isDeleting ? 'wrap' : 'nowrap',
                gap: 10,
                minHeight: 34,
                padding: '3px 6px 3px 10px',
                borderRadius: 6,
                background:
                  isActive || isDeleting
                    ? 'var(--surface-hover)'
                    : 'transparent',
                fontSize: 13,
                cursor: 'pointer',
              }}
            >
              <span
                style={{
                  flex: 1,
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  color: entity.archivedAt ? 'var(--fg-dim)' : 'var(--fg)',
                }}
              >
                {isDeleting ? `Delete ${entity.name}?` : entity.name}
                {!isDeleting && meta.length > 0 && (
                  <span
                    style={{
                      marginLeft: 8,
                      color: 'var(--fg-dim)',
                      fontSize: 12,
                    }}
                  >
                    {meta.join(' · ')}
                  </span>
                )}
              </span>
              {isDeleting ? (
                <span
                  data-delete-label
                  onClick={(e) => e.stopPropagation()}
                  style={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}
                >
                  <styled.button
                    type="button"
                    onClick={close}
                    style={quietButton}
                  >
                    Cancel
                  </styled.button>
                  {entity.count > 0 && (
                    <styled.button
                      type="button"
                      title="Archives snippets that have no other label"
                      onClick={() => {
                        onDeleteEntity(
                          entity.type,
                          entity.id,
                          'archive-exclusive',
                        )
                        close()
                      }}
                      style={quietButton}
                    >
                      Delete and archive snippets
                    </styled.button>
                  )}
                  <styled.button
                    type="button"
                    autoFocus
                    onClick={() => {
                      onDeleteEntity(entity.type, entity.id, 'detach')
                      close()
                    }}
                    style={{ ...quietButton, color: 'var(--danger)' }}
                  >
                    {entity.count > 0 ? 'Delete label only' : 'Delete'}
                  </styled.button>
                </span>
              ) : isActive ? (
                <span
                  onClick={(e) => e.stopPropagation()}
                  style={{ display: 'flex', flexShrink: 0 }}
                >
                  <styled.button
                    type="button"
                    onClick={() => setEditing(key)}
                    style={quietButton}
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
                    style={quietButton}
                  >
                    {entity.archivedAt ? 'Restore' : 'Archive'}
                  </styled.button>
                  <styled.button
                    type="button"
                    onClick={() => setDeleting(key)}
                    style={quietButton}
                  >
                    Delete
                  </styled.button>
                </span>
              ) : (
                <span
                  style={{
                    display: 'flex',
                    flexShrink: 0,
                    alignItems: 'center',
                    gap: 12,
                    paddingRight: 4,
                    color: 'var(--fg-dim)',
                    fontSize: 11,
                  }}
                >
                  {entity.count > 0 && entity.count}
                  <span style={{ width: 48 }}>
                    <TypeLabel type={entity.type} />
                  </span>
                </span>
              )}
            </div>
          )
        })}
        {shown.length === 0 && editing !== 'new' && (
          <div
            style={{
              padding: '20px 10px',
              color: 'var(--fg-dim)',
              fontSize: 13,
            }}
          >
            No labels found
          </div>
        )}
      </div>
    </div>
  )
}

const Disclosure = ({
  title,
  children,
}: {
  title: string
  children: ReactNode
}) => {
  const [open, setOpen] = useState(false)
  return (
    <div>
      <styled.button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        style={{ ...quietButton, marginLeft: -8, color: 'var(--fg-dim)' }}
      >
        <ChevronRight
          size={13}
          strokeWidth={1.75}
          style={{ transform: open ? 'rotate(90deg)' : 'none' }}
        />
        {title}
      </styled.button>
      {open && <div style={{ paddingTop: 8 }}>{children}</div>}
    </div>
  )
}

const Swatch = ({ theme }: { theme: ThemeConfig }) => (
  <span
    style={{
      flex: 1,
      display: 'flex',
      flexDirection: 'column',
      gap: 6,
      padding: 10,
      background: theme.bg,
    }}
  >
    <span
      style={{
        width: '72%',
        height: 4,
        borderRadius: 999,
        background: theme.fg,
        opacity: 0.8,
      }}
    />
    <span
      style={{
        width: '46%',
        height: 4,
        borderRadius: 999,
        background: theme.accent,
      }}
    />
    <span style={{ display: 'flex', gap: 4, marginTop: 4 }}>
      {[theme.chips.person, theme.chips.project, theme.chips.topic].map(
        (color) => (
          <span
            key={color}
            style={{
              width: 6,
              height: 6,
              borderRadius: 999,
              background: color,
            }}
          />
        ),
      )}
    </span>
  </span>
)

const MODES = [
  ['system', 'System'],
  ['light', 'Light'],
  ['dark', 'Dark'],
] as const

type AppearanceProps = Pick<
  ManagePopoverProps,
  'activeTheme' | 'themePreference' | 'onChangeThemePreference'
>

const Appearance = ({
  activeTheme,
  themePreference,
  onChangeThemePreference,
}: AppearanceProps) => {
  const [json, setJson] = useState(() => JSON.stringify(activeTheme, null, 2))
  const [jsonError, setJsonError] = useState<string | null>(null)
  const family = familyOf(activeTheme)
  const mode =
    themePreference.mode === 'system' ? 'system' : activeTheme.appearance

  const choose = (
    nextFamily: ThemeFamily,
    nextMode: (typeof MODES)[number][0],
  ) => {
    setJsonError(null)
    if (nextMode === 'system') {
      onChangeThemePreference(systemPreference(nextFamily))
    } else {
      onChangeThemePreference({
        mode: 'fixed',
        theme: presetFor(nextFamily, nextMode),
      })
    }
  }

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
      if (event.target instanceof HTMLTextAreaElement) return
      event.preventDefault()
      const index = family ? THEME_FAMILIES.indexOf(family) : -1
      const step = event.key === 'ArrowDown' ? 1 : -1
      const next = Math.max(
        0,
        Math.min(index + step, THEME_FAMILIES.length - 1),
      )
      if (next !== index) choose(THEME_FAMILIES[next]!, mode)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  })

  const applyJson = () => {
    try {
      const theme = parseThemeJson(json)
      setJsonError(null)
      const preset = findPresetByName(theme.name)
      onChangeThemePreference({
        mode: 'fixed',
        theme:
          preset && JSON.stringify(preset) !== JSON.stringify(theme)
            ? { ...theme, name: 'Custom' }
            : theme,
      })
    } catch (err) {
      setJsonError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <div
      style={{
        overflowY: 'auto',
        padding: 18,
        display: 'flex',
        flexDirection: 'column',
        gap: 18,
      }}
    >
      <div style={{ display: 'flex', gap: 10 }}>
        {THEME_FAMILIES.map((name) => (
          <styled.button
            key={name}
            type="button"
            aria-pressed={family === name}
            onClick={() => choose(name, mode)}
            style={{
              flex: 1,
              minWidth: 0,
              padding: 0,
              border: 'none',
              background: 'transparent',
              color: family === name ? 'var(--fg)' : 'var(--fg-secondary)',
              fontSize: 12,
              textAlign: 'left',
              cursor: 'pointer',
              '&:hover': { color: 'var(--fg)' },
            }}
          >
            <span
              style={{
                display: 'flex',
                overflow: 'hidden',
                borderRadius: 6,
                border: '1px solid var(--border-strong)',
                boxShadow:
                  family === name
                    ? '0 0 0 2px var(--surface), 0 0 0 3px var(--accent)'
                    : 'none',
              }}
            >
              <Swatch theme={presetFor(name, 'light')} />
              <Swatch theme={presetFor(name, 'dark')} />
            </span>
            <span style={{ display: 'block', padding: '8px 2px 0px' }}>
              {name}
            </span>
          </styled.button>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 2, marginLeft: -8 }}>
        {MODES.map(([key, label]) => (
          <styled.button
            key={key}
            type="button"
            aria-pressed={mode === key}
            onClick={() => choose(family ?? 'Matcha', key)}
            style={{
              ...quietButton,
              color: mode === key ? 'var(--fg)' : 'var(--fg-dim)',
              background:
                mode === key ? 'var(--surface-active)' : 'transparent',
            }}
          >
            {label}
          </styled.button>
        ))}
      </div>

      <Disclosure title="Custom">
        <textarea
          aria-label="Theme JSON"
          value={json}
          onChange={(e) => setJson(e.target.value)}
          style={{
            ...field,
            display: 'block',
            width: '100%',
            height: 150,
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
            fontSize: 11,
            lineHeight: 1.5,
            resize: 'vertical',
          }}
        />
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
            paddingTop: 8,
          }}
        >
          <span style={{ color: 'var(--danger)', fontSize: 12 }}>
            {jsonError}
          </span>
          <styled.button type="button" onClick={applyJson} style={quietButton}>
            Apply
          </styled.button>
        </div>
      </Disclosure>
    </div>
  )
}

type SyncProps = Omit<
  ManagePopoverProps,
  keyof LabelsProps | keyof AppearanceProps | 'onClose'
>

const Sync = ({
  totalSnippets,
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
}: SyncProps) => {
  const [url, setUrl] = useState('')
  const [token, setToken] = useState('')
  const [encryptionKey, setEncryptionKey] = useState('')
  const [apiKey, setApiKey] = useState('')
  const connected = Boolean(syncStatus?.enabled && syncStatus.cloudUrl)
  const hasKey = Boolean(syncStatus?.hasOpenRouterKey)
  const missing = Math.max(0, totalSnippets - embeddedCount)
  const canConnect = !syncing && Boolean(url.trim() && token.trim())

  const connect = () => {
    if (!canConnect) return
    onSaveCloudConfig(url, token, encryptionKey)
    setToken('')
    setEncryptionKey('')
  }
  const saveKey = () => {
    if (!apiKey.trim()) return
    onSaveOpenRouterKey(apiKey)
    setApiKey('')
  }

  const row = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    minHeight: 28,
    fontSize: 13,
  } as const
  const value = {
    color: 'var(--fg-dim)',
    fontSize: 12,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  } as const

  return (
    <div
      style={{
        overflowY: 'auto',
        padding: 18,
        display: 'flex',
        flexDirection: 'column',
        gap: 14,
      }}
    >
      <div>
        <div style={row}>
          <span>Cloud sync</span>
          <span style={value}>
            {!syncStatus
              ? ''
              : !syncStatus.enabled
                ? 'Off'
                : !connected
                  ? 'Not connected'
                  : syncing
                    ? 'Syncing…'
                    : syncError
                      ? 'Failed'
                      : 'On'}
          </span>
        </div>
        {syncError && (
          <div style={{ color: 'var(--danger)', fontSize: 12 }}>
            {syncError}
          </div>
        )}
        {connected && (
          <div style={{ ...row, minHeight: 24 }}>
            <span style={{ ...value, minWidth: 0 }}>
              {syncStatus!.cloudUrl!.replace(/^https?:\/\//, '')}
              {syncStatus!.hasEncryptionKey ? ' · Encrypted' : ''}
            </span>
            <styled.button
              type="button"
              disabled={syncing}
              onClick={onSyncNow}
              style={{
                ...quietButton,
                marginRight: -8,
                opacity: syncing ? 0.5 : 1,
              }}
            >
              Sync now
            </styled.button>
          </div>
        )}
        {syncStatus?.enabled && !connected && (
          <div
            onKeyDown={(e) => {
              if (e.key === 'Enter' && e.target instanceof HTMLInputElement)
                connect()
            }}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 6,
              paddingTop: 6,
            }}
          >
            <input
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="Sync URL"
              style={field}
            />
            <input
              type="password"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Secret token"
              style={field}
            />
            <div style={{ display: 'flex', gap: 6 }}>
              <input
                type="password"
                value={encryptionKey}
                onChange={(e) => setEncryptionKey(e.target.value)}
                placeholder="Encryption key (optional)"
                style={{ ...field, flex: 1 }}
              />
              <styled.button
                type="button"
                disabled={!canConnect}
                onClick={connect}
                style={{ ...primaryButton, opacity: canConnect ? 1 : 0.5 }}
              >
                {syncing ? 'Connecting…' : 'Connect'}
              </styled.button>
            </div>
          </div>
        )}
      </div>

      <div>
        <div style={row}>
          <span>Search by meaning</span>
          <span style={value}>
            {!syncStatus
              ? ''
              : backfilling
                ? 'Indexing…'
                : missing > 0
                  ? `${embeddedCount} of ${totalSnippets} snippets`
                  : hasKey
                    ? 'On'
                    : 'Needs a key'}
          </span>
        </div>
        {hasKey && missing > 0 && (
          <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
            <styled.button
              type="button"
              disabled={backfilling}
              onClick={onBackfillEmbeddings}
              style={{
                ...quietButton,
                marginRight: -8,
                opacity: backfilling ? 0.5 : 1,
              }}
            >
              Index the rest
            </styled.button>
          </div>
        )}
        {syncStatus && !hasKey && (
          <div style={{ display: 'flex', gap: 6, paddingTop: 6 }}>
            <input
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') saveKey()
              }}
              placeholder="OpenRouter API key"
              style={{ ...field, flex: 1 }}
            />
            <styled.button
              type="button"
              disabled={!apiKey.trim()}
              onClick={saveKey}
              style={{ ...primaryButton, opacity: apiKey.trim() ? 1 : 0.5 }}
            >
              Save
            </styled.button>
          </div>
        )}
      </div>

      {(connected || hasKey) && (
        <Disclosure title="Advanced">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 2 }}>
            {connected && (
              <>
                <styled.button
                  type="button"
                  disabled={syncing}
                  onClick={onFullRepair}
                  style={{ ...quietButton, opacity: syncing ? 0.5 : 1 }}
                >
                  Full repair
                </styled.button>
                <styled.button
                  type="button"
                  onClick={onClearCloudConfig}
                  style={quietButton}
                >
                  Disconnect
                </styled.button>
              </>
            )}
            {hasKey && (
              <styled.button
                type="button"
                onClick={onClearOpenRouterKey}
                style={quietButton}
              >
                Remove OpenRouter key
              </styled.button>
            )}
          </div>
        </Disclosure>
      )}
    </div>
  )
}

export const ManagePopover = ({
  allEntities,
  activeTheme,
  themePreference,
  onUpsertEntity,
  onDeleteEntity,
  onChangeThemePreference,
  onClose,
  ...sync
}: ManagePopoverProps) => {
  const [tab, setTab] = useState<Tab>('Labels')
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (tab !== 'Labels') panelRef.current?.focus({ preventScroll: true })
  }, [tab])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        onClose()
        return
      }
      if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
      const target = event.target
      const typing =
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        (target instanceof HTMLInputElement &&
          (target.value !== '' || target.closest('[data-label-form]')))
      if (typing) return
      event.preventDefault()
      const step = event.key === 'ArrowRight' ? 1 : -1
      setTab(
        (current) =>
          TABS[
            Math.max(0, Math.min(TABS.indexOf(current) + step, TABS.length - 1))
          ]!,
      )
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onClose])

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
        ref={panelRef}
        role="dialog"
        aria-label="Settings"
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: 560,
          height: 'min(480px, 100%)',
          display: 'flex',
          flexDirection: 'column',
          background: 'var(--surface)',
          border: '1px solid var(--border-strong)',
          borderRadius: 10,
          boxShadow: 'var(--shadow-popover)',
          overflow: 'hidden',
          outline: 'none',
        }}
      >
        <div
          style={{
            flexShrink: 0,
            display: 'flex',
            alignItems: 'center',
            gap: 2,
            padding: '8px 10px',
            borderBottom: '1px solid var(--border)',
          }}
        >
          {TABS.map((name) => (
            <styled.button
              key={name}
              type="button"
              aria-pressed={tab === name}
              onClick={() => setTab(name)}
              style={{
                ...quietButton,
                fontSize: 13,
                fontWeight: 500,
                color: tab === name ? 'var(--fg)' : 'var(--fg-dim)',
                '&:hover': { color: 'var(--fg)' },
              }}
            >
              {name}
            </styled.button>
          ))}
          <styled.button
            type="button"
            aria-label="Close settings"
            onClick={onClose}
            style={{ ...quietButton, marginLeft: 'auto', padding: 4 }}
          >
            <X size={14} strokeWidth={1.75} />
          </styled.button>
        </div>

        {tab === 'Labels' && (
          <Labels
            allEntities={allEntities}
            onUpsertEntity={onUpsertEntity}
            onDeleteEntity={onDeleteEntity}
          />
        )}
        {tab === 'Appearance' && (
          <Appearance
            activeTheme={activeTheme}
            themePreference={themePreference}
            onChangeThemePreference={onChangeThemePreference}
          />
        )}
        {tab === 'Sync' && <Sync {...sync} />}
      </div>
    </div>
  )
}
