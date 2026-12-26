import { createSignalRService } from './signalRServiceFactory';

/**
 * Dialogs hub. Thin adapter over the shared SignalR factory.
 */
class SignalRDialogService {
  constructor() {
    this.statusCallback = null;
    this.dialogCallback = null;
    this.clearDialogCallback = null;

    this._service = createSignalRService({
      name: 'SignalRDialogService',
      path: '/hubs/dialogs',
      emitStatus: (s) => {
        if (this.statusCallback) this.statusCallback(s === 'Error' ? 'Failed' : s);
      },
      registerHandlers: (connection, ctx) => {
        const guard = () => ctx.getConnectionId() === ctx.currentConnectionId();
        connection.on('ReceiveDialog', (data) => {
          if (guard() && this.dialogCallback) this.dialogCallback(data);
        });
        connection.on('ClearDialog', (contentType) => {
          if (guard() && this.clearDialogCallback) this.clearDialogCallback(contentType);
        });
      },
    });
  }

  setStatusCallback(callback) {
    this.statusCallback = callback;
  }

  setDialogCallback(callback) {
    this.dialogCallback = callback;
  }

  setClearDialogCallback(callback) {
    this.clearDialogCallback = callback;
  }

  connect() {
    return this._service.connect();
  }

  disconnect() {
    return this._service.disconnect();
  }

  isSignalRConnected() {
    return this._service.isSignalRConnected();
  }

  isActive() {
    return this._service.isActive();
  }

  clickButton(contentType, buttonName) {
    return this._service.sendMessage('ClickDialogButton', contentType, buttonName);
  }
}

const signalRDialogService = new SignalRDialogService();
export default signalRDialogService;
