/**
 * Let a host replace a file dialog. A listener must cancel the event synchronously
 * to take over; it can call openDefault later to offer the built-in picker as a fallback.
 *
 * @param {EventTarget} element
 * @param {'source' | 'sink'} kind
 * @param {() => void} openDefault
 */
export function openFileDialog(element, kind, openDefault) {
    const useDefault = element.dispatchEvent(
        new CustomEvent('dbp-file-dialog-open', {
            detail: {element, kind, openDefault},
            bubbles: true,
            composed: true,
            cancelable: true,
        }),
    );
    if (useDefault) {
        openDefault();
    }
}
