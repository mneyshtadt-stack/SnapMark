// SnapForge's "Find a feature" (Ctrl+F): what the user can type, and where each feature lives.
// A feature either runs a command, or opens a tool / the Image tab and points at `target`
// (a control's aria-label or its visible text). Keep names in step with the wiki's Find-a-feature page.

export type Cmd =
  | 'open' | 'new' | 'save' | 'saveAs' | 'print' | 'copy' | 'paste' | 'pin' | 'wallpaper' | 'folder' | 'settings'
  | 'grid' | 'fit' | 'actual' | 'recent' | 'undo' | 'redo' | 'help' | 'redactAuto' | 'grabAll'

export type Feature = {
  name: string
  /** other words people may type, space separated */
  words: string
  /** where it lives, shown under the name */
  where: string
  tool?: string
  panel?: 'image'
  target?: string
  run?: Cmd
}

const T = (name: string, tool: string, key: string, words: string, target?: string, where?: string): Feature =>
  ({ name, words, tool, target, where: where ?? `Tool rail › ${toolName[tool]} · ${key}` })
const I = (name: string, target: string, words: string, where?: string): Feature =>
  ({ name, words, panel: 'image', target, where: where ?? `Image tab › ${target}` })
const C = (name: string, run: Cmd, words: string, where: string): Feature => ({ name, words, run, where })

const toolName: Record<string, string> = {
  select: 'Select', pan: 'Pan', arrow: 'Arrow', text: 'Text', callout: 'Callout', shape: 'Shape', stamp: 'Stamp', step: 'Step', pen: 'Pen',
  fill: 'Fill', eraser: 'Eraser', highlight: 'Highlight', blur: 'Redact', magnify: 'Magnify', spotlight: 'Spotlight',
  crop: 'Crop', ocr: 'Grab text', measure: 'Measure'
}

