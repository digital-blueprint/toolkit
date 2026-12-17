import {html, css} from 'lit';
import {ifDefined} from 'lit/directives/if-defined.js';
import {createInstance} from './i18n';
import * as commonStyles from './styles.js';
import {Icon} from './icon';
import {ScopedElementsMixin} from './scoped/ScopedElementsMixin.js';
import dialogPolyfill from 'dialog-polyfill';
import DBPLitElement from './dbp-lit-element';
import {LangMixin} from './lang-mixin.js';

export class Modal extends LangMixin(ScopedElementsMixin(DBPLitElement), createInstance) {
    constructor() {
        super();
        /** @type {HTMLDialogElement | null} */
        this.modalDialog = null;
        /** @type {string} */
        this.modalId = 'dbp-modal-id';
        /** @type {string} */
        this.title = '';
        /** @type {boolean} */
        this.stickyFooter = false;
        /** @type {boolean} */
        this.fullHeightLine = false;
        /** @type {number} */
        this.modalPaddingTopDefault = 0;
        /** @type {boolean} */
        this.printContentOnly = false;
        /** @type {boolean} Whether the page behind the modal is currently hidden for printing */
        this._pageHiddenForPrint = false;
        this._onBeforePrint = this._handleBeforePrint.bind(this);
        this._onAfterPrint = this._handleAfterPrint.bind(this);
        /** @type {boolean} */
        this.infoExpanded = false;
        /** @type {boolean} */
        this.infoPanel = false;
        /** @type {HTMLElement|null} */
        this._infoPanelOpener = null;
    }

    static get properties() {
        return {
            ...super.properties,
            modalId: {type: String, attribute: 'modal-id'},
            title: {type: String},
            stickyFooter: {type: Boolean, attribute: 'sticky-footer'},
            infoPanel: {type: Boolean, attribute: 'info-panel'},
            infoExpanded: {type: Boolean, attribute: 'info-expanded', reflect: true},
            fullHeightLine: {type: Boolean, attribute: 'full-height-line'},
            printContentOnly: {type: Boolean, attribute: 'print-content-only'},
        };
    }

    connectedCallback() {
        super.connectedCallback();
        window.addEventListener('beforeprint', this._onBeforePrint);
        window.addEventListener('afterprint', this._onAfterPrint);
    }

    disconnectedCallback() {
        window.removeEventListener('beforeprint', this._onBeforePrint);
        window.removeEventListener('afterprint', this._onAfterPrint);
        this._handleAfterPrint();
        super.disconnectedCallback();
    }

    /**
     * Hides the page behind the open modal while printing, so that only the modal content
     * ends up on paper. The page is usually outside of the shadow root of the modal and
     * can't be reached with its styles, but the inherited "visibility" crosses shadow
     * boundaries and is switched back on for the dialog in the print styles.
     */
    _handleBeforePrint() {
        if (!this.printContentOnly || !this.isOpen()) {
            return;
        }

        this.ownerDocument.body.style.visibility = 'hidden';
        this._pageHiddenForPrint = true;
    }

    _handleAfterPrint() {
        if (!this._pageHiddenForPrint) {
            return;
        }

        this.ownerDocument.body.style.removeProperty('visibility');
        this._pageHiddenForPrint = false;
    }

    updated(changedProperties) {
        super.updated(changedProperties);
        if (changedProperties.has('infoExpanded') && this.infoExpanded) {
            void this._scrollInfoPanelIntoView();
        }
    }

