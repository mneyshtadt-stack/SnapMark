import { createRoot } from 'react-dom/client'
import './index.css'
import Overlay from './overlay/Overlay'
import Editor from './editor/Editor'
import Settings from './settings/Settings'
import Widget from './widget/Widget'

const views = { overlay: Overlay, editor: Editor, settings: Settings, widget: Widget }
const View = views[new URLSearchParams(location.search).get('view') as keyof typeof views] ?? Widget
createRoot(document.getElementById('root')!).render(<View />)
