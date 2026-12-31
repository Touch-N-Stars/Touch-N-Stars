package com.TouchNStars.dev;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * What the monitor received from the rig, and what of it reached the user.
 *
 * The two are different: an event that could not be shown (notifications blocked) is
 * received, but the app still has to bring it up in its summary. The same goes for one that
 * never came: the rig numbers its events without gaps, so a jump means that some were dropped,
 * from its buffer during a long interruption or from the queue of a slow connection. `lastSeq`
 * is where the stream continues, {@link #missing} is what the user has not been told up to there.
 *
 * Plain Java without Android classes, so it can be unit tested. Not thread-safe: the
 * callers hold the lock of {@link SessionMonitorService}.
 */
final class SessionMonitorCursor {
    /** Events from this source are the PINS notifications the app shows as toasts itself. */
    static final String SOURCE_APP_TOASTS = "nina";

    String bootId;
    long lastSeq;
    /** The monitor answers for the events after this one, up to `lastSeq`, except the missing. */
    long coveredFrom;
    /** Events that did not reach the user, as { first, last }, in order. */
    final List<long[]> missing;

    /** More are not kept apart: the oldest two become one, with what lies between them. */
    static final int MAX_MISSING = 100;

    SessionMonitorCursor(String bootId, long lastSeq, long coveredFrom, List<long[]> missing) {
        this.bootId = bootId;
        this.lastSeq = lastSeq;
        this.coveredFrom = coveredFrom;
        this.missing = new ArrayList<>(missing);
    }

    /** The cursor the app hands over: it shows everything up to there itself. */
    static SessionMonitorCursor startingAt(String bootId, long since) {
        long start = bootId == null ? 0 : Math.max(0, since);
        return new SessionMonitorCursor(bootId, start, start, Collections.emptyList());
    }

    /** @return false when the daemon restarted: its numbers start over, everything is new. */
    boolean sameRun(String helloBootId) {
        if (helloBootId == null || helloBootId.equals(bootId)) return true;
        bootId = helloBootId;
        lastSeq = 0;
        coveredFrom = 0;
        missing.clear();
        return false;
    }

    boolean isNew(long seq) {
        return seq > lastSeq;
    }

    void received(long seq, boolean delivered) {
        if (!isNew(seq)) return;
        long lastMissing = delivered ? seq - 1 : seq;
        if (lastMissing > lastSeq) addMissing(lastSeq + 1, lastMissing);
        lastSeq = seq;
    }

    private void addMissing(long first, long last) {
        long[] newest = missing.isEmpty() ? null : missing.get(missing.size() - 1);
        if (newest != null && newest[1] + 1 == first) {
            newest[1] = last;
            return;
        }
        missing.add(new long[] { first, last });
        if (missing.size() > MAX_MISSING) missing.get(0)[1] = missing.remove(1)[1];
    }

    /** The app showed everything up to `seq` (its summary). */
    void acknowledge(String ackBootId, long seq) {
        if (ackBootId == null || !ackBootId.equals(bootId)) return;
        lastSeq = Math.max(lastSeq, seq);
        missing.removeIf(range -> range[1] <= seq);
        if (!missing.isEmpty()) missing.get(0)[0] = Math.max(missing.get(0)[0], seq + 1);
    }

    /** "11-11,20-25", for the preferences. */
    static String format(List<long[]> ranges) {
        StringBuilder text = new StringBuilder();
        for (long[] range : ranges) {
            if (text.length() > 0) text.append(',');
            text.append(range[0]).append('-').append(range[1]);
        }
        return text.toString();
    }

    static List<long[]> parse(String text) {
        List<long[]> ranges = new ArrayList<>();
        if (text == null || text.isEmpty()) return ranges;
        for (String part : text.split(",")) {
            int dash = part.indexOf('-');
            ranges.add(new long[] {
                Long.parseLong(part.substring(0, dash)), Long.parseLong(part.substring(dash + 1)) });
        }
        return ranges;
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