    /**
     * Reveals an expanded panel when CSS places it below the main content.
     * Only the dialog is scrolled, leaving page position and keyboard focus unchanged.
     * @returns {Promise<void>}
     */
    async _scrollInfoPanelIntoView() {
        await this.updateComplete;
        const dialog = this.modalDialog;
        const wrapper = this.shadowRoot?.querySelector('.dialog-wrapper');
        const panel = this.shadowRoot?.querySelector('#info-panel');
        const view = this.ownerDocument.defaultView;
        if (
            !dialog ||
            !wrapper ||
            !panel ||
            !view ||
            !this.isConnected ||
            !this.isOpen() ||
            !this.infoPanel ||
            !this.infoExpanded ||
            !this.querySelector('[slot="info-panel"]') ||
            view.getComputedStyle(wrapper).flexDirection !== 'column'
        ) {
            return;
        }

        // A frame and a style flush expose CSS transitions without assuming their duration.
        await new Promise((resolve) => view.requestAnimationFrame(resolve));
        if (!view.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            // Ignore unrelated CSS animations, which may run indefinitely.
            const transitions = panel
                .getAnimations()
                .filter((animation) => 'transitionProperty' in animation);
            await Promise.allSettled(transitions.map((animation) => animation.finished));
        }
        if (
            !this.isConnected ||
            !this.isOpen() ||
            !this.infoPanel ||
            !this.infoExpanded ||
            view.getComputedStyle(wrapper).flexDirection !== 'column'
        ) {
            return;
        }

        // The expanded panel is already visible when the dialog has no vertical overflow.
        if (dialog.scrollHeight <= dialog.clientHeight) {
            return;
        }

        const top =
            dialog.scrollTop +
            panel.getBoundingClientRect().top -
            dialog.getBoundingClientRect().top -
            dialog.clientTop;
        dialog.scrollTo({
            top: Math.max(0, top),
            behavior: view.matchMedia('(prefers-reduced-motion: reduce)').matches
                ? 'instant'
                : 'smooth',
        });
    }

    firstUpdated() {
        const modalElement = this._('#' + this.modalId);
        if (modalElement?.localName !== 'dialog') {
            return;
        }
        const modalDialog = /** @type {HTMLDialogElement} */ (modalElement);
        this.modalDialog = modalDialog;
        dialogPolyfill.registerDialog(modalDialog);

        modalDialog.addEventListener('keydown', (event) => {
            if (event.key !== 'Escape' || event.defaultPrevented) {
                return;
            }
            // Repeated native close requests can emit a non-cancellable cancel event.
            event.preventDefault();
            event.stopPropagation();
            this._requestClose();
        });

        modalDialog.addEventListener('cancel', (event) => {
            // Handle native dismissal requests that do not come through our Escape key handler.
            event.preventDefault();
            this._requestClose();
        });

        // Save default value of padding top changed when adding/removing notifications
        this.modalPaddingTopDefault = parseInt(window.getComputedStyle(modalDialog).paddingTop);

        modalDialog.addEventListener('close', () => {
            // The info panel always starts collapsed again on the next open
            this._setInfoExpanded(false);
            // Re allow scrolling the page when dialog is closed
            const htmlElement = modalDialog.ownerDocument.documentElement;
            htmlElement.style.removeProperty('overflow');

            const customEvent = new CustomEvent('dbp-modal-closed', {
                detail: {id: this.modalId},
                bubbles: true,
                composed: true,
            });
            this.dispatchEvent(customEvent);
        });

        this.addEventListener('dbp-notification-added', (e) => {
            const notificationEvent = /** @type {CustomEvent} */ (e);
            const notificationId = notificationEvent.detail.targetNotificationId;
            void this.updateModalNotificationPadding(notificationId);
        });

        this.addEventListener('dbp-notification-removed', (e) => {
            const notificationEvent = /** @type {CustomEvent} */ (e);
            const notificationId = notificationEvent.detail.targetNotificationId;
            void this.updateModalNotificationPadding(notificationId);
        });
    }

