// After `npm run dist`: writes the small-update files next to the installer.
//   dist/SnapMark-app-<version>.asar     SnapMark's own code (resources/app.asar)
//   dist/SnapMark-update-<version>.json  what that update needs: the same Electron and the same helper files
// The helper exe is checked through hotkey-helper.source (hash of its C# source): csc never builds the same exe twice.
// An installed copy whose Electron and helper files match downloads only the .asar (about 1 MB) instead of the setup.
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { join } from 'node:path'

const root = join(import.meta.dirname, '..')
const version = JSON.parse(fs.readFileSync(join(root, 'package.json'), 'utf8')).version
const electron = JSON.parse(fs.readFileSync(join(root, 'node_modules', 'electron', 'package.json'), 'utf8')).version
const res = join(root, 'dist', 'win-unpacked', 'resources')
const sha = (f) => createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const files = Object.fromEntries(fs.readdirSync(res).filter((f) => f !== 'app.asar' && !f.endsWith('.exe') && fs.statSync(join(res, f)).isFile()).map((f) => [f, sha(join(res, f))]))
const asar = join(root, 'dist', `SnapMark-app-${version}.asar`)
fs.copyFileSync(join(res, 'app.asar'), asar)
const manifest = { version, electron, asar: sha(asar), files }
fs.writeFileSync(join(root, 'dist', `SnapMark-update-${version}.json`), JSON.stringify(manifest, null, 2))
console.log(manifest, `${(fs.statSync(asar).size / 1e6).toFixed(2)} MB`)
