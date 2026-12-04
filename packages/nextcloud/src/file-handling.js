import {FilePickerClosed, getFilePickerBuilder} from '@nextcloud/dialogs';
import {showError, showLoading, showSuccess} from '@nextcloud/dialogs/toast';
import {downloadNode, uploadFiles} from './webdav.js';

/** @typedef {ReturnType<typeof import('./i18n.js').getTranslator>} Translator */
/** @typedef {HTMLElement & {
 *   allowedMimeTypes: string,
 *   decompressZip: boolean,
 *   multipleFiles: number,
 *   isDialogOpen: boolean,
 *   context?: string,
 *   handleFiles: (files: File[]) => Promise<unknown>,
 * }} FileSource */
/** @typedef {HTMLElement & {files?: File[], context?: string}} FileSink */

/** @param {HTMLElement} element @param {'source' | 'sink'} kind */
function dispatchDialogClosed(element, kind) {
    element.dispatchEvent(
        new CustomEvent(`dbp-file-${kind}-dialog-closed`, {
            detail: {},
            bubbles: true,
            composed: true,
        }),
    );
}

/** @param {unknown} error @param {Translator} t */
function reportPickerError(error, t) {
    if (!(error instanceof FilePickerClosed)) {
        console.error(error);
        showError(t('pickerError'));
    }
}

/** @param {FileSource} source @param {() => void} openDefault @param {Translator} t */
async function pickFromNextcloud(source, openDefault, t) {
    const result = {
        device: false,
        /** @type {Parameters<typeof downloadNode>[0][]} */
        nodes: [],
    };
    try {
        const mimeTypes = (source.allowedMimeTypes || '')
            .split(',')
            .map((mimeType) => mimeType.trim())
            .filter(Boolean);
        if (mimeTypes.length && source.decompressZip) {
            mimeTypes.push('application/zip');
        }
        const builder = getFilePickerBuilder(source.context || t('chooseFiles'))
            .setMultiSelect(source.multipleFiles > 1)
            .setButtonFactory((selected) => [
                {
                    label: t('uploadFromDevice'),
                    variant: 'tertiary',
                    callback: () => {
                        result.device = true;
                    },
                },
                {
                    label: selected.length
                        ? t('chooseCount', {count: selected.length})
                        : t('choose'),
                    variant: 'primary',
                    disabled: !selected.length,
                    callback: (nodes) => {
                        result.nodes = nodes;
                    },
                },
            ]);
        if (mimeTypes.length) {
            builder.setMimeTypeFilter(mimeTypes);
        }
        await builder.build().pickNodes();
    } catch (error) {
        reportPickerError(error, t);
    } finally {
        source.isDialogOpen = false;
    }

    if (!source.isConnected) {
        return;
    }
    if (result.device) {
        openDefault();
        return;
    }
    if (!result.nodes.length) {
        dispatchDialogClosed(source, 'source');
        return;
    }
    const toast = showLoading(t('loadingFiles', {count: result.nodes.length}));
    try {
        const files = await Promise.all(result.nodes.map(downloadNode));
        if (source.isConnected) {
            await source.handleFiles(files);
        }
    } catch (error) {
        console.error(error);
        showError(t('loadFilesError'));
    } finally {
        toast.hideToast();
    }
}

/**
 * @param {FileSink} sink
 * @param {() => void} openDefault
 * @param {Translator} t
 * @param {string} storageKey
 */
async function saveToNextcloud(sink, openDefault, t, storageKey) {
    const files = [...(sink.files ?? [])];
    if (!files.length) {
        return;
    }
    const result = {
        download: false,
        /** @type {string | undefined} */
        directory: undefined,
    };
    try {
        await getFilePickerBuilder(sink.context || t('saveFiles', {count: files.length}))
            .allowDirectories(true)
            .setMultiSelect(false)
            .setFilter((node) => node.type === 'folder')
            .startAt(sessionStorage.getItem(storageKey) ?? '/')
            .setButtonFactory((selected, currentPath) => [
                {
                    label: t('downloadInstead'),
                    variant: 'tertiary',
                    callback: () => {
                        result.download = true;
                    },
                },
                {
                    label: t('saveInFolder', {
                        folder: selected[0]?.basename || currentPath.split('/').pop() || t('home'),
                    }),
                    variant: 'primary',
                    callback: (nodes) => {
                        result.directory = nodes[0]?.path ?? currentPath;
                    },
                },
            ])
            .build()
            .pickNodes();
    } catch (error) {
        reportPickerError(error, t);
    }

    if (!sink.isConnected) {
        return;
    }
    if (result.download) {
        openDefault();
        return;
    }
    if (result.directory === undefined) {
        dispatchDialogClosed(sink, 'sink');
        return;
    }

    const directory = result.directory;
    const toast = showLoading(t('savingFiles', {count: files.length}));
    try {
        sessionStorage.setItem(storageKey, directory);
        await uploadFiles(directory, files);
        showSuccess(t('savedFiles', {count: files.length, folder: directory}));
    } catch (error) {
        console.error(error);
        showError(t('saveFilesError'));
    } finally {
        toast.hideToast();
    }
}

/**
 * @param {HTMLElement} shell
 * @param {string} appId
 * @param {Translator} t
 * @param {AbortSignal} signal
 */
export function installFileDialogBridge(shell, appId, t, signal) {
    const storageKey = `${appId}-last-save-directory`;
    shell.addEventListener(
        'dbp-file-dialog-open',
        (event) => {
            const detail = /** @type {CustomEvent} */ (event).detail;
            if (
                event.defaultPrevented ||
                (detail?.kind !== 'source' && detail?.kind !== 'sink') ||
                typeof detail.openDefault !== 'function'
            ) {
                return;
            }
            event.preventDefault();
            if (detail.kind === 'source') {
                void pickFromNextcloud(detail.element, detail.openDefault, t);
            } else {
                void saveToNextcloud(detail.element, detail.openDefault, t, storageKey);
            }
        },
        {signal},
    );
}
