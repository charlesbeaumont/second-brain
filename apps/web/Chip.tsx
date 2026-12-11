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

export const ChipButton = ({
  style,
  ...rest
}: Omit<ComponentProps<'button'>, 'ref'>) => (
  <styled.button
    {...rest}
    style={{
      display: 'inline-flex',
      alignItems: 'center',
      gap: 4,
      padding: '2px 8px',
      borderRadius: 999,
      border: 'none',
      fontSize: 11,
      fontWeight: 500,
      lineHeight: 1.4,
      whiteSpace: 'nowrap',
      cursor: 'pointer',
      '&:hover': {
        filter: 'brightness(0.95)',
      },
      ...style,
    }}
  />
)
