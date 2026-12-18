ObjC.import('Cocoa')
ObjC.import('WebKit')
ObjC.import('CoreGraphics')

const FLOATING_LEVEL = 3
const STATUS_LEVEL = 25
const JOIN_ALL_SPACES = 1 << 0
const STATIONARY = 1 << 4
const IGNORES_CYCLE = 1 << 6
const FULL_SCREEN_AUXILIARY = 1 << 8
const MAX_SECONDS = 12

function orcaWindowBounds(ownerPid, ownerName) {
  const list = ObjC.deepUnwrap(
    ObjC.castRefToObject(
      $.CGWindowListCopyWindowInfo($.kCGWindowListOptionOnScreenOnly | $.kCGWindowListExcludeDesktopElements, 0)
    )
  )
  const candidates = (list || []).filter(
    (w) =>
      w.kCGWindowLayer === 0 &&
      (w.kCGWindowAlpha === undefined || w.kCGWindowAlpha > 0) &&
      w.kCGWindowBounds &&
      w.kCGWindowBounds.Width >= 200 &&
      w.kCGWindowBounds.Height >= 200
  )
  const byPid = candidates.find((w) => ownerPid && w.kCGWindowOwnerPID === ownerPid)
  const match = byPid || candidates.find((w) => w.kCGWindowOwnerName === ownerName)
  return match ? match.kCGWindowBounds : null
}

function toCocoaRect(bounds) {
  const primaryHeight = $.NSScreen.screens.objectAtIndex(0).frame.size.height
  return { x: bounds.X, y: primaryHeight - bounds.Y - bounds.Height, width: bounds.Width, height: bounds.Height }
}

function screenFrameAround(rect) {
  const screens = $.NSScreen.screens
  const cx = rect ? rect.x + rect.width / 2 : null
  const cy = rect ? rect.y + rect.height / 2 : null
  for (let i = 0; rect && i < screens.count; i++) {
    const f = screens.objectAtIndex(i).frame
    if (cx >= f.origin.x && cx < f.origin.x + f.size.width && cy >= f.origin.y && cy < f.origin.y + f.size.height) {
      return { x: f.origin.x, y: f.origin.y, width: f.size.width, height: f.size.height }
    }
  }
  const main = ($.NSScreen.mainScreen.isNil() ? screens.objectAtIndex(0) : $.NSScreen.mainScreen).frame
  return { x: main.origin.x, y: main.origin.y, width: main.size.width, height: main.size.height }
}

function stageHtml(stagePath, celebration) {
  const template = $.NSString.stringWithContentsOfFileEncodingError(stagePath, $.NSUTF8StringEncoding, null)
  if (template.isNil()) return null
  const json = JSON.stringify(celebration).replace(/</g, '\\u003c')
  return template.js.replace('/* CELEBRATION */null', () => json)
}

function openOverlay(rect, level, html) {
  const app = $.NSApplication.sharedApplication
  app.setActivationPolicy($.NSApplicationActivationPolicyAccessory)
  const frame = $.NSMakeRect(rect.x, rect.y, rect.width, rect.height)
  const window = $.NSWindow.alloc.initWithContentRectStyleMaskBackingDefer(frame, $.NSWindowStyleMaskBorderless, $.NSBackingStoreBuffered, false)
  window.opaque = false
  window.backgroundColor = $.NSColor.clearColor
  window.ignoresMouseEvents = true
  window.hasShadow = false
  window.level = level
  window.collectionBehavior = JOIN_ALL_SPACES | STATIONARY | IGNORES_CYCLE | FULL_SCREEN_AUXILIARY
  const view = $.WKWebView.alloc.initWithFrameConfiguration(
    $.NSMakeRect(0, 0, rect.width, rect.height),
    $.WKWebViewConfiguration.alloc.init
  )
  view.setValueForKey(false, 'drawsBackground')
  window.contentView = view
  view.loadHTMLStringBaseURL(html, $())
  window.orderFrontRegardless
  return { window, view }
}

function stopApp() {
  $.NSApp.stop($())
  const wake = $.NSEvent.otherEventWithTypeLocationModifierFlagsTimestampWindowNumberContextSubtypeData1Data2(
    $.NSEventTypeApplicationDefined,
    $.NSMakePoint(0, 0),
    0,
    0,
    0,
    $(),
    0,
    0,
    0
  )
  $.NSApp.postEventAtStart(wake, true)
}

function run(argv) {
  const stagePath = argv[0]
  const options = JSON.parse(argv[1] || '{}')
  const html = stageHtml(stagePath, options.celebration || {})
  if (!html) return JSON.stringify({ ok: false, reason: 'missing-stage' })

  const bounds = orcaWindowBounds(options.ownerPid, options.ownerName || 'Orca')
  const orcaRect = bounds ? toCocoaRect(bounds) : null
  if (options.target === 'window' && !orcaRect) return JSON.stringify({ ok: false, reason: 'no-window' })
  const rect = options.target === 'screen' ? screenFrameAround(orcaRect) : orcaRect
  const level = options.target === 'screen' ? STATUS_LEVEL : FLOATING_LEVEL

  const overlay = openOverlay(rect, level, html)
  const started = Date.now()
  let title = ''
  $.NSTimer.scheduledTimerWithTimeIntervalRepeatsBlock(0.1, true, () => {
    title = overlay.view.title.js
    if (title === 'done' || Date.now() - started > MAX_SECONDS * 1000) stopApp()
  })
  $.NSApp.run
  overlay.window.orderOut($())
  overlay.window.close
  return JSON.stringify({ ok: true, target: options.target, rect, ms: Date.now() - started, finished: title === 'done' })
}
