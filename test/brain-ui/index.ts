import type { BasedTestFunction } from '@based'
import { choosePlacement } from '../../apps/web/use-placement.js'
import {
  buildEntityDirectory,
  formatDay,
  startOfLocalDay,
} from '../../packages/core/brain-view.js'
import { THEME_PRESETS, themeToCssVars } from '../../packages/core/themes.js'
import {
  parseThemePreference,
  resolveActiveTheme,
} from '../../apps/web/theme-store.js'

export default (async (based, t) => {
  const run = `ui${Date.now()}`
  const url = `http://127.0.0.1:${based.server.port}/`
  const day = 86_400_000

  const personA = await based.call('upsert-entity', {
    type: 'person',
    name: `Nora ${run}`,
  })
  const topicA = await based.call('upsert-entity', {
    type: 'topic',
    name: `CheckTopic ${run}`,
  })
  const projectOld = await based.call('upsert-entity', {
    type: 'project',
    name: `OldProj ${run}`,
  })
  const projectNew = await based.call('upsert-entity', {
    type: 'project',
    name: `NewProj ${run}`,
  })

  const threadRes = await based.call('capture-snippet', {
    body: `${run} Raise **pricing** rollout with Nora — see [Linear](https://linear.app) and https://example.com/spec`,
    kind: 'thread',
    people: [personA.id],
    projects: [projectOld.id],
    capturedAt: Date.now() - day,
  })

  const olderRes = await based.call('capture-snippet', {
    body: `${run} Older note from six weeks ago about latency`,
    kind: 'thought',
    capturedAt: Date.now() - 45 * day,
  })

  const page = await based.browser.open(url, { layout: true })
  await page.waitFor('BrainApp')
  await page.waitFor('SnippetRow', `${run} Raise pricing`)

  await t.test(
    'Date view shows past 30 days grouped by week and Load more adds 2 months',
    async () => {
      const beforeLoad = await page.exec(
        ({ select }, recent, older) => {
          const row = select('SnippetRow', recent)[0]
          const links = Array.from(row?.querySelectorAll('a') ?? []).map(
            (a) => ({
              text: a.textContent,
              href: a.getAttribute('href'),
              target: a.getAttribute('target'),
            }),
          )
          const strongs = Array.from(row?.querySelectorAll('strong') ?? []).map(
            (s) => s.textContent,
          )
          return {
            recent: select('SnippetRow', recent).length,
            older: select('SnippetRow', older).length,
            loadMore: select('button', 'Load more').length,
            links,
            strongs,
          }
        },
        `${run} Raise`,
        `${run} Older note`,
      )
      t.equal(beforeLoad.recent, 1)
      t.equal(beforeLoad.older, 0)
      t.ok(beforeLoad.loadMore >= 1)
      t.deepEqual(beforeLoad.strongs, ['pricing'])
      t.equal(beforeLoad.links.length, 2)
      t.equal(beforeLoad.links[0]?.text, 'Linear')
      t.equal(beforeLoad.links[0]?.href, 'https://linear.app')
      t.equal(beforeLoad.links[0]?.target, '_blank')
      t.equal(beforeLoad.links[1]?.href, 'https://example.com/spec')
      t.equal(beforeLoad.links[1]?.target, '_blank')

      await page.click('button', 'Load more')
      await page.waitFor('SnippetRow', `${run} Older note`)
    },
  )

  await t.test(
    'unified search matches wording directly, / focuses search, and #tag pins a chip; People shows entity picker',
    async () => {
      await page.exec(({ window }) => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: '/',
            bubbles: true,
            cancelable: true,
          }),
        )
      })
      const slashFocus = await page.exec(({ select, window }) => {
        const input = select('SearchBar input')[0] as
          | HTMLInputElement
          | undefined
        return {
          focused: window.document.activeElement === input,
          value: input?.value ?? '',
        }
      })
      t.equal(slashFocus.focused, true)
      t.equal(slashFocus.value, '')

      await page.type('SearchBar input', 'six weeks ago')
      await page.until(
        ({ select }, keep, drop) =>
          select('SnippetRow', keep).length === 1 &&
          select('SnippetRow', drop).length === 0,
        'unified search filters snippet text across all dates',
        `${run} Older note`,
        `${run} Raise pricing`,
      )

      await page.type('SearchBar input', `#Nora ${run}`)
      await page.click('SearchBar button', `Nora ${run}`)
      await page.until(
        ({ select }, keep, drop) =>
          select('SnippetRow', keep).length === 1 &&
          select('SnippetRow', drop).length === 0,
        'hash tag pin filters to Nora',
        `${run} Raise pricing`,
        `${run} Older note`,
      )

      await page.exec(({ select }) => {
        const clearBtn = select('SearchBar button', 'Clear')[0] as
          | HTMLButtonElement
          | undefined
        clearBtn?.click()
      })

      await page.click('ClusterTabs button', 'People')
      await page.waitFor('EntityPickerView')
      await page.click('EntityPickerView button', `Nora ${run}`)
      await page.until(
        ({ select }, keep, drop) =>
          select('SnippetRow', keep).length === 1 &&
          select('SnippetRow', drop).length === 0,
        'selecting Nora from entity picker drills into her snippets',
        `${run} Raise pricing`,
        `${run} Older note`,
      )

      await page.click('ClusterTabs button', 'Date')
      await page.waitFor('SnippetRow', `${run} Raise pricing`)
    },
  )

  await t.test(
    'clicking a label opens the checklist with it on top; the note stays put until the list closes',
    async () => {
      const marker = `${run} Raise pricing`
      const rows = (expected: number) =>
        page.until(
          ({ select }, text, count) =>
            select('SnippetRow', text).length === count,
          `note shown ${expected} times`,
          marker,
          expected,
        )
      await page.click('ClusterTabs button', 'Projects')
      await page.click('EntityPickerView button', `OldProj ${run}`)
      await rows(1)
      await page.click('SnippetRow button', `Nora ${run}`)
      await page.waitFor('ChipPopover button', `Filter by Nora ${run}`)
      const top = await page.exec(({ select }) =>
        select('ChipPopover [data-chip-option-index]')
          .slice(0, 2)
          .map((el) => [el.textContent, el.getAttribute('aria-pressed')]),
      )
      t.ok(top[0]?.[0]?.includes(`Nora ${run}`))
      t.deepEqual(
        top.map(([, checked]) => checked),
        ['true', 'true'],
      )

      await page.click('ChipPopover [data-chip-option-index]', `OldProj ${run}`)
      await t.until(
        based.db.query('snippet', threadRes.id).include('projects.id'),
        (n) => n?.projects.length === 0,
        'unticking removes the label',
      )
      await rows(1)
      await page.type('ChipPopover input', `NewProj ${run}`)
      await page.click('ChipPopover [data-chip-option-index]', `NewProj ${run}`)
      const updated = await t.until(
        based.db.query('snippet', threadRes.id).include('projects.id'),
        (n) => n?.projects.length === 1,
        'ticking adds the label',
      )
      t.equal(updated.projects[0]?.id, projectNew.id)

      await page.press('ChipPopover input', 'Escape')
      await rows(0)
      await page.click('ClusterTabs button', 'Date')
      await rows(1)
    },
  )

  await t.test(
    'multi-toggle tag checklist stays open across multiple toggles until closed',
    async () => {
      await page.click('button', 'Load more')
      await page.waitFor('SnippetRow', `${run} Older note`)
      await page.exec(({ select }, target) => {
        const row = select('SnippetRow', target)[0] as HTMLElement | undefined
        row?.click()
      }, `${run} Older note`)
      await page.exec(({ window }) => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'l',
            bubbles: true,
            cancelable: true,
          }),
        )
      })

      await page.waitFor('ChipPopover')
      await page.type('ChipPopover input', `CheckTopic ${run}`)
      await page.waitFor('ChipPopover button', `CheckTopic ${run}`)
      await page.click('ChipPopover button', `CheckTopic ${run}`)
      await page.waitFor('ChipPopover')

      await page.type('ChipPopover input', `Nora ${run}`)
      await page.waitFor('ChipPopover button', `Nora ${run}`)
      await page.click('ChipPopover button', `Nora ${run}`)
      await page.waitFor('ChipPopover')

      await page.exec(({ window }) => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Escape',
            bubbles: true,
            cancelable: true,
          }),
        )
      })
      await page.until(
        ({ select }) => select('ChipPopover').length === 0,
        'checklist closed on Escape',
      )

      const tagged = await t.until(
        based.db
          .query('snippet', olderRes.id)
          .include('people.id', 'topics.id'),
        (n) =>
          Boolean(
            n?.topics.some((tp) => tp.id === topicA.id) &&
            n?.people.some((p) => p.id === personA.id),
          ),
        'multi-toggle labels persisted in db',
      )
      t.equal(tagged.topics.length, 1)
      t.equal(tagged.people.length, 1)
    },
  )

  await t.test(
    'radar dot resolves thread and New button opens CapturePopover',
    async () => {
      const capturedBody = `${run} Directe gedachte vanuit capture popover`

      await page.until(
        ({ select }, marker: string) => {
          const row = select('SnippetRow', marker)[0]
          const dot = row?.querySelector(
            'button[aria-label="Resolve thread"]',
          ) as HTMLButtonElement | null
          if (!dot) return false
          dot.click()
          return true
        },
        'clicked resolve thread dot',
        `${run} Raise pricing`,
      )

      await page.click('ClusterTabs button', 'New')
      await page.waitFor('CapturePopover')
      await page.type('CapturePopover textarea', capturedBody)
      await page.click('CapturePopover button', 'Capture')
      await page.waitFor('SnippetRow', capturedBody)

      const resolved = await t.until(
        based.db.query('snippet', threadRes.id).include('status', 'resolvedAt'),
        (n) => n?.status === 'resolved',
        'thread resolved in db',
      )
      t.ok(typeof resolved.resolvedAt === 'number' && resolved.resolvedAt > 0)

      const saved = await t.until(
        based.query('snippets', { q: 'Directe' }),
        (rows) =>
          rows.some(
            (r) => r.body.normalize('NFC') === capturedBody.normalize('NFC'),
          ),
        'capture popover persisted verbatim',
      )
      t.ok(saved.some((r) => r.unassigned === true))
      t.ok(olderRes.id > 0)
    },
  )

  await t.test(
    'sticky footer icons open Settings (Settings, Taxonomy, Appearance) and Shortcuts popovers',
    async () => {
      const addedTopic = `TopicMgmt ${run}`

      await page.click('footer button[aria-label="Shortcuts"]')
      await page.waitFor('ShortcutsPopover')
      const hasOldHint = await page.exec(
        ({ select }) => select('ShortcutsPopover', 'click chip to move').length,
      )
      t.equal(hasOldHint, 0)
      await page.exec(({ window }) => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Escape',
            bubbles: true,
            cancelable: true,
          }),
        )
      })
      await page.until(
        ({ select }) => select('ShortcutsPopover').length === 0,
        'ShortcutsPopover closes with Escape',
      )

      await page.click('footer button[aria-label="Settings"]')
      await page.waitFor('ManagePopover')

      // Settings tab shows Cloudflare Sync + Semantic Search Index
      const hasSyncAndIndex = await page.exec(
        ({ select }) =>
          select('ManagePopover', 'Cloudflare Sync').length >= 1 &&
          select('ManagePopover', 'Semantic Search Index').length >= 1,
      )
      t.equal(hasSyncAndIndex, true)

      // Taxonomy tab combines People, Projects, Topics into one tab with + Add popover
      await page.click('ManagePopover button', 'Taxonomy')
      await page.click('ManagePopover button', 'Topics')
      await page.click('ManagePopover button', 'Add')
      await page.type(
        'ManagePopover [data-taxonomy-add-popover] input[placeholder="Add topic..."]',
        addedTopic,
      )
      await page.click(
        'ManagePopover [data-taxonomy-add-popover] button',
        'Create',
      )
      await page.until(
        ({ select }, name) => select('ManagePopover button', name).length >= 1,
        'new topic listed in taxonomy tab',
        addedTopic,
      )

      // Appearance tab (formerly Theme) has no bottom sync/index bar
      await page.click('ManagePopover button', 'Appearance')
      const hasSyncOnAppearance = await page.exec(
        ({ select }) => select('ManagePopover', 'Cloudflare Sync').length,
      )
      t.equal(hasSyncOnAppearance, 0)
      await page.click('ManagePopover button', 'Catppuccin Latte')

      const appliedBg = await page.exec(({ window }) =>
        window.document.documentElement.style.getPropertyValue('--bg').trim(),
      )
      t.equal(appliedBg, '#EFF1F5')

      const createdTopic = await t.until(
        based.db.query('topic', { slug: `topicmgmt-${run}` }),
        (node) => node?.name === addedTopic,
        'topic created from Taxonomy tab persisted in db',
      )
      t.equal(createdTopic.name, addedTopic)
      await page.click('ManagePopover button', 'Esc')
    },
  )

  await t.test(
    'shows creation date, supports single-click invisible inline edit, sorts open threads by date, and arrow-navigates entity picker',
    async () => {
      // Seed two open threads with explicit distinct dates to verify date ordering
      const olderThread = await based.call('capture-snippet', {
        body: `${run} Thread older date`,
        kind: 'thread',
        capturedAt: Date.now() - 10 * day,
      })
      const newerThread = await based.call('capture-snippet', {
        body: `${run} Thread newer date`,
        kind: 'thread',
        capturedAt: Date.now() - 2 * day,
      })

      const page = await based.browser.open(url, { layout: true })
      await page.waitFor('BrainApp')

      await page.click('ClusterTabs button', 'Threads')
      await page.waitFor('SnippetRow', `${run} Thread newer date`)

      const threadOrder = await page.exec(
        ({ select }, newer, older) => {
          const rows = select('SnippetRow')
          const texts = rows.map((r) => r.textContent ?? '')
          const newerIdx = texts.findIndex((txt) => txt.includes(newer))
          const olderIdx = texts.findIndex((txt) => txt.includes(older))
          const hasDate = Boolean(
            rows[newerIdx]?.querySelector('[data-snippet-date]')?.textContent,
          )
          return { newerIdx, olderIdx, hasDate }
        },
        `${run} Thread newer date`,
        `${run} Thread older date`,
      )
      t.ok(threadOrder.newerIdx >= 0 && threadOrder.olderIdx >= 0)
      t.ok(threadOrder.newerIdx < threadOrder.olderIdx)
      t.equal(threadOrder.hasDate, true)

      // Single click on snippet body opens invisible borderless inline textarea & Enter saves
      await page.exec(({ select }, target) => {
        const row = select('SnippetRow', target)[0]
        const body = row?.querySelector('[data-snippet-body]') as
          | HTMLElement
          | undefined
        body?.click()
      }, `${run} Thread newer date`)

      await page.until(
        ({ select }) => select('SnippetRow textarea').length === 1,
        'single click activates inline textarea',
      )
      const borderStyle = await page.exec(({ select }) => {
        const ta = select('SnippetRow textarea')[0] as HTMLElement | undefined
        return ta?.style.border ?? ''
      })
      t.ok(borderStyle === 'none' || borderStyle === '')

      const editedText = `${run} Thread newer date edited inline`
      await page.type('SnippetRow textarea', editedText)
      await page.exec(({ select }) => {
        const ta = select('SnippetRow textarea')[0]
        ta?.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Enter',
            bubbles: true,
            cancelable: true,
          }),
        )
      })

      const savedEdit = await t.until(
        based.db.query('snippet', newerThread.id).include('body'),
        (n) => n?.body === editedText,
        'inline edit persisted in db',
      )
      t.equal(savedEdit.body, editedText)
      t.ok(olderThread.id > 0)

      // Arrow-key navigation on Projects list, Enter opens the focused project, ArrowLeft goes back
      await page.click('ClusterTabs button', 'Projects')
      await page.waitFor('EntityPickerView')
      const targetName = await page.exec(({ window, select }) => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'ArrowDown',
            bubbles: true,
            cancelable: true,
          }),
        )
        const cards = select('EntityPickerView [data-directory-index]')
        const second = cards[1] as HTMLElement | undefined
        return second?.querySelector('[data-entity-name]')?.textContent ?? ''
      })
      await page.exec(({ window }) => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Enter',
            bubbles: true,
            cancelable: true,
          }),
        )
      })
      await page.until(
        ({ select }) => select('EntityPickerView').length === 0,
        'Enter opens selected entity from picker',
      )
      t.ok(targetName.length > 0)
      await page.waitFor('header', targetName)
      await page.exec(({ window }) => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'ArrowLeft',
            bubbles: true,
            cancelable: true,
          }),
        )
      })
      await page.waitFor('EntityPickerView [aria-current="true"]', targetName)

      // Cmd+Backspace while editing archives to Logbook; Cmd+Backspace inside Logbook deletes permanently
      const deletable = await based.call('capture-snippet', {
        body: `${run} Archive then delete via Cmd+Backspace`,
        kind: 'thought',
      })
      await page.click('ClusterTabs button', 'Date')
      await page.waitFor(
        'SnippetRow',
        `${run} Archive then delete via Cmd+Backspace`,
      )
      await page.exec(({ select }, target) => {
        const row = select('SnippetRow', target)[0]
        const body = row?.querySelector('[data-snippet-body]') as
          | HTMLElement
          | undefined
        body?.click()
      }, `${run} Archive then delete via Cmd+Backspace`)
      await page.until(
        ({ select }) => select('SnippetRow textarea').length === 1,
        'inline textarea active before Cmd+Backspace',
      )
      await page.exec(({ select }) => {
        const ta = select('SnippetRow textarea')[0]
        ta?.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Backspace',
            metaKey: true,
            bubbles: true,
            cancelable: true,
          }),
        )
      })
      await t.until(
        based.db.query('snippet', deletable.id).include('archivedAt'),
        (node) => typeof node?.archivedAt === 'number' && node.archivedAt > 0,
        'Cmd+Backspace archived snippet to Logbook while inline editing',
      )

      // Switch to Logbook and press Cmd+Backspace to permanently delete
      await page.click('ClusterTabs button', 'Logbook')
      await page.waitFor(
        'SnippetRow',
        `${run} Archive then delete via Cmd+Backspace`,
      )
      await page.exec(({ select }, target) => {
        const row = select('SnippetRow', target)[0] as HTMLElement | undefined
        row?.click()
      }, `${run} Archive then delete via Cmd+Backspace`)
      await page.exec(({ window }) => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Backspace',
            metaKey: true,
            bubbles: true,
            cancelable: true,
          }),
        )
      })
      await t.until(
        based.db.query('snippet', deletable.id).include('id'),
        (node) => node === null,
        'Cmd+Backspace inside Logbook permanently deleted snippet in db',
      )

      // Batch 1: Tab multi-add + arrow-nav Space toggle + MRU top ordering in ChipPopover
      const mruSnippet = await based.call('capture-snippet', {
        body: `${run} Batch 1 MRU and Tab tagging`,
        kind: 'thought',
      })
      await page.click('ClusterTabs button', 'Date')
      await page.waitFor('SnippetRow', `${run} Batch 1 MRU and Tab tagging`)
      await page.exec(({ select }, target) => {
        const row = select('SnippetRow', target)[0] as HTMLElement | undefined
        row?.click()
      }, `${run} Batch 1 MRU and Tab tagging`)
      await page.exec(({ window }) => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'l',
            bubbles: true,
            cancelable: true,
          }),
        )
      })
      await page.waitFor('ChipPopover')
      await page.type('ChipPopover input', `CheckTopic ${run}`)
      await page.waitFor('ChipPopover button', `CheckTopic ${run}`)
      await page.exec(({ select }) => {
        const input = select('ChipPopover input')[0]
        input?.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Tab',
            bubbles: true,
            cancelable: true,
          }),
        )
      })
      // Checklist stays open, query clears, order stays frozen; wait for checked item then ArrowDown + Space on an unchecked item
      await page.until(
        ({ select }) =>
          select('ChipPopover [data-chip-option-index]').length > 1 &&
          select('ChipPopover [aria-pressed="true"]').length >= 1,
        'Tab added tag and cleared filter while keeping popover open',
      )
      const stepsToUnchecked = await page.exec(({ select }) => {
        const btns = Array.from(
          select('ChipPopover [data-chip-option-index]'),
        ) as HTMLElement[]
        const idx = btns.findIndex(
          (b, i) => i > 0 && b.getAttribute('aria-pressed') === 'false',
        )
        return idx > 0 ? idx : 1
      })
      for (let i = 0; i < stepsToUnchecked; i++) {
        await page.exec(({ select }) => {
          const input = select('ChipPopover input')[0]
          input?.dispatchEvent(
            new KeyboardEvent('keydown', {
              key: 'ArrowDown',
              bubbles: true,
              cancelable: true,
            }),
          )
        })
      }
      await page.exec(({ select }) => {
        const input = select('ChipPopover input')[0]
        input?.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: ' ',
            bubbles: true,
            cancelable: true,
          }),
        )
      })
      await page.exec(({ window }) => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'Escape',
            bubbles: true,
            cancelable: true,
          }),
        )
      })

      const mruTagged = await t.until(
        based.db
          .query('snippet', mruSnippet.id)
          .include('people.id', 'projects.id', 'topics.id'),
        (n) =>
          Boolean(
            n &&
            n.topics.some((tp) => tp.id === topicA.id) &&
            n.people.length + n.projects.length + n.topics.length >= 2,
          ),
        'Tab and Arrow+Space both toggled tags in ChipPopover',
      )
      t.ok(
        mruTagged.people.length +
          mruTagged.projects.length +
          mruTagged.topics.length >=
          2,
      )

      // Re-opening ChipPopover places the most recently used tag at the top
      await page.exec(({ window }) => {
        window.dispatchEvent(
          new KeyboardEvent('keydown', {
            key: 'l',
            bubbles: true,
            cancelable: true,
          }),
        )
      })
      await page.waitFor('ChipPopover')
      const mruTop = await page.exec(({ select }) => {
        const first = select('ChipPopover [data-chip-option-index="0"]')[0]
        const second = select('ChipPopover [data-chip-option-index="1"]')[0]
        return `${first?.textContent ?? ''}|${second?.textContent ?? ''}`
      })
      t.ok(mruTop.includes(`CheckTopic ${run}`))
    },
  )

  await t.test(
    'Batch 2: Threads is open-only and Stay-in-Place keeps resolved threads & tagged Inbox items until view switch',
    async () => {
      const inboxItem = await based.call('capture-snippet', {
        body: `${run} Batch 2 inbox stay-in-place item`,
        kind: 'thought',
      })
      const openThreadItem = await based.call('capture-snippet', {
        body: `${run} Batch 2 open thread to resolve`,
        kind: 'thread',
      })

      const p2 = await based.browser.open(url, { layout: true })
      try {
        await p2.waitFor('BrainApp')

        // Threads tab is open-only: old resolved Raise pricing is hidden; new open thread is visible
        await p2.click('ClusterTabs button', 'Threads')
        await p2.waitFor('SnippetRow', `${run} Batch 2 open thread to resolve`)
        const resolvedHiddenInThreads = await p2.exec(
          ({ select }, resolvedMarker) =>
            select('SnippetRow', resolvedMarker).length,
          `${run} Raise pricing`,
        )
        t.equal(resolvedHiddenInThreads, 0)

        // Resolving thread keeps it in place with data-leaving="true"
        await p2.until(
          ({ select }, marker: string) => {
            const row = select('SnippetRow', marker)[0]
            const dot = row?.querySelector(
              'button[aria-label="Resolve thread"]',
            ) as HTMLButtonElement | null
            if (!dot) return false
            dot.click()
            return true
          },
          'clicked resolve dot in Threads view',
          `${run} Batch 2 open thread to resolve`,
        )
        await p2.until(
          ({ select }, marker: string) => {
            const row = select('SnippetRow', marker)[0]
            return row?.getAttribute('data-leaving') === 'true'
          },
          'resolved thread stays in place with calm leaving state',
          `${run} Batch 2 open thread to resolve`,
        )

        // Switching to Inbox clears Threads retained set; returning to Threads hides resolved thread
        await p2.click('ClusterTabs button', 'Inbox')
        await p2.waitFor(
          'SnippetRow',
          `${run} Batch 2 inbox stay-in-place item`,
        )

        await p2.click('ClusterTabs button', 'Threads')
        await p2.until(
          ({ select }, marker: string) =>
            select('SnippetRow', marker).length === 0,
          'resolved thread leaves Threads view after returning',
          `${run} Batch 2 open thread to resolve`,
        )

        // Back in Inbox: tagging unassigned item keeps it in place with data-leaving="true"
        await p2.click('ClusterTabs button', 'Inbox')
        await p2.waitFor(
          'SnippetRow',
          `${run} Batch 2 inbox stay-in-place item`,
        )
        await p2.exec(({ select }, target) => {
          const row = select('SnippetRow', target)[0] as HTMLElement | undefined
          row?.click()
        }, `${run} Batch 2 inbox stay-in-place item`)
        await p2.exec(({ window }) => {
          window.dispatchEvent(
            new KeyboardEvent('keydown', {
              key: 'l',
              bubbles: true,
              cancelable: true,
            }),
          )
        })
        await p2.waitFor('ChipPopover')
        await p2.type('ChipPopover input', `Nora ${run}`)
        await p2.click('ChipPopover button', `Nora ${run}`)

        await p2.until(
          ({ select }, marker: string) => {
            const row = select('SnippetRow', marker)[0]
            return row?.getAttribute('data-leaving') === 'true'
          },
          'tagged Inbox item stays in place with leaving state',
          `${run} Batch 2 inbox stay-in-place item`,
        )

        // Leaving Inbox and coming back removes the tagged item cleanly
        await p2.click('ClusterTabs button', 'Date')
        await p2.click('ClusterTabs button', 'Inbox')
        await p2.until(
          ({ select }, marker: string) =>
            select('SnippetRow', marker).length === 0,
          'tagged item leaves Inbox after switching away',
          `${run} Batch 2 inbox stay-in-place item`,
        )

        const dbThread = await based.db
          .query('snippet', openThreadItem.id)
          .include('status')
          .get()
        t.equal(dbThread?.status, 'resolved')
        const dbInbox = await based.db
          .query('snippet', inboxItem.id)
          .include('unassigned')
          .get()
        t.equal(dbInbox?.unassigned, false)

        // Batch 3: Safe entity deletion dialog offers Detach label vs Archive exclusive
        const tempTopic = await based.call('upsert-entity', {
          type: 'topic',
          name: `TempDel ${run}`,
        })
        const tempExcl = await based.call('capture-snippet', {
          body: `${run} Exclusive to TempDel`,
          topics: [tempTopic.id],
        })
        await p2.click('footer button[aria-label="Settings"]')
        await p2.waitFor('ManagePopover')
        await p2.click('ManagePopover button', 'Taxonomy')
        await p2.click('ManagePopover button', 'Topics')
        await p2.until(
          ({ select }, name: string) => {
            const rows = Array.from(select('ManagePopover div'))
            const row = rows.find(
              (el) =>
                el.textContent?.includes(name) &&
                el.querySelectorAll('button').length === 4,
            )
            const delBtn = Array.from(
              row?.querySelectorAll('button') ?? [],
            ).find((b) => b.textContent?.trim() === 'Delete')
            delBtn?.click()
            return delBtn !== undefined
          },
          'TempDel row Delete button clicked',
          `TempDel ${run}`,
        )

        await p2.waitFor('ManagePopover [data-delete-entity-dialog]')
        await p2.click(
          'ManagePopover [data-delete-entity-dialog] button',
          'Archive exclusive',
        )

        const archivedExcl = await t.until(
          based.db
            .query('snippet', tempExcl.id)
            .include('archivedAt', 'unassigned'),
          (n) => typeof n?.archivedAt === 'number' && n.archivedAt > 0,
          'Archive exclusive moved exclusive snippet to Logbook',
        )
        t.equal(archivedExcl.unassigned, true)
      } finally {
        await p2.close()
      }
    },
  )

  await t.test(
    'Batch 4: Topics split Work/Personal and shortcut a archives/restores entities into bottom Archived section',
    async () => {
      const workTopic = await based.call('upsert-entity', {
        type: 'topic',
        name: `WorkTopic ${run}`,
        scope: 'work',
      })
      const personalTopic = await based.call('upsert-entity', {
        type: 'topic',
        name: `PersonalTopic ${run}`,
        scope: 'personal',
      })

      const p4 = await based.browser.open(url, { layout: true })
      try {
        await p4.waitFor('BrainApp')
        await p4.click('ClusterTabs button', 'Topics')
        await p4.waitFor('EntityPickerView [data-entity-section="personal"]')

        const hasSections = await p4.exec(
          ({ select }, wName: string, pName: string) => ({
            work:
              select('EntityPickerView [data-entity-section="work"]', wName)
                .length >= 1,
            personal:
              select('EntityPickerView [data-entity-section="personal"]', pName)
                .length >= 1,
          }),
          `WorkTopic ${run}`,
          `PersonalTopic ${run}`,
        )
        t.equal(hasSections.work, true)
        t.equal(hasSections.personal, true)

        // Focus index 0 (first active Work topic) and press 'a' to archive it into bottom Archived section
        const firstTopicName = await p4.exec(
          ({ select }) =>
            select('EntityPickerView [data-directory-index="0"]')[0]
              ?.textContent ?? '',
        )
        t.ok(firstTopicName.length > 0)

        await p4.exec(({ window }) => {
          window.dispatchEvent(
            new KeyboardEvent('keydown', {
              key: 'a',
              bubbles: true,
              cancelable: true,
            }),
          )
        })

        await p4.waitFor('EntityPickerView [data-entity-section="archived"]')
        const archivedCount = await p4.exec(
          ({ select }) =>
            select(
              'EntityPickerView [data-entity-section="archived"] [data-entity-archived="true"]',
            ).length,
        )
        t.equal(archivedCount, 1)

        // Verify destinations endpoint excludes archived entities & includes topic scope
        const destRes = await based.call('destinations')
        t.ok(
          destRes.destinations.some(
            (d) => d.id === personalTopic.id && d.scope === 'personal',
          ),
        )
        t.ok(workTopic.id > 0)

        // Option C leading kind glyphs: decision renders leading checkmark, no right-side thread/decision chips
        await based.call('capture-snippet', {
          body: `${run} Whisper-quiet decision check`,
          kind: 'decision',
          topics: [personalTopic.id],
        })
        await p4.click('ClusterTabs button', 'Date')
        await p4.waitFor('SnippetRow', `${run} Whisper-quiet decision check`)
        const glyphCheck = await p4.exec(({ select }, marker: string) => {
          const row = select('SnippetRow', marker)[0]
          const glyph = row?.querySelector('[data-kind-glyph="decision"]')
          const chipLabels = Array.from(row?.querySelectorAll('button') ?? [])
            .map((b) => b.textContent?.trim())
            .filter(Boolean)
          return {
            hasDecisionGlyph: Boolean(glyph),
            hasKindChip:
              chipLabels.includes('decision') ||
              chipLabels.includes('thread') ||
              chipLabels.includes('resolved'),
          }
        }, `${run} Whisper-quiet decision check`)
        t.equal(glyphCheck.hasDecisionGlyph, true)
        t.equal(glyphCheck.hasKindChip, false)

        await p4.exec(({ select }, marker: string) => {
          const row = select('SnippetRow', marker)[0]
          const glyph = row?.querySelector(
            '[data-kind-glyph="decision"]',
          ) as HTMLButtonElement | null
          glyph?.click()
        }, `${run} Whisper-quiet decision check`)
        await p4.waitFor('KindPopover')
      } finally {
        await p4.close()
      }
    },
  )

  await t.test(
    'typing on the Projects tab filters the cards, Enter opens the top match, and other text still finds snippets',
    async () => {
      const p5 = await based.browser.open(url)
      try {
        await p5.waitFor('BrainApp')
        await p5.click('ClusterTabs button', 'Projects')
        await p5.waitFor('EntityPickerView', `NewProj ${run}`)

        await p5.type('SearchBar input', `NewProj ${run}`)
        await p5.until(
          ({ select }) =>
            select('EntityPickerView [data-directory-index]').length === 1,
          'one project card left',
        )
        await p5.press('SearchBar input', 'Enter')
        await p5.waitFor('BrainApp button', 'All Projects')
        const opened = await p5.exec(
          ({ select }, name: string) => ({
            picker: select('EntityPickerView').length,
            heading: select('BrainApp header span', name).length,
          }),
          `NewProj ${run}`,
        )
        t.equal(opened.picker, 0)
        t.ok(opened.heading >= 1)

        await p5.click('BrainApp button', 'All Projects')
        await p5.type('SearchBar input', `${run} Raise`)
        await p5.waitFor('SnippetRow', `${run} Raise pricing`)
      } finally {
        await p5.close()
      }
    },
  )

  await t.test(
    'without a connection the app says Disconnected instead of spinning or showing empty lists',
    async () => {
      const p6 = await based.browser.open(url)
      try {
        await p6.send('Page.addScriptToEvaluateOnNewDocument', {
          source: `window.WebSocket = class {
            readyState = 0
            addEventListener() {}
            removeEventListener() {}
            send() {}
            close() {}
          }`,
        })
        await p6.goto(url)
        await p6.waitFor('BrainApp footer', 'Disconnected')
        await p6.click('ClusterTabs button', 'Projects')
        await p6.waitFor('EntityPickerView', 'Disconnected')
        const state = await p6.exec(({ window, select }) => {
          window.dispatchEvent(new Event('focus'))
          const sync = select('button[aria-label="Sync"]')[0]
          return {
            disabled: (sync as HTMLButtonElement).disabled,
            spinning: sync.innerHTML.includes('sb-spin'),
            text: select('EntityPickerView')[0].textContent ?? '',
          }
        })
        t.equal(state.disabled, true)
        t.equal(state.spinning, false)
        t.ok(!state.text.includes('No projects'))
      } finally {
        await p6.close()
      }
    },
  )

  await t.test(
    'a theme synced from the iPhone by name, or a broken one, never blanks the app',
    async () => {
      t.equal(
        resolveActiveTheme(
          parseThemePreference({
            mode: 'fixed',
            theme: { name: 'Linear Dark' },
          })!,
          false,
        ).chips.person.startsWith('#'),
        true,
      )
      t.equal(
        parseThemePreference({ mode: 'fixed', theme: { name: 'Unknown' } }),
        null,
      )

      const p7 = await based.browser.open(url)
      try {
        for (const [name, appearance] of [
          ['Linear Dark', 'dark'],
          ['Unknown', null],
        ] as const) {
          await p7.exec(({ window }, themeName: string) => {
            window.localStorage.setItem(
              'second-brain:theme:v1',
              JSON.stringify({ mode: 'fixed', theme: { name: themeName } }),
            )
          }, name)
          await p7.goto(url)
          await p7.waitFor('SnippetRow', `${run} Raise pricing`)
          if (appearance) {
            await p7.until(
              ({ window }) =>
                window.document.documentElement.dataset.theme === 'dark',
              'named theme applied',
            )
          }
        }
      } finally {
        await p7.exec(({ window }) => window.localStorage.clear())
        await p7.close()
      }
    },
  )

  await t.test(
    'tagging an Inbox item fades only its content, Space toggles, and Escape closes the popover from any field',
    async () => {
      const marker = `${run} Inbox item for popover`
      const item = await based.call('capture-snippet', {
        body: marker,
        kind: 'thought',
      })
      const p8 = await based.browser.open(url)
      try {
        await p8.waitFor('SnippetRow', marker)
        await p8.click('ClusterTabs button', 'Inbox')
        await p8.click('SnippetRow button[aria-label="Change kind"]')
        await p8.waitFor('KindPopover')
        await p8.press('SearchBar input', 'Escape')
        await p8.until(
          ({ select }) => select('KindPopover').length === 0,
          'Escape in the search bar closes the kind popover',
        )

        await p8.exec(({ select }, target: string) => {
          ;(select('SnippetRow', target)[0] as HTMLElement).click()
        }, marker)
        await p8.press('body', 'l')
        await p8.waitFor('ChipPopover')
        await p8.press('ChipPopover input', ' ')
        await t.until(
          based.db.query('snippet', item.id).include('unassigned'),
          (n) => n?.unassigned === false,
          'Space toggled the highlighted label',
        )
        await p8.waitFor('[data-leaving="true"] ChipPopover')

        const state = await p8.exec(({ select, stylesOf }) => {
          const css = (el: Element) =>
            [
              ...stylesOf(el as HTMLElement).map((r) => r.css),
              el.getAttribute('style') ?? '',
            ].join(';')
          const opacity = (el: Element) =>
            Number(/(?:^|[;{\s])opacity:\s*([\d.]+)/.exec(css(el))?.[1] ?? 1)
          const popover = select('ChipPopover')[0] as HTMLElement
          let fading = 0
          for (let el: Element | null = popover; el; el = el.parentElement) {
            if (opacity(el) < 1) fading++
          }
          const row = select('[data-leaving="true"]')[0] as HTMLElement
          return {
            fading,
            bar: css(row).includes('inset'),
            contentOpacity: opacity(row.firstElementChild!),
            done: Array.from(popover.querySelectorAll('button')).filter(
              (b) => b.textContent === 'Done',
            ).length,
            hint: popover.textContent?.includes(
              'Enter or Space toggle · Escape done',
            ),
          }
        })
        t.deepEqual(state, {
          fading: 0,
          bar: false,
          contentOpacity: 0.56,
          done: 0,
          hint: true,
        })

        await p8.press('SearchBar input', 'Escape')
        await p8.until(
          ({ select }) => select('ChipPopover').length === 0,
          'Escape in the search bar closes the label popover',
        )
      } finally {
        await p8.close()
      }
    },
  )

  await t.test(
    'a new note survives Escape, which first closes the label list, and is gone once captured',
    async () => {
      const draft = `${run} draft that must survive`
      const p9 = await based.browser.open(url)
      try {
        await p9.waitFor('SnippetRow')
        await p9.press('body', 'c')
        await p9.type('CapturePopover textarea', draft)
        await p9.click('CapturePopover button', 'decision')
        await p9.type('CapturePopover input', `Nora ${run}`)
        await p9.waitFor('CapturePopover button', `Nora ${run}`)
        await p9.press('CapturePopover input', 'Escape')
        await p9.until(
          ({ select }, name: string) =>
            select('CapturePopover').length === 1 &&
            select('CapturePopover button', name).length === 0,
          'Escape closes only the label list',
          `Nora ${run}`,
        )
        await p9.press('CapturePopover input', 'Escape')
        await p9.until(
          ({ select }) => select('CapturePopover').length === 0,
          'second Escape closes the window',
        )

        await p9.goto(url)
        await p9.waitFor('SnippetRow')
        await p9.press('body', 'c')
        await p9.until(
          ({ select }, text: string) =>
            (select('CapturePopover textarea')[0] as HTMLTextAreaElement)
              ?.value === text,
          'draft is back, even after a reload',
          draft,
        )
        await p9.click('CapturePopover button', 'Capture')
        const saved = await t.until(
          based.query('snippets', { q: 'must survive' }),
          (rows) => rows.some((r) => r.body === draft),
          'draft captured',
        )
        t.equal(saved.find((r) => r.body === draft)?.kind, 'decision')
        await p9.press('body', 'c')
        const reopened = await p9.exec(
          ({ select }) =>
            (select('CapturePopover textarea')[0] as HTMLTextAreaElement).value,
        )
        t.equal(reopened, '')
      } finally {
        await p9.exec(({ window }) => window.localStorage.clear())
        await p9.close()
      }
    },
  )

  await t.test(
    'a capture the server refuses goes back to the draft with its text intact',
    async () => {
      const draft = `${run} refused capture`
      const p12 = await based.browser.open(url)
      try {
        await p12.waitFor('SnippetRow')
        await p12.exec(({ window }, body: string) => {
          window.localStorage.setItem(
            'second-brain:capture-draft:v1',
            JSON.stringify({
              body,
              kind: 'thought',
              tags: [{ key: 'bad', type: 'topic', name: '!!!' }],
            }),
          )
        }, draft)
        await p12.press('body', 'c')
        await p12.click('CapturePopover button', 'Capture')
        await p12.waitFor('footer', 'Not saved, kept in New')
        await p12.press('body', 'c')
        const kept = await p12.exec(
          ({ select }) =>
            (select('CapturePopover textarea')[0] as HTMLTextAreaElement).value,
        )
        t.equal(kept, draft)
      } finally {
        await p12.exec(({ window }) => window.localStorage.clear())
        await p12.close()
      }
    },
  )

  await t.test(
    'a finished thread is dimmed once, and dim text is readable in every theme',
    async () => {
      const luminance = (hex: string) =>
        [1, 3, 5]
          .map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255)
          .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
          .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i]!, 0)
      for (const theme of THEME_PRESETS) {
        const vars = themeToCssVars(theme)
        const ratio = (name: string) => {
          const [a, b] = [luminance(vars[name]!), luminance(vars['--bg']!)]
          return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
        }
        t.ok(ratio('--fg-dim') >= 4.5, `${theme.name} dim`)
        t.ok(
          ratio('--fg-secondary') > ratio('--fg-dim'),
          `${theme.name} keeps its order`,
        )
      }

      const marker = `${run} thread to finish`
      await based.call('capture-snippet', { body: marker, kind: 'thread' })
      const p10 = await based.browser.open(url)
      try {
        await p10.waitFor('SnippetRow', marker)
        await p10.click('ClusterTabs button', 'Threads')
        await p10.exec(({ select }, target: string) => {
          ;(select('SnippetRow', target)[0] as HTMLElement).click()
        }, marker)
        await p10.press('body', 'r')
        await p10.waitFor('[data-leaving="true"]', marker)
        const faded = await p10.exec(({ select, stylesOf }, target: string) => {
          const css = (el: Element) =>
            [
              ...stylesOf(el as HTMLElement).map((r) => r.css),
              el.getAttribute('style') ?? '',
            ].join(';')
          const row = select('[data-leaving="true"]', target)[0]!
          let count = 0
          for (const leaf of [
            row.querySelector('[data-snippet-body]')!,
            row.querySelector('[data-snippet-date]')!,
          ]) {
            for (let el: Element | null = leaf; el; el = el.parentElement) {
              const value = /(?:^|[;{\s])opacity:\s*([\d.]+)/.exec(css(el))?.[1]
              if (value !== undefined && Number(value) < 1) count++
            }
          }
          return count
        }, marker)
        t.equal(faded, 0)
      } finally {
        await p10.close()
      }
    },
  )

  await t.test(
    'a row menu opens upwards when there is no room below and never leaves the window',
    async () => {
      t.deepEqual(choosePlacement(200, 330, 760), {
        side: 'below',
        maxHeight: 516,
      })
      t.equal(choosePlacement(600, 330, 760).side, 'above')
      for (let top = 60; top < 760; top += 20) {
        for (const viewport of [400, 760]) {
          if (top > viewport) continue
          const { side, maxHeight } = choosePlacement(top, 330, viewport)
          if (side === 'below') t.ok(top + 36 + maxHeight <= viewport)
          else t.ok(top + 4 - maxHeight >= 0)
        }
      }
    },
  )

  await t.test('the # list has one highlight, and Enter picks it', async () => {
    const p11 = await based.browser.open(url)
    try {
      await p11.waitFor('SnippetRow')
      await p11.type('SearchBar input', `#${run}`)
      await p11.until(
        ({ select }) => select('SearchBar [data-selected]').length === 1,
        'one row highlighted',
      )
      await p11.press('SearchBar input', 'ArrowDown')
      const state = await p11.exec(({ select, stylesOf }) => {
        const rows = select('SearchBar button').filter((b) =>
          b.closest('[data-tag-list]'),
        ) as HTMLElement[]
        return {
          index: rows.findIndex((r) => r.hasAttribute('data-selected')),
          hoverRules: rows
            .flatMap((r) => stylesOf(r))
            .filter((r) => r.selector.includes(':hover')).length,
          hint: rows.findIndex((r) => r.textContent?.includes('Enter to pin')),
          name: rows[1]?.querySelector('span span')?.textContent ?? '',
        }
      })
      t.equal(state.index, 1)
      t.equal(state.hint, 1)
      t.equal(state.hoverRules, 0)
      await p11.press('SearchBar input', 'Enter')
      await p11.waitFor('SearchBar button', state.name)
    } finally {
      await p11.close()
    }
  })

  await t.test(
    'a card shows the date of its last note, not of the last sync or edit',
    async () => {
      const noted = 1_700_000_000_000
      const project = {
        id: 1,
        type: 'project' as const,
        name: 'Billing',
        slug: 'billing',
        count: 1,
        updatedAt: Date.now(),
      }
      const [withNote, empty] = buildEntityDirectory(
        [
          { ...project, id: 2, name: 'Empty', slug: 'empty', count: 0 },
          project,
        ],
        [
          {
            id: 9,
            body: 'x',
            kind: 'thought',
            status: 'open',
            resolvedAt: null,
            archivedAt: null,
            unassigned: false,
            createdAt: noted,
            updatedAt: Date.now(),
            people: [],
            projects: [{ id: 1, name: 'Billing', slug: 'billing' }],
            topics: [],
          },
        ],
        'project',
      )
      t.equal(withNote?.latestAt, noted)
      t.equal(empty?.latestAt, 0)
    },
  )

  await t.test('days read as Today, Yesterday, a weekday, or a date', () => {
    const now = new Date(2026, 11, 26, 0, 5).getTime()
    const at = (y: number, m: number, d: number, h = 23) =>
      formatDay(new Date(y, m, d, h, 50).getTime(), now)
    t.equal(at(2026, 11, 26, 0), 'Today')
    t.equal(at(2026, 11, 25), 'Yesterday')
    t.equal(at(2026, 11, 24), 'Thursday')
    t.equal(at(2026, 11, 20), 'Sunday')
    t.equal(at(2026, 11, 19), 'Dec 19')
    t.equal(at(2025, 11, 26), "Dec 26 '25")
    t.equal(formatDay(null, now), '')
  })

  await t.test(
    'every note shows its own date, which moves on after midnight',
    async () => {
      const mark = `dayline ${run}`
      const noon = startOfLocalDay(Date.now() - 3 * day) + day / 2
      for (const [name, capturedAt] of [
        ['oldest', noon - day],
        ['second', noon],
        ['first', noon + 60_000],
      ] as const) {
        await based.call('capture-snippet', {
          body: `${mark} ${name}`,
          kind: 'thought',
          topics: [topicA.id],
          capturedAt,
        })
      }
      await page.goto(url)
      await page.waitFor('SnippetRow', `${mark} oldest`)

      const dates = () =>
        page.exec(
          ({ select }, rows) =>
            rows.map(
              (text) =>
                select('SnippetRow', text)[0]?.querySelector(
                  '[data-snippet-date]',
                )?.textContent ?? 'missing',
            ),
          ['first', 'second', 'oldest'].map((name) => `${mark} ${name}`),
        )
      const weekday = formatDay(noon, Date.now())
      const dayBefore = formatDay(noon - day, Date.now())
      t.deepEqual(await dates(), [weekday, weekday, dayBefore])

      await page.exec(({ window }, later) => {
        Date.now = () => later
        window.dispatchEvent(new Event('focus'))
      }, noon + day)
      await page.until(
        ({ select }, text) =>
          select('SnippetRow', text)[0]?.querySelector('[data-snippet-date]')
            ?.textContent === 'Yesterday',
        'dates follow the clock',
        `${mark} first`,
      )
    },
  )

  await t.test(
    'typing # in a new note adds a label and leaves the rest of the text alone',
    async () => {
      const p13 = await based.browser.open(url)
      const typed = `${run} ticket #12 for`
      try {
        await p13.waitFor('SnippetRow')
        await p13.press('body', 'c')
        await p13.type('CapturePopover textarea', `${typed} #Nora`)
        await p13.waitFor('CapturePopover [aria-current="true"]', `Nora ${run}`)
        await p13.press('CapturePopover textarea', 'Enter')
        await p13.until(
          ({ select }, text: string, name: string) =>
            (select('CapturePopover textarea')[0] as HTMLTextAreaElement)
              ?.value === `${text} ` &&
            select('CapturePopover button', name).length === 1 &&
            select('CapturePopover [data-capture-labels]').length === 0,
          'the # word became a label',
          typed,
          `Nora ${run}`,
        )

        await p13.press('CapturePopover textarea', 'Enter')
        const saved = await t.until(
          based.query('snippets', { q: 'ticket #12' }),
          (rows) => rows.some((r) => r.body === typed),
          'saved word for word',
        )
        t.deepEqual(
          saved.find((r) => r.body === typed)?.people.map((p) => p.id),
          [personA.id],
        )
      } finally {
        await p13.exec(({ window }) => window.localStorage.clear())
        await p13.close()
      }
    },
  )

  await t.test(
    'the kind menu works with the arrow keys and Enter, without moving the list behind it',
    async () => {
      const marker = `${run} kind by keyboard`
      const note = await based.call('capture-snippet', {
        body: marker,
        kind: 'thought',
      })
      const p14 = await based.browser.open(url)
      try {
        await p14.waitFor('SnippetRow', marker)
        await p14.exec(({ select }, text) => {
          ;(select('SnippetRow', text)[0] as HTMLElement).click()
        }, marker)
        await p14.press('body', 't')
        await p14.waitFor('KindPopover [aria-current="true"]', 'Thought')
        await p14.press('body', 'ArrowUp')
        await p14.waitFor('KindPopover [aria-current="true"]', 'Thought')
        await p14.press('body', 'ArrowDown')
        await p14.waitFor('KindPopover [aria-current="true"]', 'Decision')
        await p14.press('body', 'j')
        await p14.waitFor('KindPopover [aria-current="true"]', 'Thread')
        await p14.press('body', 'Enter')
        await p14.until(
          ({ select }) => select('KindPopover').length === 0,
          'Enter picks and closes',
        )
        await t.until(
          based.db.query('snippet', note.id).include('kind'),
          (n) => n?.kind === 'thread',
          'the same note changed kind',
        )

        await p14.press('body', 't')
        await p14.waitFor('KindPopover [aria-current="true"]', 'Thread')
        await p14.press('body', 'ArrowDown')
        await p14.waitFor('KindPopover [aria-current="true"]', 'Resolve')
        await p14.press('body', 'Enter')
        await t.until(
          based.db.query('snippet', note.id).include('status'),
          (n) => n?.status === 'resolved',
          'actions below the kinds work too',
        )
      } finally {
        await p14.close()
      }
    },
  )
}) satisfies BasedTestFunction
