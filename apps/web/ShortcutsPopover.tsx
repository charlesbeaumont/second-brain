import { X } from 'lucide-react'
import { styled } from '@based'

export type ShortcutsPopoverProps = {
  onClose: () => void
}

const SHORTCUTS: ReadonlyArray<{ keys: string; label: string }> = [
  {
    keys: '1 – 7',
    label:
      'Switch view (Inbox, Date, People, Projects, Topics, Threads, Logbook)',
  },
  { keys: 'Type / Cmd+F', label: 'Search snippet wording and tags' },
  { keys: '/tag', label: 'Add a tag filter chip inside search' },
  { keys: 'c', label: 'New capture popover' },
  { keys: 'm', label: 'Open settings, taxonomy & appearance' },
  { keys: '?', label: 'Show or hide shortcuts' },
  {
    keys: '↑ ↓ ← → / j k',
    label: 'Navigate rows or entity grid (Enter to open)',
  },
  { keys: 'l', label: 'Edit labels on selected snippet' },
  { keys: 't', label: 'Change kind on selected snippet' },
  { keys: 'r', label: 'Resolve or reopen selected thread' },
  { keys: 'a', label: 'Archive or restore selected snippet' },
  { keys: '⌘⌫', label: 'Archive snippet (delete permanently in Logbook)' },
  { keys: 'Esc', label: 'Close popover or clear active filter' },
]

export const ShortcutsPopover = ({ onClose }: ShortcutsPopoverProps) => (
  <div
    onClick={onClose}
    style={{
      position: 'fixed',
      inset: 0,
      background: 'rgba(0, 0, 0, 0.35)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: 16,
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
        maxWidth: 460,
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
          Shortcuts
        </span>
        <styled.button
          type="button"
          aria-label="Close shortcuts"
          onClick={onClose}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 4,
            border: 'none',
            borderRadius: 6,
            background: 'transparent',
            color: 'var(--fg-dim)',
            cursor: 'pointer',
            '&:hover': {
              background: 'var(--surface-hover)',
              color: 'var(--fg)',
            },
          }}
        >
          <X size={14} strokeWidth={1.75} />
        </styled.button>
      </div>

      <div
        style={{
          padding: '10px 16px 14px',
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        {SHORTCUTS.map((row) => (
          <div
            key={row.keys}
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 16,
              fontSize: 13,
            }}
          >
            <span style={{ color: 'var(--fg-secondary)' }}>{row.label}</span>
            <span
              style={{
                padding: '2px 7px',
                borderRadius: 6,
                background: 'var(--bg)',
                border: '1px solid var(--border)',
                color: 'var(--fg)',
                fontSize: 11,
                fontWeight: 500,
                whiteSpace: 'nowrap',
              }}
            >
              {row.keys}
            </span>
          </div>
        ))}
      </div>
    </div>
  </div>
)
