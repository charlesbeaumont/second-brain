import type { BasedTestFunction } from '@based'
import type { SnippetView } from '../../packages/core/brain-view.js'
import {
  applyChange,
  invertChange,
  type SnippetChange,
} from '../../packages/core/snippet-change.js'

export default (async (based, t) => {
  const run = `undo${Date.now()}`
  const url = `http://127.0.0.1:${based.server.port}/`

  await t.test('every kind of change is reversed by its inverse', async () => {
    const mara = { id: 1, name: 'Mara', slug: 'mara' }
    const billing = { id: 2, name: 'Billing', slug: 'billing' }
    const search = { id: 3, name: 'Search', slug: 'search' }
    const before: SnippetView = {
      id: 9,
      body: 'Verbatim',
      kind: 'thread',
      status: 'resolved',
      resolvedAt: 5,
      archivedAt: null,
      unassigned: false,
      createdAt: 1,
      updatedAt: 1,
      people: [mara],
      projects: [billing],
      topics: [],
    }
    const shape = (s: SnippetView) => ({
      body: s.body,
      kind: s.kind,
      status: s.status,
      archived: Boolean(s.archivedAt),
      unassigned: s.unassigned,
      labels: [...s.people, ...s.projects, ...s.topics]
        .map((e) => e.name)
        .sort(),
    })
    const changes: SnippetChange[] = [
      { body: 'Edited' },
      { kind: 'thought' },
      { status: 'open' },
      { archived: true },
      { add: { type: 'topic', name: 'Brand new' } },
      { remove: { type: 'person', id: mara.id } },
      {
        move: {
          from: { type: 'project', id: billing.id },
          to: { type: 'project', ...search },
        },
      },
    ]
    for (const change of changes) {
      const after = { ...before, ...applyChange(before, change, 100) }
      t.notEqual(JSON.stringify(shape(after)), JSON.stringify(shape(before)))
      const inverse = invertChange(before, change)!
      t.deepEqual(
        shape({ ...after, ...applyChange(after, inverse, 200) }),
        shape(before),
        JSON.stringify(change),
      )
    }

    const both = { ...before, projects: [billing, search] }
    t.deepEqual(
      invertChange(both, {
        move: {
          from: { type: 'project', id: billing.id },
          to: { type: 'project', id: search.id },
        },
      }),
      { add: { ...billing, type: 'project' } },
      'moving onto a label the note already had keeps that label',
    )
    t.equal(invertChange(before, { kind: 'thread' }), null)
    t.equal(
      invertChange(before, { add: { type: 'person', id: mara.id } }),
      null,
    )
  })

  await t.test(
    'Cmd+Z brings back an archived note, then a removed label, and says when nothing is left',
    async () => {
      const marker = `${run} archive me`
      const person = await based.call('upsert-entity', {
        type: 'person',
        name: `Mara ${run}`,
      })
      const note = await based.call('capture-snippet', {
        body: marker,
        kind: 'thought',
        people: [person.id],
      })
      const page = await based.browser.open(url)
      const pressUndo = () =>
        page.exec(({ window }) => {
          window.dispatchEvent(
            new KeyboardEvent('keydown', {
              key: 'z',
              metaKey: true,
              bubbles: true,
              cancelable: true,
            }),
          )
        })
      try {
        await page.waitFor('SnippetRow', marker)
        await pressUndo()
        await page.waitFor('footer', 'Nothing to undo')

        await page.click('SnippetRow button', `Mara ${run}`)
        await page.click('ChipPopover button', `Remove Mara ${run}`)
        await t.until(
          based.db.query('snippet', note.id).include('unassigned'),
          (n) => n?.unassigned === true,
          'label removed',
        )

        await page.exec(({ select }, target: string) => {
          ;(select('SnippetRow', target)[0] as HTMLElement).click()
        }, marker)
        await page.press('body', 'a')
        await page.waitFor('footer', 'Archived')
        await t.until(
          based.db.query('snippet', note.id).include('archivedAt'),
          (n) => Boolean(n?.archivedAt),
          'archived',
        )

        await pressUndo()
        await page.waitFor('SnippetRow', marker)
        await t.until(
          based.db.query('snippet', note.id).include('archivedAt'),
          (n) => n !== null && !n.archivedAt,
          'archive undone',
        )

        await page.click('footer button', 'undo')
        await t.until(
          based.db.query('snippet', note.id).include('people.id', 'unassigned'),
          (n) => n?.people[0]?.id === person.id && n.unassigned === false,
          'label back',
        )
        await pressUndo()
        await page.waitFor('footer', 'Nothing to undo')
      } finally {
        await page.close()
      }
    },
  )

  await t.test(
    'undo never overwrites wording that changed somewhere else in the meantime',
    async () => {
      const marker = `${run} original wording`
      const elsewhere = `${run} newer wording from elsewhere`
      const note = await based.call('capture-snippet', {
        body: marker,
        kind: 'thought',
      })
      const page = await based.browser.open(url)
      try {
        await page.waitFor('SnippetRow', marker)
        await page.click('SnippetRow [data-snippet-body]', marker)
        await page.type('SnippetRow textarea', `${run} edited here`)
        await page.press('SnippetRow textarea', 'Enter')
        await t.until(
          based.db.query('snippet', note.id).include('body'),
          (n) => n?.body === `${run} edited here`,
          'edit saved',
        )
        await based.call('update-snippet', { id: note.id, body: elsewhere })
        await page.waitFor('SnippetRow', elsewhere)
        await page.exec(({ window }) => {
          window.dispatchEvent(
            new KeyboardEvent('keydown', {
              key: 'z',
              metaKey: true,
              bubbles: true,
              cancelable: true,
            }),
          )
        })
        await page.waitFor('footer', 'Changed since, not undone')
        const after = await based.db
          .query('snippet', note.id)
          .include('body')
          .get()
        t.equal(after?.body, elsewhere)
      } finally {
        await page.close()
      }
    },
  )
}) satisfies BasedTestFunction
