import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import {execFile} from 'node:child_process'

export const adbConfigFile = () => path.resolve('.stf', 'adb.json')

export function adbCandidates(
  env: NodeJS.ProcessEnv = process.env, platform = process.platform, home = os.homedir()
): string[] {
  const bin = platform === 'win32' ? 'adb.exe' : 'adb'
  const paths = platform === 'win32' ? path.win32 : path.posix
  const sdk = [env.ANDROID_SDK_ROOT, env.ANDROID_HOME]
  if (platform === 'win32' && env.LOCALAPPDATA) {
    sdk.push(paths.join(env.LOCALAPPDATA, 'Android', 'Sdk'))
  }
  else if (platform === 'darwin') {
    sdk.push(paths.join(home, 'Library', 'Android', 'sdk'))
  }
  else {
    sdk.push(paths.join(home, 'Android', 'Sdk'), paths.join(home, 'Android', 'sdk'))
  }
  return [path.resolve('.stf', 'platform-tools', bin)
    , ...sdk.filter((root): root is string => !!root)
      .map((root) => paths.join(root, 'platform-tools', bin))
    , ...(env.PATH || env.Path || '').split(platform === 'win32' ? ';' : ':')
      .filter(Boolean).map((root) => paths.join(root.replace(/^"|"$/g, ''), bin))]
}

export function resolveAdbPath(explicit?: string): string {
  const configured = explicit || process.env.STF_ADB_PATH
  if (configured) {
    return configured
  }
  const config = adbConfigFile()
  if (fs.existsSync(config)) {
    const data = JSON.parse(fs.readFileSync(config, 'utf8')) as {adbPath?: unknown}
    if (typeof data.adbPath !== 'string' || !data.adbPath.trim()) {
      throw new Error(`Invalid ADB configuration: ${config}. Run npm run init.`)
    }
    return path.resolve(path.dirname(config), data.adbPath)
  }
  return adbCandidates().find((candidate) => fs.existsSync(candidate)) || 'adb'
}

export function checkAdb(bin: string): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(bin, ['version'], {timeout: 10000}, (error, stdout) => {
      if (error || !/Android Debug Bridge version/.test(stdout)) {
        reject(new Error(`ADB unavailable: ${bin}. Run npm run init, or set STF_ADB_PATH. ` +
          'Linux: check executable permission (chmod +x) and required system libraries.'))
        return
      }
      resolve(stdout.trim())
    })
  })
}
