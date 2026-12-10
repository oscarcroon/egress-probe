// The build: the platform starts `node dist/server.js`, a file the build writes.
import { copyFileSync, mkdirSync } from 'node:fs'
mkdirSync('dist', { recursive: true })
copyFileSync('src/server.js', 'dist/server.js')
