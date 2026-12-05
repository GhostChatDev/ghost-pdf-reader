package tech.ghostchat.pipreader

import android.view.MotionEvent

// The S Pen's side button never reaches a web page while the pen touches the screen: held as the pen touches down,
// Chrome keeps the whole touch for its own text selection; pressed later, the page is told only "touching" (buttons 1,
// crbug.com/816504). A pen's eraser end does get through, as a "pen" with buttons 32. So on PipReader's own page the
// app hands the held button on as the eraser end, and the page's "Pen side button erases" setting decides what it does.
// Here only the decisions, with no Android calls at run time (the MotionEvent numbers are fixed when it's compiled),
// so the unit tests check them as they are; PenWebView applies them to the touch.
object PenButton {
    // The side button, and the same button on Android 5 (both start Chrome's text selection).
    private const val SIDE = MotionEvent.BUTTON_STYLUS_PRIMARY or MotionEvent.BUTTON_SECONDARY

    // Older Samsung phones send the pen's touch with the button held as their own actions (as Chrome's SPenSupport).
    private val samsung = mapOf(
        211 to MotionEvent.ACTION_DOWN, 212 to MotionEvent.ACTION_UP,
        213 to MotionEvent.ACTION_MOVE, 214 to MotionEvent.ACTION_CANCEL,
    )

    class Plan(val action: Int, val toolTypes: IntArray, val buttonState: Int)

    // What the web view should get instead of this event, or null to pass it on as it is.
    fun plan(own: Boolean, action: Int, buttonState: Int, toolTypes: IntArray): Plan? {
        val masked = action and MotionEvent.ACTION_MASK
        val samsungAction = samsung[masked]
        if (!own || (samsungAction == null && (buttonState and SIDE) == 0) || MotionEvent.TOOL_TYPE_STYLUS !in toolTypes) return null
        return Plan(
            (action and MotionEvent.ACTION_POINTER_INDEX_MASK) or (samsungAction ?: masked), // a second pointer keeps its index
            IntArray(toolTypes.size) { if (toolTypes[it] == MotionEvent.TOOL_TYPE_STYLUS) MotionEvent.TOOL_TYPE_ERASER else toolTypes[it] },
            buttonState and SIDE.inv(),
        )
    }

    fun ownPage(url: String?): Boolean = url?.startsWith("${MainActivity.ORIGIN}/") == true
}

// Whether a touch is on PipReader's own page is asked once, as it starts, and kept until it ends.
class PenTouch {
    private var own = false

    fun on(actionMasked: Int, ownPage: () -> Boolean): Boolean {
        if (actionMasked == MotionEvent.ACTION_DOWN || actionMasked == 211) own = ownPage()
        return own
    }
}
