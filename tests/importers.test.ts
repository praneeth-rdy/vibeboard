import { describe, expect, it } from 'vitest'
import type { ConnectorEl, El, FreedrawEl, MindNodeEl, ShapeEl, TextEl } from '../src/model/types'
import { fromExcalidraw } from '../src/io/import/excalidraw'
import { fromDrawio, htmlToText } from '../src/io/import/drawio'
import { fromMermaid, looksLikeMermaid, mindNodeText, parseMindmap } from '../src/io/import/mermaid'
import { importFile, importText } from '../src/io/import/index'
import { docToXml, parseDoc, toDoc, xmlToDoc } from '../src/io/format'
import { INK, MIND_COLORS, createShape, createText, defaultStyle } from '../src/model/factory'

const byType = <T extends El['type']>(els: El[], t: T) => els.filter((e) => e.type === t) as Extract<El, { type: T }>[]

describe('excalidraw', () => {
  const file = {
    type: 'excalidraw',
    version: 2,
    elements: [
      { id: 'r1', type: 'rectangle', x: 0, y: 0, width: 200, height: 100, angle: 0, strokeColor: '#1e1e1e', backgroundColor: '#ffc9c9', strokeWidth: 2, strokeStyle: 'dashed', roughness: 0, opacity: 100, roundness: { type: 3 }, groupIds: ['g1'], boundElements: [{ type: 'text', id: 't1' }, { type: 'arrow', id: 'a1' }] },
      { id: 't1', type: 'text', x: 60, y: 40, width: 80, height: 25, text: 'Hello', originalText: 'Hello', fontSize: 26, fontFamily: 1, textAlign: 'center', containerId: 'r1', groupIds: ['g1'] },
      { id: 'e1', type: 'ellipse', x: 400, y: 0, width: 100, height: 100, strokeColor: '#e03131', backgroundColor: 'transparent', roughness: 1, opacity: 50, fontFamily: 2, groupIds: ['g1'] },
      { id: 'a1', type: 'arrow', x: 200, y: 50, width: 200, height: 0, points: [[0, 0], [100, 20], [200, 0]], startBinding: { elementId: 'r1', focus: 0, gap: 1 }, endBinding: { elementId: 'e1', focus: 0, gap: 1 }, startArrowhead: null, endArrowhead: 'triangle', roundness: { type: 2 }, groupIds: [] },
      { id: 'f1', type: 'freedraw', x: 10, y: 300, width: 30, height: 20, points: [[0, 0], [10, -5], [30, 15]], pressures: [0.2, 0.4, 0.6], simulatePressure: false, groupIds: [] },
      { id: 'gone', type: 'rectangle', x: 0, y: 0, width: 10, height: 10, isDeleted: true },
      { id: 'tx', type: 'text', x: 0, y: 500, width: 100, height: 25, text: 'free text', fontSize: 20, fontFamily: 3, textAlign: 'left' },
      { id: 'emb', type: 'magicframe', x: 0, y: 0, width: 10, height: 10 },
      { id: 'img', type: 'image', x: 0, y: 0, width: 10, height: 10, fileId: 'missing' },
    ],
    files: {},
  }

  it('imports a full file', () => {
    const els = fromExcalidraw(file)
    const shapes = byType(els, 'shape')
    expect(shapes).toHaveLength(2)
    const [rect, ell] = shapes as ShapeEl[]
    expect(rect.kind).toBe('rounded')
    expect(rect.text).toBe('Hello')
    expect(rect.style.stroke).toBe(INK)
    expect(rect.style.fill).toBe('#ffc9c9')
    expect(rect.style.strokeStyle).toBe('dashed')
    expect(rect.style.sketch).toBe(false)
    expect(rect.style.font).toBe('hand')
    expect(rect.style.fontSize).toBe(20)
    expect(rect.id).not.toBe('r1')
    expect(ell.kind).toBe('ellipse')
    expect(ell.style.opacity).toBe(0.5)
    expect(ell.style.sketch).toBe(true)
    expect(rect.groupIds).toHaveLength(1)
    expect(ell.groupIds).toEqual(rect.groupIds)
    expect(rect.groupIds[0]).not.toBe('g1')

    const [arrow] = byType(els, 'connector') as ConnectorEl[]
    expect(arrow.start?.id).toBe(rect.id)
    expect(arrow.end?.id).toBe(ell.id)
    expect(arrow.points).toEqual([{ x: 200, y: 50 }, { x: 300, y: 70 }, { x: 400, y: 50 }])
    expect(arrow.routing).toBe('curve')
    expect(arrow.startHead).toBe('none')
    expect(arrow.endHead).toBe('triangle')

    const [fd] = byType(els, 'freedraw') as FreedrawEl[]
    expect(fd.x).toBe(10)
    expect(fd.y).toBe(295)
    expect(fd.points[0]).toEqual([0, 5, 0.2])
    expect(fd.points[2]).toEqual([30, 20, 0.6])

    const texts = byType(els, 'text') as TextEl[]
    expect(texts).toHaveLength(1)
    expect(texts[0].text).toBe('free text')
    expect(texts[0].style.font).toBe('mono')
    expect(texts[0].style.textAlign).toBe('left')
    expect(texts[0].w).toBeGreaterThan(0)

    expect(byType(els, 'frame')).toHaveLength(1)
    expect(els[0].type).toBe('frame')
    expect(byType(els, 'image')).toHaveLength(0)
    expect(els).toHaveLength(6)
  })

  it('imports mermaid-to-excalidraw flowchart skeletons', () => {
    const skel = [
      { id: 'S1', type: 'rectangle', groupIds: [], x: 8.52, y: 307.93, width: 112.43, height: 158.43 },
      { id: 'A_B', type: 'arrow', x: 64.74, y: 62, strokeWidth: 2, points: [[0, 0], [0, 72]], roundness: { type: 2 }, start: { id: 'A' }, end: { id: 'B' } },
      { id: 'B_C', type: 'arrow', x: 64.74, y: 204.92, points: [[0, 0], [0, 169]], label: { text: 'yes', fontSize: 20, labelPosition: 0.28 }, start: { id: 'B' }, end: { id: 'C' } },
      { id: 'A', type: 'rectangle', x: 25.6, y: 8, width: 78.2, height: 54, strokeWidth: 2, label: { text: 'Start', fontSize: 20 }, backgroundColor: '#ffffff', fillStyle: 'solid' },
      { id: 'B', type: 'diamond', x: 8, y: 134, width: 113.5, height: 70.9, label: { text: 'Ok?', fontSize: 20 } },
    ]
    const els = fromExcalidraw(skel)
    expect(els).toHaveLength(5)
    const shapes = byType(els, 'shape') as ShapeEl[]
    const a = shapes.find((s) => s.text === 'Start')!
    const b = shapes.find((s) => s.text === 'Ok?')!
    expect(a.kind).toBe('rect')
    expect(a.style.fill).toBe('#ffffff')
    expect(b.kind).toBe('diamond')
    const [ab, bc] = byType(els, 'connector') as ConnectorEl[]
    expect(ab.start?.id).toBe(a.id)
    expect(ab.end?.id).toBe(b.id)
    expect(ab.endHead).toBe('arrow')
    expect(ab.routing).toBe('straight')
    expect(ab.points).toEqual([{ x: 64.74, y: 62 }, { x: 64.74, y: 134 }])
    expect(bc.text).toBe('yes')
    expect(bc.start?.id).toBe(b.id)
    expect(bc.end).toBeUndefined()
  })

  it('imports ER skeletons with cardinality heads and no ids', () => {
    const skel = [
      { id: 'entity-CUSTOMER-0', type: 'rectangle', x: 0, y: 0, width: 160, height: 62, label: { text: 'CUSTOMER' } },
      { id: 'entity-ORDER-1', type: 'rectangle', x: 0, y: 189, width: 160, height: 62, label: { text: 'ORDER' } },
      { type: 'arrow', x: 83.22, y: 62, points: [[0, 0], [0, 127]], endArrowhead: 'cardinality_zero_or_many', startArrowhead: 'cardinality_exactly_one', label: { text: 'places' }, start: { type: 'rectangle', id: 'entity-CUSTOMER-0' }, end: { type: 'rectangle', id: 'entity-ORDER-1' } },
    ]
    const els = fromExcalidraw(skel)
    const [c] = byType(els, 'connector') as ConnectorEl[]
    const [cust, ord] = byType(els, 'shape') as ShapeEl[]
    expect(c.id).toBeTruthy()
    expect(c.startHead).toBe('one-only')
    expect(c.endHead).toBe('zero-many')
    expect(c.start?.id).toBe(cust.id)
    expect(c.end?.id).toBe(ord.id)
    expect(c.text).toBe('places')
    expect(new Set(els.map((e) => e.id)).size).toBe(3)
  })

  it('imports image skeletons via files and skips missing files', () => {
    const png = 'data:image/png;base64,iVBORw0KGgo='
    const els = fromExcalidraw([{ type: 'image', x: 0, y: 0, width: 256, height: 70, fileId: 'f1' }, { type: 'image', x: 0, y: 0, width: 1, height: 1, fileId: 'nope' }], { f1: { dataURL: png, mimeType: 'image/png' } })
    expect(els).toHaveLength(1)
    expect(els[0]).toMatchObject({ type: 'image', w: 256, h: 70, src: png })
  })
})

