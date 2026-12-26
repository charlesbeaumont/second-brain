import type { BasedTestFunction } from '@based'

export default (async (based, t) => {
  const run = `cmd${Date.now()}`
  const url = `http://127.0.0.1:${based.server.port}/`
  const projectNew = await based.call('upsert-entity', {
    type: 'project',
    name: `NewProj ${run}`,
  })

  await t.test(
    'the command menu acts on the highlighted note, jumps to a project, and falls back to searching notes',
    async () => {
      const marker = `${run} command menu note`
      const note = await based.call('capture-snippet', {
        body: marker,
        kind: 'thought',
        projects: [projectNew.id],
      })
      await based.call('capture-snippet', {
        body: `${run} unrelated`,
        kind: 'thought',
      })
      const page = await based.browser.open(url)
      const pressMenuKey = () =>
        page.exec(({ window }) => {
          window.dispatchEvent(
            new KeyboardEvent('keydown', {
              key: 'k',
              metaKey: true,
              bubbles: true,
              cancelable: true,
            }),
          )
        })
      try {
        await page.waitFor('SnippetRow', marker)
        await page.exec(({ select }, text) => {
          ;(select('SnippetRow', text)[0] as HTMLElement).click()
        }, marker)
        await pressMenuKey()
        await page.waitFor('CommandMenu [data-command-group]', marker)
        await page.waitFor('CommandMenu [aria-current="true"]', 'Edit labels')
        t.equal(
          await page.exec(
            ({ select }) => select('CommandMenu button', 'Undo').length,
          ),
          0,
          'nothing to undo yet',
        )
        await page.press('CommandMenu input', 'ArrowDown')
        await page.waitFor('CommandMenu [aria-current="true"]', 'decision')
        await page.press('CommandMenu input', 'Enter')
        await t.until(
          based.db.query('snippet', note.id).include('kind'),
          (n) => n?.kind === 'decision',
          'the highlighted note changed kind',
        )
        await page.until(
          ({ select }) => select('CommandMenu').length === 0,
          'choosing closes the menu',
        )

        await pressMenuKey()
        await page.waitFor('CommandMenu button', 'Undo')
        await page.type('CommandMenu input', `newproj ${run}`)
        await page.waitFor(
          'CommandMenu [aria-current="true"]',
          `NewProj ${run}`,
        )
        await page.press('CommandMenu input', 'Enter')
        await page.until(
          ({ select }, inside: string, outside: string) =>
            select('EntityPickerView').length === 0 &&
            select('SnippetRow', inside).length === 1 &&
            select('SnippetRow', outside).length === 0,
          'the project opened',
          marker,
          `${run} unrelated`,
        )

        await pressMenuKey()
        await page.type('CommandMenu input', 'zz nothing like this')
        await page.waitFor(
          'CommandMenu [aria-current="true"]',
          'Search snippets',
        )
        await page.press('CommandMenu input', 'Enter')
        await page.until(
          ({ select }) =>
            (select('SearchBar input')[0] as HTMLInputElement).value ===
            'zz nothing like this',
          'the text went to search',
        )

        await pressMenuKey()
        await page.waitFor('CommandMenu')
        await pressMenuKey()
        await page.until(
          ({ select }) => select('CommandMenu').length === 0,
          'the same key closes it',
        )
      } finally {
        await page.close()
      }
    },
  )
}) satisfies BasedTestFunction
