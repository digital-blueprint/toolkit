import {css, html} from 'lit';
import {createRef, ref} from 'lit/directives/ref.js';
import {classMap} from 'lit/directives/class-map.js';
import {repeat} from 'lit/directives/repeat.js';
import {
    AuthMixin,
    Button,
    Icon,
    IconButton,
    LangMixin,
    Modal,
    MiniSpinner,
    ScopedElementsMixin,
    sendNotification,
} from '@dbp-toolkit/common';
import DBPLitElement from '@dbp-toolkit/common/dbp-lit-element';
import * as commonStyles from '@dbp-toolkit/common/styles';
import {hydra} from '@dbp-toolkit/resource-select';
import {createInstance} from './i18n.js';
import {getAuthorizationManageGrantsDialogCSS} from './styles.js';
import {Notification} from '@dbp-toolkit/notification';
import {AuthorizationSubjectSelect} from './authorization-subject-select.js';
import {
    GRANT_HOLDER_ICONS,
    GRANT_HOLDER_TYPE_ORDER,
    SUBJECT_TYPE_DYNAMIC_USER_GROUP,
    SUBJECT_TYPE_PERSON,
    SUBJECT_TYPE_USER_GROUP,
    deriveGrantHolderIdentity,
    getGrantHolderDisplayName,
    getGrantHolderFields,
    getIriIdentifier,
    toCompactSubject,
} from './grant-holder.js';
import {
    addDraftRoleGrant,
    canAddDraftRole,
    dropGrantedDraftRows,
    dropOrphanedGrantChanges,
    dropUnreachableDraftRows,
    getAvailableRoles,
    getPendingGrantChange,
    hasIncompleteDraftRole,
    isHolderSaveable,
    promoteSavedDraftHolders,
    removeDraftRoleGrant,
    removeGrantFromHolders,
    setPendingGrantChange,
    updateDraftRoleGrant,
} from './grant-drafts.js';
import {
    compareIdentifiers,
    createCollator,
    deleteFromMap,
    getRoleActions,
    getRoleName,
    getRoleNameByIri,
    isGrantChangeable,
    updateInMap,
    getFormName,
} from './utils.js';

/**
 * @typedef {import('./types.js').RoleGrant} RoleGrant
 * @typedef {import('./types.js').GrantHolderSubject} GrantHolderSubject
 * @typedef {import('./types.js').GrantHolder} GrantHolder
 * @typedef {import('./types.js').RoleGrantSelection} RoleGrantSelection
 * @typedef {import('./types.js').DraftRoleGrant} DraftRoleGrant
 * @typedef {import('./types.js').PendingGrantChange} PendingGrantChange
 * @typedef {import('./types.js').DraftGrantHolder} DraftGrantHolder
 * @typedef {import('./types.js').RoleDefinition} RoleDefinition
 * @typedef {import('./types.js').GrantHolderFields} GrantHolderFields
 * @typedef {import('./types.js').GrantHolderIdentity} GrantHolderIdentity
 * @typedef {import('./types.js').ResourceActionGrant} ResourceActionGrant
 * @typedef {import('./types.js').FormalizeForm} FormalizeForm
 * @typedef {import('./types.js').FormalizeFormSubmission} FormalizeFormSubmission
 * @typedef {import('./types.js').GrantCreationResult} GrantCreationResult
 * @typedef {import('./types.js').RoleGrantCreation} RoleGrantCreation
 */

/** Authorization resource type of a single item. */
export const RESOURCE_TYPE_ITEM = 0;
/** Authorization resource type of a group of items. */
export const RESOURCE_TYPE_GROUP = 1;

const RESOURCE_CLASS_FORM = 'DbpRelayFormalizeForm';
const RESOURCE_CLASS_SUBMISSION = 'DbpRelayFormalizeSubmission';

// The kinds of formalize resource the dialog can name in its subtitle. They combine the
// resource class with the resource type, since submissions are managed one by one as well as
// all at once.
const RESOURCE_KIND_FORM = 'form';
const RESOURCE_KIND_SUBMISSION = 'submission';
const RESOURCE_KIND_SUBMISSIONS = 'submissions';

