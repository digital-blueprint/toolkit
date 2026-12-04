import {createInstance} from './i18n';
import {css, html} from 'lit';
import {ScopedElementsMixin, LangMixin, sendNotification} from '@dbp-toolkit/common';
import * as commonUtils from '@dbp-toolkit/common/utils';
import {Icon, MiniSpinner, Modal} from '@dbp-toolkit/common';
import * as commonStyles from '@dbp-toolkit/common/styles';
import {NextcloudFilePicker} from './nextcloud-file-picker';
import {classMap} from 'lit/directives/class-map.js';
import FileSaver from 'file-saver';
import * as fileHandlingStyles from './styles';
import {Clipboard} from './clipboard.js';
import DbpFileHandlingLitElement from './dbp-file-handling-lit-element';
import {name as pkgName} from '../package.json';

/**
 * FileSink web component
 */
import {openFileDialog} from './dialog-adapter.js';

export class FileSink extends LangMixin(
    ScopedElementsMixin(DbpFileHandlingLitElement),
    createInstance,
) {
    constructor() {
        super();
        this.auth = {};
        this.boundSwMessageHandler = this.handleSwMessage.bind(this);
        this.context = '';
        this.nextcloudAuthUrl = '';
        this.nextcloudWebDavUrl = '';
        this.nextcloudName = 'Nextcloud';
        this.nextcloudPath = '';
        this.nextcloudFileURL = '';
        this.nextcloudStoreSession = false;
        this.buttonLabel = '';
        this.filename = 'files.zip';
        this.files = [];
        this.activeTarget = 'local';
        this.isDialogOpen = false;
        this.enabledTargets = 'local';
        this.firstOpen = true;
        this.fullsizeModal = false;
        this.nextcloudAuthInfo = '';
        this.streamed = false;
        this.sumContentLengths = -1;
        /** @type {ServiceWorkerRegistration|null} */
        this._swRegistration = null;
        this.initialFileHandlingState = {target: '', path: ''};
        this.loadingDownloadFiles = false;
        // True while this specific instance has an in-flight streamed download.
        // Used to ignore STREAMED_DOWNLOAD_STARTED messages meant for other instances.
        this._streamedDownloadInProgress = false;
    }

    static get scopedElements() {
        return {
            'dbp-icon': Icon,
            'dbp-mini-spinner': MiniSpinner,
            'dbp-modal': Modal,
            'dbp-nextcloud-file-picker': NextcloudFilePicker,
            'dbp-clipboard': Clipboard,
        };
    }

    /**
     * See: https://lit-element.polymer-project.org/guide/properties#initialize
     */
    static get properties() {
        return {
            ...super.properties,
            context: {type: String, attribute: 'context'},
            filename: {type: String},
            files: {type: Array, attribute: false},
            enabledTargets: {type: String, attribute: 'enabled-targets'},
            nextcloudAuthUrl: {type: String, attribute: 'nextcloud-auth-url'},
            nextcloudWebDavUrl: {type: String, attribute: 'nextcloud-web-dav-url'},
            nextcloudName: {type: String, attribute: 'nextcloud-name'},
            nextcloudFileURL: {type: String, attribute: 'nextcloud-file-url'},
            nextcloudAuthInfo: {type: String, attribute: 'nextcloud-auth-info'},
            nextcloudStoreSession: {type: Boolean, attribute: 'nextcloud-store-session'},
            buttonLabel: {type: String, attribute: 'button-label'},
            isDialogOpen: {type: Boolean, attribute: false},
            activeTarget: {type: String, attribute: 'active-target'},
            firstOpen: {type: Boolean, attribute: false},
            nextcloudPath: {type: String, attribute: false},
            fullsizeModal: {type: Boolean, attribute: 'fullsize-modal'},
            initialFileHandlingState: {type: Object, attribute: 'initial-file-handling-state'},
            streamed: {type: Boolean, attribute: 'streamed'},
            sumContentLengths: {type: Number, attribute: 'content-length'},
            auth: {type: Object},
            loadingDownloadFiles: {type: Boolean, attribute: false},
        };
    }

    connectedCallback() {
        super.connectedCallback();

        // only activate file streaming mode when the file-sink set the streamed property during connection
        if (this.streamed) {
            let baseUrl = commonUtils.getAssetURL(pkgName, 'stream-sw.js');
            navigator.serviceWorker
                .register(baseUrl)
                .then((registration) => {
                    this._swRegistration = registration;

                    // start keepalive calls only in Firefox
                    if (window.navigator.userAgent.includes('Firefox')) {
                        // TODO find a way to reliably stop this again
                        // clearInterval works, but when should it be called? callback from sw?
                        setInterval(function keepAlive() {
                            registration.active?.postMessage('keep-alive');
                        }, 3000);
                    }
                })
                .catch((error) => console.error(error));
        }

        void this.updateComplete.then(() => {
            this._('nav.modal-nav').addEventListener('scroll', this.handleScroll.bind(this));

            if (this.enabledTargets.split(',').length > 1) {
                this._('.right-paddle').addEventListener(
                    'click',
                    this.handleScrollRight.bind(this, this._('nav.modal-nav')),
                );

                this._('.left-paddle').addEventListener(
                    'click',
                    this.handleScrollLeft.bind(this, this._('nav.modal-nav')),
                );
            } else {
                const paddles = this._('.paddles');
                if (paddles) {
                    paddles.classList.add('hidden');
                }
            }

            // Only streamed instances need to listen for service worker messages.
            // The SW "message" event is page-global, so a non-streamed instance would
            // otherwise also react to STREAMED_DOWNLOAD_STARTED messages meant for others.
            if (this.streamed) {
                navigator.serviceWorker.addEventListener('message', this.boundSwMessageHandler);
            }
        });
    }

    disconnectedCallback() {
        if (this.streamed) {
            navigator.serviceWorker.removeEventListener('message', this.boundSwMessageHandler);
        }
        super.disconnectedCallback();
    }

    /**
     * Handle the loading indicator modal being closed.
     * If the download has already started streaming, closing the modal is just
     * cleanup and we must not cancel. Otherwise the user closed the modal
     * (via X button or Escape) to abort the in-flight preparation requests.
     */
    handleStreamedDownload() {
        // create form used to stream-download a zip
        const downloadForm = document.createElement('form');
        downloadForm.enctype = 'multipart/form-data';
        downloadForm.style.display = 'none';

        // Use the configured filename for the streamed zip (falls back to files.zip).
        let zipName = this.filename || 'files.zip';
        if (!zipName.toLowerCase().endsWith('.zip')) {
            zipName += '.zip';
        }
        downloadForm.action = commonUtils.getAssetURL(
            pkgName,
            'downloadZip/' + encodeURIComponent(zipName),
        );

        downloadForm.method = 'POST';

        // detect errors. "return" in forEach does not stop the method call
        let error = false;

        // if sumContentLengths set, create input with previously determined sum of content-length
        // this prevents the SW from doing the HEAD requests to do content-length prediction itself
        if (this.sumContentLengths >= 0) {
            let contentLength = document.createElement('input');
            contentLength.name = 'sumContentLengths';
            contentLength.value = String(this.sumContentLengths);
            downloadForm.appendChild(contentLength);
        }

        if (this.auth != null && this.auth.token != null) {
            let authorization = document.createElement('input');
            authorization.name = 'authorization';
            authorization.value = 'Bearer ' + this.auth.token;
            downloadForm.appendChild(authorization);
        }

        this.files.forEach((file) => {
            // check if object is in expected format
            if (
                (!Object.hasOwn(file, 'name') || !Object.hasOwn(file, 'url')) &&
                !(file instanceof File)
            ) {
                console.error('Given object cannot be streamed!');
                error = true;
                return;
            }

            let el = document.createElement('input');
            if (!(file instanceof File)) {
                // create URL object to check if its a real and valid url
                let fileUrl = new URL(file.url);

                // create input with file name and url
                el.type = 'url';

                // add pseudo-random string on duplicate file name
                if (downloadForm.querySelector(`input[name="${file.name}"]`) !== null) {
                    file.name =
                        commonUtils.getBaseName(file.name) +
                        '-' +
                        Math.random().toString(36).substring(7) +
                        '.' +
                        commonUtils.getFileExtension(file.name);
                }

                el.name = file.name;
                el.value = fileUrl.toString();
            } else {
                // create input with file name and url
                el.type = 'file';

                // add pseudo-random string on duplicate file name
                if (downloadForm.querySelector(`input[name="${file.name}"]`) !== null) {
                    file = new File(
                        [file], // file content
                        commonUtils.getBaseName(file.name) +
                            '-' +
                            Math.random().toString(36).substring(7) +
                            '.' +
                            commonUtils.getFileExtension(file.name),
                        {type: file.type},
                    );
                }

                el.name = file.name;
                // Create DataTransfer to simulate file selection
                const dataTransfer = new DataTransfer();
                dataTransfer.items.add(file);

                // Assign files to input
                el.files = dataTransfer.files;
            }
            downloadForm.appendChild(el);
        });

        // if error was thrown, stop
        if (error) {
            return;
        }

        // start download
        this.appendChild(downloadForm);
        downloadForm.requestSubmit();

        // Mark that this instance initiated the streamed download, so it knows the
        // upcoming STREAMED_DOWNLOAD_STARTED message belongs to it (see handleSwMessage).
        // Set only after a successful submit so error/early-return paths above don't
        // leave the flag stuck true and steal another instance's SW message.
        this._streamedDownloadInProgress = true;

        // cleanup
        while (downloadForm.hasChildNodes()) {
            const child = downloadForm.firstChild;
            if (child) {
                downloadForm.removeChild(child);
            }
        }
        this.removeChild(downloadForm);
    }

    /**
     * Cancel a streamed download that is currently in progress.
     * Sends a CANCEL_DOWNLOAD message to the service worker to abort in-flight requests,
     * then stops the pending navigation caused by the form POST.
     */
    cancelStreamedDownload() {
        // The download is aborted, so this instance should no longer consume the
        // STREAMED_DOWNLOAD_STARTED message (see handleSwMessage).
        this._streamedDownloadInProgress = false;
        if (this._swRegistration && this._swRegistration.active) {
            this._swRegistration.active.postMessage({type: 'CANCEL_DOWNLOAD'});
        }
        // Stop the pending navigation from the form POST so the browser
        // does not navigate away from the current page
        window.stop();
    }

    async downloadCompressedFiles() {
        // see: https://stuk.github.io/jszip/
        let JSZip = (await import('jszip/dist/jszip.js')).default;
        let zip = new JSZip();
        let fileNames = [];

        // download one file not compressed!
        if (this.files.length === 1) {
            // if it should be streamed and everything
            if (this.streamed) {
                this.handleStreamedDownload();
            } else {
                if (!(this.files[0] instanceof File)) {
                    console.error('Given object cannot be saved!');
                    return;
                }
                FileSaver.saveAs(this.files[0], this.files[0].name);

                this.closeLoadingIndicatorModal();
            }
            this.loadingDownloadFiles = false;
            this.closeDialog();
            return;
        }

        if (this.streamed) {
            this.handleStreamedDownload();
            this.loadingDownloadFiles = false;
            this.closeDialog();
        } else {
            // check if an error was thrown in the forEach. "return does not stop the method call
            let error = false;

            // download all files compressed
            this.files.forEach((file) => {
                if (!(file instanceof File)) {
                    console.error('Given object cannot be saved!');
                    error = true;
                    return;
                }
                let fileName = file.name;

                // add pseudo-random string on duplicate file name
                if (fileNames.indexOf(fileName) !== -1) {
                    fileName =
                        commonUtils.getBaseName(fileName) +
                        '-' +
                        Math.random().toString(36).substring(7) +
                        '.' +
                        commonUtils.getFileExtension(fileName);
                }

                fileNames.push(fileName);
                zip.file(fileName, file);
            });
            // if error was thrown, stop
            if (error) {
                return;
            }
            let content = await zip.generateAsync({type: 'blob'});

            // see: https://github.com/eligrey/FileSaver.js#readme
            FileSaver.saveAs(content, this.filename || 'files.zip');
            this.closeLoadingIndicatorModal();
        }
        this.loadingDownloadFiles = false;
        this.closeDialog();
    }

    update(changedProperties) {
        changedProperties.forEach((oldValue, propName) => {
            switch (propName) {
                case 'enabledTargets':
                    if (!this.hasEnabledDestination(this.activeTargets)) {
                        this.activeTargets = this.enabledTargets.split(',')[0];
                    }
                    break;
                case 'files':
                    if (this.files.length !== 0) {
                        this.openDialog();
                        if (this.enabledTargets.includes('clipboard')) {
                            const clipboardSink = this._('#clipboard-file-picker');
                            if (clipboardSink) {
                                this._('#clipboard-file-picker').filesToSave = [...this.files];
                            }
                        }
                    }
                    break;
                case 'initialFileHandlingState':
                    //check if default destination is set
                    if (this.firstOpen) {
                        this.nextcloudPath = this.initialFileHandlingState.path;
                    }
                    break;
            }
        });

        super.update(changedProperties);
    }

    hasEnabledDestination(source) {
        return this.enabledTargets.split(',').includes(source);
    }

    async uploadToNextcloud(directory) {
        const element = this._('#nextcloud-file-picker');
        const files = [...this.files];
        await element.uploadFiles(files, directory);
    }

    finishedFileUpload(event) {
        const i18n = this._i18n;
        this.sendDestination();
        this.closeModal('#modal-picker');
        if (event.detail > 0) {
            sendNotification({
                summary: i18n.t('file-sink.upload-success-title'),
                body: i18n.t('file-sink.upload-success-body', {
                    name: this.nextcloudName,
                    count: event.detail,
                }),
                type: 'success',
                timeout: 5,
            });
        }
    }

    sendDestination() {
        let data;
        if (this.activeTarget === 'nextcloud') {
            data = {
                target: this.activeTarget,
                path: this._('#nextcloud-file-picker').directoryPath,
            };
        } else {
            data = {target: this.activeTarget};
        }
        this.sendSetPropertyEvent('initial-file-handling-state', data);
    }

    openModal(selector) {
        const modal = this._(selector);
        if (!modal) {
            return;
        }

        const open = () => {
            if (!modal.isOpen()) {
                modal.open();
            }
        };

        if (modal.modalDialog) {
            open();
        } else {
            modal.updateComplete.then(open);
        }
    }

    closeModal(selector) {
        const modal = this._(selector);
        if (modal && modal.modalDialog && modal.isOpen()) {
            modal.close();
        }
    }

    handleModalClosed(event) {
        if (event.detail.id !== 'modal-picker-dialog') {
            return;
        }

        this.isDialogOpen = false;

        // Send event that dialog is closed
        const dialogClosedEvent = new CustomEvent('dbp-file-sink-dialog-closed', {
            detail: {},
            bubbles: true,
            composed: true,
        });
        this.dispatchEvent(dialogClosedEvent);
    }

    preventDefaults(e) {
        e.preventDefault();
        e.stopPropagation();
    }

    loadWebdavDirectory() {
        const filePicker = this._('#nextcloud-file-picker');
        if (filePicker) {
            filePicker.checkLocalStorage().then((contents) => {
                if (filePicker.webDavClient !== null) {
                    filePicker.loadDirectory(filePicker.directoryPath);
                }
            });
        }
    }

    openDialog() {
        openFileDialog(this, 'sink', () => this._openDefaultDialog());
    }

    _openDefaultDialog() {
        if (this.enabledTargets.includes('nextcloud')) {
            this.loadWebdavDirectory();
        }
        if (this.enabledTargets.includes('clipboard')) {
            if (this._('#clipboard-file-picker')._('#select_all')) {
                this._('#clipboard-file-picker')._('#select_all').checked = false;
            }
        }
        this.openModal('#modal-picker');

        //check if default destination is set
        if (
            this.initialFileHandlingState.target !== '' &&
            typeof this.initialFileHandlingState.target !== 'undefined' &&
            this.firstOpen
        ) {
            this.activeTarget = this.initialFileHandlingState.target;
            this.nextcloudPath = this.initialFileHandlingState.path;

            const filePicker = this._('#nextcloud-file-picker');

            if (filePicker && filePicker.webDavClient !== null) {
                filePicker.loadDirectory(this.initialFileHandlingState.path);
            }
            this.firstOpen = false;
        }

        this.isDialogOpen = true;
    }

    closeDialog(e) {
        this.sendDestination();
        if (this.enabledTargets.includes('clipboard')) {
            const filePicker = this._('#clipboard-file-picker');
            if (filePicker && filePicker.tabulatorTable) {
                filePicker.tabulatorTable.deselectRow();
                filePicker.numberOfSelectedFiles = 0;
                if (filePicker._('#select_all')) {
                    filePicker._('#select_all').checked = false;
                }
            }
        }
        this.closeModal('#modal-picker');
        this.isDialogOpen = false;
    }

    getClipboardHtml() {
        if (this.enabledTargets.includes('clipboard')) {
            return html`
                <dbp-clipboard
                    id="clipboard-file-picker"
                    subscribe="clipboard-files:clipboard-files"
                    show-additional-buttons
                    mode="file-sink"
                    lang="${this.lang}"
                    auth-url="${this.nextcloudAuthUrl}"
                    enabled-targets="${this.enabledTargets}"
                    nextcloud-auth-url="${this.nextcloudAuthUrl}"
                    nextcloud-web-dav-url="${this.nextcloudWebDavUrl}"
                    nextcloud-name="${this.nextcloudName}"
                    nextcloud-file-url="${this.nextcloudFileURL}"
                    @dbp-clipboard-file-picker-file-uploaded="${(event) => {
                        this.closeDialog(event);
                    }}"></dbp-clipboard>
            `;
        }
        return html``;
    }

    getNextcloudHtml() {
        const i18n = this._i18n;
        if (
            this.enabledTargets.includes('nextcloud') &&
            this.nextcloudWebDavUrl !== '' &&
            this.nextcloudAuthUrl !== ''
        ) {
            return html`
                <dbp-nextcloud-file-picker
                    id="nextcloud-file-picker"
                    class="${classMap({
                        hidden: this.nextcloudWebDavUrl === '' || this.nextcloudAuthUrl === '',
                    })}"
                    directories-only
                    max-selected-items="1"
                    select-button-text="${i18n.t('file-sink.select-directory')}"
                    lang="${this.lang}"
                    subscribe="html-overrides,auth"
                    auth-url="${this.nextcloudAuthUrl}"
                    web-dav-url="${this.nextcloudWebDavUrl}"
                    nextcloud-name="${this.nextcloudName}"
                    auth-info="${this.nextcloudAuthInfo}"
                    directory-path="${this.nextcloudPath}"
                    nextcloud-file-url="${this.nextcloudFileURL}"
                    ?store-nextcloud-session="${this.nextcloudStoreSession}"
                    @dbp-nextcloud-file-picker-file-uploaded="${async (event) => {
                        try {
                            await this.uploadToNextcloud(event.detail);
                        } catch (error) {
                            console.error(error);
                        }
                    }}"
                    @dbp-nextcloud-file-picker-file-uploaded-finished="${(event) => {
                        this.finishedFileUpload(event);
                    }}"></dbp-nextcloud-file-picker>
            `;
        }
        return html``;
    }

    static get styles() {
        // language=css
        return css`
            ${commonStyles.getThemeCSS()}
            ${commonStyles.getModalDialogCSS()}
            ${commonStyles.getGeneralCSS()}
            ${commonStyles.getButtonCSS()}
            ${fileHandlingStyles.getFileHandlingCss()}

            #zip-download-block {
                height: 100%;
                width: 100%;
                display: flex;
                flex-direction: column;
                justify-content: center;
                align-items: center;
            }

            .block {
                margin-bottom: 10px;
            }

            #clipboard-file-sink {
                width: 100%;
                height: 100%;
            }

            .paddle {
                position: absolute;
                top: 0px;
                padding: 0px 5px;
                box-sizing: content-box;
                height: 100%;
            }

            .paddle::before {
                background-color: var(--dbp-background);
                opacity: 0.8;
                content: '';
                width: 100%;
                height: 100%;
                position: absolute;
                left: 0;
            }

            .right-paddle {
                right: 0px;
            }

            .left-paddle {
                left: 0px;
            }

            .nav-wrapper {
                position: relative;
                overflow-x: auto;
                border: none;
            }

            .paddles {
                display: none;
            }

            .modal-nav {
                height: 100%;
            }

            @media only screen and (max-width: 768px) {
                .paddles {
                    display: inherit;
                }
            }
        `;
    }

    /**
     * Handle the loading indicator modal being closed.
     * If the download has already started streaming, closing the modal is just
     * cleanup and we must not cancel. Otherwise the user closed the modal
     * (via X button or Escape) to abort the in-flight preparation requests.
     */
    handleLoadingIndicatorModalClosed() {
        if (this.loadingDownloadFiles) {
            return;
        }
        this.cancelStreamedDownload();
    }

    // Show the loading indicator modal for this instance while the download is being prepared.
    showLoadingIndicatorModal() {
        this.loadingDownloadFiles = false;
        /** @type {Modal|null} */
        const modal = this.renderRoot?.querySelector('#loading-indicator-modal');
        if (modal) {
            modal.open();
        }
    }

    closeLoadingIndicatorModal() {
        /** @type {Modal|null} */
        const modal = this.renderRoot?.querySelector('#loading-indicator-modal');
        if (modal) {
            // Mark streaming as started so the close handler does not cancel the download
            this._downloadStreamingStarted = true;
            modal.close();
        }
    }

    handleSwMessage(event) {
        if (event.data?.type === 'STREAMED_DOWNLOAD_STARTED') {
            // The SW broadcasts this message to all window clients, so every file-sink
            // instance on the page receives it. Only react if this instance is the one
            // that started the streamed download.
            if (!this._streamedDownloadInProgress) {
                return;
            }
            this._streamedDownloadInProgress = false;

            /** @type {Modal|null} */
            const modal = this.renderRoot?.querySelector('#loading-indicator-modal');
            if (modal) {
                // Mark streaming as started so the close handler does not cancel the download
                this._downloadStreamingStarted = true;
                modal.close();
            }
        }
    }

    render() {
        const i18n = this._i18n;
        return html`
            <dbp-modal
                id="modal-picker"
                modal-id="modal-picker-dialog"
                class="file-handling-modal ${classMap({
                    'modal-container-full-size': this.fullsizeModal,
                })}"
                full-height-line
                title="${this.context}"
                lang="${this.lang}"
                @dbp-modal-closed="${(event) => this.handleModalClosed(event)}">
                <div slot="content" class="file-handling-modal-content">
                    <div class="nav-wrapper modal-nav">
                        <nav class="modal-nav">
                            <div
                                title="${i18n.t('file-sink.nav-local')}"
                                @click="${() => {
                                    this.activeTarget = 'local';
                                }}"
                                class="${classMap({
                                    active: this.activeTarget === 'local',
                                    hidden: !this.hasEnabledDestination('local'),
                                })}">
                                <dbp-icon class="nav-icon" name="laptop"></dbp-icon>
                                <p>${i18n.t('file-source.nav-local')}</p>
                            </div>
                            <div
                                title="${this.nextcloudName}"
                                @click="${() => {
                                    this.activeTarget = 'nextcloud';
                                    this.loadWebdavDirectory();
                                }}"
                                class="${classMap({
                                    active: this.activeTarget === 'nextcloud',
                                    hidden:
                                        !this.hasEnabledDestination('nextcloud') ||
                                        this.nextcloudWebDavUrl === '' ||
                                        this.nextcloudAuthUrl === '',
                                })}">
                                <dbp-icon class="nav-icon" name="cloud"></dbp-icon>
                                <p>${this.nextcloudName}</p>
                            </div>
                            <div
                                title="${i18n.t('file-sink.clipboard')}"
                                @click="${() => {
                                    this.activeTarget = 'clipboard';
                                }}"
                                class="${classMap({
                                    active: this.activeTarget === 'clipboard',
                                    hidden: !this.hasEnabledDestination('clipboard'),
                                })}">
                                <dbp-icon class="nav-icon" name="clipboard"></dbp-icon>
                                <p>${i18n.t('file-sink.clipboard')}</p>
                            </div>
                        </nav>
                        <div class="paddles">
                            <dbp-icon
                                class="left-paddle paddle hidden"
                                name="chevron-left"
                                class="close-icon"></dbp-icon>
                            <dbp-icon
                                class="right-paddle paddle"
                                name="chevron-right"
                                class="close-icon"></dbp-icon>
                        </div>
                    </div>
                    <main class="modal-content" id="modal-picker-content">
                        <div
                            class="source-main ${classMap({
                                hidden: this.activeTarget !== 'local',
                            })}">
                            <div id="zip-download-block">
                                <div class="block">
                                    ${i18n.t('file-sink.local-intro', {
                                        count: this.files.length,
                                    })}
                                </div>
                                <button
                                    class="button is-primary"
                                    @click="${async () => {
                                        // Custom event to notify about download start.
                                        const event = new CustomEvent(
                                            'dbp-file-sink-download-started',
                                            {
                                                detail: {},
                                                bubbles: true,
                                                composed: true,
                                            },
                                        );
                                        this.dispatchEvent(event);
                                        // Show the loading indicator while the download is being prepared.
                                        this.showLoadingIndicatorModal();
                                        await this.downloadCompressedFiles();

                                        this.loadingDownloadFiles = true;
                                    }}">
                                    <dbp-icon name="download" aria-hidden="true"></dbp-icon>
                                    ${i18n.t('file-sink.local-button', {
                                        count: this.files.length,
                                    })}
                                </button>
                            </div>
                        </div>
                        <div
                            class="source-main ${classMap({
                                hidden:
                                    this.activeTarget !== 'nextcloud' ||
                                    this.nextcloudWebDavUrl === '' ||
                                    this.nextcloudAuthUrl === '',
                            })}">
                            ${this.getNextcloudHtml()}
                        </div>
                        <div
                            class="source-main ${classMap({
                                hidden: this.activeTarget !== 'clipboard',
                            })}">
                            ${this.getClipboardHtml()}
                        </div>
                    </main>
                </div>
            </dbp-modal>

            <dbp-modal
                id="loading-indicator-modal"
                class="modal modal--loading-indicator"
                modal-id="loading-indicator"
                title="${i18n.t('file-sink.preparing-download')}"
                subscribe="lang"
                @dbp-modal-closed=${() => this.handleLoadingIndicatorModalClosed()}>
                <div slot="content">
                    <dbp-mini-spinner style="font-size: 4em"></dbp-mini-spinner>
                </div>
            </dbp-modal>
        `;
    }
}
