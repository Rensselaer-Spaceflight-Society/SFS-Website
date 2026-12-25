// Runs after `next build` (see the build script in package.json). Next copies all of public/ into out/,
// including files git ignores until the team signs off on publishing them, so this takes them back out
// and a deploy of out/ can't publish them by accident. PUBLISH_UNPUBLISHED=1 keeps them, for a local look.
import { rmSync } from 'node:fs'

const UNPUBLISHED = [
  // The Altair 3D model and section stills (see .gitignore)
  'out/rocket/aquila/3d',
]

if (process.env.PUBLISH_UNPUBLISHED !== '1') {
  for (const path of UNPUBLISHED) {
    rmSync(path, { recursive: true, force: true })
    console.log(`Left ${path} out of the export`)
  }
}
