import type { Schema, SchemaType } from '@based/sdk'

const person = {
  props: {
    name: {
      type: 'string',
      min: 1,
      maxBytes: 80,
      required: true,
      description: 'Display name of the person.',
    },
    slug: {
      type: 'alias',
      format: 'slug',
      maxBytes: 80,
      required: true,
      description: 'Unique normalized slug for fast lookup and deduplication.',
    },
    role: {
      type: 'string',
      maxBytes: 120,
      description: 'Optional role or context, e.g. Staff Engineer.',
    },
    archivedAt: {
      type: 'timestamp',
      description: 'When this person was archived (0/unset when active).',
    },
    updatedAt: {
      type: 'timestamp',
      on: 'update',
      description: 'When this person record was last modified.',
    },
  },
} as const satisfies SchemaType

const project = {
  props: {
    name: {
      type: 'string',
      min: 1,
      maxBytes: 100,
      required: true,
      description: 'Display name of the work or personal project.',
    },
    slug: {
      type: 'alias',
      format: 'slug',
      maxBytes: 100,
      required: true,
      description: 'Unique normalized slug for fast lookup and deduplication.',
    },
    scope: {
      type: 'enum',
      enum: ['work', 'personal'],
      default: 'work',
      description: 'Whether this project is a work initiative or personal.',
    },
    status: {
      type: 'enum',
      enum: ['active', 'paused', 'done'],
      default: 'active',
      description:
        'Lifecycle state so completed projects stay out of hot views.',
    },
    description: {
      type: 'string',
      maxBytes: 400,
      description: 'Optional short summary of the project.',
    },
    archivedAt: {
      type: 'timestamp',
      description: 'When this project was archived (0/unset when active).',
    },
    updatedAt: {
      type: 'timestamp',
      on: 'update',
      description: 'When this project record was last modified.',
    },
  },
} as const satisfies SchemaType

const topic = {
  props: {
    name: {
      type: 'string',
      min: 1,
      maxBytes: 80,
      required: true,
      description:
        'Display name of a topic, running list, or recurring forum/agenda.',
    },
    slug: {
      type: 'alias',
      format: 'slug',
      maxBytes: 80,
      required: true,
      description: 'Unique normalized slug for fast lookup and deduplication.',
    },
    scope: {
      type: 'enum',
      enum: ['work', 'personal'],
      default: 'work',
      description: 'Whether this topic is work or personal.',
    },
    description: {
      type: 'string',
      maxBytes: 400,
      description: 'Optional short description of this topic or forum.',
    },
    archivedAt: {
      type: 'timestamp',
      description: 'When this topic was archived (0/unset when active).',
    },
    updatedAt: {
      type: 'timestamp',
      on: 'update',
      description: 'When this topic record was last modified.',
    },
  },
} as const satisfies SchemaType

const snippet = {
  props: {
    body: {
      type: 'string',
      min: 1,
      required: true,
      description:
        'Verbatim captured text in Dutch or English, unbounded length.',
    },
    kind: {
      type: 'enum',
      enum: ['thought', 'decision', 'thread'],
      default: 'thought',
      description:
        'Stateless thought or decision, or a radar thread kept alive until resolved.',
    },
    status: {
      type: 'enum',
      enum: ['open', 'resolved'],
      default: 'open',
      description: 'Active or resolved state (meaningful for thread snippets).',
    },
    resolvedAt: {
      type: 'timestamp',
      description: 'When a thread was resolved/quieted.',
    },
    archivedAt: {
      type: 'timestamp',
      description: 'When the snippet was archived to Logbook.',
    },
    unassigned: {
      type: 'boolean',
      default: true,
      description:
        'True when linked to no people, projects, or topics (places snippet in Inbox).',
    },
    requestId: {
      type: 'alias',
      maxBytes: 64,
      description:
        'Optional idempotency key (e.g. Capture Launcher UUID) preventing duplicate writes on retry.',
    },
    uuid: {
      type: 'alias',
      maxBytes: 64,
      description:
        'Stable cross-device sync UUID referenced by the decentralized iCloud op-log.',
    },
    embedding: {
      type: 'vector',
      size: 1536,
      baseType: 'float32',
      description:
        'Semantic embedding vector generated via OpenRouter (openai/text-embedding-3-small).',
    },
    hasEmbedding: {
      type: 'boolean',
      default: false,
      description:
        'True once a semantic embedding vector has been stored for this snippet.',
    },
    createdAt: {
      type: 'timestamp',
      default: 'now',
      description:
        'When the snippet was captured (defaults to creation time; accepts backdated timestamps).',
    },
    updatedAt: {
      type: 'timestamp',
      on: 'update',
      description: 'When the snippet was last modified.',
    },
    people: {
      items: { ref: 'person', prop: 'snippets' },
      description: 'People this snippet relates to.',
    },
    projects: {
      items: { ref: 'project', prop: 'snippets' },
      description: 'Projects or initiatives this snippet relates to.',
    },
    topics: {
      items: { ref: 'topic', prop: 'snippets' },
      description: 'Topics, running lists, or agendas this snippet relates to.',
    },
  },
} as const satisfies SchemaType

const schema = {
  types: {
    person,
    project,
    topic,
    snippet,
  },
} as const satisfies Schema

export default schema