export const FEATURES: Feature[] = [
  // tools
  T('Select and move marks', 'select', 'V', 'select move resize rotate pick objects choose'),
  T('Pan (hand): drag to move around', 'pan', 'Space', 'pan hand scroll move around drag view grab'),
  T('Arrow', 'arrow', 'A', 'arrow point pointer line'),
  T('Text', 'text', 'T', 'text type write words label font'),
  T('Callout (speech bubble)', 'callout', 'C', 'callout bubble speech balloon comment note'),
  T('Box, oval or line', 'shape', 'R', 'shape box rectangle square circle ellipse oval line frame'),
  T('Star, heart, triangle and other shapes', 'shape', 'R', 'star heart triangle diamond pentagon hexagon lightning shapes gallery', 'Shape: Five-point star', 'Shape › shape gallery · R'),
  T('Stamp (tick, cross, warning…)', 'stamp', 'K', 'stamp tick check cross star warning emoji symbol icon'),
  T('Numbered steps 1, 2, 3', 'step', 'S', 'step number numbering counter sequence marker'),
  T('Pen (freehand)', 'pen', 'P', 'pen draw freehand pencil brush sketch'),
  T('Fill an area with colour', 'fill', 'F', 'fill bucket paint colour color flood'),
  T('Eraser', 'eraser', 'E', 'eraser erase rubber white out'),
  T('Highlight', 'highlight', 'H', 'highlight marker highlighter emphasize'),
  T('Redact: black out, pixelate or blur', 'blur', 'B', 'redact hide blur pixelate censor black out mask private secret obscure'),
  T('Magnify a detail', 'magnify', 'M', 'magnify zoom enlarge loupe detail'),
  T('Spotlight', 'spotlight', 'L', 'spotlight focus dim darken'),
  T('Crop', 'crop', 'X', 'crop trim cut edges'),
  T('Grab text from part of the picture (OCR)', 'ocr', 'G', 'grab text ocr copy text read recognize extract'),
  T('Color picker (eyedropper)', 'arrow', 'I', 'color colour picker eyedropper pipette hex code', 'Colour: pick from the picture', 'Tool tab › Color › eyedropper (after the swatches) · I'),
  T('Measure pixels', 'measure', 'U', 'measure ruler distance pixels size'),
  // tool options
  T('Curved arrow', 'arrow', 'A', 'curve curved bend bezier arrow', 'Bezier curve', 'Arrow › Tool tab › Bezier curve'),
  T('Arrow with two heads', 'arrow', 'A', 'double two heads both ends arrowheads', 'Both ends', 'Arrow › Tool tab › Arrowheads › Both ends'),
  T('Dashed or dotted line', 'arrow', 'A', 'dashed dotted dash dot line style', 'Dashed', 'Arrow, Shape or Pen › Tool tab › Line style'),
  T('Callout shape (cloud, oval, thought)', 'callout', 'C', 'cloud thought oval bubble shape', 'Callout shape: Cloud', 'Callout › Tool tab › Callout shape'),
  T('Solid filled shape', 'shape', 'R', 'solid filled fill shape', 'Solid fill', 'Shape › Tool tab › Solid fill'),
  T('Numbering A B C or I II III', 'step', 'S', 'letters roman abc numbering', '1 2 3', 'Step › Tool tab › Numbering'),
  T('Font, bold, italic, underline', 'text', 'T', 'font bold italic underline strikethrough typeface', 'Font', 'Text › Tool tab › Font'),
  T('Make an area transparent', 'fill', 'F', 'transparent see-through transparency clear alpha', 'Transparent', 'Fill › Tool tab › Fill with › Transparent'),
  T('Cut out a strip', 'crop', 'X', 'cut out strip remove middle join', 'Cut out', 'Crop › Tool tab › Cut out'),
  C('Redact private details automatically', 'redactAuto', 'redact private details emails phone numbers ip card keys automatic auto hide personal', 'Redact › Tool tab › Redact private details automatically'),
  // Image tab
  I('Remove background', 'Remove background', 'remove background cut out subject transparent ai erase background', 'Image tab › Background › Remove background'),
  I('Rotate', 'Rotate right', 'rotate turn 90 180 degrees'),
  I('Flip (mirror)', 'Flip horizontally', 'flip mirror reverse'),
  I('Resize', 'Horizontal', 'resize scale size smaller bigger pixels percent dimensions', 'Image tab › Resize'),
  I('Skew (slant)', 'Skew horizontal', 'skew slant tilt shear', 'Image tab › Skew'),
  I('Brightness and contrast', 'Brightness', 'brightness contrast lighter darker adjust exposure', 'Image tab › Adjust'),
  I('Add a border', 'Add border', 'border frame outline edge', 'Image tab › Border and shadow › Add border'),
  I('Add a drop shadow', 'Add shadow', 'shadow drop shadow', 'Image tab › Border and shadow › Add shadow'),
  I('Beautify (background, padding, rounded corners)', 'Apply background', 'beautify pretty background padding rounded corners gradient slides', 'Image tab › Beautify'),
  C('Grab all text in the picture (OCR)', 'grabAll', 'grab text ocr whole image all copy text read', 'Image tab › Grab text from the whole image'),
  // commands
  C('Open a picture', 'open', 'open file load image picture browse svg vector logo icon', 'File › Open… · Ctrl+O'),
  C('Mark up a PDF', 'open', 'pdf document mark up annotate sign open', 'File › Open… › your PDF · Ctrl+O'),
  C('New blank picture', 'new', 'new blank empty canvas start', 'File › New · Ctrl+N'),
  C('Save', 'save', 'save store keep', 'Top bar › Save · Ctrl+S'),
  C('Save as PNG, JPG, WebP, PDF or project', 'saveAs', 'save as export png jpg jpeg webp pdf snapforge project format', 'Top bar › Save as… · Ctrl+Shift+S'),
  C('Print', 'print', 'print printer paper', 'File › Print… · Ctrl+P'),
  C('Copy image', 'copy', 'copy clipboard image paste share', 'Top bar › Copy image · Ctrl+C'),
  C('Put a copied picture on top', 'paste', 'paste insert add picture image logo photo overlay combine merge layer second', 'Right-click the picture › Paste · Ctrl+V'),
  C('Pin to screen', 'pin', 'pin float on top always keep sticky', 'Top bar › Pin to screen'),
  C('Set as desktop background', 'wallpaper', 'wallpaper desktop background', 'Right-click the picture › Set as desktop background'),
  C('Open captures folder', 'folder', 'folder captures files explorer pictures library', 'File › Open captures folder'),
  C('Settings', 'settings', 'settings options preferences hotkeys shortcuts', 'File › Settings…'),
  C('Gridlines', 'grid', 'grid gridlines align guides lines', 'Zoom bar › Gridlines · Ctrl+G'),
  C('Fit to window', 'fit', 'fit zoom window whole', 'Zoom bar › Fit · Ctrl+0'),
  C('Actual size (100%)', 'actual', 'actual size 100 percent zoom real pixels', 'Zoom bar › 100% · Ctrl+1'),
  C('Show or hide recent captures', 'recent', 'recent captures history strip thumbnails', 'Zoom bar › Recent captures'),
  C('Undo', 'undo', 'undo back revert', 'Top bar › Undo · Ctrl+Z'),
  C('Redo', 'redo', 'redo again forward', 'Top bar › Redo · Ctrl+Y'),
  C('Help: every button explained', 'help', 'help manual guide wiki documentation how', 'Top bar › ? · F1')
]

/** Features matching what was typed: every typed word must start a word of the name or keywords (or appear in the name). Best first. */
export function findFeatures(query: string, list = FEATURES, max = 8): Feature[] {
  const q = query.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
  if (!q.length) return []
  const scored: [number, number, Feature][] = []
  list.forEach((f, i) => {
    const name = f.name.toLowerCase()
    const words = `${name} ${f.words}`.toLowerCase().split(/[^a-z0-9]+/)
    if (!q.every((w) => words.some((x) => x.startsWith(w)) || name.includes(w))) return
    const nameWords = name.split(/[^a-z0-9]+/)
    const score = (name.startsWith(q.join(' ')) ? 0 : 2) - q.filter((w) => nameWords.some((x) => x.startsWith(w))).length
    scored.push([score, i, f])
  })
  return scored.sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, max).map((s) => s[2])
}

/** Shown before anything is typed. */
export const POPULAR = ['Remove background', 'Grab text from part of the picture (OCR)', 'Redact private details automatically', 'Crop', 'Resize', 'Beautify (background, padding, rounded corners)']
