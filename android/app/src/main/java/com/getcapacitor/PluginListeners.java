package com.getcapacitor;

/**
 * Tells whether the page listens to an event of a plugin. Plugin.hasListeners() is protected, and
 * only code of this package may ask a plugin it does not extend.
 */
public final class PluginListeners {

    private PluginListeners() {}

    public static boolean has(Bridge bridge, String pluginId, String eventName) {
        PluginHandle handle = bridge == null ? null : bridge.getPlugin(pluginId);
        return handle != null && handle.getInstance() != null && handle.getInstance().hasListeners(eventName);
    }
}
