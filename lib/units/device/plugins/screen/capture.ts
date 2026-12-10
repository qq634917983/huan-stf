/**
* Copyright © 2024 contains code contributed by Orange SA, authors: Denis Barbaron - Licensed under the Apache license 2.0
**/

import util from 'util'

import syrup from '@devicefarmer/stf-syrup'

import logger from '../../../../util/logger.js'
import streamutil from '../../../../util/streamutil.js'
import wire from '../../../../wire/index.js'
import wireutil from '../../../../wire/util.js'
import {Readable} from 'stream'
import type {Duplex} from 'stream'
import type Bluebird from 'bluebird'
import adbSyrup from '../../support/adb.js'
import routerSyrup from '../../support/router.js'
import pushSyrup from '../../support/push.js'
import storageSyrup from '../../support/storage.js'
import minicapSyrup from '../../resources/minicap.js'
import displaySyrup from '../util/display.js'

type Adb = ReturnType<typeof import('../../../../util/adbutil.js').default>
type Router = ReturnType<typeof import('../../../../wire/router.js').default>
type Push = ReturnType<typeof import('../../../../util/zmqutil.js').default['socket']>

interface CaptureOptions {
  serial: string
}

interface StorageMeta {
  filename: string
  contentType: string
  knownLength: number
}

interface Storage {
  store(type: string, stream: Readable, meta: StorageMeta): Bluebird<unknown>
}

interface Minicap {
  grabber: string
  run(mode: string, cmd: string): Bluebird<Duplex>
}

interface Display {
  properties: {
    width: number
    height: number
    rotation: number
  }
}

interface CapturePlugin {
  capture(): Bluebird<unknown>
}

export default syrup.serial()
  .dependency(adbSyrup)
  .dependency(routerSyrup)
  .dependency(pushSyrup)
  .dependency(storageSyrup)
  .dependency(minicapSyrup)
  .dependency(displaySyrup)
  .define(function(
    options: CaptureOptions
  , adb: Adb
  , router: Router
  , push: Push
  , storage: Storage
  , minicap: Minicap
  , display: Display
  ) {
    var log = logger.createLogger('device:plugins:screen:capture')
    var plugin: CapturePlugin = Object.create(null)

    function projectionFormat() {
      return util.format(
        '%dx%d@%dx%d/%d'
      , display.properties.width
      , display.properties.height
      , display.properties.width
      , display.properties.height
      , display.properties.rotation
      )
    }

    plugin.capture = function() {
      log.info('Capturing screenshot')

      // Vendor firmware prepends a status line to redirected stdout, which
      // would corrupt a "minicap -s" image written through a shell redirect,
      // and screencap fails on secure layers (e.g. the TV screensaver), so
      // capture with minicap to shared storage and strip any leading junk
      // before storing.
      var file = util.format('/sdcard/stf_capture_%d.jpg', Date.now())
      return minicap.run(minicap.grabber, util.format(
          '-P %s -Q 80 -s >%s 2>/dev/null'
        , projectionFormat()
        , file
        ))
        .timeout(15000)
        .then(adb.util.readAll)
        .then(function() {
          return adb.pull(options.serial, file)
        })
        .then(streamutil.readAll)
        .then(function(data: Buffer) {
          var offset = data[0] === 0xff ?
            0 :
            data.indexOf(Buffer.from([0xff, 0xd8, 0xff]))
          if (offset < 0) {
            throw new Error('Screenshot capture did not produce a JPEG image')
          }
          if (data.length - offset === 0) {
            throw new Error('Empty screenshot; possibly secure screen?')
          }

          var image = offset === 0 ? data : data.subarray(offset)
          return storage.store('image', Readable.from([image]), {
            filename: util.format('%s.jpg', options.serial)
          , contentType: 'image/jpeg'
          , knownLength: image.length
          })
        })
        .finally(function() {
          return adb.shell(options.serial, ['rm', '-f', file])
            .then(adb.util.readAll)
        })
    }

    router.on(wire.ScreenCaptureMessage, function(channel) {
      var reply = wireutil.reply(options.serial)
      plugin.capture()
        .then(function(file) {
          push.send([
            channel
          , reply.okay('success', file)
          ])
        })
        .catch(function(err) {
          log.error('Screen capture failed', err.stack)
          push.send([
            channel
          , reply.fail(err.message)
          ])
        })
    })

    return plugin
  })
