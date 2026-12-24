import assert from 'node:assert/strict'

/** The shared line breaker must place mixed text where the browser does, and links must take real input. */
export async function checkText(page) {
  page.setDefaultTimeout(2000)
  const { compared, differences } = await page.evaluate(async () => {
    const { nativeUiNodeTextLayout } = await import('/dist/compiler/runtime.js')
    const { createDomSurface, createDomTextMeasure } = await import('/dist/web/surface.js')
    const measure = createDomTextMeasure()
    const canvas = document.createElement('canvas').getContext('2d')
    // A host that draws fragments knows its fonts' ascent and descent.
    measure.baseline = (style, lineHeight) => {
      canvas.font = `${style.fontStyle ?? 'normal'} ${style.fontWeight ?? 400} ${style.fontSize ?? 24}px "Noto Sans"`
      const { fontBoundingBoxAscent: ascent, fontBoundingBoxDescent: descent } = canvas.measureText('x')
      return (lineHeight - ascent - descent) / 2 + ascent
    }
    const big = { fontSize: 30 }, bold = { fontWeight: 700 }
    const samples = {
      sizes: { runs: [{ text: 'Save your ' }, { text: 'current', style: big }, { text: ' game before you ' }, { text: 'quit', style: { fontSize: 11 } }, { text: ' to the title.' }] },
      spaces: { runs: [{ text: '  One  ' }, { text: '  two ', style: bold }, { text: '  three' }, { text: '\n four  ', style: big }] },
      insideWords: { runs: [{ text: 'un' }, { text: 'believ', style: bold }, { text: 'able in' }, { text: 'comprehen', style: { fontStyle: 'italic' } }, { text: 'sible' }] },
      punctuation: { runs: [{ text: 'Open (' }, { text: 'settings', style: bold }, { text: '), then ' }, { text: 'sound', style: bold }, { text: '. A well-' }, { text: 'known', style: bold }, { text: ' trick.' }] },
      // Fallback fonts have their own `normal` line height, so this one names it.
      chinese: { style: { lineHeight: 30 }, runs: [{ text: '保存到「' }, { text: '我的桌面', style: bold }, { text: '」，然后继续' }, { text: 'game 2', style: { ...big, lineHeight: 40 } }, { text: '。再见！' }] },
      lineHeights: { style: { lineHeight: 26 }, runs: [{ text: 'The quick brown ' }, { text: 'fox jumps', style: { fontSize: 32, lineHeight: 48 } }, { text: ' over it' }] },
      spacing: { runs: [{ text: 'Loud ' }, { text: 'and clear', style: { letterSpacing: 3, textTransform: 'uppercase' } }, { text: ' words here' }] },
      newlines: { style: { whiteSpace: 'pre-line' }, runs: [{ text: 'First line\nsecond ' }, { text: 'big\nthird', style: big }, { text: '  end of it' }] },
      preserved: { style: { whiteSpace: 'pre-wrap' }, runs: [{ text: 'One  two' }, { text: '   ', style: big }, { text: 'three\nfour' }] },
      centered: { style: { textAlign: 'center' }, runs: [{ text: 'Centered ' }, { text: 'text', style: big }, { text: ' over lines' }] },
      right: { style: { textAlign: 'right' }, runs: [{ text: 'To the ' }, { text: 'right side', style: bold }, { text: ' of it' }] },
      button: { kind: 'Button', runs: [{ text: 'Go ' }, { text: 'now', style: big }] },
    }
    const stage = document.createElement('section')
    stage.style.cssText = 'position:absolute;left:0;top:0;width:600px;height:600px;'
    document.body.append(stage)
    const surface = createDomSurface({ container: stage })
    const differences = []
    let compared = 0
    for (const [name, { kind = 'Text', runs, style }] of Object.entries(samples)) {
      for (let width = 3.25; width < 420; width += width < 60 ? 3.25 : 9.25) {
        const text = { id: 'p', kind, visible: true, bounds: { x: 0, y: 0, width, height: 500 }, style: { fontSize: 18, ...style }, text: runs.map(run => run.text).join(''), runs }
        surface.update({ id: 'root', kind: 'Box', visible: true, bounds: { x: 0, y: 0, width: 600, height: 600 }, children: [text] })
        const element = stage.querySelector('[data-qui-id="p"]')
        const origin = element.getBoundingClientRect()
        const dom = []
        ;[...element.children].forEach((span, run) => {
          const { baseline } = measure
          const own = { fontSize: 18, ...style, ...runs[run].style }
          const content = span.firstChild
          for (let index = 0; index < content.length; index++) {
            if (!content.data[index].trim()) continue
            const range = document.createRange()
            range.setStart(content, index)
            range.setEnd(content, index + 1)
            const rect = range.getBoundingClientRect()
            // The rect is the font's own box, so the baseline is its ascent below the top.
            dom.push({ run, x: rect.left - origin.left, y: rect.top - origin.top + baseline(own, rect.height) })
          }
        })
        const layout = nativeUiNodeTextLayout(text, measure)
        const ours = layout.fragments.flatMap(({ baseline, run, text, x }) => {
          const own = { fontSize: 18, ...style, ...runs[run].style, whiteSpace: 'pre', textTransform: undefined }
          // Measured up to and including the character, so that its kerning with the one before counts.
          return [...text].flatMap((character, index) => character.trim()
            ? [{ run, x: x + (index ? measure(text.slice(0, index) + character, own).width - measure(character, own).width : 0), y: baseline }]
            : [])
        })
        compared += dom.length
        const wrong = dom.length === ours.length
          ? dom.findIndex((d, i) => d.run !== ours[i].run || Math.abs(d.x - ours[i].x) > 1 || Math.abs(d.y - ours[i].y) > 1.01)
          : -2
        if (wrong !== -1) differences.push({ name, width, at: wrong, dom: dom[wrong], ours: ours[wrong], count: [dom.length, ours.length] })
      }
    }
    surface.dispose()
    measure.dispose()
    stage.remove()
    return { compared, differences }
  })
  if (differences.length) console.error(Object.entries(Object.groupBy(differences, d => d.name)).map(([name, list]) => `${name} ${list.length}: ${JSON.stringify(list.slice(0, 2))}`).join('\n'))
  assert.equal(differences.length, 0, `${differences.length} layouts differ from the browser`)
  assert(compared > 10000, `compared ${compared} characters`)

  await page.evaluate(async () => {
    const { Box, Button, Column, Span, Text } = await import('/dist/jsx/index.js')
    const { compileQuiTsxProjection } = await import('/dist/compiler/runtime.js')
    const { createDomSurface, createDomTextMeasure } = await import('/dist/web/surface.js')
    const host = document.createElement('div')
    host.id = 'text-host'
    host.style.cssText = 'position:absolute;left:0;top:0;width:400px;height:150px;z-index:99;background:#fff'
    document.body.append(host)
    const log = [], measureText = createDomTextMeasure()
    const dom = createDomSurface({ container: host, onIntent: ({ action }) => log.push(action) })
    const link = { color: '#0000ff', textDecoration: 'underline', ':hover': { color: '#ff0000' } }
    window.textTest = {
      log,
      dispose() { dom.dispose(); measureText.dispose(); host.remove() },
      show: (count, links = true) => dom.update(compileQuiTsxProjection(Column({ id: 'root', style: { width: 400, height: 150 }, children: [
        Button({ id: 'before', onClick: 'before', children: 'Before' }),
        Box({ id: 'card', onPointerDown: 'card', onClick: 'card', children:
          Text({ id: 'note', style: { fontSize: 16, color: '#111111' }, children: [
            Span({ style: { fontWeight: 700 }, children: [count, ' files'] }), ' in ',
            ...links ? [Span({ id: 'open', onClick: 'open', style: link, children: 'Desktop' }), ', '] : [],
            Span({ id: 'gone', onClick: 'gone', disabled: true, children: 'Trash' }), ' or ',
            Span({ id: 'act', onClick: 'act', role: 'button', ariaLabel: 'Do it', children: 'act' }),
          ] }) }),
      ] }), { measureText }).root),
    }
    textTest.show(3)
  })
  const at = id => page.locator(`#text-host [data-qui-id="${id}"]`)
  const color = id => at(id).evaluate(element => getComputedStyle(element).color)
  const sent = () => page.evaluate(() => textTest.log.splice(0))
  assert.equal(await at('note').innerText(), '3 files in Desktop, Trash or act')
  assert.equal(await at('note').evaluate(element => element.scrollWidth <= element.clientWidth + 1), true, 'mixed text fits its measured box')
  await page.getByRole('link', { name: 'Desktop' }).click()
  assert.deepEqual(await sent(), ['card', 'open'], 'the press reaches the card, the click only the link')
  assert.equal(await color('open'), 'rgb(255, 0, 0)')
  await at('gone').click({ force: true })
  assert.deepEqual(await sent(), ['card'], 'a disabled link swallows its click')
  assert.equal(await page.getByRole('link', { name: 'Trash' }).getAttribute('aria-disabled'), 'true')
  await page.mouse.move(399, 149)
  assert.equal(await color('open'), 'rgb(0, 0, 255)')

  await at('before').focus()
  await page.keyboard.press('Tab')
  await page.keyboard.press('Tab')
  const focused = () => page.evaluate(() => document.activeElement.dataset.quiId)
  assert.equal(await focused(), 'open')
  assert.notEqual(await at('open').evaluate(element => getComputedStyle(element).outlineStyle), 'none', 'a focused link shows a ring')
  await page.keyboard.press('Enter')
  await page.keyboard.press(' ')
  assert.deepEqual(await sent(), ['open'], 'Enter follows a link and Space does not')
  await page.evaluate(() => textTest.show(4))
  assert.equal(await focused(), 'open', 'a link keeps focus while the text around it changes')
  assert.equal(await at('note').innerText(), '4 files in Desktop, Trash or act')
  await page.keyboard.press('Tab')
  assert.equal(await focused(), 'act')
  await page.keyboard.press(' ')
  assert.deepEqual(await sent(), ['act'])
  assert.equal(await page.getByRole('button', { name: 'Do it', exact: true }).count(), 1)
  await at('open').focus()
  await page.evaluate(() => textTest.show(4, false))
  assert.equal(await focused(), undefined, 'a link that is removed loses focus')
  await page.evaluate(() => textTest.dispose())
  return compared
}