describe('drawio', () => {
  const model = `<mxGraphModel><root>
    <mxCell id="0"/>
    <mxCell id="1" parent="0"/>
    <mxCell id="a" value="&lt;b&gt;Users&lt;/b&gt;&lt;br&gt;table &amp;amp; more" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#dae8fc;strokeColor=#6c8ebf;" vertex="1" parent="1"><mxGeometry x="40" y="40" width="120" height="60" as="geometry"/></mxCell>
    <mxCell id="b" value="Orders" style="ellipse;whiteSpace=wrap;html=1;fillColor=none;dashed=1;" vertex="1" parent="1"><mxGeometry x="300" y="40" width="120" height="80" as="geometry"/></mxCell>
    <mxCell id="e" value="has" style="edgeStyle=orthogonalEdgeStyle;endArrow=ERmany;startArrow=ERmandOne;html=1;" edge="1" parent="1" source="a" target="b"><mxGeometry relative="1" as="geometry"><Array as="points"><mxPoint x="230" y="70"/></Array></mxGeometry></mxCell>
  </root></mxGraphModel>`

  it('imports an uncompressed file', async () => {
    const els = await fromDrawio(`<mxfile host="app.diagrams.net"><diagram id="p1" name="Page-1">${model}</diagram><diagram id="p2" name="Page-2"><mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="z" value="other page" vertex="1" parent="1"><mxGeometry width="10" height="10" as="geometry"/></mxCell></root></mxGraphModel></diagram></mxfile>`)
    expect(els).toHaveLength(3)
    const [a, b] = byType(els, 'shape') as ShapeEl[]
    expect(a.kind).toBe('rounded')
    expect(a.text).toBe('Users\ntable & more')
    expect(a.style).toMatchObject({ fill: '#dae8fc', stroke: '#6c8ebf', sketch: false, font: 'sans' })
    expect(a).toMatchObject({ x: 40, y: 40, w: 120, h: 60 })
    expect(b.kind).toBe('ellipse')
    expect(b.style.fill).toBe('transparent')
    expect(b.style.strokeStyle).toBe('dashed')
    const [c] = byType(els, 'connector') as ConnectorEl[]
    expect(c.start?.id).toBe(a.id)
    expect(c.end?.id).toBe(b.id)
    expect(c.routing).toBe('elbow')
    expect(c.endHead).toBe('many')
    expect(c.startHead).toBe('one-only')
    expect(c.text).toBe('has')
    expect(c.points).toEqual([{ x: 100, y: 70 }, { x: 230, y: 70 }, { x: 360, y: 80 }])
  })

  it('handles nested geometry, swimlanes, edge labels and text cells', async () => {
    const els = await fromDrawio(`<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>
      <mxCell id="lane" value="Lane" style="swimlane;" vertex="1" parent="1"><mxGeometry x="100" y="100" width="300" height="200" as="geometry"/></mxCell>
      <mxCell id="in" value="Inner" style="rhombus;" vertex="1" parent="lane"><mxGeometry x="20" y="40" width="80" height="80" as="geometry"/></mxCell>
      <mxCell id="t" value="Caption" style="text;html=1;fontColor=#ff0000;" vertex="1" parent="1"><mxGeometry x="0" y="0" width="100" height="30" as="geometry"/></mxCell>
      <mxCell id="ed" style="endArrow=block;curved=1;" edge="1" parent="1" source="in"><mxGeometry relative="1" as="geometry"><mxPoint x="500" y="500" as="targetPoint"/></mxGeometry></mxCell>
      <mxCell id="lbl" value="yes" style="edgeLabel;html=1;" vertex="1" connectable="0" parent="ed"><mxGeometry x="-0.2" relative="1" as="geometry"/></mxCell>
    </root></mxGraphModel>`)
    const [frame] = byType(els, 'frame')
    expect(frame.name).toBe('Lane')
    const [inner] = byType(els, 'shape') as ShapeEl[]
    expect(inner).toMatchObject({ kind: 'diamond', x: 120, y: 140 })
    const [t] = byType(els, 'text') as TextEl[]
    expect(t.text).toBe('Caption')
    expect(t.style.stroke).toBe('#ff0000')
    const [c] = byType(els, 'connector') as ConnectorEl[]
    expect(c.text).toBe('yes')
    expect(c.endHead).toBe('triangle')
    expect(c.routing).toBe('curve')
    expect(c.end).toBeUndefined()
    expect(c.points[c.points.length - 1]).toEqual({ x: 500, y: 500 })
  })

  it.skipIf(typeof CompressionStream === 'undefined')('imports a compressed file', async () => {
    const enc = new TextEncoder().encode(encodeURIComponent(model))
    const stream = new ReadableStream<Uint8Array>({
      start(c) {
        c.enqueue(enc)
        c.close()
      },
    }).pipeThrough(new CompressionStream('deflate-raw') as unknown as TransformStream<Uint8Array, Uint8Array>)
    const parts: number[] = []
    const reader = stream.getReader()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      parts.push(...value)
    }
    const b64 = btoa(String.fromCharCode(...parts))
    const els = await fromDrawio(`<mxfile><diagram id="x" name="P">${b64}</diagram></mxfile>`)
    expect(els).toHaveLength(3)
    expect((byType(els, 'shape') as ShapeEl[]).map((s) => s.text)).toEqual(['Users\ntable & more', 'Orders'])
  })

  it('strips html labels', () => {
    expect(htmlToText('<div>one</div><div>two&nbsp;<i>three</i></div>')).toBe('one\ntwo three')
  })
})

