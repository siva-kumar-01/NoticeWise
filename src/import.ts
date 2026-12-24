export async function readSource(file: File) {
  if (file.size > 5 * 1024 * 1024) throw Error('Select a file smaller than 5 MB.')
  if (/\.(txt|md)$/i.test(file.name)) return file.text()
  if (/\.docx$/i.test(file.name)) {
    const { unzipSync, strFromU8 } = await import('fflate')
    const xml = unzipSync(new Uint8Array(await file.arrayBuffer()), {
      filter: (item) => item.name === 'word/document.xml' && item.originalSize <= 4000000,
    })['word/document.xml']
    if (!xml) throw Error('The document is too large or missing its text.')
    const doc = new DOMParser().parseFromString(strFromU8(xml), 'application/xml')
    return Array.from(doc.getElementsByTagNameNS('*', 'p'), (p) => p.textContent).join('\n')
  }
  if (!/\.pdf$/i.test(file.name)) throw Error('Choose a PDF, DOCX, Markdown or text file.')
  const [pdf, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ])
  pdf.GlobalWorkerOptions.workerSrc = worker.default
  const task = pdf.getDocument({ data: await file.arrayBuffer(), useSystemFonts: true })
  try {
    const doc = await task.promise
    if (doc.numPages > 25) throw Error('Import up to 25 pages at a time.')
    const pages: string[] = []
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i)
      const content = await page.getTextContent()
      pages.push(
        content.items
          .map((item) => ('str' in item ? item.str + (item.hasEOL ? '\n' : ' ') : ''))
          .join(''),
      )
    }
    return pages.join('\n')
  } finally {
    await task.destroy()
  }
}
