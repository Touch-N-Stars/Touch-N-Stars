package com.TouchNStars.dev;

/**
 * What the monitor received from the rig, and what of it reached the user.
 *
 * The two are different: an event that could not be shown (notifications blocked) is
 * received, but the app still has to bring it up in its summary. `lastSeq` is where the
 * stream continues, {@link #deliveredSeq()} is how far the user has been told.
 *
 * Plain Java without Android classes, so it can be unit tested. Not thread-safe: the
 * callers hold the lock of {@link SessionMonitorService}.
 */
final class SessionMonitorCursor {
    /** Events from this source are the PINS notifications the app shows as toasts itself. */
    static final String SOURCE_APP_TOASTS = "nina";

    String bootId;
    long lastSeq;
    /** The monitor answers for the events after this one, up to {@link #deliveredSeq()}. */
    long coveredFrom;
    /** The oldest event that did not reach the user, or 0. */
    long undeliveredSeq;

    SessionMonitorCursor(String bootId, long lastSeq, long coveredFrom, long undeliveredSeq) {
        this.bootId = bootId;
        this.lastSeq = lastSeq;
        this.coveredFrom = coveredFrom;
        this.undeliveredSeq = undeliveredSeq;
    }

    /** The cursor the app hands over: it shows everything up to there itself. */
    static SessionMonitorCursor startingAt(String bootId, long since) {
        long start = bootId == null ? 0 : Math.max(0, since);
        return new SessionMonitorCursor(bootId, start, start, 0);
    }

    /** @return false when the daemon restarted: its numbers start over, everything is new. */
    boolean sameRun(String helloBootId) {
        if (helloBootId == null || helloBootId.equals(bootId)) return true;
        bootId = helloBootId;
        lastSeq = 0;
        coveredFrom = 0;
        undeliveredSeq = 0;
        return false;
    }

    boolean isNew(long seq) {
        return seq > lastSeq;
    }

    void received(long seq, boolean delivered) {
        if (!isNew(seq)) return;
        lastSeq = seq;
        if (!delivered && undeliveredSeq == 0) undeliveredSeq = seq;
    }

    long deliveredSeq() {
        return undeliveredSeq > 0 ? undeliveredSeq - 1 : lastSeq;
    }

    /** The app showed everything up to `seq` (its summary). */
    void acknowledge(String ackBootId, long seq) {
        if (ackBootId == null || !ackBootId.equals(bootId)) return;
        lastSeq = Math.max(lastSeq, seq);
        if (undeliveredSeq <= seq) undeliveredSeq = 0;
    }

    /**
     * True when the app itself shows this event, so the phone must not repeat it. That is
     * only certain for a live PINS notification while the app reports a working connection to
     * the notification hub of this rig. Alerts of the Raspberry Pi never go over that hub, and
     * for an event the rig sends again after a reconnect nobody knows. Showing it twice is
     * better than not at all.
     *
     * @param headAtConnect the newest event when the stream connected; older ones are replays
     */
    static boolean shownByApp(boolean appShowsToasts, String source, long seq, long headAtConnect) {
        return appShowsToasts && SOURCE_APP_TOASTS.equals(source) && seq > headAtConnect;
    }

    static int severityRank(String severity) {
        if ("error".equals(severity)) return 3;
        if ("warning".equals(severity)) return 2;
        if ("success".equals(severity)) return 1;
        return 0;
    }
}
