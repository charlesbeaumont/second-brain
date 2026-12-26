import { useEffect, useRef, useState } from 'react'
import { styled } from '@based'
import type { EntityType } from '../../packages/core/entities.js'
import { TypeLabel } from './Chip.js'
import { pointerMoved } from './use-dismiss.js'

export type Command = {
  id: string
  label: string
  hint?: string
  entityType?: EntityType
  // Only listed once something is typed
  searchOnly?: boolean
  // Narrows the menu instead of running and closing
  fill?: string
  run?: () => void
}

export type CommandGroup = { title?: string; commands: Command[] }

export type CommandMenuProps = {
  groups: CommandGroup[]
  onSearch: (query: string) => void
  onClose: () => void
}

const MAX_RESULTS = 30

const fold = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

const score = (label: string, query: string): number => {
  const text = fold(label)
  if (text.startsWith(query)) return 3
  const words = text.split(/[\s:\-_/]+/)
  const tokens = query.split(/\s+/)
  if (tokens.every((t) => words.some((w) => w.startsWith(t)))) return 2
  return tokens.every((t) => text.includes(t)) ? 1 : 0
}

export const CommandMenu = ({
  groups,
  onSearch,
  onClose,
}: CommandMenuProps) => {
  const [query, setQuery] = useState('')
  const [activeIndex, setActiveIndex] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const listRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    inputRef.current?.focus({ preventScroll: true })
  }, [])

  const trimmed = query.trim()
  const folded = fold(trimmed)
  const shown: CommandGroup[] = trimmed
    ? [
        {
          commands: groups
            .flatMap((group) => group.commands)
            .map((command) => ({ command, rank: score(command.label, folded) }))
            .filter(({ rank }) => rank > 0)
            .sort((a, b) => b.rank - a.rank)
            .slice(0, MAX_RESULTS)
            .map(({ command }) => command),
        },
        {
          commands: [
            {
              id: 'search',
              label: `Search snippets for “${trimmed}”`,
              run: () => onSearch(trimmed),
            },
          ],
        },
      ].filter((group) => group.commands.length > 0)
    : groups
        .map((group) => ({
          ...group,
          commands: group.commands.filter((command) => !command.searchOnly),
        }))
        .filter((group) => group.commands.length > 0)
  const flat = shown.flatMap((group) => group.commands)
  const active = Math.min(activeIndex, flat.length - 1)

  const choose = (command: Command | undefined) => {
    if (!command) return
    if (command.fill) {
      setQuery(command.fill)
      setActiveIndex(0)
      inputRef.current?.focus()
      return
    }
    onClose()
    command.run?.()
  }

  const moveTo = (index: number) => {
    const next = Math.max(0, Math.min(index, flat.length - 1))
    setActiveIndex(next)
    if (next === 0 && listRef.current) listRef.current.scrollTop = 0
    else {
      listRef.current
        ?.querySelectorAll('button')
        [next]?.scrollIntoView({ block: 'nearest' })
    }
  }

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
        padding: '84px 16px 24px',
        zIndex: 60,
      }}
    >
      <div
        role="dialog"
        aria-label="Commands"
        onClick={(e) => e.stopPropagation()}
        onMouseDown={(e) => {
          if (e.target !== inputRef.current) e.preventDefault()
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') {
            e.preventDefault()
            e.stopPropagation()
            onClose()
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            moveTo(active + (e.key === 'ArrowDown' ? 1 : -1))
          } else if (e.key === 'Enter') {
            e.preventDefault()
            if (!e.repeat) choose(flat[active])
          } else if (e.key === 'Tab') {
            e.preventDefault()
          }
        }}
        style={{
          display: 'flex',
          flexDirection: 'column',
          width: '100%',
          maxWidth: 520,
          maxHeight: 'min(460px, 100%)',
          background: 'var(--surface)',
          border: '1px solid var(--border-strong)',
          borderRadius: 10,
          boxShadow: 'var(--shadow-popover)',
          overflow: 'hidden',
        }}
      >
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActiveIndex(0)
            if (listRef.current) listRef.current.scrollTop = 0
          }}
          placeholder="Type a command or name…"
          style={{
            flexShrink: 0,
            width: '100%',
            padding: '13px 16px',
            border: 'none',
            borderBottom: '1px solid var(--border)',
            background: 'transparent',
            color: 'var(--fg)',
            fontSize: 14,
            outline: 'none',
          }}
        />
        <div
          ref={listRef}
          style={{ minHeight: 0, overflowY: 'auto', padding: 6 }}
        >
          {shown.map((group, groupIndex) => (
            <div
              key={group.title ?? group.commands[0]!.id}
              style={{ marginTop: groupIndex > 0 ? 8 : 0 }}
            >
              {group.title && (
                <div
                  data-command-group
                  style={{
                    padding: '4px 10px',
                    color: 'var(--fg-dim)',
                    fontSize: 11,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {group.title}
                </div>
              )}
              {group.commands.map((command) => {
                const index = flat.indexOf(command)
                return (
                  <styled.button
                    key={command.id}
                    type="button"
                    tabIndex={-1}
                    aria-current={index === active}
                    onMouseMove={(e) => {
                      if (pointerMoved(e)) setActiveIndex(index)
                    }}
                    onClick={() => choose(command)}
                    style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      padding: '7px 10px',
                      border: 'none',
                      borderRadius: 6,
                      background:
                        index === active
                          ? 'var(--surface-hover)'
                          : 'transparent',
                      color: 'var(--fg)',
                      fontSize: 13,
                      textAlign: 'left',
                      cursor: 'pointer',
                    }}
                  >
                    <span
                      style={{
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {command.label}
                    </span>
                    {command.entityType ? (
                      <TypeLabel type={command.entityType} />
                    ) : (
                      command.hint && (
                        <span
                          style={{
                            flexShrink: 0,
                            color: 'var(--fg-dim)',
                            fontSize: 11,
                          }}
                        >
                          {command.hint}
                        </span>
                      )
                    )}
                  </styled.button>
                )
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}
