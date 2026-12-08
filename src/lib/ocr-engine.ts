/**
 * Client-side OCR engine — browser only, never imported by server code.
 *
 * Two-stage, per page:
 * 1. PDF text layer (pdfjs-dist): digital past papers give exact text
 *    instantly, with no OCR error at all.
 * 2. Scanned pages only: the page is rendered to a canvas and read
 *    with Tesseract (tesseract.js, English). Images are OCR'd the
 *    same way.
 *
 * Both libraries are loaded with dynamic `import()` so they never
 * enter the server bundle, and both fetch their worker / language
 * data from a CDN at runtime — so extraction needs an internet
 * connection. When that fails, the caller surfaces a clear error
 * and the review screen's paste-text path still works: the parser
 * and the editor never depend on this engine.
 */

export interface OcrPageText {
  page: number
  text: string
  method: 'text-layer' | 'ocr'
}

export interface OcrExtractResult {
  pages: OcrPageText[]
  text: string
  method: 'text-layer' | 'ocr' | 'mixed'
}

export interface OcrProgress {
  stage: 'pdf-text' | 'ocr' | 'image'
  page: number
  pages: number
  message: string
}

export type OcrProgressFn = (progress: OcrProgress) => void

export function isOcrFile(file: File): boolean {
  return (
    file.type === 'application/pdf' ||
    file.type.startsWith('image/') ||
    /\.pdf$/i.test(file.name) ||
    /\.(png|jpe?g|webp|bmp|tiff?)$/i.test(file.name)
  )
}

const PDFJS_VERSION = '6.5.438'

async function loadPdfjs() {
  const pdfjs = await import('pdfjs-dist')
  pdfjs.GlobalWorkerOptions.workerSrc = `https://cdn.jsdelivr.net/npm/pdfjs-dist@${PDFJS_VERSION}/build/pdf.worker.min.mjs`
  return pdfjs
}

type TesseractWorker = Awaited<ReturnType<typeof createWorkerForOcr>>

async function createWorkerForOcr() {
  const { createWorker } = await import('tesseract.js')
  return createWorker('eng')
}

async function ocrCanvas(worker: TesseractWorker, canvas: HTMLCanvasElement): Promise<string> {
  const result = await worker.recognize(canvas)
  return result.data.text ?? ''
}

async function ocrImageFile(worker: TesseractWorker, file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    const result = await worker.recognize(img)
    return result.data.text ?? ''
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function extractTextFromImage(file: File, onProgress?: OcrProgressFn): Promise<string> {
  onProgress?.({ stage: 'image', page: 1, pages: 1, message: 'Loading the OCR engine…' })
  let worker: TesseractWorker | null = null
  try {
    worker = await createWorkerForOcr()
    onProgress?.({ stage: 'image', page: 1, pages: 1, message: 'Reading the image…' })
    return await ocrImageFile(worker, file)
  } catch (e) {
    throw new Error(
      'OCR could not run in this browser (the OCR engine and its English language data load from the internet). ' +
        'Check the connection and try again, or paste the paper text instead. ' +
        `${e instanceof Error ? e.message : ''}`.trim(),
    )
  } finally {
    await worker?.terminate().catch(() => undefined)
  }
}

export async function extractTextFromPdf(file: File, onProgress?: OcrProgressFn): Promise<OcrExtractResult> {
  let pdfjs: Awaited<ReturnType<typeof loadPdfjs>>
  try {
    pdfjs = await loadPdfjs()
  } catch (e) {
    throw new Error(
      'The PDF reader could not load (it fetches its worker from the internet). Check the connection and try again, or paste the paper text instead. ' +
        `${e instanceof Error ? e.message : ''}`.trim(),
    )
  }
  const data = await file.arrayBuffer()
  let doc: Awaited<ReturnType<typeof pdfjs.getDocument>>['promise'] extends Promise<infer T> ? T : never
  try {
    doc = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise
  } catch (e) {
    throw new Error(`Could not open this PDF: ${e instanceof Error ? e.message : 'unknown error'}`)
  }

  const pages: OcrPageText[] = []
  let worker: TesseractWorker | null = null
  try {
    for (let pageNo = 1; pageNo <= doc.numPages; pageNo++) {
      onProgress?.({ stage: 'pdf-text', page: pageNo, pages: doc.numPages, message: `Reading page ${pageNo} of ${doc.numPages}…` })
      const page = await doc.getPage(pageNo)
      const content = await page.getTextContent()
      const chunks: string[] = []
      for (const item of content.items) {
        if ('str' in item) {
          chunks.push(item.str)
          if ((item as { hasEOL?: boolean }).hasEOL) chunks.push('\n')
        }
      }
      const layerText = chunks.join(' ').replace(/[ \t]+/g, ' ').replace(/ \n/g, '\n').trim()
      if (layerText.length >= 40) {
        pages.push({ page: pageNo, text: layerText, method: 'text-layer' })
        continue
      }
      // Scanned page: no usable text layer — render and OCR it.
      onProgress?.({ stage: 'ocr', page: pageNo, pages: doc.numPages, message: `Page ${pageNo} looks scanned — running OCR…` })
      if (!worker) {
        onProgress?.({ stage: 'ocr', page: pageNo, pages: doc.numPages, message: 'Loading the OCR engine…' })
        worker = await createWorkerForOcr()
      }
      const viewport = page.getViewport({ scale: 2 })
      const canvas = document.createElement('canvas')
      canvas.width = Math.floor(viewport.width)
      canvas.height = Math.floor(viewport.height)
      const context = canvas.getContext('2d')
      if (!context) throw new Error('This browser could not create a canvas to OCR the scanned page.')
      await page.render({ canvasContext: context, viewport, canvas }).promise
      const ocrText = await ocrCanvas(worker, canvas)
      pages.push({ page: pageNo, text: ocrText.trim(), method: 'ocr' })
    }
  } finally {
    await worker?.terminate().catch(() => undefined)
  }

  const methods = new Set(pages.map((p) => p.method))
  return {
    pages,
    text: pages.map((p) => p.text).join('\n\n'),
    method: methods.size > 1 ? 'mixed' : methods.has('ocr') ? 'ocr' : 'text-layer',
  }
}

export async function extractTextFromFile(file: File, onProgress?: OcrProgressFn): Promise<OcrExtractResult> {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    return extractTextFromPdf(file, onProgress)
  }
  const text = await extractTextFromImage(file, onProgress)
  return { pages: [{ page: 1, text, method: 'ocr' }], text, method: 'ocr' }
}
