package tech.ghostchat.pipreader

import android.view.MotionEvent.ACTION_CANCEL
import android.view.MotionEvent.ACTION_DOWN
import android.view.MotionEvent.ACTION_MOVE
import android.view.MotionEvent.ACTION_POINTER_DOWN
import android.view.MotionEvent.ACTION_POINTER_INDEX_SHIFT
import android.view.MotionEvent.ACTION_UP
import android.view.MotionEvent.BUTTON_PRIMARY
import android.view.MotionEvent.BUTTON_SECONDARY
import android.view.MotionEvent.BUTTON_STYLUS_PRIMARY
import android.view.MotionEvent.BUTTON_STYLUS_SECONDARY
import android.view.MotionEvent.TOOL_TYPE_ERASER
import android.view.MotionEvent.TOOL_TYPE_FINGER
import android.view.MotionEvent.TOOL_TYPE_MOUSE
import android.view.MotionEvent.TOOL_TYPE_STYLUS
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

// The S Pen's side button reaches PipReader's page as the pen's eraser end (PenButton.kt): without it, Chrome keeps a
// touch that starts with the button held for its own text selection, and tells the page only "touching" (buttons 1)
// when the button is pressed later, so the page can never erase with it.
class PenButtonTest {
    private val pen = intArrayOf(TOOL_TYPE_STYLUS)
    private val eraser = intArrayOf(TOOL_TYPE_ERASER)

    private fun plan(action: Int, buttons: Int, tools: IntArray = pen, own: Boolean = true) = PenButton.plan(own, action, buttons, tools)

    private fun assertEraser(plan: PenButton.Plan?, action: Int, buttons: Int = 0, tools: IntArray = eraser) {
        assertNotNull("the pen should reach the page as its eraser end", plan)
        assertEquals(action, plan!!.action)
        assertArrayEquals(tools, plan.toolTypes)
        assertEquals(buttons, plan.buttonState)
    }

    @Test fun theButtonHeldAsThePenTouchesDownIsTheEraserEnd() =
        assertEraser(plan(ACTION_DOWN, BUTTON_STYLUS_PRIMARY), ACTION_DOWN)

    @Test fun pressedMidStrokeTheMoveIsTheEraserAndLetGoItIsThePenAgain() {
        assertEraser(plan(ACTION_MOVE, BUTTON_STYLUS_PRIMARY), ACTION_MOVE)
        assertNull(plan(ACTION_MOVE, 0))
    }

    @Test fun heldThroughTheLiftOrACancel() {
        assertEraser(plan(ACTION_UP, BUTTON_STYLUS_PRIMARY), ACTION_UP)
        assertEraser(plan(ACTION_CANCEL, BUTTON_STYLUS_PRIMARY), ACTION_CANCEL)
    }

    @Test fun fingersAndMiceAreLeftAlone() {
        for (buttons in listOf(0, BUTTON_PRIMARY, BUTTON_SECONDARY, BUTTON_STYLUS_PRIMARY)) {
            assertNull(plan(ACTION_DOWN, buttons, intArrayOf(TOOL_TYPE_FINGER)))
            assertNull(plan(ACTION_MOVE, buttons, intArrayOf(TOOL_TYPE_MOUSE)))
        }
    }

    @Test fun aPenWithoutTheButtonIsLeftAlone() {
        assertNull(plan(ACTION_DOWN, 0))
        assertNull(plan(ACTION_UP, 0))
    }

    @Test fun notPipReadersOwnPageIsLeftAlone() = assertNull(plan(ACTION_DOWN, BUTTON_STYLUS_PRIMARY, own = false))

    @Test fun onlyThePenTurnsAndASecondPointerKeepsItsIndex() {
        val second = ACTION_POINTER_DOWN or (1 shl ACTION_POINTER_INDEX_SHIFT)
        assertEraser(
            plan(second, BUTTON_STYLUS_PRIMARY, intArrayOf(TOOL_TYPE_STYLUS, TOOL_TYPE_FINGER)),
            second, tools = intArrayOf(TOOL_TYPE_ERASER, TOOL_TYPE_FINGER),
        )
    }

    @Test fun theButtonChromeTakesOnOlderAndroidToo() = assertEraser(plan(ACTION_DOWN, BUTTON_SECONDARY), ACTION_DOWN)

    @Test fun onlyTheSideButtonIsClearedAndThePensSecondButtonAloneIsLeftAlone() {
        assertEraser(plan(ACTION_DOWN, BUTTON_STYLUS_PRIMARY or BUTTON_STYLUS_SECONDARY), ACTION_DOWN, buttons = BUTTON_STYLUS_SECONDARY)
        assertNull(plan(ACTION_DOWN, BUTTON_STYLUS_SECONDARY))
    }

    @Test fun oldSamsungPenActionsMeanTheButtonIsHeld() {
        assertEraser(plan(211, 0), ACTION_DOWN)
        assertEraser(plan(212, 0), ACTION_UP)
        assertEraser(plan(213, 0), ACTION_MOVE)
        assertEraser(plan(214, 0), ACTION_CANCEL)
    }

    @Test fun aRealEraserEndIsLeftAlone() {
        assertNull(plan(ACTION_DOWN, 0, eraser))
        assertNull(plan(ACTION_DOWN, BUTTON_STYLUS_PRIMARY, eraser))
    }

    @Test fun whetherItIsPipReadersPageIsAskedAtTouchDownAndKeptForTheWholeTouch() {
        val touch = PenTouch()
        var own = true
        var asked = 0
        val check = { asked++; own }
        assertTrue(touch.on(ACTION_DOWN, check))
        own = false
        assertTrue(touch.on(ACTION_MOVE, check))
        assertTrue(touch.on(ACTION_UP, check))
        assertEquals(1, asked)
        assertFalse(touch.on(ACTION_DOWN, check))
        own = true
        assertFalse(touch.on(ACTION_MOVE, check))
        assertTrue(touch.on(211, check)) // an old Samsung pen's own touch-down
        assertEquals(3, asked)
    }

    @Test fun onlyPipReadersOwnPageCounts() {
        assertTrue(PenButton.ownPage("https://appassets.androidplatform.net/web/index.html"))
        assertFalse(PenButton.ownPage("https://appassets.androidplatform.net.example.com/web/index.html"))
        assertFalse(PenButton.ownPage("https://reader.ghostchat.tech/"))
        assertFalse(PenButton.ownPage("blob:https://appassets.androidplatform.net/5f1c"))
        assertFalse(PenButton.ownPage(null))
    }
}
