export const createUnderVoltageNotifier = ({ showToast, translate }) => {
  let previous = new Set();
  return (status, isPINS, dialogVisible = false) => {
    const active = new Set();
    let shown = false;
    function warn(title, help, persistent = true) {
      active.add(title);
      if (previous.has(title) || dialogVisible) return;
      showToast({
        type: 'warning',
        title: translate('plugins.systemMetrics.' + title),
        message: translate('plugins.systemMetrics.' + help),
        autoClose: !persistent,
      });
      shown = true;
    }
    if (isPINS && status) {
      if (status.underVoltage === true) warn('underVoltageActive', 'underVoltageActiveHelp');
      if (status.usbOverCurrent === true) warn('usbOverCurrent', 'usbOverCurrentHelp');
      if (status.underVoltageOccurred === true) {
        if (active.size) active.add('underVoltageOccurred');
        else warn('underVoltageOccurred', 'underVoltageHistoryHelp', false);
      }
    }
    previous = active;
    return shown;
  };
};

export default createUnderVoltageNotifier;
