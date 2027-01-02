# Touch 'N' Stars Plugin System

## Overview

The plugin system allows you to extend Touch 'N' Stars with additional features through plugins. Each plugin is a self-contained module that can include its own views, components, and stores.

## Plugin Structure

```
plugins/
  my-plugin/
    index.js           # Plugin entry point
    plugin.json        # Plugin metadata
    components/        # Plugin-specific components
    views/             # Plugin-specific views
    store/             # Plugin-specific store modules
```

## Plugin Metadata (plugin.json)

```json
{
  "id": "unique-plugin-id",
  "name": "Plugin Display Name",
  "description": "Plugin description",
  "version": "1.0.0",
  "author": "Author Name",
  "defaultEnabled": false,
  "enabled": true,
  "isPins": false,
  "navGroup": "plan"
}
```

`enabled` controls whether the bundled plugin is exposed to the plugin store at
all. `defaultEnabled` is the initial user-facing state; after first load, the
persisted user choice takes precedence. `isPins` marks plugins whose feature is
specific to the PINS runtime.

`navGroup` places the entry in the "More" menu by the step of the night it belongs to:
`prepare`, `plan`, `capture`, `after` or `system`. Without it the plugin goes to `system`.

## Plugin Entry Point (index.js)

```javascript
// Import your icon directly in your plugin
import { markRaw } from 'vue';
import { YourIconComponent } from '@heroicons/vue/24/outline';
// Or create/import a custom icon component
// import MyCustomIcon from './components/MyCustomIcon.vue';
import { usePluginStore } from '@/store/pluginStore';
import metadata from './plugin.json';
import MyPluginView from './views/MyPluginView.vue';

export default {
  metadata,
  install(app, options) {
    const pluginStore = usePluginStore();
    const router = options.router;
    const currentPlugin = pluginStore.plugins.find((plugin) => plugin.id === metadata.id);
    if (!currentPlugin) return;

    // pluginPath is assigned by pluginStore so enabled plugins receive stable,
    // collision-free /pluginN routes for this registry load.
    router.addRoute({
      path: currentPlugin.pluginPath,
      component: MyPluginView,
      meta: { requiresSetup: true },
    });

    if (currentPlugin.enabled) {
      pluginStore.addPluginNavigationItem(metadata.id, {
        path: currentPlugin.pluginPath,
        icon: markRaw(YourIconComponent),
        title: metadata.name,
      });
    }
  },
};
```

## Creating a New Plugin

### Automatic Plugin Generation

The easiest way to create a new plugin is to use the built-in generator command:

```bash
npm run create-plugin
```

This interactive command will:

1. Ask you for the plugin name, description, and author
2. Generate the necessary folder structure based on your plugin name
3. Create a properly formatted `plugin.json` file with your metadata
4. Generate a default `index.js` file using the plugin store's assigned route
5. Create a basic view component showing your plugin name and description

After running the command, your plugin will be ready to customize and extend!

### Manual Creation

Alternatively, you can create a plugin manually:

1. Create a new folder in the plugins directory with your plugin name (e.g., `my-plugin`)
2. Create a `plugin.json` file with the metadata fields described above
3. Create an `index.js` entry point that uses the store-assigned `pluginPath`
4. Add your components, views, and stores
5. The plugin will be automatically discovered and listed in the settings

That's it! No manual registration is required. The system will automatically discover your plugin when the app is built or served.

## Plugin Auto-Discovery

Touch 'N' Stars features an automatic plugin discovery system. When you add a new plugin folder with the correct structure, it gets automatically detected and included in the plugin registry during the build process.

This is handled by a build script that:

1. Scans the plugins directory for valid plugin folders
2. Verifies each folder has the required files (index.js and plugin.json)
3. Generates a registry file with imports for all plugins

### Available NPM Scripts

- `npm run generate-plugins` - Manually regenerate the plugin registry
- `npm run create-plugin` - Generate a new plugin scaffold interactively
- During build and serve commands, the plugin registry is automatically updated

## Icon Support

Your plugin can use any icon from `@heroicons/vue/24/outline` or provide custom icon components:

```javascript
// Using HeroIcons
import { SparklesIcon } from '@heroicons/vue/24/outline';

// Or using your own custom icon component
import MyCustomIcon from './components/MyCustomIcon.vue';

// Then in your plugin install function:
pluginStore.addPluginNavigationItem(metadata.id, {
  path: currentPlugin.pluginPath,
  icon: markRaw(SparklesIcon), // or markRaw(MyCustomIcon)
  title: metadata.name,
});
```

## Example

See the example plugin in `plugins/bahtifocus/` for a complete implementation.

## Guidelines

- Each plugin should be self-contained
- Use unique identifiers for your plugin
- Follow Vue 3 composition API patterns
- Use Tailwind CSS for styling
- Test your plugin thoroughly before distribution