    async updateModalNotificationPadding(notificationId) {
        const modalDialog = this.modalDialog;
        if (!modalDialog) {
            return;
        }

        const notificationSlot = this.querySelector('[slot="header"]');
        if (!notificationSlot) {
            return;
        }

        const notificationComponent = notificationSlot.querySelector('#' + notificationId);
        if (!notificationComponent || !notificationComponent.shadowRoot) {
            return;
        }

        /** @type {HTMLElement | null} */
        const notificationContainer =
            notificationComponent.shadowRoot.querySelector('#notification-container');

        // Get height of notification and add as padding top to the top of the modal
        if (notificationContainer) {
            // Wait until next frame to ensure styles are applied
            await new Promise((resolve) => requestAnimationFrame(resolve));

            const modalPosition = modalDialog.getBoundingClientRect();
            const modalPaddingTopCurrent = parseInt(
                window.getComputedStyle(modalDialog).getPropertyValue('padding-top'),
            );
            const modalPaddingTopDefault = this.modalPaddingTopDefault;
            const notificationContainerHeight =
                notificationContainer.offsetHeight + modalPaddingTopDefault;

            // Until there is more than 1 notification place over the modal add padding top and translate the modal up
            // If the padding top is greater than the notification container height, reduce the padding top and translate the modal up
            if (modalPosition.top > 150 || modalPaddingTopCurrent > notificationContainerHeight) {
                modalDialog.style.setProperty(
                    '--dbp-modal-padding-top',
                    notificationContainerHeight + 'px',
                );
                modalDialog.style.setProperty(
                    '--dbp-modal-translate-y',
                    notificationContainerHeight / -2 + 'px',
                );
            }
        }
    }

    static get scopedElements() {
        return {
            'dbp-icon': Icon,
        };
    }

    isOpen() {
        return this.modalDialog?.open ?? false;
    }

    open() {
        const modalDialog = this.modalDialog;
        if (!modalDialog) {
            return;
        }

        // Don't open the dialog if it is already open
        if (modalDialog.open) {
            return;
        }

        // Prevent scrolling the page when dialog is open
        const htmlElement = modalDialog.ownerDocument.documentElement;
        htmlElement.style.overflow = 'hidden';

        modalDialog.showModal();
    }

    /**
     * Moves focus to the modal's close button. Consumers cannot reach the button
     * themselves because it lives inside this component's shadow root, so skip
     * links that want to offer a way out of a long modal form use this method.
     *
     * @returns {boolean} Whether the close button could be focused.
     */
    focusCloseButton() {
        const closeButton = /** @type {HTMLElement|null} */ (
            this.shadowRoot?.querySelector('.modal-close') ?? null
        );
        if (!closeButton) {
            return false;
        }

        closeButton.focus();
        return true;
    }

    close() {
        this._requestClose();
    }

    /**
     * Allows consumers to prevent closing before any state or notifications are cleared.
     * @returns {void}
     */
    _requestClose() {
        const modalDialog = this.modalDialog;
        if (!modalDialog) {
            return;
        }

        if (modalDialog.open) {
            const event = new CustomEvent('dbp-modal-before-close', {
                detail: {id: this.modalId},
                bubbles: true,
                composed: true,
                cancelable: true,
            });
            // A false return value means a listener called preventDefault() to keep the modal open.
            if (!this.dispatchEvent(event)) {
                return;
            }
        }

        modalDialog.close();
        // Remove all notifications if modal is closed
        const notificationSlot = this.querySelector('[slot="header"]');
        if (notificationSlot) {
            const notificationComponent = notificationSlot.querySelector('dbp-notification');
            if (notificationComponent && notificationComponent.shadowRoot) {
                /** @type {HTMLElement & {removeAllNotifications: () => void}} */ (
                    notificationComponent
                ).removeAllNotifications();
            }
        }
        // Reset modal padding and translation
        modalDialog.style.setProperty(
            '--dbp-modal-padding-top',
            this.modalPaddingTopDefault + 'px',
        );
        modalDialog.style.removeProperty('--dbp-modal-translate-y');
    }

    toggleInfoPanel() {
        if (!this.infoPanel || !this.modalDialog || !this.querySelector('[slot="info-panel"]')) {
            return;
        }
        this._setInfoExpanded(!this.infoExpanded);
    }

