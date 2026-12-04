import {
    showError,
    showInfo,
    showSuccess,
    showWarning,
    TOAST_PERMANENT_TIMEOUT,
} from '@nextcloud/dialogs/toast';

/** @param {string | undefined} text */
function toPlainText(text) {
    return text
        ? (new DOMParser().parseFromString(text, 'text/html').body.textContent?.trim() ?? '')
        : '';
}

/** @param {AbortSignal} signal */
export function installNotificationBridge(signal) {
    window.addEventListener(
        'dbp-notification-send',
        (event) => {
            const detail = /** @type {CustomEvent} */ (event).detail;
            if (!detail || detail.targetNotificationId || event.defaultPrevented) {
                return;
            }
            event.preventDefault();
            const text = [toPlainText(detail.summary), toPlainText(detail.body)]
                .filter(Boolean)
                .join(': ');
            const options =
                detail.timeout === 0
                    ? {timeout: TOAST_PERMANENT_TIMEOUT}
                    : typeof detail.timeout === 'number'
                      ? {timeout: detail.timeout * 1000}
                      : {};

            switch (detail.type) {
                case 'danger':
                    showError(text, options);
                    break;
                case 'warning':
                    showWarning(text, options);
                    break;
                case 'success':
                    showSuccess(text, options);
                    break;
                default:
                    showInfo(text, options);
            }
        },
        {signal},
    );
}
