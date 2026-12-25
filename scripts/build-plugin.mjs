import { execFileSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const source = join(root, 'plugin')
const manifestPath = join(source, '.claude-plugin', 'plugin.json')
const bump = process.argv[2] ?? 'patch'

if (
  bump !== 'patch' &&
  bump !== 'minor' &&
  bump !== 'major' &&
  bump !== 'none'
) {
  throw new Error(`Unknown bump "${bump}": use patch, minor, major, or none`)
}

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
const [major, minor, patch] = manifest.version.split('.').map(Number)
const version =
  bump === 'major'
    ? `${major + 1}.0.0`
    : bump === 'minor'
      ? `${major}.${minor + 1}.0`
      : bump === 'patch'
        ? `${major}.${minor}.${patch + 1}`
        : manifest.version

const skillsDir = join(source, 'skills')
const skills = readdirSync(skillsDir).filter((name) =>
  existsSync(join(skillsDir, name, 'SKILL.md')),
)
for (const name of skills) {
  const front = readFileSync(join(skillsDir, name, 'SKILL.md'), 'utf8').split(
    '---',
  )[1]
  if (!front?.includes(`name: ${name}\n`) || !front.includes('description: ')) {
    throw new Error(
      `skills/${name}/SKILL.md needs name: ${name} and a description`,
    )
  }
}

const buildDir = join(root, 'tmp', 'plugin-build', manifest.name)
rmSync(buildDir, { recursive: true, force: true })
mkdirSync(buildDir, { recursive: true })
cpSync(source, buildDir, {
  recursive: true,
  filter: (path) => !path.endsWith('.DS_Store'),
})
writeFileSync(
  join(buildDir, '.claude-plugin', 'plugin.json'),
  `${JSON.stringify({ ...manifest, version }, null, 2)}\n`,
)

const distDir = join(root, 'dist')
mkdirSync(distDir, { recursive: true })
const output = join(distDir, `${manifest.name}-${version}.plugin`)
rmSync(output, { force: true })
execFileSync('zip', ['-qr', output, '.', '-x', '*.DS_Store'], { cwd: buildDir })

const listing = execFileSync('unzip', ['-Z1', output], { encoding: 'utf8' })
for (const required of [
  '.claude-plugin/plugin.json',
  '.mcp.json',
  ...skills.map((name) => `skills/${name}/SKILL.md`),
]) {
  if (!listing.split('\n').includes(required)) {
    throw new Error(`${output} is missing ${required}`)
  }
}

if (bump !== 'none') {
  writeFileSync(
    manifestPath,
    `${JSON.stringify({ ...manifest, version }, null, 2)}\n`,
  )
}

console.log(
  `${manifest.name} ${version}: ${skills.length} skills (${skills.join(', ')})`,
)
console.log(`Package: ${output}`)
console.log(`Folder:  ${buildDir}`)
