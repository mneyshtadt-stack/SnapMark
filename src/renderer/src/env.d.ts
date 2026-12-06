import type { SnapApi } from '../../preload'

declare global {
  interface Window {
    snap: SnapApi
  }
}