export class AuthorizationManageGrantsDialog extends AuthMixin(
    LangMixin(ScopedElementsMixin(DBPLitElement), createInstance),
) {
    constructor() {
        super();
        this.entryPointUrl = '';
        this.modalTitle = this._i18n.t('auth-manage-dialog.modal-title');
        this.modalDescription = '';
        /** @type {import('lit/directives/ref.js').Ref<Modal>} */
        this.modalRef = createRef();
        /** @type {import('lit/directives/ref.js').Ref<AuthorizationSubjectSelect>} */
        this.subjectSelectorRef = createRef();
        /** @type {import('./authorization-subject-select.js').SubjectResource|null} */
        this.selectedSubject = null;
        this._addingSubject = false;
        /** @type {number} Invalidates subject additions when the dialog state is replaced. */
        this._dialogGeneration = 0;
        this._showCloseConfirmation = false;
        /** @type {HTMLElement|null} Control to refocus when closing is cancelled. */
        this._closeTriggerFocus = null;
        /** @type {import('lit/directives/ref.js').Ref<Button>} */
        this.keepEditingButtonRef = createRef();
        this.resourceClassIdentifier = '';
        this.resourceIdentifier = '';
        this.resourceType = RESOURCE_TYPE_ITEM;
        /** @type {string|null} The compound resource identifier the loaded data belongs to. */
        this._loadedResourceKey = null;
        /** @type {FormalizeForm|null} Form the current resource belongs to. */
        this._resourceForm = null;
        this.roles = new Map();
        /** @type {Map<string, GrantHolder>} */
        this.grantHolders = new Map();
        this.grantHoldersLoading = false;
        this.grantHoldersLoadFailed = false;
        /** @type {Map<string, DraftGrantHolder>} */
        this.draftGrantHolders = new Map();
        /** @type {Map<string, DraftRoleGrant[]>} */
        this.draftRoleGrants = new Map();
        this._nextDraftRoleIdentifier = 0;
        /** @type {Map<string, PendingGrantChange[]>} */
        this.pendingGrantChanges = new Map();
        this._canCreateIndependentGrants = false;
        /** @type {AbortController|null} */
        this._resourceDataController = null;
        /** @type {boolean} Mirrors the expanded state of the modal info panel. */
        this.rolesPanelExpanded = false;
        /** @type {Set<string>} */
        this._savingHolderKeys = new Set();
        this._savingAllRoles = false;
        /** @type {Intl.Collator|null} */
        this._cachedCollator = null;
        /** @type {string|null} Language the cached collator was created for. */
        this._cachedCollatorLang = null;
    }

    static get properties() {
        return {
            ...super.properties,
            entryPointUrl: {type: String, attribute: 'entry-point-url'},
            modalTitle: {type: String, attribute: 'modal-title'},
            modalDescription: {type: String, attribute: 'modal-description'},
            selectedSubject: {state: true},
            _addingSubject: {state: true},
            _showCloseConfirmation: {state: true},
            resourceClassIdentifier: {type: String, attribute: 'resource-class-identifier'},
            resourceIdentifier: {type: String, attribute: 'resource-identifier'},
            resourceType: {type: Number, attribute: 'resource-type'},
            _resourceForm: {state: true},
            roles: {state: true},
            grantHolders: {state: true},
            grantHoldersLoading: {state: true},
            grantHoldersLoadFailed: {state: true},
            draftGrantHolders: {state: true},
            draftRoleGrants: {state: true},
            _canCreateIndependentGrants: {state: true},
            pendingGrantChanges: {state: true},
            rolesPanelExpanded: {state: true},
            _savingHolderKeys: {state: true},
            _savingAllRoles: {state: true},
        };
    }

    static get scopedElements() {
        return {
            'dbp-button': Button,
            'dbp-modal': Modal,
            'dbp-icon': Icon,
            'dbp-icon-button': IconButton,
            'dbp-mini-spinner': MiniSpinner,
            'dbp-authorization-subject-select': AuthorizationSubjectSelect,
            'dbp-notification': Notification,
        };
    }

    updated(changedProperties) {
        super.updated(changedProperties);

        if (changedProperties.has('lang') && !this.hasAttribute('modal-title')) {
            this.modalTitle = this._i18n.t('auth-manage-dialog.modal-title');
        }

        const resourceChanged =
            changedProperties.has('resourceClassIdentifier') ||
            changedProperties.has('resourceIdentifier') ||
            changedProperties.has('resourceType');
        // open() loads the resource itself, so a change applied in the same update is already covered.
        if (
            resourceChanged &&
            this.modalRef.value?.isOpen() &&
            this._getResourceKey() !== this._loadedResourceKey
        ) {
            void this._loadResourceData();
        }
    }

    loginCallback() {
        if (this.modalRef.value?.isOpen()) {
            void this._loadResourceData();
        }
    }

    logoutCallback() {
        this._resetDialogState();
        this.close();
        this._resourceDataController = null;
        this.roles = new Map();
        this.grantHolders = new Map();
        this.pendingGrantChanges = new Map();
    }

    /**
     * Opens the grant management dialog.
     *
     * @returns {void}
     */
    open() {
        this.modalRef.value?.open();
        void this._loadResourceData();
    }

    /**
     * Closes the grant management dialog.
     *
     * @returns {void}
     */
    close() {
        const modal = this.modalRef.value;

        if (modal?.isOpen()) {
            modal.close();
        } else {
            this._resetDialogState();
        }
    }

    _handleModalClosed() {
        this._resetDialogState();
    }

    /**
     * Intercepts every modal close request before unsaved state can be discarded.
     * @param {CustomEvent<{id: string}>} event - Modal close request.
     * @returns {void}
     */
    _handleBeforeModalClose(event) {
        if (!this._showCloseConfirmation && !this._hasUnsavedChanges() && !this._isSaving()) {
            return;
        }

        event.preventDefault();
        if (!this._showCloseConfirmation) {
            let focused = this.ownerDocument.activeElement;
            while (focused?.shadowRoot?.activeElement) {
                focused = focused.shadowRoot.activeElement;
            }
            this._closeTriggerFocus = focused instanceof HTMLElement ? focused : null;
            this._showCloseConfirmation = true;
        }
        void this._focusKeepEditingButton();
    }

    _hasUnsavedChanges() {
        return (
            this.draftGrantHolders.size > 0 ||
            [...this.draftRoleGrants.values()].some((rows) => rows.length > 0) ||
            [...this.pendingGrantChanges.values()].some((changes) => changes.length > 0)
        );
    }

    async _focusKeepEditingButton() {
        await this.updateComplete;
        const button = this.keepEditingButtonRef.value;
        await button?.updateComplete;
        if (this._showCloseConfirmation && this.modalRef.value?.isOpen()) {
            button?.shadowRoot?.querySelector('button')?.focus();
        }
    }

    async _keepEditing() {
        const previousFocus = this._closeTriggerFocus;
        this._showCloseConfirmation = false;
        this._closeTriggerFocus = null;
        await this.updateComplete;
        if (!this.modalRef.value?.isOpen() || this._showCloseConfirmation) {
            return;
        }
        if (previousFocus?.isConnected) {
            previousFocus.focus();
        } else {
            this.modalRef.value.focusCloseButton();
        }
    }

    _discardChangesAndClose() {
        // Discarding drafts cannot undo a save that has already sent API requests.
        if (!this._showCloseConfirmation || this._isSaving()) {
            return;
        }
        this._resetDialogState();
        this.close();
    }

    /**
     * Keeps the roles button label and its aria-expanded state in sync with the info panel.
     * The modal also collapses the panel when it is closed, so no extra reset is needed.
     * @param {CustomEvent<{id: string, expanded: boolean}>} event - The modal toggle event.
     * @returns {void}
     */
    _handleInfoPanelToggled(event) {
        this.rolesPanelExpanded = event.detail.expanded;
    }

    _resetDialogState() {
        this._dialogGeneration += 1;
        this._addingSubject = false;
        this._showCloseConfirmation = false;
        this._closeTriggerFocus = null;
        this._resourceDataController?.abort();
        this._resourceDataController = null;
        this._resourceForm = null;
        this.grantHoldersLoading = false;
        this.grantHoldersLoadFailed = false;
        this.draftGrantHolders = new Map();
        this.draftRoleGrants = new Map();
        this.pendingGrantChanges = new Map();
        this._savingHolderKeys = new Set();
        this._savingAllRoles = false;
        this._nextDraftRoleIdentifier = 0;
        this.selectedSubject = null;
        void this.subjectSelectorRef.value?.reset();
        this._loadedResourceKey = null;
        this._canCreateIndependentGrants = false;
    }

    /**
     * The collator of the current language. Sorting happens on every render, so it is kept
     * until the language changes instead of being rebuilt for every list.
     * @returns {Intl.Collator} Collator comparing names of the current language.
     */
    get _collator() {
        if (this._cachedCollator === null || this._cachedCollatorLang !== this.lang) {
            this._cachedCollator = createCollator(this.lang);
            this._cachedCollatorLang = this.lang;
        }
        return this._cachedCollator;
    }

    /**
     * Returns the access token of the current user.
     * @returns {string} Access token, or an empty string while logged out.
     */
    _getAuthToken() {
        return this.auth?.token ?? '';
    }

    /**
     * Builds the headers shared by all API requests.
     * @param {Record<string, string>} [additionalHeaders] - Headers to add or override.
     * @returns {Record<string, string>} Request headers.
     */
    _getApiHeaders(additionalHeaders = {}) {
        return {
            'Accept-Language': this.lang,
            Authorization: 'Bearer ' + this._getAuthToken(),
            ...additionalHeaders,
        };
    }

    /**
     * Fetches an API collection in the current language.
     * @param {string} url - Absolute collection URL.
     * @param {AbortSignal} [signal] - Request cancellation signal.
     * @returns {Promise<object[]>} Members of the collection.
     */
    async _getCollection(url, signal) {
        return await hydra.getCollection(url, this.lang, () => this._getAuthToken(), {signal});
    }

    /**
     * Builds the collection URL of a compound authorization resource identifier.
     *
     * @param {string} path - API collection path.
     * @returns {string} Absolute collection URL.
     */
    _getResourceCollectionUrl(path) {
        const url = new URL(path, this.entryPointUrl);
        url.searchParams.set('resourceClass', this.resourceClassIdentifier);
        url.searchParams.set('resourceIdentifier', this.resourceIdentifier);
        url.searchParams.set('resourceType', String(this.resourceType));
        return url.href;
    }

    /**
     * Fetches an API item, preserving its translations.
     * @param {string} path - API item IRI.
     * @param {AbortSignal} [signal] - Request cancellation signal.
     * @returns {Promise<object>} API resource.
     */
    async _apiGetItem(path, signal) {
        const response = await fetch(new URL(path, this.entryPointUrl), {
            signal,
            headers: this._getApiHeaders({Accept: 'application/ld+json'}),
        });
        if (!response.ok) {
            throw new Error(response.statusText);
        }
        return await response.json();
    }

    /**
     * Fetches a person by identifier.
     * @param {string} identifier - Person identifier.
     * @param {AbortSignal} [signal] - Request cancellation signal.
     * @returns {Promise<object>} API resource.
     */
    async _apiGetPerson(identifier, signal) {
        return await this._apiGetItem(
            `/base/people/${encodeURIComponent(identifier)}?includeLocal=email`,
            signal,
        );
    }

    /**
     * Fetches a user group by IRI.
     * @param {string} iri - User group IRI.
     * @param {AbortSignal} [signal] - Request cancellation signal.
     * @returns {Promise<object>} API resource.
     */
    async _apiGetUserGroup(iri, signal) {
        return await this._apiGetItem(iri, signal);
    }

    /**
     * Fetches role definitions for the current resource.
     * @param {AbortSignal} [signal] - Request cancellation signal.
     * @returns {Promise<RoleDefinition[]>} Role definitions.
     */
    async _apiGetRoles(signal) {
        const roles = await this._getCollection(
            this._getResourceCollectionUrl('/authorization/roles'),
            signal,
        );
        return /** @type {RoleDefinition[]} */ (roles);
    }

    /**
     * Fetches resource action grants for the current resource.
     * @param {AbortSignal} [signal] - Request cancellation signal.
     * @returns {Promise<ResourceActionGrant[]>} Raw resource action grants.
     */
    async _apiGetResourceActionGrants(signal) {
        const grants = await this._getCollection(
            this._getResourceCollectionUrl('/authorization/resource-action-grants'),
            signal,
        );
        return /** @type {ResourceActionGrant[]} */ (grants);
    }

    /**
     * Fetches dynamic user groups.
     * @param {AbortSignal} [signal] - Request cancellation signal.
     * @returns {Promise<GrantHolderSubject[]>} Dynamic user groups.
     */
    async _apiGetDynamicUserGroups(signal) {
        const groups = await this._getCollection(
            new URL('/authorization/dynamic-user-groups', this.entryPointUrl).href,
            signal,
        );
        return /** @type {GrantHolderSubject[]} */ (groups);
    }

    /**
     * Save subject roles to the API.
     * @param {RoleGrantCreation} grantSelection
     * @param {GrantHolderFields} holderFields
     * @returns {Promise<Response>} response
     */
    async _apiPostResourceActionGrant(grantSelection, holderFields) {
        const roleIdentifier = grantSelection.roleIdentifier;
        const shareable = grantSelection.shareable ?? false;
        const shareOf = grantSelection.shareOf ?? null;

        const payload = {
            resourceClass: this.resourceClassIdentifier,
            resourceIdentifier: this.resourceIdentifier,
            resourceType: this.resourceType,
            role: roleIdentifier,
            shareable: shareable,
            shareOf: shareOf,
            ...holderFields,
        };

        const apiUrl = new URL('/authorization/resource-action-grants', this.entryPointUrl);
        const options = {
            method: 'POST',
            headers: this._getApiHeaders({'Content-Type': 'application/ld+json'}),
            body: JSON.stringify(payload),
        };
        return await fetch(apiUrl, options);
    }

    /**
     * Deletes a resource action grant.
     * @param {string} grantIdentifier
     * @returns {Promise<Response>}
     */
    async _apiDeleteResourceActionGrant(grantIdentifier) {
        const apiUrl = new URL(
            `/authorization/resource-action-grants/${grantIdentifier}`,
            this.entryPointUrl,
        );
        const options = {
            method: 'DELETE',
            headers: this._getApiHeaders({'Content-Type': 'application/ld+json'}),
        };
        return await fetch(apiUrl, options);
    }

    /**
     * The kind of formalize resource the dialog manages. Both the form lookup and the
     * subtitle depend on the combination of resource class and resource type.
     * @returns {string|null} One of the RESOURCE_KIND_* values, or null for another resource.
     */
    _getResourceKind() {
        if (this.resourceClassIdentifier === RESOURCE_CLASS_FORM) {
            return RESOURCE_KIND_FORM;
        }
        if (this.resourceClassIdentifier === RESOURCE_CLASS_SUBMISSION) {
            return this.resourceType === RESOURCE_TYPE_ITEM
                ? RESOURCE_KIND_SUBMISSION
                : RESOURCE_KIND_SUBMISSIONS;
        }
        return null;
    }

    /**
     * Loads the form the current resource belongs to, so the dialog can name it.
     * A submission only references its form, so it takes a second request.
     * @param {AbortSignal} [signal] - Request cancellation signal.
     * @returns {Promise<FormalizeForm|null>} The form, or null when there is none to show.
     */
    async _apiGetResourceForm(signal) {
        const identifier = encodeURIComponent(this.resourceIdentifier);
        switch (this._getResourceKind()) {
            // A form and all submissions of a form are both addressed by the form identifier.
            case RESOURCE_KIND_FORM:
            case RESOURCE_KIND_SUBMISSIONS:
                return /** @type {FormalizeForm} */ (
                    await this._apiGetItem(`/formalize/forms/${identifier}`, signal)
                );
            case RESOURCE_KIND_SUBMISSION: {
                // A single submission only carries the IRI of the form it belongs to.
                const submission = /** @type {FormalizeFormSubmission} */ (
                    await this._apiGetItem(`/formalize/submissions/${identifier}`, signal)
                );
                return submission.form
                    ? /** @type {FormalizeForm} */ (await this._apiGetItem(submission.form, signal))
                    : null;
            }
            default:
                return null;
        }
    }

    /**
     * Loads the roles for the current resource.
     *
     * @param {AbortSignal} [signal] - Cancels requests when the resource changes.
     * @returns {Promise<boolean>} Whether the role definitions were loaded successfully.
     */
    async _loadRoles(signal) {
        if (!this.resourceClassIdentifier || !this.resourceIdentifier) {
            return false;
        }

        try {
            this.roles = new Map();
            // The roles keep all their translations, so a language change only needs a
            // re-render instead of a new request
            const roles = await this._apiGetRoles(signal);
            if (!signal?.aborted) {
                this.roles = new Map(roles.map((role) => [role['@id'], role]));
                return true;
            }
        } catch (error) {
            if (signal?.aborted) {
                return false;
            }
            console.error('Could not load roles', error);
            this.grantHoldersLoadFailed = true;
            this._notifyError('auth-manage-dialog.notifications.could-not-get-roles');
        }
        return false;
    }

    /**
     * Loads role definitions and assigned role grants for the current resource.
     * @returns {Promise<void>}
     */
    async _loadResourceData() {
        this._dialogGeneration += 1;
        this._addingSubject = false;
        this._savingAllRoles = false;
        this._showCloseConfirmation = false;
        this._closeTriggerFocus = null;
        this._resourceDataController?.abort();
        const controller = new AbortController();
        this._resourceDataController = controller;
        this._loadedResourceKey = this._getResourceKey();
        this.grantHoldersLoadFailed = false;
        this._canCreateIndependentGrants = false;

        this.grantHolders = new Map();
        this.draftGrantHolders = new Map();
        this.draftRoleGrants = new Map();
        this.pendingGrantChanges = new Map();
        this._nextDraftRoleIdentifier = 0;

        if (!this.resourceClassIdentifier || !this.resourceIdentifier || !this.isLoggedIn()) {
            this.grantHoldersLoading = false;
            return;
        }
        // The resource type goes straight into the request URL and the grant payload, so a wrong
        // value only shows up as a server-side error.
        if (![RESOURCE_TYPE_ITEM, RESOURCE_TYPE_GROUP].includes(this.resourceType)) {
            console.warn(
                `Unsupported resource type "${this.resourceType}", expected ` +
                    `${RESOURCE_TYPE_ITEM} (item) or ${RESOURCE_TYPE_GROUP} (group)`,
            );
        }

        void this._loadResourceForm(controller.signal);
        this.grantHoldersLoading = true;

        const rolesLoaded = await this._loadRoles(controller.signal);
        if (controller.signal.aborted) {
            return;
        }
        if (!rolesLoaded) {
            this.grantHoldersLoading = false;
            return;
        }
        await this._loadRoleGrantHolders(controller.signal);
    }

    /**
     * Loads the form the current resource belongs to and shows its name in the dialog header.
     * The name is decorative, so a form that cannot be loaded only clears the subtitle.
     * @param {AbortSignal} [signal] - Cancels the request when the resource changes.
     * @returns {Promise<void>}
     */
    async _loadResourceForm(signal) {
        this._resourceForm = null;
        try {
            const form = await this._apiGetResourceForm(signal);
            if (!signal?.aborted) {
                this._resourceForm = form;
            }
        } catch (error) {
            if (!signal?.aborted) {
                console.warn('Could not load the form of the resource', error);
            }
        }
    }

    /**
     * Identifies the resource the dialog currently shows, so the same one is not loaded twice.
     * @returns {string} Compound authorization resource identifier.
     */
    _getResourceKey() {
        return `${this.resourceClassIdentifier}:${this.resourceIdentifier}:${this.resourceType}`;
    }

    /**
     * Reloads the grant holders after a change, so the list shows what the API stores.
     * The reload belongs to the current resource, so closing the dialog or switching the
     * resource discards a response that is still on its way.
     * @returns {Promise<void>}
     */
    async _reloadGrantHolders() {
        const signal = this._resourceDataController?.signal;
        if (signal?.aborted) {
            return;
        }
        await this._loadRoleGrantHolders(signal);
    }

    /**
     * Loads assigned roles grouped by person, user group or dynamic user group.
     * Direct action grants are excluded; individual grant IDs are preserved.
     * @param {AbortSignal} [signal] - Cancels requests when the resource changes.
     * @returns {Promise<void>}
     */
    async _loadRoleGrantHolders(signal) {
        if (
            signal?.aborted ||
            !this.resourceClassIdentifier ||
            !this.resourceIdentifier ||
            !this.isLoggedIn()
        ) {
            return;
        }

        this.grantHoldersLoadFailed = false;
        try {
            const grants = await this._apiGetResourceActionGrants(signal);
            if (signal?.aborted) {
                return;
            }

            const roleDefinitions = new Map(
                [...this.roles].map(([iri, role]) => [
                    iri,
                    {
                        '@id': role['@id'],
                        identifier: role.identifier,
                        roleNames: (role.roleNames ?? []).map(({languageTag, name}) => ({
                            languageTag,
                            name,
                        })),
                    },
                ]),
            );

            // Ownership may come from action grants, which are excluded from the role-only display.
            this._canCreateIndependentGrants = grants.some((grant) =>
                grant.grantedActions.includes('create_grants'),
            );

            const holders = new Map();
            for (const grant of grants) {
                if (!grant['role']) {
                    continue;
                }
                /** @type {GrantHolderIdentity|null} */
                const holderIdentity = deriveGrantHolderIdentity(grant);
                if (holderIdentity === null) {
                    continue;
                }
                // Add new holders
                if (!holders.has(holderIdentity.key)) {
                    holders.set(holderIdentity.key, {
                        ...holderIdentity,
                        subject: null,
                        grants: [],
                    });
                }
                // Add the grant to the holder's list of grants
                holders.get(holderIdentity.key).grants.push(grant);
            }

            // Dynamic groups have no item endpoint, so fetch their collection only once.
            const dynamicGroups = [...holders.values()].some(
                (holder) => holder.type === SUBJECT_TYPE_DYNAMIC_USER_GROUP,
            )
                ? await this._apiGetDynamicUserGroups(signal)
                : [];

            const holderList = [...holders.values()];
            // Fill holders with their subject data and compact grants.
            const subjectResults = await Promise.allSettled(
                holderList.map(async (holder) => {
                    return holder.type === SUBJECT_TYPE_DYNAMIC_USER_GROUP
                        ? dynamicGroups.find((group) => group['identifier'] === holder.identifier)
                        : holder.type === SUBJECT_TYPE_PERSON
                          ? this._apiGetPerson(holder.identifier, signal)
                          : this._apiGetUserGroup(holder.iri, signal);
                }),
            );
            if (!signal?.aborted) {
                const resolvedHolders = holderList.map((holder, index) => {
                    const result = subjectResults[index];
                    // A missing or inaccessible subject must not hide the other grant holders.
                    const subject = result.status === 'fulfilled' ? result.value : undefined;
                    return {
                        key: holder.key,
                        type: holder.type,
                        subject: subject
                            ? toCompactSubject(subject, holder.type)
                            : {identifier: holder.identifier},
                        grants: holder.grants.map((grant) => ({
                            '@id': grant['@id'],
                            identifier: grant.identifier,
                            shareable: grant.shareable,
                            shareOf: grant.shareOf,
                            resourceClass: grant.resourceClass,
                            resourceIdentifier: grant.resourceIdentifier,
                            resourceType: grant.resourceType,
                            grantedActions: grant.grantedActions ?? [],
                            roleDefinition: roleDefinitions.get(grant['role']) ?? {
                                '@id': grant['role'],
                                identifier: getIriIdentifier(grant['role']),
                                roleNames: [],
                            },
                        })),
                    };
                });
                this.grantHolders = this._sortGrantHolders(
                    new Map(resolvedHolders.map((holder) => [holder.key, holder])),
                );
                this.grantHoldersLoadFailed = false;
                this._dropOrphanedGrantChanges();

                // Remove any draft data that is no longer relevant. The rows are checked
                // against the holders the reload found, so this runs before the holders the
                // reload has saved are removed.
                this.draftRoleGrants = dropGrantedDraftRows(
                    this.grantHolders,
                    this.draftRoleGrants,
                );
                this.draftRoleGrants = dropUnreachableDraftRows(
                    this.grantHolders,
                    this.draftGrantHolders,
                    this.draftRoleGrants,
                );
                this.draftGrantHolders = promoteSavedDraftHolders(
                    this.grantHolders,
                    this.draftGrantHolders,
                );
            }
        } catch (error) {
            if (!signal?.aborted) {
                console.error('Could not load role grant holders', error);
                this.grantHoldersLoadFailed = true;
                this._notifyError('auth-manage-dialog.notifications.could-not-get-role-grants');
            }
        } finally {
            if (!signal?.aborted) {
                this.grantHoldersLoading = false;
            }
        }
    }

    /**
     * Determine if the current user can create a grant for the selected role, and if so, which parent grant should be referenced.
     *
     * @param {string|null} selectedRoleIri
     * @returns {GrantCreationResult}
     */
    _resolveGrantCreation(selectedRoleIri) {
        if (!selectedRoleIri) {
            return {mode: 'unavailable'};
        }

        const selectedRole = this.roles.get(selectedRoleIri);
        if (!selectedRole) {
            return {mode: 'unavailable'};
        }

        // Resource owners can create grants without referencing a shareOf parent.
        if (this._canCreateIndependentGrants) {
            return {mode: 'independent'};
        }

        const requiredActions = selectedRole.roleActions.map((action) => {
            return {
                action: action?.availableResourceClassAction?.action,
                resourceClass: action?.availableResourceClassAction?.resourceClass,
                actionType: action?.availableResourceClassAction?.actionType,
            };
        });
        if (requiredActions.length === 0) {
            return {mode: 'unavailable'};
        }

        /** @type {RoleGrant[]} */
        let shareableGrants = [];
        /** @type {RoleGrant[]} */
        let independentGrants = [];
        /** @type {RoleGrant[]} */
        let exactMatch = [];

        [...this.grantHolders.entries()].forEach(([_, holder]) => {
            // Check each grant of the holder to see if it has the required actions for the selected role
            holder.grants.forEach((grant) => {
                if (grant.grantedActions.includes('create_grants')) {
                    independentGrants.push(grant);
                }
                if (grant.grantedActions.includes('share')) {
                    // Check if the current role has all the required actions for the selected role
                    const currentRoleActions =
                        this.roles.get(grant.roleDefinition['@id'])?.roleActions.map((action) => {
                            return {
                                action: action?.availableResourceClassAction?.action,
                                resourceClass: action?.availableResourceClassAction?.resourceClass,
                                actionType: action?.availableResourceClassAction?.actionType,
                            };
                        }) ?? [];
                    const coversRequiredActions = requiredActions.every((requiredAction) =>
                        currentRoleActions.some(
                            (parentAction) =>
                                parentAction.resourceClass === requiredAction.resourceClass &&
                                parentAction.actionType === requiredAction.actionType &&
                                parentAction.action === requiredAction.action,
                        ),
                    );
                    if (!coversRequiredActions) {
                        return;
                    }
                    // Check  resource class + action type compatibility.
                    if (
                        grant.resourceClass !== this.resourceClassIdentifier ||
                        grant.resourceType !== this.resourceType ||
                        grant.resourceIdentifier !== this.resourceIdentifier
                    ) {
                        return;
                    }

                    // If we reach this point, it means the current role has all the required actions
                    shareableGrants.push(grant);

                    // Exact match.
                    if (grant.roleDefinition.identifier === selectedRole.identifier) {
                        exactMatch.push(grant);
                        return;
                    }
                }
            });
        });

        if (independentGrants.length > 0) {
            return {mode: 'independent'};
        }

        if (exactMatch.length > 0) {
            exactMatch.sort((a, b) => {
                return a['@id'].localeCompare(b['@id']);
            });
            return {mode: 'shared', shareOf: exactMatch[0]['@id']};
        }

        if (shareableGrants.length > 0) {
            // We have to choose the weakest role to share
            let roleStrength = new Map();
            shareableGrants.forEach((grant) => {
                const role = this.roles.get(grant.roleDefinition['@id']);
                roleStrength.set(role.identifier, role.roleActions.length);
            });
            // Sort the grants by the strength of the roles
            shareableGrants.sort((a, b) => {
                const roleA = this.roles.get(a.roleDefinition['@id']);
                const roleB = this.roles.get(b.roleDefinition['@id']);
                const strengthDifference =
                    roleStrength.get(roleA.identifier) - roleStrength.get(roleB.identifier);
                // If the strength is the same, sort by role IRI to have a consistent order
                return strengthDifference || a['@id'].localeCompare(b['@id']);
            });

            // Return the weakest role to share
            return {mode: 'shared', shareOf: shareableGrants[0]['@id']};
        }

        return {mode: 'unavailable'};
    }

    /**
     * Adds the selected subject as a new grant holder.
     * @returns {Promise<void>}
     */
    async handleAddPersonButtonClick() {
        if (this._addingSubject || this._savingAllRoles) {
            return;
        }

        const subjectSelector = this.subjectSelectorRef.value;
        const selectedSubject = this.selectedSubject;

        if (!subjectSelector || !selectedSubject) {
            console.warn('No subject selector or selected subject available.');
            return;
        }

        const holderFields = subjectSelector.getGrantHolder(selectedSubject);
        const selectedHolderIdentity = deriveGrantHolderIdentity(holderFields);
        if (
            !holderFields ||
            !selectedHolderIdentity ||
            ![
                SUBJECT_TYPE_DYNAMIC_USER_GROUP,
                SUBJECT_TYPE_PERSON,
                SUBJECT_TYPE_USER_GROUP,
            ].includes(selectedHolderIdentity.type)
        ) {
            this._notifyError('auth-manage-dialog.notifications.unsupported-subject-type');
            return;
        }

        const generation = this._dialogGeneration;
        this._addingSubject = true;
        try {
            // Subject already exists in the grant holders list.
            if (
                this.grantHolders.has(selectedHolderIdentity.key) ||
                this.draftGrantHolders.has(selectedHolderIdentity.key)
            ) {
                // Scroll to the existing holder and highlight it.
                // A holder key contains a colon, which has to be escaped in the selector only
                const existingHolderElement = this._(
                    `#grant-holder-${CSS.escape(selectedHolderIdentity.key)}`,
                );
                if (existingHolderElement) {
                    void this._scrollToAndHighlightExistingHolder(existingHolderElement);
                }
                this._notify('auth-manage-dialog.notifications.subject-already-added', 'warning');
            } else {
                // Add the new subject to the draft grant holders list.
                let subject = toCompactSubject(selectedSubject, selectedHolderIdentity.type);

                // Get the email address of the person
                if (selectedHolderIdentity.type === SUBJECT_TYPE_PERSON) {
                    try {
                        const person = /** @type {GrantHolderSubject} */ (
                            await this._apiGetPerson(subject.identifier)
                        );
                        subject = {...subject, localData: {email: person.localData?.email ?? null}};
                    } catch (error) {
                        console.warn('Could not fetch person data', error);
                    }
                }

                // A closed or reloaded dialog must not receive an old lookup's draft.
                if (generation !== this._dialogGeneration) {
                    return;
                }

                const draftHolder = {
                    key: selectedHolderIdentity.key,
                    type: selectedHolderIdentity.type,
                    subject,
                    holderFields,
                    grants: [],
                };
                this.draftGrantHolders = updateInMap(
                    this.draftGrantHolders,
                    selectedHolderIdentity.key,
                    draftHolder,
                );
                this.handleAddRoleButtonClick(selectedHolderIdentity.key);
            }

            // Reset the resource selector before allowing another addition.
            await subjectSelector.reset();
        } finally {
            // An old addition must not unlock the controls of a newer one.
            if (generation === this._dialogGeneration) {
                this._addingSubject = false;
            }
        }
    }

    /**
     * Adds an empty draft role row to a grant holder.
     * @param {string} holderKey - Key of an existing or draft grant holder.
     * @returns {void}
     */
    handleAddRoleButtonClick(holderKey) {
        // Adding a subject adds its first role row without going through the button.
        if (this._isAddRoleDisabled(holderKey)) {
            return;
        }

        this._nextDraftRoleIdentifier += 1;
        this.draftRoleGrants = addDraftRoleGrant(
            this.draftRoleGrants,
            holderKey,
            `draft-role-${this._nextDraftRoleIdentifier}`,
        );
    }

    /**
     * Removes one unsaved role row.
     * @param {string} holderKey - Key of the draft role's holder.
     * @param {string} clientIdentifier - Client-side draft role identifier.
     * @returns {void}
     */
    handleDeleteDraftRoleButtonClick(holderKey, clientIdentifier) {
        if (this._isHolderEditingDisabled(holderKey)) return;
        const remainingDrafts = removeDraftRoleGrant(
            this.draftRoleGrants,
            this.draftGrantHolders,
            holderKey,
            clientIdentifier,
        );
        this.draftRoleGrants = remainingDrafts.draftRoleGrants;
        this.draftGrantHolders = remainingDrafts.draftGrantHolders;
    }

    /**
     * Save all pending changes and draft roles of a specific holder.
     * Refreshes the grant holders after saving, so the UI reflects the changes.
     * @param {string} holderKey - The key of the holder.
     * @returns {Promise<void>}
     */
    async handleSaveHolderRolesButtonClick(holderKey) {
        const draftRoles = this.draftRoleGrants.get(holderKey) ?? [];
        const pendingChanges = this.pendingGrantChanges.get(holderKey) ?? [];
        // Nothing to save, or a previous click of the same button is still running.
        if (this._isSaveDisabled(holderKey)) {
            return;
        }

        /** @type {GrantHolder|DraftGrantHolder|undefined} */
        const holder = this.grantHolders.get(holderKey) ?? this.draftGrantHolders.get(holderKey);
        if (!holder) {
            console.warn('No holder found for key', holderKey);
            return;
        }

        // Marks the holder as saving, so the save button is disabled until the requests finished.
        this._savingHolderKeys = new Set(this._savingHolderKeys).add(holderKey);

        try {
            await this._saveHolderRoles(holder, pendingChanges, draftRoles);
            // Reload the grant holders to reflect the changes in the UI.
            await this._reloadGrantHolders();
        } finally {
            const savingHolderKeys = new Set(this._savingHolderKeys);
            savingHolderKeys.delete(holderKey);
            this._savingHolderKeys = savingHolderKeys;
        }
    }

    /**
     * Saves captured pending work without managing locks or reloading.
     * @param {GrantHolder|DraftGrantHolder} holder - Holder whose roles are being saved.
     * @param {PendingGrantChange[]} pendingChanges - Pending edits and deletions.
     * @param {DraftRoleGrant[]} draftRoles - New role rows.
     * @returns {Promise<void>}
     */
    async _saveHolderRoles(holder, pendingChanges, draftRoles) {
        const holderKey = holder.key;
        const generation = this._dialogGeneration;
        const failedChanges = await this._applyPendingGrantChanges(holder, pendingChanges);
        if (generation !== this._dialogGeneration) return;
        const failedDrafts = await this._createDraftRoleGrants(holder, draftRoles);
        if (generation !== this._dialogGeneration) return;

        // Rows that could not be saved stay in the list, so the user can retry them.
        this.pendingGrantChanges = failedChanges.length
            ? updateInMap(this.pendingGrantChanges, holderKey, failedChanges)
            : deleteFromMap(this.pendingGrantChanges, holderKey);
        this.draftRoleGrants = failedDrafts.length
            ? updateInMap(this.draftRoleGrants, holderKey, failedDrafts)
            : deleteFromMap(this.draftRoleGrants, holderKey);
        // Keep failed drafts reachable when this save deleted the holder's last grant.
        if (this.grantHolders.get(holderKey)?.grants.length === 0) {
            if (failedDrafts.length) {
                this.draftGrantHolders = updateInMap(this.draftGrantHolders, holderKey, {
                    ...holder,
                    grants: [],
                    holderFields: getGrantHolderFields(holder),
                });
            }
            this.grantHolders = deleteFromMap(this.grantHolders, holderKey);
        }
    }

    /**
     * Toggles deletion of a saved grant without sending an API request.
     * @param {string} holderKey - Key of the grant's holder.
     * @param {RoleGrant} grant - Saved grant to mark or restore.
     * @returns {void}
     */
    handleDeleteRoleButtonClick(holderKey, grant) {
        if (!isGrantChangeable(grant) || this._isHolderEditingDisabled(holderKey)) {
            return;
        }
        this._updatePendingGrantChange(holderKey, grant, {
            markedToDelete: !this._getPendingGrantChange(holderKey, grant.identifier)
                ?.markedToDelete,
        });
    }

    /**
     * Handles the change event of the role selector of a saved grant.
     * @param {Event} event - The change event.
     * @param {string} holderKey - Key of the holder the grant belongs to.
     * @param {RoleGrant} grant - Saved grant whose role selector changed.
     * @returns {void}
     */
    handleRoleSelectChange(event, holderKey, grant) {
        const roleIdentifier = /** @type {HTMLSelectElement} */ (event.target).value;
        this._updatePendingGrantChange(holderKey, grant, {roleIdentifier: roleIdentifier});
    }

    /**
     * Handles the change event of the shareable checkbox of a saved grant.
     * @param {Event} event - The change event.
     * @param {string} holderKey - Key of the holder the grant belongs to.
     * @param {RoleGrant} grant - Saved grant whose shareable state changed.
     * @returns {void}
     */
    handleGrantShareableChange(event, holderKey, grant) {
        const shareable = /** @type {HTMLInputElement} */ (event.target).checked;
        this._updatePendingGrantChange(holderKey, grant, {shareable: shareable});
    }

    /**
     * Toggles the visibility of the roles panel.
     * @returns {void}
     */
    handleShowRolesButtonClick() {
        this.modalRef.value?.toggleInfoPanel();
    }

    /**
     * Store the selected subject.
     * @param {CustomEvent<{object: import('./authorization-subject-select.js').SubjectResource|null}>} event - The ResourceSelect change event.
     * @returns {void}
     */
    handleSubjectSelectChange(event) {
        if (this._savingAllRoles) return;
        this.selectedSubject = event.detail.object;
    }

    /**
     * Handles the change event of the role selector for a draft role.
     * @param {Event} event - The change event.
     * @param {DraftRoleGrant} grant - The draft grant.
     * @param {string} holderKey - Key of the grant's holder.
     * @returns {void}
     */
    handleDraftRoleSelectChange(event, grant, holderKey) {
        if (this._isHolderEditingDisabled(holderKey)) return;
        const roleIdentifier = /** @type {HTMLSelectElement} */ (event.target).value;
        this._updateDraftRole(holderKey, grant.clientIdentifier, {
            roleIdentifier: roleIdentifier || null,
        });
    }

    /**
     * Handles the change event of the shareable checkbox for a draft role.
     * @param {Event} event - The change event.
     * @param {DraftRoleGrant} grant - The draft grant.
     * @param {string} holderKey - Key of the grant's holder.
     * @returns {void}
     */
    handleDraftShareableChange(event, grant, holderKey) {
        if (this._isHolderEditingDisabled(holderKey)) return;
        this._updateDraftRole(holderKey, grant.clientIdentifier, {
            shareable: /** @type {HTMLInputElement} */ (event.target).checked,
        });
    }

    /**
     * Save all pending roles and draft-roles for all holders.
     * @returns {Promise<void>}
     */
    async handleSaveAllRolesButtonClick() {
        if (this._isSaveAllDisabled()) return;

        const generation = this._dialogGeneration;
        const batch = this._getPendingHolderKeys().map((holderKey) => ({
            holder: this.grantHolders.get(holderKey) ?? this.draftGrantHolders.get(holderKey),
            pendingChanges: [...(this.pendingGrantChanges.get(holderKey) ?? [])],
            draftRoles: [...(this.draftRoleGrants.get(holderKey) ?? [])],
        }));
        this._savingAllRoles = true;
        try {
            for (const {holder, pendingChanges, draftRoles} of batch) {
                if (generation !== this._dialogGeneration) return;
                if (!holder) continue;
                try {
                    await this._saveHolderRoles(holder, pendingChanges, draftRoles);
                } catch (error) {
                    // An unexpected holder failure must not prevent saving the rest of the batch.
                    console.error('Could not save holder roles', holder.key, error);
                    this._notifyError('auth-manage-dialog.notifications.could-not-save-holder', {
                        holderName: getGrantHolderDisplayName(holder.subject),
                    });
                }
            }
            if (generation === this._dialogGeneration) {
                await this._reloadGrantHolders();
            }
        } finally {
            // An old batch must not unlock a dialog that has since been reset.
            if (generation === this._dialogGeneration) {
                this._savingAllRoles = false;
            }
        }
    }

    /** @returns {boolean} Whether any individual or batch save is running. */
    _isSaving() {
        return this._savingAllRoles || this._savingHolderKeys.size > 0;
    }

    /**
     * @param {string} holderKey - Key of the holder being edited.
     * @returns {boolean} Whether editing this holder is blocked by a save.
     */
    _isHolderEditingDisabled(holderKey) {
        return this._savingAllRoles || this._savingHolderKeys.has(holderKey);
    }

    /** @returns {string[]} Rendered holders with pending edits, deletions, or new roles. */
    _getPendingHolderKeys() {
        return [
            ...new Set([...this.pendingGrantChanges.keys(), ...this.draftRoleGrants.keys()]),
        ].filter(
            (holderKey) =>
                (this.grantHolders.has(holderKey) || this.draftGrantHolders.has(holderKey)) &&
                ((this.pendingGrantChanges.get(holderKey)?.length ?? 0) > 0 ||
                    (this.draftRoleGrants.get(holderKey)?.length ?? 0) > 0),
        );
    }

    /** @returns {boolean} Whether Save All is blocked by pending work or running operations. */
    _isSaveAllDisabled() {
        return (
            this._isSaving() ||
            this._addingSubject ||
            this._getPendingHolderKeys().length === 0 ||
            [...this.draftRoleGrants.values()].some((rows) =>
                rows.some((row) => !row.roleIdentifier),
            )
        );
    }

    /** @returns {string} Translated explanation of the Save All button's disabled state. */
    _getSaveAllRolesButtonTitle() {
        if (this._isSaving())
            return this._i18n.t('auth-manage-dialog.buttons.save-all-saving-title');
        if (this._addingSubject)
            return this._i18n.t('auth-manage-dialog.buttons.save-all-adding-subject-title');
        if (
            [...this.draftRoleGrants.values()].some((rows) =>
                rows.some((row) => !row.roleIdentifier),
            )
        ) {
            return this._i18n.t('auth-manage-dialog.buttons.save-all-select-role-title');
        }
        return this._getPendingHolderKeys().length === 0
            ? this._i18n.t('auth-manage-dialog.buttons.save-holder-roles-button-disabled-title')
            : '';
    }

    /**
     * Returns the roles that can still be assigned to a holder, excluding roles already
     * assigned and roles selected by other draft rows of the same holder.
     * @param {string} holderKey - Key of an existing or draft grant holder.
     * @param {string|null} [currentDraftIdentifier] - Client identifier of the draft row being
     *     rendered, so its own selection is not filtered out.
     * @param {string|null} [currentGrantIdentifier] - Identifier of the grant being rendered, so its own selection is not filtered out.
     * @returns {RoleDefinition[]} Available role definitions.
     */
    _getAvailableRolesForHolder(
        holderKey,
        currentDraftIdentifier = null,
        currentGrantIdentifier = null,
    ) {
        return getAvailableRoles({
            roles: this.roles,
            grantHolders: this.grantHolders,
            draftRoleGrants: this.draftRoleGrants,
            pendingGrantChanges: this.pendingGrantChanges,
            holderKey: holderKey,
            currentDraftIdentifier: currentDraftIdentifier,
            currentGrantIdentifier: currentGrantIdentifier,
        }).filter((role) => this._resolveGrantCreation(role['@id']).mode !== 'unavailable');
    }

    /**
     * Returns the unsaved change of a saved grant, if there is one.
     * @param {string} holderKey - Key of the grant's holder.
     * @param {string} grantIdentifier - Identifier of the saved grant.
     * @returns {PendingGrantChange|null} The pending change, or null when the grant is unchanged.
     */
    _getPendingGrantChange(holderKey, grantIdentifier) {
        return getPendingGrantChange(this.pendingGrantChanges, holderKey, grantIdentifier);
    }

    /**
     * Removes the unsaved changes that no longer belong to a saved grant, so a reload cannot
     * leave changes behind that can never be applied.
     * @returns {void}
     */
    _dropOrphanedGrantChanges() {
        this.pendingGrantChanges = dropOrphanedGrantChanges(
            this.pendingGrantChanges,
            this.grantHolders,
        );
    }

    /**
     * Updates one draft role and assigns a new map so Lit rerenders it.
     * @param {string} holderKey - Key of the draft role's holder.
     * @param {string} clientIdentifier - Client-side draft role identifier.
     * @param {Partial<DraftRoleGrant>} changes - Draft role properties to update.
     * @returns {void}
     */
    _updateDraftRole(holderKey, clientIdentifier, changes) {
        this.draftRoleGrants = updateDraftRoleGrant(
            this.draftRoleGrants,
            holderKey,
            clientIdentifier,
            changes,
        );
    }

    /**
     * Records an unsaved change of a saved grant and assigns a new map so Lit rerenders it.
     * The change is dropped again as soon as it matches the saved grant, so reverting a
     * selection also disables the save button again.
     * @param {string} holderKey - Key of the holder the grant belongs to.
     * @param {RoleGrant} grant - Saved grant that was changed.
     * @param {{roleIdentifier?: string, shareable?: boolean, markedToDelete?: boolean}} changes - Changed values.
     * @returns {void}
     */
    _updatePendingGrantChange(holderKey, grant, changes) {
        if (
            this._isHolderEditingDisabled(holderKey) ||
            (!('markedToDelete' in changes) &&
                this._getPendingGrantChange(holderKey, grant.identifier)?.markedToDelete)
        ) {
            return;
        }
        this.pendingGrantChanges = setPendingGrantChange(
            this.pendingGrantChanges,
            holderKey,
            grant,
            changes,
        );
    }

    /**
     * Returns the active vertical scroll container, or null when neither overflows.
     * The modal changes its scroll container with viewport width changes.
     * @returns {HTMLElement|null}
     */
    _getHolderScrollContainer() {
        const candidates = [this._('.grants-list-container'), this.modalRef.value?.modalDialog];

        for (const element of candidates) {
            if (!element) {
                continue;
            }

            const {overflowY} = getComputedStyle(element);
            const allowsScrolling = ['auto', 'scroll'].includes(overflowY);
            const hasOverflow = element.scrollHeight > element.clientHeight;
            if (allowsScrolling && hasOverflow) {
                return element;
            }
        }

        return null;
    }

    /**
     * Scrolls to an existing grant holder and highlights it after scrolling finishes.
     * @param {HTMLElement} holderElement - Existing grant holder section.
     * @returns {Promise<void>}
     */
    async _scrollToAndHighlightExistingHolder(holderElement) {
        const scrollContainer = this._getHolderScrollContainer();
        let targetScrollTop = 0;
        let needsScrolling = false;
        if (scrollContainer) {
            const containerRect = scrollContainer.getBoundingClientRect();
            const holderRect = holderElement.getBoundingClientRect();
            const centerOffset =
                holderRect.top +
                holderRect.height / 2 -
                (containerRect.top + containerRect.height / 2);
            const maximumScrollTop = scrollContainer.scrollHeight - scrollContainer.clientHeight;
            targetScrollTop = Math.max(
                0,
                Math.min(scrollContainer.scrollTop + centerOffset, maximumScrollTop),
            );
            needsScrolling = Math.abs(targetScrollTop - scrollContainer.scrollTop) > 1;
        }

        if (scrollContainer && needsScrolling) {
            let resolveScrollEnd = () => {};
            const scrollEnd = new Promise((resolve) => {
                resolveScrollEnd = () => resolve(undefined);
            });
            const handleScrollEnd = () => resolveScrollEnd();
            scrollContainer.addEventListener('scrollend', handleScrollEnd, {once: true});
            // Bound the fallback wait when no scrollend event is emitted.
            const scrollEndTimeout = setTimeout(handleScrollEnd, 1500);

            try {
                const scrollResult = /** @type {Promise<{interrupted: boolean}>|undefined} */ (
                    /** @type {unknown} */ (
                        scrollContainer.scrollTo({
                            top: targetScrollTop,
                            behavior: 'smooth',
                        })
                    )
                );

                // Use scrollend in browsers where scrollTo does not return a promise (Firefox, Safari).
                if (scrollResult instanceof Promise) {
                    const {interrupted} = await scrollResult;
                    if (interrupted) {
                        return;
                    }
                } else {
                    await scrollEnd;
                }
            } finally {
                clearTimeout(scrollEndTimeout);
                scrollContainer.removeEventListener('scrollend', handleScrollEnd);
            }
        }

        if (!holderElement.isConnected) {
            return;
        }

        holderElement.classList.remove('highlighted');
        requestAnimationFrame(() => {
            if (!holderElement.isConnected) {
                return;
            }
            holderElement.addEventListener(
                'animationend',
                () => holderElement.classList.remove('highlighted'),
                {once: true},
            );
            holderElement.classList.add('highlighted');
        });
    }

    /**
     * Sorts grant holders by type—people, user groups, then dynamic groups—and by display name
     * within each type.
     * @param {Map<string, GrantHolder>} grantHolders - Grant holders keyed by their holder key.
     * @returns {Map<string, GrantHolder>} A new map in display order.
     */
    _sortGrantHolders(grantHolders) {
        const sortedEntries = [...grantHolders.entries()].sort(([, left], [, right]) => {
            const typeDifference =
                GRANT_HOLDER_TYPE_ORDER.indexOf(left.type) -
                GRANT_HOLDER_TYPE_ORDER.indexOf(right.type);
            return (
                typeDifference ||
                this._collator.compare(
                    getGrantHolderDisplayName(left.subject),
                    getGrantHolderDisplayName(right.subject),
                ) ||
                compareIdentifiers(left.key, right.key)
            );
        });
        return new Map(sortedEntries);
    }

    /**
     * Determines if the save button for a specific holder should be disabled.
     * @param {string} holderKey - The key of the holder.
     * @returns {boolean} Returns true if the save button for the holder should be disabled, false otherwise.
     */
    _isSaveDisabled(holderKey) {
        // Disable the save button if the holder is currently being saved
        if (this._isHolderEditingDisabled(holderKey)) return true;

        return !isHolderSaveable(this.draftRoleGrants, this.pendingGrantChanges, holderKey);
    }

    /**
     * Determines if the "Add Role" button for a specific holder should be disabled.
     * @param {string} holderKey - Key of an existing or draft grant holder.
     * @returns {boolean} Whether the "Add Role" button should be disabled.
     */
    _isAddRoleDisabled(holderKey) {
        if (this._isHolderEditingDisabled(holderKey)) return true;
        return !canAddDraftRole({
            roles: this.roles,
            grantHolders: this.grantHolders,
            draftRoleGrants: this.draftRoleGrants,
            pendingGrantChanges: this.pendingGrantChanges,
            holderKey: holderKey,
        });
    }

    /**
     * Whether a holder has a draft role row with no role selected yet. Such a row blocks adding
     * another row and blocks saving the holder.
     * @param {string} holderKey - Key of an existing or draft grant holder.
     * @returns {boolean} Whether a draft row is still incomplete.
     */
    _hasIncompleteDraftRole(holderKey) {
        return hasIncompleteDraftRole(this.draftRoleGrants, holderKey);
    }

    /**
     * Creates the grants of the unsaved role rows of a holder.
     * @param {GrantHolder|DraftGrantHolder} holder - Holder the roles belong to.
     * @param {DraftRoleGrant[]} draftRoles - Unsaved role rows to create.
     * @returns {Promise<DraftRoleGrant[]>} The rows that could not be created.
     */
    async _createDraftRoleGrants(holder, draftRoles) {
        const generation = this._dialogGeneration;
        const holderFields = getGrantHolderFields(holder);
        const holderName = getGrantHolderDisplayName(holder.subject);
        /** @type {DraftRoleGrant[]} */
        const failedDrafts = [];

        for (const draftRole of draftRoles) {
            if (!draftRole.roleIdentifier) {
                console.warn('Draft role has no roleIdentifier', draftRole);
                continue;
            }
            const roleName = getRoleNameByIri(this.roles, draftRole.roleIdentifier, this.lang);

            const created = await this._createRoleGrant(draftRole, holderFields);
            if (generation !== this._dialogGeneration) return failedDrafts;
            if (created) {
                this._notifySuccess('auth-manage-dialog.notifications.role-saved-successfully', {
                    roleName: roleName,
                    holderName: holderName,
                });
            } else {
                failedDrafts.push(draftRole);
                this._notifyError('auth-manage-dialog.notifications.could-not-save-role', {
                    roleName: roleName,
                    holderName: holderName,
                });
            }
        }

        return failedDrafts;
    }

    /**
     * Applies pending deletions and edits of a holder's saved grants. For edits, the new grant
     * is created first and the grant it replaces is deleted afterwards.
     * @param {GrantHolder|DraftGrantHolder} holder - Holder the grants belong to.
     * @param {PendingGrantChange[]} pendingChanges - Unsaved changes to apply.
     * @returns {Promise<PendingGrantChange[]>} The changes that could not be applied.
     */
    async _applyPendingGrantChanges(holder, pendingChanges) {
        const generation = this._dialogGeneration;
        const holderFields = getGrantHolderFields(holder);
        const holderName = getGrantHolderDisplayName(holder.subject);
        /** @type {PendingGrantChange[]} */
        const failedChanges = [];

        for (const pendingChange of pendingChanges) {
            const replacedGrant = holder.grants.find(
                (grant) => grant.identifier === pendingChange.grantIdentifier,
            );
            // The grant disappeared since the last reload, so there is nothing left to change.
            if (!replacedGrant) {
                console.warn('No grant found for pending change', pendingChange);
                continue;
            }
            const oldRoleName = getRoleName(replacedGrant.roleDefinition, this.lang);
            if (pendingChange.markedToDelete) {
                const messageValues = {roleName: oldRoleName, holderName: holderName};
                const deleted = await this._deleteRoleGrant(replacedGrant.identifier);
                if (generation !== this._dialogGeneration) return failedChanges;
                if (deleted) {
                    // Reflect confirmed deletions even if the subsequent reload fails.
                    this.grantHolders = removeGrantFromHolders(
                        this.grantHolders,
                        replacedGrant.identifier,
                        this.draftRoleGrants,
                    );
                    this._notifySuccess(
                        'auth-manage-dialog.notifications.role-deleted-successfully',
                        messageValues,
                    );
                } else {
                    failedChanges.push(pendingChange);
                    this._notifyError(
                        'auth-manage-dialog.notifications.could-not-delete-role',
                        messageValues,
                    );
                }
                continue;
            }
            const roleName = getRoleNameByIri(this.roles, pendingChange.roleIdentifier, this.lang);
            // Only the shareable state changed, so the role is updated instead of replaced.
            const keepsRole = pendingChange.roleIdentifier === replacedGrant.roleDefinition['@id'];
            const messageValues = {
                oldRoleName: oldRoleName,
                roleName: roleName,
                holderName: holderName,
            };

            const created = await this._createRoleGrant(pendingChange, holderFields);
            if (generation !== this._dialogGeneration) return failedChanges;
            if (!created) {
                failedChanges.push(pendingChange);
                if (keepsRole) {
                    this._notifyError(
                        'auth-manage-dialog.notifications.could-not-update-role',
                        messageValues,
                    );
                } else {
                    this._notifyError(
                        'auth-manage-dialog.notifications.could-not-change-role',
                        messageValues,
                    );
                }
                continue;
            }

            const deleted = await this._deleteRoleGrant(replacedGrant.identifier);
            if (generation !== this._dialogGeneration) return failedChanges;
            if (deleted) {
                if (keepsRole) {
                    this._notifySuccess(
                        'auth-manage-dialog.notifications.role-updated-successfully',
                        messageValues,
                    );
                } else {
                    this._notifySuccess(
                        'auth-manage-dialog.notifications.role-changed-successfully',
                        messageValues,
                    );
                }
            } else {
                // The new grant exists, so retrying the change would create it a second time.
                // The old role stays assigned until the user deletes it.
                this._notifyError(
                    'auth-manage-dialog.notifications.could-not-delete-replaced-role',
                    {oldRoleName: oldRoleName, holderName: holderName},
                );
            }
        }

        return failedChanges;
    }

    /**
     * Creates one grant for a holder.
     * @param {RoleGrantSelection} grantSelection - Role and shareable state to create.
     * @param {GrantHolderFields} holderFields - Fields
     *     addressing the holder of the grant.
     * @returns {Promise<boolean>} Whether the grant was created.
     */
    async _createRoleGrant(grantSelection, holderFields) {
        try {
            // Filter out roles that the holder can't receive.
            const creation = this._resolveGrantCreation(grantSelection.roleIdentifier);

            if (creation.mode === 'unavailable') {
                return false;
            }

            const selection = {
                ...grantSelection,
                shareOf: creation.mode === 'shared' ? creation.shareOf : null,
            };

            const response = await this._apiPostResourceActionGrant(selection, holderFields);
            return response.ok;
        } catch (error) {
            console.error('Could not create role grant', grantSelection, error);
            return false;
        }
    }

    /**
     * Deletes one grant.
     * @param {string} grantIdentifier - Identifier of the grant to delete.
     * @returns {Promise<boolean>} Whether the grant was deleted.
     */
    async _deleteRoleGrant(grantIdentifier) {
        try {
            const response = await this._apiDeleteResourceActionGrant(grantIdentifier);
            return response.ok;
        } catch (error) {
            console.error('Could not delete role grant', grantIdentifier, error);
            return false;
        }
    }

    /**
     * Shows a success notification in the dialog.
     * @param {string} bodyKey - Translation key of the message.
     * @param {string} type - Type of the notification, e.g., 'success', 'warning', 'danger'.
     * @param {Record<string, string>} [values] - Interpolation values of the message.
     * @returns {void}
     */
    _notify(bodyKey, type, values = {}) {
        const titleKey = `auth-manage-dialog.notifications.${type}-title`;
        sendNotification({
            summary: this._i18n.t(titleKey),
            body: this._i18n.t(bodyKey, values),
            type: type,
            targetNotificationId: 'auth-manage-dialog-notification',
            timeout: type === 'danger' ? 0 : 5,
        });
    }

    /**
     * Shows a success notification in the dialog.
     * @param {string} bodyKey - Translation key of the message.
     * @param {Record<string, string>} [values] - Interpolation values of the message.
     * @returns {void}
     */
    _notifySuccess(bodyKey, values = {}) {
        sendNotification({
            summary: this._i18n.t('auth-manage-dialog.notifications.success-title'),
            body: this._i18n.t(bodyKey, values),
            type: 'success',
            targetNotificationId: 'auth-manage-dialog-notification',
            timeout: 5,
        });
    }

    /**
     * Shows a warning notification in the dialog.
     * @param {string} bodyKey - Translation key of the message.
     * @param {Record<string, string>} [values] - Interpolation values of the message.
     * @returns {void}
     */
    _notifyWarning(bodyKey, values = {}) {
        sendNotification({
            summary: this._i18n.t('auth-manage-dialog.notifications.warning-title'),
            body: this._i18n.t(bodyKey, values),
            type: 'warning',
            targetNotificationId: 'auth-manage-dialog-notification',
            timeout: 5,
        });
    }

    /**
     * Shows an error notification in the dialog. Error notifications stay until the user
     * closes them.
     * @param {string} bodyKey - Translation key of the message.
     * @param {Record<string, string>} [values] - Interpolation values of the message.
     * @returns {void}
     */
    _notifyError(bodyKey, values = {}) {
        sendNotification({
            summary: this._i18n.t('auth-manage-dialog.notifications.error-title'),
            body: this._i18n.t(bodyKey, values),
            type: 'danger',
            targetNotificationId: 'auth-manage-dialog-notification',
            timeout: 0,
        });
    }

    /**
     * Gets the title for the "Add Role" button based on the holder's state.
     * @param {string} holderKey - Key of the holder.
     * @returns {string} The title for the "Add Role" button.
     */
    _getAddRoleButtonTitle(holderKey) {
        if (this._hasIncompleteDraftRole(holderKey)) {
            return this._i18n.t('auth-manage-dialog.buttons.add-role-select-role-title');
        }
        if (!this._getAvailableRolesForHolder(holderKey).length) {
            return this._i18n.t('auth-manage-dialog.buttons.add-role-no-more-roles-title');
        }
        return '';
    }

    /**
     * Gets the title for the "Save Holder Roles" button based on the holder's state.
     * @param {string} holderKey - Key of the holder.
     * @returns {string} The title for the "Save Holder Roles" button.
     */
    _getSaveHolderRolesButtonTitle(holderKey) {
        if (this._hasIncompleteDraftRole(holderKey)) {
            return this._i18n.t(
                'auth-manage-dialog.buttons.save-holder-roles-button-select-role-title',
            );
        }
        if (this._isSaveDisabled(holderKey)) {
            return this._i18n.t(
                'auth-manage-dialog.buttons.save-holder-roles-button-disabled-title',
            );
        }
        return '';
    }

    /**
     * Renders the roles a saved grant can be changed to, with its current role selected.
     * @param {RoleGrant} grant - Compact role grant.
     * @param {GrantHolder} holder - Holder of the grant.
     * @param {PendingGrantChange|null} pendingChange - Unsaved change of the grant, if any.
     * @returns {import('lit').TemplateResult} Role selector.
     */
    renderRoleSelect(grant, holder, pendingChange) {
        const currentRole = grant['roleDefinition'];
        const holderName = getGrantHolderDisplayName(holder.subject);
        // A role assigned to another row of the same holder cannot be selected again.
        const availableRoles = this._getAvailableRolesForHolder(holder.key, null, grant.identifier);
        // Keep the currently assigned role visible even if it is no longer available.
        if (!availableRoles.some((role) => role['@id'] === currentRole['@id'])) {
            availableRoles.push(currentRole);
        }
        availableRoles.sort((left, right) =>
            this._collator.compare(getRoleName(left, this.lang), getRoleName(right, this.lang)),
        );
        // Changing the role deletes the grant and creates a new one, so it needs the same
        // permission as deleting it.
        const isChangeable = isGrantChangeable(grant);
        // With its own role left as the only entry there is nothing to switch to.
        const hasNoRolesLeft = availableRoles.length <= 1;
        const selectedRoleIdentifier = pendingChange?.roleIdentifier ?? currentRole['@id'];
        return html`
            <div class="role-grant-name-selector-wrapper">
                <select
                    class="role-grant-name-selector"
                    id="${grant.identifier}-role-select"
                    ?disabled="${!isChangeable || hasNoRolesLeft || pendingChange?.markedToDelete || this._isHolderEditingDisabled(holder.key)}"
                    title="${
                        !isChangeable
                            ? this._i18n.t('auth-manage-dialog.role-select-disabled-title')
                            : hasNoRolesLeft
                              ? this._i18n.t('auth-manage-dialog.role-select-no-roles-left-title')
                              : pendingChange
                                ? this._i18n.t('auth-manage-dialog.role-change-pending-title')
                                : ''
                    }"
                    @change="${(event) => this.handleRoleSelectChange(event, holder.key, grant)}"
                    aria-label="${this._i18n.t('auth-manage-dialog.role-select-label', {holder: holderName})}">
                    ${repeat(
                        availableRoles,
                        (role) => role['@id'],
                        (role) => html`
                            <option
                                value="${role['@id']}"
                                ?selected="${role['@id'] === selectedRoleIdentifier}">
                                ${getRoleName(role, this.lang)}
                            </option>
                        `,
                    )}
                </select>
            </div>
        `;
    }

    /**
     * Renders one assigned role with its shareable state and deletion control.
     * @param {RoleGrant} grant - Compact role grant.
     * @param {GrantHolder} holder - The holder of the role.
     * @returns {import('lit').TemplateResult} Assigned role row.
     */
    renderRoleRow(grant, holder) {
        const roleName = getRoleName(grant['roleDefinition'], this.lang);
        const holderName = getGrantHolderDisplayName(holder.subject);
        const pendingChange = this._getPendingGrantChange(holder.key, grant.identifier);
        const markedToDelete = Boolean(pendingChange?.markedToDelete);
        const deleteLabel = markedToDelete
            ? this._i18n.t('auth-manage-dialog.buttons.undo-delete-role', {
                  role: roleName,
                  holder: holderName,
              })
            : this._i18n.t('auth-manage-dialog.buttons.delete-role', {
                  role: roleName,
                  holder: holderName,
              });
        const isSaving = this._isHolderEditingDisabled(holder.key);
        // Changing the shareable state replaces the grant, so it needs the delete permission.
        const isChangeable = isGrantChangeable(grant);
        return html`
            <li
                class="role-grant-row ${classMap({'unsaved-role-row': pendingChange !== null, 'marked-to-delete': markedToDelete})}">
                ${this.renderRoleSelect(grant, holder, pendingChange)}
                <label class="role-grant-shareable">
                    <input
                        type="checkbox"
                        ?disabled="${!isChangeable || markedToDelete || isSaving}"
                        .checked="${pendingChange?.shareable ?? Boolean(grant['shareable'])}"
                        title="${this._i18n.t('auth-manage-dialog.shareable-role-checkbox-title', {
                            role: roleName,
                        })}"
                        aria-label="${this._i18n.t('auth-manage-dialog.shareable-role-label', {
                            role: roleName,
                        })}"
                        @change="${(event) => this.handleGrantShareableChange(event, holder.key, grant)}" />
                </label>
                <dbp-icon-button
                    icon-name="${markedToDelete ? 'undo' : 'trash'}"
                    class="delete-role-button"
                    ?disabled="${!isChangeable || isSaving}"
                    @click="${() => this.handleDeleteRoleButtonClick(holder.key, grant)}"
                    aria-label="${deleteLabel}"
                    title="${deleteLabel}"></dbp-icon-button>
            </li>
        `;
    }

    /**
     * Renders an unsaved role row with no role selected initially.
     * @param {DraftRoleGrant} grant - Draft role state.
     * @param {string} holderKey - Key of the role's holder.
     * @param {string} holderName - Holder label for accessible control names.
     * @returns {import('lit').TemplateResult} Draft role row.
     */
    renderDraftRoleRow(grant, holderKey, holderName) {
        const availableRoles = this._getAvailableRolesForHolder(holderKey, grant.clientIdentifier);
        availableRoles.sort((left, right) =>
            this._collator.compare(getRoleName(left, this.lang), getRoleName(right, this.lang)),
        );
        const deleteLabel = this._i18n.t('auth-manage-dialog.buttons.delete-draft-role', {
            holder: holderName,
        });
        // A row of a role the holder was given in the meantime is removed, so an empty list
        // only happens while the row is still waiting for a role of its own.
        const hasNoRolesLeft = availableRoles.length === 0;
        return html`
            <li class="role-grant-row draft-role-grant-row unsaved-role-row">
                <select
                    class="role-grant-name-selector"
                    id="${grant.clientIdentifier}-role-select"
                    ?disabled="${hasNoRolesLeft || this._isHolderEditingDisabled(holderKey)}"
                    title="${
                        hasNoRolesLeft
                            ? this._i18n.t('auth-manage-dialog.role-select-no-roles-left-title')
                            : ''
                    }"
                    aria-label="${this._i18n.t('auth-manage-dialog.role-select-label', {
                        holder: holderName,
                    })}"
                    .value="${grant.roleIdentifier ?? ''}"
                    @change="${(event) => this.handleDraftRoleSelectChange(event, grant, holderKey)}">
                    <option value="">
                        ${this._i18n.t('auth-manage-dialog.role-select-placeholder')}
                    </option>
                    ${repeat(
                        availableRoles,
                        (role) => role['@id'],
                        (role) => html`
                            <option value="${role['@id']}">${getRoleName(role, this.lang)}</option>
                        `,
                    )}
                </select>
                <label class="role-grant-shareable">
                    <input
                        type="checkbox"
                        ?disabled="${this._isHolderEditingDisabled(holderKey)}"
                        .checked="${grant.shareable}"
                        title="${this._i18n.t('auth-manage-dialog.shareable-role-checkbox-title', {
                            holder: holderName,
                        })}"
                        aria-label="${this._i18n.t(
                            'auth-manage-dialog.draft-shareable-role-label',
                            {holder: holderName},
                        )}"
                        @change="${(event) => this.handleDraftShareableChange(event, grant, holderKey)}" />
                </label>
                <dbp-icon-button
                    icon-name="trash"
                    class="delete-role-button"
                    ?disabled="${this._isHolderEditingDisabled(holderKey)}"
                    aria-label="${deleteLabel}"
                    title="${deleteLabel}"
                    @click="${() =>
                        this.handleDeleteDraftRoleButtonClick(
                            holderKey,
                            grant.clientIdentifier,
                        )}"></dbp-icon-button>
            </li>
        `;
    }

    /**
     * Renders the assigned role holders, loading indicator, failure warning or empty state.
     * @returns {import('lit').TemplateResult} Holder list content or a loading, error or empty state.
     */
    renderGrantHolders() {
        if (this.grantHoldersLoading) {
            return html`
                <dbp-mini-spinner></dbp-mini-spinner>
            `;
        }
        const loadFailure = this.grantHoldersLoadFailed
            ? html`
                  <p role="alert">
                      <dbp-icon name="cross-circle" aria-hidden="true"></dbp-icon>
                      ${
                          this.grantHolders.size
                              ? this._i18n.t('auth-manage-dialog.grants-refresh-failed')
                              : this._i18n.t('auth-manage-dialog.grants-load-failed')
                      }
                  </p>
              `
            : html``;
        if (!this.grantHolders.size && !this.draftGrantHolders.size) {
            if (this.grantHoldersLoadFailed) {
                return loadFailure;
            }
            return html`
                <div class="grants-list-placeholder">
                    <dbp-icon name="information-circle" aria-hidden="true"></dbp-icon>
                    <p>${this._i18n.t('auth-manage-dialog.grants-list-placeholder')}</p>
                </div>
            `;
        }
        return html`
            ${loadFailure}
            <div class="grant-holders-list">
                ${repeat(
                    this.draftGrantHolders.values(),
                    (holder) => holder.key,
                    (holder) => this.renderGrantHolderSection(holder),
                )}
                ${repeat(
                    this.grantHolders.values(),
                    (holder) => holder.key,
                    (holder) => this.renderGrantHolderSection(holder),
                )}
            </div>
        `;
    }

    renderGrantHolderHeading(holder) {
        const name = getGrantHolderDisplayName(holder['subject']);
        const isPerson = holder['key'].startsWith(`${SUBJECT_TYPE_PERSON}:`);
        const email = isPerson ? holder['subject'].localData?.email : null;
        return html`
            <div class="grant-holder-heading">
                <div class="grant-holder">
                    <div>
                        <dbp-icon
                            name="${GRANT_HOLDER_ICONS[holder.type]}"
                            class="holder-type-icon"
                            aria-hidden="true"></dbp-icon>
                        <h3 class="grant-holder-name">${name}</h3>
                    </div>
                    ${
                        email
                            ? html`
                                  <span class="grant-holder-email">${email}</span>
                              `
                            : ''
                    }
                </div>
                <div class="grant-shareable-column-label">
                    ${this._i18n.t('auth-manage-dialog.shareable-column-label')}
                </div>
            </div>
        `;
    }

    renderGrantHolderRoleList(holder) {
        const grants = [...holder['grants']].sort((left, right) => {
            return (
                this._collator.compare(
                    getRoleName(left.roleDefinition, this.lang),
                    getRoleName(right.roleDefinition, this.lang),
                ) || compareIdentifiers(left.identifier, right.identifier)
            );
        });
        const draftGrants = this.draftRoleGrants.get(holder.key) ?? [];
        const name = getGrantHolderDisplayName(holder['subject']);

        return html`
            <ul class="grant-holder-roles">
                ${repeat(
                    grants,
                    (grant) => grant.identifier,
                    (grant) => this.renderRoleRow(grant, holder),
                )}
                ${repeat(
                    draftGrants,
                    (grant) => grant.clientIdentifier,
                    (grant) => this.renderDraftRoleRow(grant, holder.key, name),
                )}
            </ul>
        `;
    }

    /**
     * Renders the actions for a grant holder.
     * @param {GrantHolder|DraftGrantHolder} holder - The grant holder.
     * @returns {import('lit').TemplateResult} The actions for the grant holder.
     */
    renderGrantHolderActions(holder) {
        return html`
            <div class="add-role-button-container">
                <dbp-button
                    type="is-secondary"
                    class="add-role-button"
                    no-spinner-on-click
                    ?disabled="${this._isAddRoleDisabled(holder.key)}"
                    title="${this._getAddRoleButtonTitle(holder.key)}"
                    @click="${() => this.handleAddRoleButtonClick(holder.key)}">
                    <dbp-icon name="plus" aria-hidden="true"></dbp-icon>
                    ${this._i18n.t('auth-manage-dialog.buttons.add-role')}
                </dbp-button>
                <dbp-button
                    type="is-primary"
                    class="save-holder-roles-button"
                    no-spinner-on-click
                    ?disabled="${this._isSaveDisabled(holder.key)}"
                    title="${this._getSaveHolderRolesButtonTitle(holder.key)}"
                    @click="${() => this.handleSaveHolderRolesButtonClick(holder.key)}">
                    <dbp-icon name="save" aria-hidden="true"></dbp-icon>
                    ${this._i18n.t('auth-manage-dialog.buttons.save-holder-roles-button-label')}
                </dbp-button>
            </div>
        `;
    }

    /**
     * Renders a holder's name, (person email), assigned and unsaved roles and the action buttons.
     * @param {GrantHolder|DraftGrantHolder} holder - Holder with its compact subject and role grants.
     * @returns {import('lit').TemplateResult} Holder section.
     */
    renderGrantHolderSection(holder) {
        const name = getGrantHolderDisplayName(holder['subject']);

        return html`
            <section
                id="grant-holder-${holder.key}"
                class="grant-holder-section"
                aria-label="${this._i18n.t('auth-manage-dialog.grant-holder-aria-label', {name: name})}">
                ${this.renderGrantHolderHeading(holder)} ${this.renderGrantHolderRoleList(holder)}
                ${this.renderGrantHolderActions(holder)}
            </section>
        `;
    }

    /**
     * Renders the name of the form the managed resource belongs to. Every resource kind gets
     * its own message, so each translation can word and order it on its own.
     * @returns {import('lit').TemplateResult|string} Subtitle, or an empty string as long as
     *     there is no form to name.
     */
    renderModalSubtitle() {
        if (!this._resourceForm) {
            return '';
        }

        const formName = getFormName(this._resourceForm, this.lang);
        let subtitle;
        switch (this._getResourceKind()) {
            case RESOURCE_KIND_SUBMISSION:
                subtitle = this._i18n.t('auth-manage-dialog.modal-subtitle-submission', {
                    formName: formName,
                });
                break;
            case RESOURCE_KIND_SUBMISSIONS:
                subtitle = this._i18n.t('auth-manage-dialog.modal-subtitle-submissions', {
                    formName: formName,
                });
                break;
            default:
                subtitle = this._i18n.t('auth-manage-dialog.modal-subtitle-form', {
                    formName: formName,
                });
        }

        return html`
            <p class="modal-subtitle">${subtitle}</p>
        `;
    }

    renderRolePanelDescription() {
        let panelDescription;

        switch (this._getResourceKind()) {
            case RESOURCE_KIND_SUBMISSION:
                panelDescription = this._i18n.t(
                    'auth-manage-dialog.roles-panel.description-submission',
                );
                break;
            case RESOURCE_KIND_SUBMISSIONS:
                panelDescription = this._i18n.t(
                    'auth-manage-dialog.roles-panel.description-submissions',
                );
                break;
            default:
                panelDescription = this._i18n.t('auth-manage-dialog.roles-panel.description-form');
        }

        return panelDescription;
    }

    /**
     * Renders the action object for a given role.
     * @param {string} actionName
     * @returns {string}
     */
    renderRoleActionDescription(actionName) {
        if (!this._resourceForm) {
            return '';
        }

        let roleDescription;
        switch (this._getResourceKind()) {
            case RESOURCE_KIND_SUBMISSION:
                roleDescription = this._i18n.t(
                    'auth-manage-dialog.roles-panel.role-action-object-submission',
                    {action: actionName},
                );
                break;
            case RESOURCE_KIND_SUBMISSIONS:
                roleDescription = this._i18n.t(
                    'auth-manage-dialog.roles-panel.role-action-object-submissions',
                    {action: actionName},
                );
                break;
            default:
                roleDescription = this._i18n.t(
                    'auth-manage-dialog.roles-panel.role-action-object-form',
                    {action: actionName},
                );
        }

        return roleDescription;
    }

    /**
     * Renders the side panel that displays the roles for the current resource.
     * @returns {import('lit').TemplateResult}
     */
    renderRolesSidePanel() {
        const i18n = this._i18n;

        // Sort roles by increasing permission level.
        const roleOrder = new Map([
            ['reader', 0],
            ['submitter', 1],
            ['editor', 2],
            ['manager', 3],
            ['owner', 4],
        ]);

        const sortedRoles = [...this.roles.values()].sort((left, right) => {
            const leftOrder =
                roleOrder.get(getRoleName(left, this.lang).toLocaleLowerCase()) ?? roleOrder.size;
            const rightOrder =
                roleOrder.get(getRoleName(right, this.lang).toLocaleLowerCase()) ?? roleOrder.size;

            return leftOrder - rightOrder;
        });
        return html`
            <div
                slot="info-panel"
                ?inert="${this._showCloseConfirmation}"
                role="region"
                aria-label="${i18n.t('auth-manage-dialog.roles-panel.title')}">
                <div class="info-panel-title">
                    <h3 class="roles-panel-title">
                        <dbp-button
                            id="hide-roles-button"
                            class="hide-roles-button"
                            no-spinner-on-click
                            aria-expanded="${this.rolesPanelExpanded}"
                            @click="${this.handleShowRolesButtonClick}">
                            <dbp-icon name="chevron-left"></dbp-icon>
                        </dbp-button>
                        ${i18n.t('auth-manage-dialog.roles-panel.title')}
                    </h3>
                </div>
                <p class="roles-panel-description">${this.renderRolePanelDescription()}</p>
                <div class="roles-container">
                    ${
                        sortedRoles.length > 0
                            ? html`
                                  <div class="role-list">
                                      ${sortedRoles.map((role) => {
                                          return html`
                                              <div class="role-item">
                                                  <h4 class="role-name">
                                                      ${getRoleName(role, this.lang)}
                                                  </h4>

                                                  <ul class="role-description">
                                                      ${
                                                          getRoleActions(
                                                              role,
                                                              this.lang,
                                                              this.resourceType,
                                                          ).length > 0
                                                              ? getRoleActions(
                                                                    role,
                                                                    this.lang,
                                                                    this.resourceType,
                                                                ).map((actionName) => {
                                                                    return html`
                                                                        <li class="role-action">
                                                                            ${actionName}
                                                                        </li>
                                                                    `;
                                                                })
                                                              : ''
                                                      }
                                                  </ul>
                                              </div>
                                          `;
                                      })}
                                  </div>
                                  <h4 class="role-shareable">
                                      ${i18n.t('auth-manage-dialog.roles-panel.reshareable-roles-title')}
                                  </h4>
                                  <p class="shareable-role-info">
                                      ${i18n.t('auth-manage-dialog.roles-panel.reshareable-roles-description')}
                                  </p>
                              `
                            : html`
                                  <p class="roles-empty-state">
                                      ${i18n.t('auth-manage-dialog.roles-panel.empty-state-label')}
                                  </p>
                              `
                    }
                </div>
            </div>
        `;
    }

    static get styles() {
        return css`
            @layer theme, components;

            @layer theme {
                ${commonStyles.getThemeCSS()}
                ${commonStyles.getGeneralCSS()}
            }

            @layer components {
                ${getAuthorizationManageGrantsDialogCSS()}
            }
        `;
    }

    renderFooter() {
        const i18n = this._i18n;
        const saving = this._isSaving();
        const hasUnsavedChanges = this._hasUnsavedChanges();
        const confirmationTitle = saving
            ? i18n.t('auth-manage-dialog.close-confirmation.saving-title')
            : hasUnsavedChanges
              ? i18n.t('auth-manage-dialog.close-confirmation.title')
              : i18n.t('auth-manage-dialog.close-confirmation.saved-title');
        const confirmationDescription = saving
            ? i18n.t('auth-manage-dialog.close-confirmation.saving-description')
            : hasUnsavedChanges
              ? i18n.t('auth-manage-dialog.close-confirmation.description')
              : i18n.t('auth-manage-dialog.close-confirmation.saved-description');
        return html`
            <div class="footer-actions" ?hidden="${this._showCloseConfirmation}">
                <dbp-button
                    type="is-secondary"
                    class="close-dialog-footer-button"
                    no-spinner-on-click
                    @click="${this.close}">
                    <dbp-icon name="close" aria-hidden="true"></dbp-icon>
                    ${i18n.t('auth-manage-dialog.buttons.close-button-label')}
                </dbp-button>
                <dbp-button
                    type="is-primary"
                    class="save-all-roles-button"
                    ?disabled="${this._isSaveAllDisabled()}"
                    title="${this._getSaveAllRolesButtonTitle()}"
                    no-spinner-on-click
                    @click="${this.handleSaveAllRolesButtonClick}">
                    <dbp-icon name="save" aria-hidden="true"></dbp-icon>
                    ${i18n.t('auth-manage-dialog.buttons.save-roles-button-label')}
                </dbp-button>
            </div>
            ${
                this._showCloseConfirmation
                    ? html`
                          <section
                              class="close-confirmation"
                              aria-labelledby="close-confirmation-title"
                              aria-describedby="close-confirmation-description">
                              <h3 id="close-confirmation-title">${confirmationTitle}</h3>
                              <p id="close-confirmation-description">${confirmationDescription}</p>
                              <div class="close-confirmation-actions">
                                  <dbp-button
                                      ${ref(this.keepEditingButtonRef)}
                                      type="is-secondary"
                                      class="keep-editing-button"
                                      no-spinner-on-click
                                      @click="${this._keepEditing}">
                                      <dbp-icon name="pencil" aria-hidden="true"></dbp-icon>
                                      ${i18n.t('auth-manage-dialog.close-confirmation.keep-editing')}
                                  </dbp-button>
                                  <dbp-button
                                      type="${hasUnsavedChanges ? 'is-danger' : 'is-secondary'}"
                                      class="discard-changes-button"
                                      no-spinner-on-click
                                      ?disabled="${saving}"
                                      @click="${this._discardChangesAndClose}">
                                      <dbp-icon
                                          name="${hasUnsavedChanges ? 'trash' : 'close'}"
                                          aria-hidden="true"></dbp-icon>
                                      ${
                                          hasUnsavedChanges
                                              ? i18n.t(
                                                    'auth-manage-dialog.close-confirmation.discard-changes',
                                                )
                                              : i18n.t(
                                                    'auth-manage-dialog.buttons.close-button-label',
                                                )
                                      }
                                  </dbp-button>
                              </div>
                          </section>
                      `
                    : ''
            }
        `;
    }

    render() {
        const i18n = this._i18n;

        return html`
            <dbp-modal
                ${ref(this.modalRef)}
                sticky-footer
                full-height-line
                @dbp-modal-closed="${this._handleModalClosed}"
                @dbp-modal-before-close="${this._handleBeforeModalClose}"
                @dbp-modal-info-panel-toggled="${this._handleInfoPanelToggled}"
                class="modal--manage-grants ${classMap({'close-confirmation': this._showCloseConfirmation})}"
                info-panel
                subscribe="lang"
                title="${this.modalTitle}">
                <div slot="title">
                    <h2 class="modal-title" id="modal-title">${this.modalTitle}</h2>
                    ${this.renderModalSubtitle()}
                </div>
                <div slot="header">
                    <dbp-notification
                        id="auth-manage-dialog-notification"
                        inline
                        lang="${this.lang}"></dbp-notification>
                    ${
                        this.modalDescription
                            ? html`
                                  <p class="modal-description">${this.modalDescription}</p>
                              `
                            : ''
                    }
                </div>
                <div slot="content">
                    <div
                        class="main-content ${classMap({'close-confirmation': this._showCloseConfirmation})}"
                        ?inert="${this._showCloseConfirmation}">
                        <div class="add-resource-container">
                            <dbp-authorization-subject-select
                                ${ref(this.subjectSelectorRef)}
                                id="resource-select"
                                class="resource-select-component"
                                ?disabled="${this._addingSubject || this._savingAllRoles}"
                                lang="${this.lang}"
                                subscribe="auth"
                                placeholder="${i18n.t('auth-manage-dialog.subject-select-placeholder')}"
                                entry-point-url="${this.entryPointUrl}"
                                @change="${this.handleSubjectSelectChange}"></dbp-authorization-subject-select>
                            <div class="add-person-button-container">
                                <dbp-button
                                    type="is-secondary"
                                    id="add-person-button"
                                    no-spinner-on-click
                                    ?disabled="${this._addingSubject || this._savingAllRoles || this.selectedSubject === null}"
                                    @click="${this.handleAddPersonButtonClick}">
                                    <dbp-icon name="plus"></dbp-icon>
                                    ${i18n.t('auth-manage-dialog.buttons.add-subject-button-label')}
                                </dbp-button>
                                <dbp-button
                                    id="show-roles-button"
                                    class="show-roles-button"
                                    no-spinner-on-click
                                    aria-expanded="${this.rolesPanelExpanded}"
                                    @click="${this.handleShowRolesButtonClick}">
                                    ${
                                        this.rolesPanelExpanded
                                            ? i18n.t(
                                                  'auth-manage-dialog.buttons.hide-roles-button-label',
                                              )
                                            : i18n.t(
                                                  'auth-manage-dialog.buttons.show-roles-button-label',
                                              )
                                    }
                                    <dbp-icon name="chevron-right"></dbp-icon>
                                </dbp-button>
                            </div>
                        </div>
                        <div class="grants-list-container">${this.renderGrantHolders()}</div>
                    </div>
                </div>
                ${this.renderRolesSidePanel()}
                <div slot="footer" class="footer-menu">${this.renderFooter()}</div>
            </dbp-modal>
        `;
    }
}
