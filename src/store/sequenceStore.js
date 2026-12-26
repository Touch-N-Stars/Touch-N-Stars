import { defineStore } from 'pinia';
import apiService from '@/services/apiService';
import { apiStore } from './store';
import liveState from '@/services/rig/liveState';
import { createPoller } from '@/utils/poller';
import { isBackendRefusal, toastBackendError } from '@/utils/backendErrors';
import { DSO_CONTAINER_TYPE } from '@/utils/sequenceTargets';
import { useSequenceV2Store } from './sequenceV2Store';

// Order of the areas in the answer of NINA, see generatePaths()
const TARGET_AREA_INDEX = 2;

export const useSequenceStore = defineStore('sequenceStore', {
  state: () => ({
    firstLoad: true,
    sequenceInfo: [],
    collapsedStates: {},
    sequenceIsLoaded: false,
    sequenceLoading: false,
    sequenceRunning: false,
    sequenceControlsLocked: false,
    autoLockControlsOnStart: false,
    // Last run state a successful poll actually proved; null = never observed.
    lastConfirmedSequenceRunning: null,
    // Active tab of the V2 sequence page. Kept in the store because App.vue
    // remounts the router-view on every orientation change.
    currentTab: 'showSequence',
    sequenceEdit: false,
    sequenceIsEditable: true,
    targetName: '',
    lastTargetName: '',
    // Position of the running DSO container among all of them (-1 = none running).
    runningTargetIndex: -1,
    targetCount: 0,
    imageTargetNames: {},
    runningItems: [],
    runningConditions: [],
    showTnsModal: false,
    tnsModalMessage: '',
    selectedImageIndex: null,
    lastSequenceFilePath: '',
  }),
  getters: {
    // The target area runs, not the start or the end of the sequence. By area instead of by
    // running DSO container, so containers of plugins (Target Scheduler) count as well.
    targetsRunning: (state) =>
      state.sequenceRunning &&
      Boolean(
        state.sequenceInfo?.[TARGET_AREA_INDEX]?.Items?.some(({ Status }) => Status === 'RUNNING')
      ),
  },
  actions: {
    setSelectedImageIndex(index) {
      if (index === null || (Number.isInteger(index) && index >= 0)) {
        this.selectedImageIndex = index;
      }
    },
    // Drives the full-screen loading overlay while a sequence is being loaded into NINA.
    setSequenceLoading(isLoading) {
      this.sequenceLoading = !!isLoading;
    },
    setSequenceRunning(isRunning) {
      // Check if the sequence state has changed
      if (this.sequenceRunning !== isRunning) {
        // If the sequence is now running and it wasn't before, it has started
        if (isRunning && !this.sequenceRunning) {
          // ensure image names are retained for new run
          this.imageTargetNames = { ...this.imageTargetNames };
        }
        // If the sequence is no longer running and it was before, it has completed
        else if (!isRunning && this.sequenceRunning) {
          // do not wipe imageTargetNames here to preserve recorded names
        }
      }

      this.sequenceRunning = isRunning;
    },
    // Records a run state that a successful poll actually proved, and auto-locks
    // the controls on a confirmed start.
    //
    // Only the poll's success path may call this. `sequenceRunning` alone is not
    // enough: clearAllStates() forces it to false on every connection loss, a
    // single failed request does the same, and the start button sets it to true
    // optimistically before the backend has agreed. Reacting to those would
    // re-lock controls the user deliberately released, or lock after a start
    // that never happened - and since the lock never releases by itself, the
    // user would have to undo it by hand every time.
    //
    // A null previous value means we have never observed a run state (fresh app
    // start), so there is no transition to react to - that is what keeps a
    // reload during a running sequence from restoring a released lock.
    confirmSequenceRunning(isRunning) {
      const previouslyConfirmed = this.lastConfirmedSequenceRunning;
      this.lastConfirmedSequenceRunning = isRunning;

      const isConfirmedStart = isRunning && previouslyConfirmed === false;
      if (isConfirmedStart && this.autoLockControlsOnStart && !this.sequenceControlsLocked) {
        this.setSequenceControlsLocked(true);
      }

      this.setSequenceRunning(isRunning);
    },

    setSequenceControlsLocked(isLocked) {
      this.sequenceControlsLocked = !!isLocked;

      if (this.sequenceControlsLocked && this.sequenceEdit) {
        this.sequenceEdit = false;
        this.startFetching();
      }

      this.saveSequenceControlsLocked();
    },

    async loadSequenceControlsLocked() {
      const response = await apiService.getSetting('sequence_controls_locked');
      if (response?.Response?.Value !== undefined) {
        this.sequenceControlsLocked = response.Response.Value === 'true';
      }
    },

    async saveSequenceControlsLocked() {
      const res = await apiService.createSetting({
        Key: 'sequence_controls_locked',
        Value: String(this.sequenceControlsLocked),
      });
      if (res?.StatusCode === 409) {
        await apiService.updateSetting(
          'sequence_controls_locked',
          String(this.sequenceControlsLocked)
        );
      }
    },

    setAutoLockControlsOnStart(enabled) {
      this.autoLockControlsOnStart = !!enabled;
      this.saveAutoLockControlsOnStart();
    },

    async loadAutoLockControlsOnStart() {
      const response = await apiService.getSetting('sequence_auto_lock_on_start');
      if (response?.Response?.Value !== undefined) {
        this.autoLockControlsOnStart = response.Response.Value === 'true';
      }
    },

    async saveAutoLockControlsOnStart() {
      const res = await apiService.createSetting({
        Key: 'sequence_auto_lock_on_start',
        Value: String(this.autoLockControlsOnStart),
      });
      if (res?.StatusCode === 409) {
        await apiService.updateSetting(
          'sequence_auto_lock_on_start',
          String(this.autoLockControlsOnStart)
        );
      }
    },
    setImageTargetName(index, name) {
      if (!Number.isInteger(index) || index < 0) return;

      const trimmedName = typeof name === 'string' ? name.trim() : '';
      if (!trimmedName) return;

      const existingName = this.imageTargetNames[index];
      if (existingName && existingName.trim().length > 0) {
        if (existingName === trimmedName) {
          this.lastTargetName = trimmedName;
        }
        return;
      }

      this.imageTargetNames = {
        ...this.imageTargetNames,
        [index]: trimmedName,
      };

      this.lastTargetName = trimmedName;
    },
    getImageTargetName(index) {
      if (!Number.isInteger(index) || index < 0) return '';

      return this.imageTargetNames[index] || '';
    },
    clearImageTargetNames() {
      this.imageTargetNames = {};
    },
    toggleCollapsedState(containerName) {
      this.collapsedStates = {
        ...this.collapsedStates,
        [containerName]: !this.collapsedStates[containerName],
      };
    },

    isCollapsed(containerName) {
      return !!this.collapsedStates[containerName];
    },

    setCollapsedState(path, isCollapsed) {
      this.collapsedStates = {
        ...this.collapsedStates,
        [path]: isCollapsed,
      };
    },
    toggleCollapsedState(path) {
      this.collapsedStates[path] = !this.collapsedStates[path];
    },
    isCollapsed(path) {
      return !!this.collapsedStates[path];
    },
    initializeCollapsedStates(items) {
      if (!items) return;
      items.forEach((item) => {
        if (item && item._path && this.collapsedStates[item._path] === undefined) {
          this.collapsedStates[item._path] = false;
        }
        if (item.Items) {
          this.initializeCollapsedStates(item.Items);
        }
      });
    },

    async getSequenceInfoState() {
      try {
        return await apiService.sequenceAction('state');
      } catch (error) {
        this.sequenceIsEditable = false;
        console.error('Error fetching sequence info state:', error);
      }
    },

    async getSequenceInfoJson() {
      try {
        return await apiService.sequenceAction('json');
      } catch (error) {
        console.error('Error fetching sequence info json:', error);
      }
    },

    countKeysDeep(obj) {
      let count = 0;
      function recurse(current) {
        if (typeof current === 'object' && current !== null) {
          for (const key in current) {
            if (Object.prototype.hasOwnProperty.call(current, key)) {
              count++;
              recurse(current[key]);
            }
          }
        }
      }
      recurse(obj);
      return count;
    },

    checkForSpecialNamesRecursive(items) {
      if (!items || !Array.isArray(items)) return false;

      for (const item of items) {
        const name = typeof item?.Name === 'string' ? item.Name : '';

        if (name.includes('Target Scheduler') || name.includes('+_Container')) {
          return true;
        }

        // rekursiv in verschachtelten Items weitersuchen
        if (item.Items && this.checkForSpecialNamesRecursive(item.Items)) {
          return true;
        }
      }
      return false;
    },

    async stopSequence() {
      const response = await apiService.sequenceAction('stop');
      // The rig was changed or restarted meanwhile: nobody knows, and nobody refused it.
      if (response?.Success === false && !isBackendRefusal(response)) return;
      if (!response?.Success) {
        // The user believes the rig has stopped: say so until dismissed when it has not.
        toastBackendError(response, 'components.rigChecks.stopFailed', { autoClose: false });
        return;
      }
      await this.getSequenceInfo();
      this.setSequenceRunning(false);
    },

    async getSequenceInfo() {
      let response = null;
      let foundUnsupportedPlugins = false;
      const store = apiStore();

      if (!store.isBackendReachable) return;
      if (liveState.delivered('sequence')) {
        await this.loadSequenceContent();
        return;
      }

      if (this.firstLoad) {
        response = await this.getSequenceInfoJson();
        if (Array.isArray(response?.Response)) {
          foundUnsupportedPlugins = response.Response?.some((response) =>
            this.checkForSpecialNamesRecursive(response.Items)
          );
        }

        if (foundUnsupportedPlugins) {
          this.sequenceIsEditable = false;
          console.log('Found unsupported plugins');
        }
        this.firstLoad = false;
      }

      if (
        this.sequenceIsEditable &&
        !store.isPINS &&
        !store.checkVersionNewerOrEqual(store.currentTnsPluginVersion, '1.2.8.0')
      ) {
        //console.log('Abfrage state');
        response = await this.getSequenceInfoState();
        const keysCount = this.countKeysDeep(response);

        //console.log(response);
        if (response?.StatusCode === 500 || !response?.StatusCode || keysCount > 4000) {
          // begrenzen auf 4000 keys damit es nicht zu lange dauert
          console.log('not editable');
          this.sequenceIsEditable = false;
          response = await this.getSequenceInfoJson();
        }
      } else {
        //console.log('Abfrage json');
        response = await this.getSequenceInfoJson();
      }
      // v3 has taken over while this was under way.
      if (liveState.delivered('sequence')) return;

      if (response?.Success) {
        const isEmptySequence = this.isSequenceResponseEmpty(response.Response);
        if (isEmptySequence) {
          this.sequenceInfo = [];
          this.sequenceIsLoaded = false;
          this.confirmSequenceRunning(false);
          this.targetName = '';
          this.runningTargetIndex = -1;
          this.targetCount = 0;
          this.runningItems = [];
          this.runningConditions = [];
          this.collapsedStates = {};
          return;
        }

        // Check for errors in sequence items
        let hasErrors = false;
        let errorMessage = '';

        if (Array.isArray(response.Response)) {
          for (const container of response.Response) {
            if (container.Items) {
              for (const item of container.Items) {
                if (item.Status === 'ERROR') {
                  hasErrors = true;
                  errorMessage = item.ErrorMessage || 'Unknown error in sequence';
                  break;
                }
              }
              if (hasErrors) break;
            }
          }
        }

        if (hasErrors) {
          console.warn('Sequence error detected:', errorMessage);
        }

        this.sequenceInfo = response.Response;

        if (this.sequenceIsEditable) {
          this.generatePaths(this.sequenceInfo);
        }
        this.sequenceIsLoaded = true;

        // Check if any sequence is running by searching for RUNNING status
        const isRunning = response.Response?.some((sequence) =>
          sequence.Items?.some((item) => item.Status === 'RUNNING')
        );

        await this.refreshRunningTarget(isRunning);
        if (liveState.delivered('sequence')) return;

        // Collect all running items with their names from already-fetched response
        const oldRunningItems = this.runningItems;
        const oldRunningConditions = this.runningConditions;

        this.runningItems = [];
        this.runningConditions = [];

        this.collectRunningItems(response.Response);
        this.collectRunningConditions(response.Response);

        // Only update if arrays actually changed
        if (JSON.stringify(oldRunningItems) === JSON.stringify(this.runningItems)) {
          this.runningItems = oldRunningItems;
        }
        if (JSON.stringify(oldRunningConditions) === JSON.stringify(this.runningConditions)) {
          this.runningConditions = oldRunningConditions;
        }

        // Update sequence running state (this will trigger notification if state changed)
        this.confirmSequenceRunning(isRunning || false);
      } else {
        this.sequenceIsLoaded = false;
        this.setSequenceRunning(false);
      }
    },

    /**
     * While v3 delivers the state of the sequence (listTopics.js), only its content is asked for:
     * when something was added, removed or loaded, and after every command of this app.
     */
    async loadSequenceContent() {
      const response = await this.getSequenceInfoJson();
      if (!response?.Success) return false;
      this.sequenceInfo = this.isSequenceResponseEmpty(response.Response) ? [] : response.Response;
      if (this.sequenceIsEditable) this.generatePaths(this.sequenceInfo);
      return true;
    },

    async pollSequenceInfo() {
      const live = liveState.delivered('sequence');
      if (!live) {
        await this.getSequenceInfo();
        return;
      }
      if (!live.loaded) {
        if (this.sequenceInfo.length > 0) this.sequenceInfo = [];
        return;
      }
      // Another session can use the same revision for something else.
      const content = `${liveState.session} ${live.revision}`;
      if (content === this._loadedContent && this.sequenceInfo.length > 0) return;
      if (!apiStore().isBackendReachable) return;
      if (await this.loadSequenceContent()) this._loadedContent = content;
    },

    isSequenceResponseEmpty(containers) {
      if (!Array.isArray(containers) || containers.length === 0) {
        return true;
      }

      const hasContent = containers.some((container) => {
        if (!container || typeof container !== 'object') return false;

        const hasItems = Array.isArray(container.Items) && container.Items.length > 0;
        const hasContainerTriggers =
          Array.isArray(container.Triggers) && container.Triggers.length > 0;
        const hasContainerConditions =
          Array.isArray(container.Conditions) && container.Conditions.length > 0;
        const hasGlobalTriggers =
          Array.isArray(container.GlobalTriggers) && container.GlobalTriggers.length > 0;

        return hasItems || hasContainerTriggers || hasContainerConditions || hasGlobalTriggers;
      });

      return !hasContent;
    },

    generatePaths(sequenceData) {
      sequenceData.forEach((container, index) => {
        let pathPart = '';

        // Setze pathPart je nach Index
        if (index === 0) {
          pathPart = 'Global';
        } else if (index === 1) {
          pathPart = 'Start';
        } else if (index === 2) {
          pathPart = 'Imaging';
        } else if (index === 3) {
          pathPart = 'End';
        } else {
          pathPart = `Custom-${index}`;
        }

        // Setze den _path für das Container-Objekt
        container._path = pathPart;

        // Falls der Container GlobalTriggers hat, ebenfalls Pfade generieren
        if (container.GlobalTriggers) {
          container.GlobalTriggers.forEach((trigger, tIndex) => {
            // GlobalTriggers sind auf oberster Ebene, brauchen kein Container-Präfix
            const triggerPath = `GlobalTriggers-${tIndex}`;
            trigger._path = triggerPath;
          });
        }

        // Falls der Container Items hat, rekursiv bearbeiten
        if (container.Items) {
          this.generateItemPaths(container.Items, pathPart);
        }

        // Falls der Container Triggers hat, rekursiv bearbeiten
        if (container.Triggers) {
          this.generateTriggerPaths(container.Triggers, pathPart);
        }

        // Falls der Container Conditions hat, rekursiv bearbeiten
        if (container.Conditions) {
          this.generateConditionsPaths(container.Conditions, pathPart);
        }
      });
    },

    generateItemPaths(items, parentPath) {
      items.forEach((item, idx) => {
        const itemPath = `${parentPath}-Items-${idx}`;
        item._path = itemPath;
        if (item.Items) {
          this.generateItemPaths(item.Items, itemPath);
        }
        if (item.Triggers) {
          this.generateTriggerPaths(item.Triggers, itemPath);
        }
        if (item.Conditions) {
          this.generateConditionsPaths(item.Conditions, itemPath);
        }
      });
    },

    generateTriggerPaths(triggers, parentPath) {
      triggers.forEach((trigger, idx) => {
        const triggerPath = `${parentPath}-Triggers-${idx}`;
        trigger._path = triggerPath;
      });
    },

    generateConditionsPaths(conditions, parentPath) {
      conditions.forEach((condition, idx) => {
        const conditionPath = `${parentPath}-Conditions-${idx}`;
        condition._path = conditionPath;
      });
    },

    collectRunningItems(containers) {
      if (!containers || !Array.isArray(containers)) return;

      containers.forEach((container) => {
        if (container.Items) {
          this.findRunningItemsRecursive(container.Items, [container]);
        }
      });
    },

    collectRunningConditions(containers) {
      if (!containers || !Array.isArray(containers)) return;

      containers.forEach((container) => {
        this.findRunningConditionsRecursive(container);
      });
    },

    findRunningConditionsRecursive(container) {
      if (!container) return;

      // Nur Conditions sammeln wenn der Container RUNNING ist
      if (
        container.Status === 'RUNNING' &&
        container.Conditions &&
        container.Conditions.length > 0
      ) {
        // Nur nicht-disabled Conditions hinzufügen
        const enabledConditions = container.Conditions.filter(
          (condition) => condition.Status !== 'DISABLED'
        );
        this.runningConditions.push(...enabledConditions);
      }

      // Für Items mit Iterations/CompletedIterations eine virtuelle Condition erstellen (nur wenn RUNNING)
      if (
        container.Status === 'RUNNING' &&
        container.Iterations !== undefined &&
        container.CompletedIterations !== undefined &&
        container.Name
      ) {
        this.runningConditions.push({
          Name: `${container.Name}_Iterations`,
          Status: container.Status,
          Iterations: container.Iterations,
          CompletedIterations: container.CompletedIterations,
          Type: 'iterations',
        });
      }

      // Rekursiv durch alle Items gehen
      if (container.Items) {
        container.Items.forEach((item) => {
          this.findRunningConditionsRecursive(item);
        });
      }
    },

    findRunningItemsRecursive(items, containerHierarchy = []) {
      if (!items || !Array.isArray(items)) return;

      items.forEach((item) => {
        // Check for running triggers
        if (item.Triggers && Array.isArray(item.Triggers)) {
          item.Triggers.forEach((trigger) => {
            if (trigger.Name && trigger.Status === 'RUNNING') {
              this.runningItems.push(trigger.Name);
            }
          });
        }

        // Wenn Item RUNNING ist und verschachtelte Items hat, nur tiefer suchen
        if (item.Status === 'RUNNING' && item.Items && item.Items.length > 0) {
          // Aktuelles Item zur Hierarchie hinzufügen, falls es ein Container ist
          const newHierarchy = item.Name ? [...containerHierarchy, item] : containerHierarchy;
          this.findRunningItemsRecursive(item.Items, newHierarchy);
        }
        // Wenn Item RUNNING ist aber keine verschachtelten Items hat, hinzufügen
        else if (
          item.Status === 'RUNNING' &&
          item.Name &&
          (!item.Items || item.Items.length === 0)
        ) {
          let itemName = item.Name;

          this.runningItems.push(itemName);
        }
        // Wenn Item nicht RUNNING ist, trotzdem tiefer suchen
        else if (item.Items && item.Items.length > 0) {
          // Aktuelles Item zur Hierarchie hinzufügen, falls es ein Container ist
          const newHierarchy = item.Name ? [...containerHierarchy, item] : containerHierarchy;
          this.findRunningItemsRecursive(item.Items, newHierarchy);
        }
      });
    },

    findIterationInfoInHierarchy(containerHierarchy) {
      // Von der äußersten zur innersten Ebene suchen
      for (let i = containerHierarchy.length - 1; i >= 0; i--) {
        const container = containerHierarchy[i];
        const iterationInfo = this.findIterationInfoInConditions(container.Conditions);
        if (iterationInfo) {
          return iterationInfo;
        }
      }
      return null;
    },

    findIterationInfoInConditions(conditions) {
      if (!conditions || !Array.isArray(conditions)) return null;

      for (const condition of conditions) {
        if (condition.Iterations !== undefined && condition.CompletedIterations !== undefined) {
          return {
            completed: condition.CompletedIterations,
            total: condition.Iterations,
          };
        }
      }
      return null;
    },

    // Only sequence/state carries Target. sequence/json -- used with plugin >= 1.2.8 and on
    // PINS -- has neither Target nor FullTypeName, so a DSO container cannot be told apart
    // from a Sequential one there. The plugin's V2 tree is used instead: /sequence/status is
    // small and the tree itself is only reloaded when its structure changes. While the V2
    // page polls it anyway, no extra request is made.
    async refreshRunningTarget(isRunning) {
      if (isRunning && this.collectTargetContainers(this.sequenceInfo).length === 0) {
        const sequenceV2Store = useSequenceV2Store();
        if (!sequenceV2Store.isFetching()) await sequenceV2Store.fetchStatusUpdate();
        // v3 has taken over while this was under way.
        if (liveState.delivered('sequence')) return;
        if (sequenceV2Store.loaded) {
          this.updateRunningTarget(sequenceV2Store.data);
          return;
        }
      }
      this.updateRunningTarget(this.sequenceInfo);
    },

    // Finds the running DSO container anywhere in the tree (also inside nested
    // Sequential/Parallel containers) and records its name and position.
    updateRunningTarget(containers) {
      const dsos = this.collectTargetContainers(Array.isArray(containers) ? containers : []);
      const index = dsos.findIndex((item) => item?.Status === 'RUNNING');
      const name = index >= 0 ? this.extractTargetName(dsos[index]) : '';

      // Only write on change so the 5s poll does not re-render the status block.
      if (this.targetCount !== dsos.length) this.targetCount = dsos.length;
      if (this.runningTargetIndex !== index) this.runningTargetIndex = index;
      if (this.targetName !== name) this.targetName = name;
      if (name && this.lastTargetName !== name) this.lastTargetName = name;
    },

    // The legacy state/json responses carry no FullTypeName, so a DSO container is
    // recognised by its Target field there. Like collectDsoContainers, a DSO container
    // is collected but not descended into.
    collectTargetContainers(items) {
      const result = [];
      const walk = (list) => {
        for (const item of list ?? []) {
          if (item?.FullTypeName === DSO_CONTAINER_TYPE || item?.Target) {
            result.push(item);
          } else {
            walk(item?.Items);
          }
        }
      };
      walk(items);
      return result;
    },

    extractTargetName(item) {
      if (!item) return '';

      if (typeof item.Target?.TargetName === 'string' && item.Target.TargetName.trim()) {
        return item.Target.TargetName.trim();
      }

      // On the JSON path Target is a coordinate string ("RA: ...; Dec: ..."), never a
      // name -- the container name carries the target name there.
      if (typeof item.Name === 'string') {
        return item.Name.trim();
      }

      return '';
    },

    startFetching() {
      this.stopFetching(); // Stop any existing interval before starting a new one
      if (!this._sequencePoller) {
        this._sequencePoller = createPoller(() => this.pollSequenceInfo(), 5000, {
          immediate: true,
        });
      }
      this._sequencePoller.start();
    },

    stopFetching() {
      this._sequencePoller?.stop();
    },
    // Reset the active sequence on the backend
    async resetSequence() {
      try {
        await apiService.sequenceAction('reset');
        return true;
      } catch (error) {
        console.error('Error resetting sequence:', error);
        return false;
      }
    },

    async fetchAvailableSequences() {
      try {
        const response = await apiService.sequenceAction('list-available');
        console.log('Available sequences:', response.Response);
        return response;
      } catch (error) {
        console.error('Error fetching available sequences:', error);
        throw error;
      }
    },

    setLastSequenceFilePath(filePath) {
      this.lastSequenceFilePath = filePath;
    },
  },
});
