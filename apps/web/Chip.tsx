import type { ComponentProps } from 'react'
import { styled } from '@based'
import type { EntityType } from '../../packages/core/entities.js'

export const ENTITY_TYPE_LABELS: Record<EntityType, string> = {
  person: 'Person',
  project: 'Project',
  topic: 'Topic',
}

export const chipTone = (type: EntityType): { bg: string; fg: string } => {
  if (type === 'person')
    return { bg: 'var(--chip-person-bg)', fg: 'var(--chip-person-fg)' }
  if (type === 'project')
    return { bg: 'var(--chip-project-bg)', fg: 'var(--chip-project-fg)' }
  return { bg: 'var(--chip-topic-bg)', fg: 'var(--chip-topic-fg)' }
}

const Dot = ({ type }: { type: EntityType }) => (
  <span
    style={{
      width: 6,
      height: 6,
      borderRadius: 999,
      flexShrink: 0,
      background: chipTone(type).fg,
    }}
  />
)

export const TypeLabel = ({ type }: { type: EntityType }) => (
  <span
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 5,
      flexShrink: 0,
      color: 'var(--fg-dim)',
      fontSize: 11,
      fontWeight: 400,
    }}
  >
    <Dot type={type} />
    {ENTITY_TYPE_LABELS[type]}
  </span>
)

export const ChipButton = ({
  type,
  bright,
  style,
  children,
  ...rest
}: Omit<ComponentProps<'button'>, 'ref' | 'type'> & {
  type: EntityType
  bright: boolean
}) => {
  const tone = chipTone(type)
  return (
    <styled.button
      {...rest}
      type="button"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 5,
        height: 21,
        padding: '0px 6px',
        borderRadius: 999,
        border: 'none',
        background: 'transparent',
        color: bright ? 'var(--fg)' : 'var(--fg-secondary)',
        fontSize: 12,
        whiteSpace: 'nowrap',
        cursor: 'pointer',
        '&:hover': { background: tone.bg, color: tone.fg },
        ...style,
      }}
    >
      <Dot type={type} />
      {children}
    </styled.button>
  )
}
