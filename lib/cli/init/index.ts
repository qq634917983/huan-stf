import fs from 'node:fs/promises'
import path from 'node:path'
import {pipeline} from 'node:stream/promises'
import {createWriteStream} from 'node:fs'
import yauzl from 'yauzl'
import type {Argv} from 'yargs'
import type {CommandArgv} from '../../types/cli.js'
import {adbConfigFile, checkAdb, resolveAdbPath} from '../../util/adb-config.js'

export const command = 'init'
export const describe = 'Configure ADB or install official Android Platform Tools.'
export function builder(yargs: Argv) {
  return yargs.option('adb-path', {type: 'string', describe: 'Path to adb or adb.exe.'})
    .option('install-adb', {type: 'boolean', default: false
      , describe: 'Download official Platform Tools when no working ADB is found.'})
}

async function installAdb(): Promise<string> {
  const platforms: Partial<Record<NodeJS.Platform, string>> = {
    win32: 'windows', linux: 'linux', darwin: 'darwin'
  }
  const platform = platforms[process.platform]
  if (!platform || (process.platform === 'linux' && process.arch !== 'x64')) {
    throw new Error('Install ADB with your package manager, then run init --adb-path PATH. ' +
      'The official Linux Platform Tools download requires x64.')
  }
  const directory = path.dirname(adbConfigFile())
  await fs.mkdir(directory, {recursive: true})
  const archive = path.join(directory, 'platform-tools.zip')
  const response = await fetch(
    `https://dl.google.com/android/repository/platform-tools-latest-${platform}.zip`,
    {signal: AbortSignal.timeout(180000)}
  )
  if (!response.ok || !response.body) {
    throw new Error(`Platform Tools download failed: HTTP ${response.status}`)
  }
  try {
    await pipeline(response.body, createWriteStream(archive))
    await new Promise<void>((resolve, reject) => {
      yauzl.open(archive, {lazyEntries: true}, (error, zip) => {
        if (error || !zip) {
          reject(error || new Error('Invalid Platform Tools archive'))
          return
        }
        zip.on('error', reject)
        zip.on('end', resolve)
        zip.on('entry', (entry: yauzl.Entry) => {
          async function extract() {
            const target = path.resolve(directory, entry.fileName)
            const relative = path.relative(directory, target)
            if (relative.startsWith('..') || path.isAbsolute(relative) ||
                !entry.fileName.startsWith('platform-tools/')) {
              throw new Error('Invalid Platform Tools archive entry')
            }
            if (entry.fileName.endsWith('/')) {
              await fs.mkdir(target, {recursive: true})
            }
            else {
              await fs.mkdir(path.dirname(target), {recursive: true})
              await new Promise<void>((done, fail) => {
                zip.openReadStream(entry, (streamError, stream) => {
                  if (streamError || !stream) {
                    fail(streamError || new Error('Cannot read archive entry'))
                    return
                  }
                  pipeline(stream, createWriteStream(target)).then(done, fail)
                })
              })
            }
            zip.readEntry()
          }
          extract().catch((cause) => {
            zip.close()
            reject(cause)
          })
        })
        zip.readEntry()
      })
    })
  }
  finally {
    await fs.rm(archive, {force: true})
  }
  const name = process.platform === 'win32' ? 'adb.exe' : 'adb'
  const bin = path.join(directory, 'platform-tools', name)
  if (process.platform !== 'win32') {
    await fs.chmod(bin, 0o755)
  }
  return bin
}

export async function handler(argv: CommandArgv<typeof builder>) {
  let bin = resolveAdbPath(argv.adbPath)
  let version: string
  try {
    version = await checkAdb(bin)
  }
  catch (error) {
    if (!argv.installAdb || argv.adbPath || process.env.STF_ADB_PATH) {
      throw error
    }
    process.stdout.write('Installing official Android Platform Tools…\n')
    bin = await installAdb()
    version = await checkAdb(bin)
  }
  // Resolve a bare PATH command to the actual binary reported by recent ADB versions.
  const installed = version.match(/^Installed as (.+)$/m)?.[1]
  if (!path.isAbsolute(bin) && !bin.includes('/') && !bin.includes('\\')) {
    if (!installed) {
      throw new Error('ADB did not report its path; use init --adb-path with an absolute path.')
    }
    bin = installed
  }
  const file = adbConfigFile()
  await fs.mkdir(path.dirname(file), {recursive: true})
  await fs.writeFile(file, JSON.stringify({adbPath: path.relative(path.dirname(file),
    path.resolve(bin))}, null, 2) + '\n')
  process.stdout.write(`${version}\nADB configuration saved: ${file}\n`)
}
