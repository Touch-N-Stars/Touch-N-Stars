// Answers the dialogs of the v3 contract. A dialog and its button are always named by their id, so
// a tap can only hit what the user saw.
import i18n from '@/i18n';
import { useToastStore } from '@/store/toastStore';
import { sendCommand } from './rigCommands';

/**
 * Does not throw: a failure is shown to the user, and the dialog stays open.
 * @param {string} command
 * @param {object} dialog as the contract delivers it
 * @param {object} [body]
 * @returns {Promise<boolean>} false if it failed and can be tried again
 */
async function send(command, { id, title }, body) {
  try {
    // An answer can move the mount. Repeating it is safe nevertheless: the plugin executes a
    // requestId once, and after its restart no dialog has this id any more.
    await sendCommand(`dialogs/${encodeURIComponent(id)}/${command}`, body, { repeat: true });
  } catch (error) {
    // Answered elsewhere or closed by itself: nothing is left to do.
    if (error.code === 'dialogs.notOpen' || error.isObsolete) return true;
    console.error(`[Rig] dialog ${id}: ${command} failed:`, error.code, error.message);
    useToastStore().showToast({
      type: 'error',
      title,
      message: i18n.global.t('components.flatassistant.operation_failed'),
    });
    return false;
  }
  return true;
}

export const answerDialog = (dialog, buttonId) => send('answer', dialog, { button: buttonId });

/** Like the close button in the title bar. Only for a dialog with `canClose`. */
export const closeDialog = (dialog) => send('close', dialog);
