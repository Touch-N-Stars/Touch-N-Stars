import Foundation

/// Shared between the app (SessionMonitorPlugin) and the PushProvider network extension.
/// The file must be a member of BOTH targets (App and PushProvider).
///
/// State lives in the App Group's UserDefaults so the extension and the app see the same
/// cursor. Each key has one writer: the extension owns the cursor, the app what it showed.
/// Without the App Group entitlement `UserDefaults(suiteName:)` still works but is not
/// shared: the extension then falls back to the initial cursor it gets through its
/// providerConfiguration, and posts notifications while the app is open.
enum SessionMonitorShared {
    static let appGroup = "group.com.TouchNStars.dev"
    static let providerBundleIdentifier = "com.TouchNStars.dev.PushProvider"

    // providerConfiguration keys (set by the app, read by the extension)
    static let configStreamUrl = "streamUrl"
    static let configToken = "token"
    static let configMinSeverity = "minSeverity"
    static let configRigName = "rigName"
    static let configRigId = "rigId"
    static let configLabels = "labels"
    static let configId = "configId"
    static let configInitialBootId = "initialBootId"
    static let configInitialSince = "initialSince"

    // App Group defaults keys
    private static let keyBootId = "sessionMonitor.bootId"
    private static let keyLastSeq = "sessionMonitor.lastSeq"
    private static let keyLastEventAt = "sessionMonitor.lastEventAt"
    private static let keyAppliedConfigId = "sessionMonitor.appliedConfigId"
    private static let keyConnected = "sessionMonitor.connected"
    private static let keyCoveredFrom = "sessionMonitor.coveredFrom"
    private static let keyUndeliveredSeq = "sessionMonitor.undeliveredSeq"
    private static let keyToastsShownFor = "sessionMonitor.toastsShownFor"
    private static let keyToastsShownUntil = "sessionMonitor.toastsShownUntil"
    private static let keyAckBootId = "sessionMonitor.ackBootId"
    private static let keyAckSeq = "sessionMonitor.ackSeq"

    /// Events from this source are the PINS notifications the app shows as toasts itself.
    static let sourceAppToasts = "nina"
    /// The app renews its claim well within this time. The claim outlives the app process,
    /// so after a crash it has to run out by itself.
    static let toastClaimDuration: TimeInterval = 15
    static let toastClaimRenewal: TimeInterval = 5

    static var defaults: UserDefaults {
        UserDefaults(suiteName: appGroup) ?? .standard
    }

    static var bootId: String? {
        get { defaults.string(forKey: keyBootId) }
        set { defaults.set(newValue, forKey: keyBootId) }
    }

    static var lastSeq: Int {
        get { defaults.integer(forKey: keyLastSeq) }
        set { defaults.set(newValue, forKey: keyLastSeq) }
    }

    /// Milliseconds since 1970, like Android's status, or 0.
    static var lastEventAt: Double {
        get { defaults.double(forKey: keyLastEventAt) }
        set { defaults.set(newValue, forKey: keyLastEventAt) }
    }

    static var appliedConfigId: String? {
        get { defaults.string(forKey: keyAppliedConfigId) }
        set { defaults.set(newValue, forKey: keyAppliedConfigId) }
    }

    static var connected: Bool {
        get { defaults.bool(forKey: keyConnected) }
        set { defaults.set(newValue, forKey: keyConnected) }
    }

    // MARK: written by the extension

    /// The extension answers for the events after this one, up to `deliveredSeq`.
    static var coveredFrom: Int {
        get { defaults.integer(forKey: keyCoveredFrom) }
        set { defaults.set(newValue, forKey: keyCoveredFrom) }
    }

    /// The oldest event that did not reach the user, or 0.
    static var undeliveredSeq: Int {
        get { defaults.integer(forKey: keyUndeliveredSeq) }
        set { defaults.set(newValue, forKey: keyUndeliveredSeq) }
    }

    static func resetCursor(bootId newBootId: String?, since: Int) {
        bootId = newBootId
        lastSeq = since
        coveredFrom = since
        undeliveredSeq = 0
    }

    // MARK: written by the app

    /// Stream of the rig whose toasts the app shows right now, or nil.
    static func claimToasts(for streamUrl: String?) {
        defaults.set(streamUrl, forKey: keyToastsShownFor)
        defaults.set(Date().timeIntervalSince1970 + toastClaimDuration, forKey: keyToastsShownUntil)
    }

    static func appShowsToasts(of streamUrl: String) -> Bool {
        guard defaults.string(forKey: keyToastsShownFor) == streamUrl else { return false }
        let left = defaults.double(forKey: keyToastsShownUntil) - Date().timeIntervalSince1970
        // More than the full duration left: the clock was set back meanwhile.
        return left > 0 && left <= toastClaimDuration
    }

    /// The app showed everything up to `seq` (its summary).
    static func acknowledge(bootId: String, seq: Int) {
        defaults.set(seq, forKey: keyAckSeq)
        defaults.set(bootId, forKey: keyAckBootId)
    }

    // MARK: read by both

    private static var acknowledgedSeq: Int {
        guard let bootId = bootId, defaults.string(forKey: keyAckBootId) == bootId else { return 0 }
        return defaults.integer(forKey: keyAckSeq)
    }

    static func isNew(_ seq: Int) -> Bool {
        seq > max(lastSeq, acknowledgedSeq)
    }

    /// How far the user has been told. An event that could not be posted is received, but the
    /// app still has to bring it up in its summary.
    static var deliveredSeq: Int {
        let posted = undeliveredSeq > acknowledgedSeq ? undeliveredSeq - 1 : lastSeq
        return max(posted, acknowledgedSeq)
    }

    static func severityRank(_ severity: String) -> Int {
        switch severity {
        case "error": return 3
        case "warning": return 2
        case "success": return 1
        default: return 0
        }
    }

    /// iOS always shows the app icon on a notification, so the severity goes into the
    /// title as a coloured symbol, matching the per-severity icons on Android.
    static func severitySymbol(_ severity: String) -> String {
        switch severity {
        case "error": return "❌"
        case "warning": return "⚠️"
        case "success": return "✅"
        default: return "ℹ️"
        }
    }
}
