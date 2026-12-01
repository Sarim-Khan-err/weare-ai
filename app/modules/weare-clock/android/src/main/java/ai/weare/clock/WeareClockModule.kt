package ai.weare.clock

import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/**
 * A tick that keeps reaching JavaScript while the app is in the background.
 *
 * React Native pauses JS timers (setInterval/setTimeout) when the app is backgrounded on Android,
 * but native events are still delivered. Always-on listening uses this to keep checking the mic
 * level, and cutting recordings into moments, with the screen off.
 */
class WeareClockModule : Module() {
  private val handler = Handler(Looper.getMainLooper())
  private var intervalMs = 500L
  private var running = false

  private val tick = object : Runnable {
    override fun run() {
      if (!running) return
      sendEvent("onTick", mapOf("at" to System.currentTimeMillis().toDouble()))
      handler.postDelayed(this, intervalMs)
    }
  }

  override fun definition() = ModuleDefinition {
    Name("WeareClock")
    Events("onTick")

    Function("start") { ms: Int ->
      intervalMs = ms.toLong().coerceAtLeast(50L)
      handler.removeCallbacks(tick)
      running = true
      handler.postDelayed(tick, intervalMs)
    }

    Function("stop") {
      running = false
      handler.removeCallbacks(tick)
    }

    OnDestroy {
      running = false
      handler.removeCallbacks(tick)
    }
  }
}
