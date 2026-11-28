import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {expect} from 'chai'
import {adbCandidates, resolveAdbPath, checkAdb} from '../../lib/util/adb-config.js'

describe('project ADB configuration', function() {
  let originalDirectory: string
    , directory: string
    , originalAdb: string | undefined
  beforeEach(function() {
    originalDirectory = process.cwd()
    originalAdb = process.env.STF_ADB_PATH
    delete process.env.STF_ADB_PATH
    directory = fs.mkdtempSync(path.join(os.tmpdir(), 'stf-adb-test-'))
    process.chdir(directory)
  })
  afterEach(function() {
    process.chdir(originalDirectory)
    if (originalAdb) {
      process.env.STF_ADB_PATH = originalAdb
    }
    else {
      delete process.env.STF_ADB_PATH
    }
    fs.rmSync(directory, {recursive: true, force: true})
  })
  it('prefers explicit and environment paths over project configuration', function() {
    fs.mkdirSync('.stf')
    fs.writeFileSync('.stf/adb.json', JSON.stringify({adbPath: 'platform-tools/adb'}))
    expect(resolveAdbPath()).to.equal(path.join(directory, '.stf', 'platform-tools', 'adb'))
    process.env.STF_ADB_PATH = '/custom/adb'
    expect(resolveAdbPath()).to.equal('/custom/adb')
    expect(resolveAdbPath('/override/adb')).to.equal('/override/adb')
  })
  it('finds Windows SDK and PATH binaries including paths with spaces', function() {
    const candidates = adbCandidates({ANDROID_HOME: 'C:\\Android SDK'
      , LOCALAPPDATA: 'C:\\Users\\user\\AppData\\Local', PATH: 'C:\\tools;D:\\platform tools'},
    'win32', 'C:\\Users\\user')
    expect(candidates).to.include('C:\\Android SDK\\platform-tools\\adb.exe')
    expect(candidates).to.include('D:\\platform tools\\adb.exe')
  })
  it('finds Linux SDK and PATH binaries without Windows suffixes', function() {
    const candidates = adbCandidates({ANDROID_SDK_ROOT: '/opt/android-sdk'
      , PATH: '/usr/local/bin:/usr/bin'}, 'linux', '/home/user')
    expect(candidates).to.include('/opt/android-sdk/platform-tools/adb')
    expect(candidates).to.include('/home/user/Android/Sdk/platform-tools/adb')
    expect(candidates).to.include('/usr/bin/adb')
    expect(candidates.some((candidate) => candidate.endsWith('.exe'))).to.equal(false)
  })
  it('rejects malformed saved configuration', function() {
    fs.mkdirSync('.stf')
    fs.writeFileSync('.stf/adb.json', '{}')
    expect(() => resolveAdbPath()).to.throw('Invalid ADB configuration')
  })
  it('reports initialization guidance when the executable is missing', async function() {
    try {
      await checkAdb(path.join(directory, 'missing-adb'))
      expect.fail('Expected missing ADB to fail')
    }
    catch (error) {
      expect((error as Error).message).to.include('npm run init')
    }
  })
})