describe('mermaid', () => {
  it('detects mermaid', () => {
    expect(looksLikeMermaid('%% c\nflowchart TD\nA-->B')).toBe(true)
    expect(looksLikeMermaid('---\ntitle: x\n---\nsequenceDiagram\nA->>B: hi')).toBe(true)
    expect(looksLikeMermaid('stateDiagram-v2\n[*] --> A')).toBe(true)
    expect(looksLikeMermaid('hello world')).toBe(false)
  })

  it('parses node shapes', () => {
    expect(mindNodeText('root((The root))')).toBe('The root')
    expect(mindNodeText('id))bang((')).toBe('bang')
    expect(mindNodeText('[square]')).toBe('square')
    expect(mindNodeText('{{hex}} ')).toBe('hex')
    expect(mindNodeText('plain (with) parens')).toBe('plain (with) parens')
    expect(mindNodeText('n1(rounded):::urgent')).toBe('rounded')
    expect(mindNodeText('"quoted<br/>text"')).toBe('quoted\ntext')
  })

  it('parses a mindmap without the library', async () => {
    const def = `---
title: test
---
mindmap
  root((mindmap))
    Origins
      Long history
      ::icon(fa fa-book)
      Popularisation
    Research
      On effectiveness
    Tools
`
    const els = (await fromMermaid(def)) as MindNodeEl[]
    expect(els.every((e) => e.type === 'mindnode')).toBe(true)
    expect(els).toHaveLength(7)
    const root = els.find((e) => !e.parentId)!
    expect(root.text).toBe('mindmap')
    const first = els.filter((e) => e.parentId === root.id)
    expect(first.map((e) => e.text)).toEqual(['Origins', 'Research', 'Tools'])
    expect(first.map((e) => e.side)).toEqual(['right', 'left', 'right'])
    expect(first.map((e) => e.style.stroke)).toEqual(MIND_COLORS.slice(0, 3))
    const origins = first[0]
    const kids = els.filter((e) => e.parentId === origins.id)
    expect(kids.map((e) => e.text)).toEqual(['Long history', 'Popularisation'])
    expect(kids.every((k) => k.style.stroke === origins.style.stroke && k.style.fill === '#ffffff')).toBe(true)
    expect(origins.x).toBeGreaterThan(root.x + root.w)
    expect(first[1].x + first[1].w).toBeLessThan(root.x)
    expect(kids[0].y).toBeLessThan(kids[1].y)
    expect(kids[0].x).toBeGreaterThan(origins.x + origins.w)
  })

  it('converts a flowchart through the mermaid library', async () => {
    const els = await fromMermaid('flowchart TD\n A[Start] --> B{Ok?}\n B -->|yes| C[Done]')
    const shapes = byType(els, 'shape') as ShapeEl[]
    expect(shapes.map((s) => s.text)).toEqual(['Start', 'Ok?', 'Done'])
    expect(shapes[1].kind).toBe('diamond')
    const conns = byType(els, 'connector') as ConnectorEl[]
    expect(conns).toHaveLength(2)
    expect(conns[1]).toMatchObject({ text: 'yes', start: { id: shapes[1].id }, end: { id: shapes[2].id } })
    await expect(fromMermaid('flowchart TD\n A -->')).rejects.toThrow(/Couldn't parse the Mermaid diagram/)
  }, 15000)

  it('rejects an empty mindmap', () => {
    expect(() => parseMindmap('mindmap\n')).toThrow()
  })
})

describe('importText / importFile', () => {
  it('round-trips vibeboard JSON and XML', async () => {
    const s = createShape('hexagon', 10, 20, 100, 50, defaultStyle(), 'hi')
    const t = createText(0, 0, 'note', defaultStyle())
    const scene = { elements: { [s.id]: s, [t.id]: t }, order: [s.id, t.id] }
    const doc = toDoc('My board', scene, { grid: 'dots', snap: false })

    const j = await importText(JSON.stringify(doc))
    expect(j?.kind).toBe('doc')
    if (j?.kind !== 'doc') throw new Error()
    expect(j.name).toBe('My board')
    expect(j.elements).toEqual([s, t])

    const xml = docToXml(doc)
    expect(parseDoc(xmlToDoc(xml)).elements).toEqual([s, t])
    const x = await importFile(new File([xml], 'board.xml', { type: 'application/xml' }))
    expect(x.kind).toBe('doc')
    expect(x.elements).toEqual([s, t])
  })

  it('dispatches by content and extension', async () => {
    const ex = await importText(JSON.stringify({ type: 'excalidraw/clipboard', elements: [{ id: 'a', type: 'ellipse', x: 0, y: 0, width: 10, height: 10 }], files: {} }))
    expect(ex).toMatchObject({ kind: 'elements', source: 'excalidraw' })
    const mm = await importText('```mermaid\nmindmap\n  root\n    a\n```')
    expect(mm).toMatchObject({ kind: 'elements', source: 'mermaid' })
    expect(mm?.elements).toHaveLength(2)
    expect(await importText('just some words')).toBeNull()
    expect(await importText('{"foo": 1}')).toBeNull()

    const dr = await importFile(new File(['<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="v" value="x" vertex="1" parent="1"><mxGeometry width="50" height="50" as="geometry"/></mxCell></root></mxGraphModel>'], 'a.drawio'))
    expect(dr).toMatchObject({ kind: 'elements', source: 'drawio' })
    const md = await importFile(new File(['# Title\n\n```mermaid\nmindmap\n  r\n    c\n```\n'], 'notes.md'))
    expect(md.elements).toHaveLength(2)
    await expect(importFile(new File(['abc'], 'x.pdf'))).rejects.toThrow(/Can't import/)
    await expect(importFile(new File(['{"a":1}'], 'x.json'))).rejects.toThrow(/isn't a vibeboard/)
  })

  it('imports svg with natural size', async () => {
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 2400 1200"><rect width="10" height="10"/></svg>'
    const r = await importFile(new File([svg], 'pic.svg', { type: 'image/svg+xml' }))
    expect(r.elements[0]).toMatchObject({ type: 'image', w: 1200, h: 600 })
    expect((r.elements[0] as { src: string }).src.startsWith('data:image/svg+xml;base64,')).toBe(true)
  })
})
