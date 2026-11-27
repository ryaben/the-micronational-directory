import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const viteCli = fileURLToPath(new URL('../node_modules/vite/bin/vite.js', import.meta.url))
const vite = spawn(process.execPath, [viteCli, ...process.argv.slice(2)], {
  env: {
    ...process.env,
    NODE_USE_SYSTEM_CA: process.env.NODE_USE_SYSTEM_CA || '1'
  },
  stdio: 'inherit'
})

vite.on('error', (error) => {
  console.error('Could not start the Vite development server:', error)
  process.exitCode = 1
})

vite.on('exit', (code, signal) => {
  if (signal) {
    process.exitCode = signal === 'SIGINT' ? 130 : 1
    return
  }
  process.exitCode = code ?? 1
})
