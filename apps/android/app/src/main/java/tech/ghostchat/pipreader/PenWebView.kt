package tech.ghostchat.pipreader

import android.content.Context
import android.view.MotionEvent
import android.webkit.WebView

// PipReader's web view: on its own page, a pen touch with the S Pen's side button held reaches the page as the pen's
// eraser end (PenButton.kt says why). Every other touch goes on exactly as it came.
class PenWebView(context: Context) : WebView(context) {
    private val touch = PenTouch()

    override fun dispatchTouchEvent(event: MotionEvent): Boolean {
        val own = touch.on(event.actionMasked) { PenButton.ownPage(url) }
        val tools = IntArray(event.pointerCount) { event.getToolType(it) }
        val plan = PenButton.plan(own, event.action, event.buttonState, tools) ?: return super.dispatchTouchEvent(event)
        val copy = copyAs(event, plan)
        return try { super.dispatchTouchEvent(copy) } finally { copy.recycle() }
    }

    // The same touch (every pointer, its batched samples, its screen position) with the plan's action, tools and buttons.
    private fun copyAs(event: MotionEvent, plan: PenButton.Plan): MotionEvent {
        val n = event.pointerCount
        val props = Array(n) { i -> MotionEvent.PointerProperties().also { event.getPointerProperties(i, it); it.toolType = plan.toolTypes[i] } }
        // Built at the screen position, then moved back: a copy has no screen offset of its own (the page's screenX/Y).
        val dx = event.rawX - event.x
        val dy = event.rawY - event.y
        fun coords(sample: Int?) = Array(n) { i ->
            MotionEvent.PointerCoords().also {
                if (sample == null) event.getPointerCoords(i, it) else event.getHistoricalPointerCoords(i, sample, it)
                it.x += dx
                it.y += dy
            }
        }
        val history = event.historySize
        val first = if (history > 0) 0 else null
        val copy = MotionEvent.obtain(
            event.downTime, if (first != null) event.getHistoricalEventTime(first) else event.eventTime, plan.action, n, props,
            coords(first), event.metaState, plan.buttonState, event.xPrecision, event.yPrecision, event.deviceId,
            event.edgeFlags, event.source, event.flags,
        )
        for (sample in 1 until history) copy.addBatch(event.getHistoricalEventTime(sample), coords(sample), event.metaState)
        if (first != null) copy.addBatch(event.eventTime, coords(null), event.metaState)
        copy.offsetLocation(-dx, -dy)
        return copy
    }
}
