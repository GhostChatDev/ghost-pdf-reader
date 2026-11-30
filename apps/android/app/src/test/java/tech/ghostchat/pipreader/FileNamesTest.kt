package tech.ghostchat.pipreader

import org.junit.Assert.assertEquals
import org.junit.Test

// Exports are saved in Downloads under the page's own name: never a folder in it, never over a file already there.
class FileNamesTest {
    @Test fun aNameKeepsItsName() = assertEquals("notes.md", FileNames.unique("notes.md") { false })

    @Test fun aSecondOneNeverOverwritesTheFirst() {
        val taken = setOf("notes.md", "notes 2.md")
        assertEquals("notes 3.md", FileNames.unique("notes.md") { it in taken })
    }

    @Test fun noExtensionStillGetsANumber() = assertEquals("page 2", FileNames.unique("page") { it == "page" })

    @Test fun noFoldersOrOddCharactersInAName() {
        assertEquals("a-b-c.pdf", FileNames.clean("a/b\\c.pdf"))
        assertEquals("PipReader export", FileNames.clean("   "))
    }
}
