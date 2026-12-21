import { defineStore } from 'pinia';
import { graphBecomesStrip } from '@/components/guider/guideGraphLayout';
import { isLandscape, orientation } from '@/composables/useOrientation';
import { useSettingsStore } from '@/store/settingsStore';

const GRAPH_STAGES = ['collapsed', 'minimal', 'compact', 'expanded'];

// Runtime state of the status bar: which docked panel (camera, guider graph,
// mount, filter, progress, switch) is open. Only one can be open at a time,
// so a single id replaces the per-device show* flags. Also which
// restart/shutdown dialog App.vue shows. Not persisted.
//
// Guiding tabs have a separate panel so leaving them restores the previous page.
export const useStatusBarStore = defineStore('statusBarStore', {
  state: () => ({
    activePanel: null,
    // tab: the open tab of the guiding page, null while another page is shown
    guidingPage: { tab: null, panel: null },
    // { id } of the panel to go back to while the page of a guider other than PHD2 shows the
    // graph on the status bar by itself, null otherwise
    panelToRestore: null,
    // Height in px a page needs for itself right now, 0 for the usual share. The guide graph
    // shrinks for it, down to its header.
    pageRoom: 0,
    // null | 'choose' | 'restart' | 'shutdown'
    powerDialog: null,
  }),
  getters: {
    // The docked panel of the context on screen
    currentPanel: (state) => (state.guidingPage.tab ? state.guidingPage.panel : state.activePanel),
    // The graph belongs to the guiding page's layout, open or folded down to its grip.
    // Another panel takes its place while it is open.
    graphInPage: (state) =>
      state.guidingPage.tab === 'showGuiding' && state.guidingPage.panel === null,
    // 'collapsed' | 'minimal' | 'compact' | 'expanded', for the context on screen
    graphStage() {
      const { globalSize, pageSize } = useSettingsStore().guidingGraph;
      if (this.graphInPage) return pageSize;
      if (this.currentPanel !== 'guider') return 'collapsed';
      return this.guidingPage.tab ? pageSize : globalSize;
    },
    // An open graph shows only its header while the page needs the room
    graphIsStrip() {
      return (
        (this.graphStage === 'compact' || this.graphStage === 'expanded') &&
        graphBecomesStrip({
          viewportHeight: orientation.value.height,
          isLandscape: isLandscape.value,
          pageRoom: this.pageRoom,
        })
      );
    },
    isPanelOpen() {
      return (id) => (id === 'guider' ? this.graphStage !== 'collapsed' : this.currentPanel === id);
    },
  },
  actions: {
    _setCurrentPanel(id) {
      if (this.guidingPage.tab) {
        this.guidingPage.panel = id;
        return;
      }
      // Resizing the open graph is no choice of a panel
      if (this.activePanel === id) return;
      this.activePanel = id;
      // What the user opens or closes there stays when the page is left
      if (this.panelToRestore) this.panelToRestore = { id };
    },
    togglePanel(id) {
      if (id === 'guider' && this.graphInPage && this.graphStage === 'minimal')
        this.setGraphStage('compact');
      else if (!this.isPanelOpen(id)) this.openPanel(id);
      else if (id === 'guider') this.setGraphStage('collapsed');
      else this.closePanel();
    },
    openPanel(id) {
      if (id === 'guider' && this.guidingPage.tab === 'showGuiding') {
        this.guidingPage.panel = null;
        return;
      }
      this._setCurrentPanel(id);
    },
    closePanel() {
      this._setCurrentPanel(null);
    },
    // Closes the panel in every context, so it does not come back with the next page
    dismissPanel(id) {
      if (this.guidingPage.panel === id) this.guidingPage.panel = null;
      if (this.activePanel === id) this.activePanel = null;
      if (this.panelToRestore?.id === id) this.panelToRestore = { id: null };
    },
    setGraphStage(stage) {
      const graph = useSettingsStore().guidingGraph;
      if (stage === 'collapsed') {
        if (this.graphInPage) graph.pageSize = 'minimal';
        else this.closePanel();
        return;
      }
      graph[this.guidingPage.tab ? 'pageSize' : 'globalSize'] = stage;
      this.openPanel('guider');
    },
    // One stage larger (1) or smaller (-1)
    stepGraphStage(direction) {
      const next = GRAPH_STAGES[GRAPH_STAGES.indexOf(this.graphStage) + direction];
      if (next) this.setGraphStage(next);
    },
    // GuidingPage.vue reports its open tab here, and null once it is left or covered
    setGuidingPageTab(tab) {
      const { tab: previous, panel } = this.guidingPage;
      if (tab === previous) return;
      // Between the tabs an open panel stays, but the graph moves back into the page.
      const keepsPanel = tab && previous && !(tab === 'showGuiding' && panel === 'guider');
      this.guidingPage = { tab, panel: keepsPanel ? panel : null };
    },
    // The pages of other guiders have no layout for the graph: it opens on the status bar with
    // the page and goes when the page is left.
    showGraphForPage() {
      if (this.panelToRestore) return;
      this.panelToRestore = { id: this.activePanel };
      this.activePanel = 'guider';
    },
    leaveGraphPage() {
      if (!this.panelToRestore) return;
      this.activePanel = this.panelToRestore.id;
      this.panelToRestore = null;
    },
    openPowerDialog(action = 'choose') {
      this.powerDialog = action;
    },
    closePowerDialog() {
      this.powerDialog = null;
    },
  },
});
