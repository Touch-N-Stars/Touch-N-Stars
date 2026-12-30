package com.TouchNStars.dev;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class SessionMonitorCursorTest {

    @Test
    public void anEventThatCouldNotBeShownStaysOpenUntilTheAppShowedIt() {
        SessionMonitorCursor cursor = SessionMonitorCursor.startingAt("a", 4);
        cursor.received(5, true);
        cursor.received(6, false);
        cursor.received(7, true);

        assertEquals(7, cursor.lastSeq);
        assertEquals(5, cursor.deliveredSeq());

        cursor.acknowledge("other", 7);
        assertEquals("an answer about another daemon run changes nothing", 5, cursor.deliveredSeq());

        cursor.acknowledge("a", 7);
        assertEquals(7, cursor.deliveredSeq());
    }

    @Test
    public void whatTheAppShowedIsNotReceivedAgain() {
        SessionMonitorCursor cursor = SessionMonitorCursor.startingAt("a", 4);
        cursor.acknowledge("a", 9);

        assertFalse(cursor.isNew(9));
        assertTrue(cursor.isNew(10));
        assertEquals(4, cursor.coveredFrom);
    }

    @Test
    public void aRestartedDaemonStartsOver() {
        SessionMonitorCursor cursor = SessionMonitorCursor.startingAt("a", 40);
        cursor.received(41, false);

        assertTrue(cursor.sameRun("a"));
        assertFalse(cursor.sameRun("b"));
        assertTrue(cursor.isNew(1));
        assertEquals(0, cursor.coveredFrom);
        assertEquals(0, cursor.deliveredSeq());
    }

    @Test
    public void withoutACursorTheBufferIsNew() {
        assertTrue(SessionMonitorCursor.startingAt(null, 40).isNew(1));
    }

    @Test
    public void onlyALivePinsNotificationCountsAsShownByTheApp() {
        assertTrue(SessionMonitorCursor.shownByApp(true, "nina", 11, 10));
        assertFalse("no app, or no connection to the hub",
            SessionMonitorCursor.shownByApp(false, "nina", 11, 10));
        assertFalse("alerts of the Raspberry Pi only come over the relay",
            SessionMonitorCursor.shownByApp(true, "system", 11, 10));
        assertFalse("sent again after a reconnect",
            SessionMonitorCursor.shownByApp(true, "nina", 10, 10));
    }
}
