import {EventEmitter} from 'node:events'
import {expect} from 'chai'
import {importFresh, mockModule} from '../helpers/module-mock.mts'

describe('restart child process handling', function() {
  it('forwards IPC and waits for an intentional process stop', async function() {
    const child = Object.assign(new EventEmitter(), {
      pid: 12345, exitCode: null as number | null, signalCode: null as string | null
      , kill() {
        this.signalCode = 'SIGTERM'
        child.emit('exit', null, 'SIGTERM')
        return true
      }
    })
    let treeArguments: string[] | null = null
    const restore = mockModule(new URL('node:child_process'), {default: {
      fork: () => child
      , execFile(file: string, args: string[], options: {windowsHide: boolean}, done: () => void) {
        expect(file).to.equal('taskkill')
        expect(options.windowsHide).to.equal(true)
        treeArguments = args
        // Windows tree termination can report a nonzero exit without a signal.
        child.exitCode = 1
        child.emit('exit', 1, null)
        done()
      }
    }})
    try {
      const module = await importFresh(new URL('../../lib/util/procutil.js', import.meta.url))
      const procutil = module.default
      const proc = procutil.fork('test-child', [])
      let received: unknown
      proc.onMessage((message: unknown) => {
 received = message
})
      child.emit('message', {type: 'stf:restart-project'})
      expect(received).to.deep.equal({type: 'stf:restart-project'})
      const result = await proc.stop()
      expect(result.isFulfilled()).to.equal(true)
      if (process.platform === 'win32') {
        expect(treeArguments).to.deep.equal(['/PID', '12345', '/T', '/F'])
      }
      else {
        expect(child.signalCode).to.equal('SIGTERM')
      }
    }
    finally {
      restore()
    }
  })
})