    /**
     * Manages the focus of the info panel.
     * Gives back the focus to the element that opened the info panel when it is closed, if the focus is still inside the info panel.
     * @param {boolean} expanded - Whether the info panel is expanded or not.
     * @returns {void}
     */
    _manageInfoPanelFocus(expanded) {
        const panelContent = this.querySelector('[slot="info-panel"]');
        let focusedElement = this.ownerDocument.activeElement;
        let focusIsInsidePanel = false;

        while (focusedElement) {
            focusIsInsidePanel ||= panelContent?.contains(focusedElement) ?? false;

            const innerFocusedElement = focusedElement.shadowRoot?.activeElement;
            if (!innerFocusedElement) break;

            focusedElement = innerFocusedElement;
        }

        if (expanded) {
            this._infoPanelOpener =
                !focusIsInsidePanel && focusedElement instanceof HTMLElement
                    ? focusedElement
                    : null;
        } else {
            if (focusIsInsidePanel && this.isOpen()) {
                if (this._infoPanelOpener?.isConnected) {
                    this._infoPanelOpener.focus({preventScroll: true});
                } else {
                    this.focusCloseButton();
                }
            }

            this._infoPanelOpener = null;
        }
    }

    /**
     * Updates the expanded state of the info panel and notifies consumers about the change,
     * so they can keep their own toggle buttons (label, aria-expanded) in sync.
     * @param {boolean} expanded
     * @returns {void}
     */
    _setInfoExpanded(expanded) {
        if (this.infoExpanded === expanded) {
            return;
        }

        // Handle focus restoration when the info panel is closing.
        this._manageInfoPanelFocus(expanded);
        this.infoExpanded = expanded;

        const customEvent = new CustomEvent('dbp-modal-info-panel-toggled', {
            detail: {id: this.modalId, expanded: this.infoExpanded},
            bubbles: true,
            composed: true,
        });
        this.dispatchEvent(customEvent);
    }

    static get styles() {
        // language=css
        return css`
            ${commonStyles.getThemeCSS()}
            ${commonStyles.getNativeModalDialogCSS()}
            ${commonStyles.getNativeModalDialogPrintCSS()}
        `;
    }

    render() {
        const i18n = this._i18n;
        const modalContainer = html`
            <div
                class="modal-container ${this.fullHeightLine ? 'modal-container--full-height-line' : ''} ${this.stickyFooter ? 'modal-container--sticky-footer' : ''}">
                <header class="modal-header">
                    <div class="header-top">
                        <slot name="title">
                            <h2 class="modal-title" id="modal-title">${this.title}</h2>
                        </slot>
                        <button
                            title="${i18n.t('dbp-modal.close')}"
                            class="modal-close"
                            aria-label="${i18n.t('dbp-modal.close')}"
                            @click="${() => {
                                this.close();
                            }}">
                            <dbp-icon
                                title="${i18n.t('dbp-modal.close')}"
                                name="close"
                                aria-hidden="true"
                                class="close-icon"></dbp-icon>
                        </button>
                    </div>
                    <div class="header-bottom">
                        <slot name="header"></slot>
                    </div>
                </header>
                <main class="modal-content" id="modal-content">
                    <slot name="content"></slot>
                    ${
                        !this.stickyFooter
                            ? html`
                                  <footer class="modal-footer modal-footer--sticky">
                                      <slot name="footer"></slot>
                                  </footer>
                              `
                            : ''
                    }
                </main>
                ${
                    this.stickyFooter
                        ? html`
                              <footer class="modal-footer">
                                  <slot name="footer"></slot>
                              </footer>
                          `
                        : ''
                }
            </div>
        `;

        return html`
            <dialog
                class="modal ${this.infoPanel && this.infoExpanded ? 'modal--info-expanded' : ''}"
                id="${this.modalId}"
                autofocus
                role="${this.infoPanel ? 'dialog' : 'alertdialog'}"
                aria-describedby="${ifDefined(this.infoPanel ? undefined : 'modal-content')}"
                aria-labelledby="modal-title">
                ${
                    this.infoPanel
                        ? html`
                              <div class="dialog-wrapper">
                                  ${modalContainer}
                                  <div
                                      id="info-panel"
                                      class="info-panel ${this.infoExpanded ? 'info-panel--expanded' : ''}"
                                      ?inert="${!this.infoExpanded}">
                                      <div class="info-panel-content">
                                          <slot name="info-panel"></slot>
                                      </div>
                                  </div>
                              </div>
                          `
                        : modalContainer
                }
            </dialog>
        `;
    }
}
