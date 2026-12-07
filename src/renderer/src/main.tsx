import { createRoot } from 'react-dom/client'
import './index.css'
import Overlay from './overlay/Overlay'
import Editor from './editor/Editor'
import Settings from './settings/Settings'
import Widget from './widget/Widget'
import TrayMenu from './traymenu/TrayMenu'
import Thumb from './thumb/Thumb'
import Pin from './pin/Pin'

const views = { overlay: Overlay, editor: Editor, settings: Settings, widget: Widget, traymenu: TrayMenu, thumb: Thumb, pin: Pin }
const View = views[new URLSearchParams(location.search).get('view') as keyof typeof views] ?? Widget
createRoot(document.getElementById('root')!).render(<View />)
