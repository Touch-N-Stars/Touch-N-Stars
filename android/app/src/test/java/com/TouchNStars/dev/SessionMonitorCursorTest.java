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
        assertEquals("6-6", missing(cursor));

        cursor.acknowledge("other", 7);
        assertEquals("an answer about another daemon run changes nothing", "6-6", missing(cursor));

        cursor.acknowledge("a", 7);
        assertEquals("", missing(cursor));
    }

    private static String missing(SessionMonitorCursor cursor) {
        return SessionMonitorCursor.format(cursor.missing);
    }

    @Test
    public void eventsTheRigDroppedAreMissing() {
        SessionMonitorCursor cursor = SessionMonitorCursor.startingAt("a", 10);
        for (long seq = 12; seq <= 511; seq++) cursor.received(seq, true);

        assertEquals(511, cursor.lastSeq);
        assertEquals("11-11", missing(cursor));

        cursor.received(520, false);
        cursor.received(521, true);
        assertEquals("a gap and the failure after it", "11-11,512-520", missing(cursor));

        cursor.acknowledge("a", 515);
        assertEquals("516-520", missing(cursor));
    }

    @Test
    public void afterTheAppShowedAFailureTheNextOneCounts() {
        SessionMonitorCursor cursor = SessionMonitorCursor.startingAt("a", 10);
        cursor.received(11, false);
        cursor.acknowledge("a", 11);
        cursor.received(12, false);

        assertEquals("12-12", missing(cursor));
    }

    @Test
    public void whatTheAppShowedAheadOfTheMonitorIsNoGap() {
        SessionMonitorCursor cursor = SessionMonitorCursor.startingAt("a", 10);
        cursor.acknowledge("a", 20);
        cursor.received(21, true);

        assertEquals("", missing(cursor));
    }

    @Test
    public void tooManyGapsNeverHideAnEvent() {
        SessionMonitorCursor cursor = SessionMonitorCursor.startingAt("a", 0);
        for (long seq = 2; seq <= 600; seq += 2) cursor.received(seq, true);

        assertEquals(SessionMonitorCursor.MAX_MISSING, cursor.missing.size());
        for (long seq = 1; seq <= 600; seq += 2) {
            boolean found = false;
            for (long[] range : cursor.missing) found |= range[0] <= seq && seq <= range[1];
            assertTrue("event " + seq, found);
        }
        assertEquals(missing(cursor),
            SessionMonitorCursor.format(SessionMonitorCursor.parse(missing(cursor))));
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
        assertEquals("", missing(cursor));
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
