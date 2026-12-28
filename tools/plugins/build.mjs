import { spawnSync } from 'node:child_process'
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { workspaceRoot } from '../workspace/paths.mjs'

function cargo(args, capture = false) {
  const result = spawnSync('cargo', args, {
    cwd: workspaceRoot,
    windowsHide: true,
    stdio: capture ? ['ignore', 'pipe', 'inherit'] : 'inherit',
    encoding: 'utf8',
    maxBuffer: 4 * 1024 * 1024,
  })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
  return result.stdout
}

const target = 'wasm32-wasip1'
const pluginRoot = join(workspaceRoot, 'packages', 'plugins')
const available = (await readdir(pluginRoot, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort()
const requested = process.argv.slice(2)
const names = [...new Set(requested.length ? requested : available)]
for (const name of names) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(name) || !available.includes(name)) {
    throw new Error(`Unknown plugin: ${name}. Available plugins: ${available.join(', ')}`)
  }
}

const metadata = JSON.parse(cargo(['metadata', '--no-deps', '--format-version', '1'], true))
const plugins = await Promise.all(
  names.map(async (name) => {
    const source = join(pluginRoot, name)
    const member = metadata.packages.find(
      (pkg) => metadata.workspace_members.includes(pkg.id) && resolve(dirname(pkg.manifest_path)) === resolve(source),
    )
    const libTarget = member?.targets.find((entry) => entry.kind.includes('cdylib'))
    if (!libTarget) {
      throw new Error(`Plugin ${name} must be a workspace member with a cdylib target.`)
    }
    const manifest = JSON.parse(await readFile(join(source, 'manifest.json'), 'utf8'))
    const wasmFile = `${name}.wasm`
    if (manifest.id !== name || manifest.wasm !== wasmFile) {
      throw new Error(`Plugin ${name} must declare its directory name as manifest ID and ${wasmFile} as wasm.`)
    }
    return { name, source, member, libTarget, manifest, wasmFile }
  }),
)

for (const { name, source, member, libTarget, manifest, wasmFile } of plugins) {
  cargo(['build', '--package', member.name, '--target', target, '--release'])
  const artifactName = `${libTarget.name.replaceAll('-', '_')}.wasm`
  const directory = join(metadata.target_directory, 'plugins', name)
  await mkdir(directory, { recursive: true })
  await copyFile(join(metadata.target_directory, target, 'release', artifactName), join(directory, wasmFile))
  await copyFile(join(source, 'README.md'), join(directory, 'README.md'))
  await copyFile(join(workspaceRoot, 'LICENSE.md'), join(directory, 'LICENSE.md'))
  await writeFile(join(directory, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`)
  console.log(`Plugin package: ${directory}`)
}
