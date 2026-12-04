import {html, nothing} from 'lit';
import {classMap} from 'lit/directives/class-map.js';
import {mdiAccountCircleOutline, mdiCogOutline, mdiLogin, mdiMenu} from '@mdi/js';
import DBPLitElement from '@dbp-toolkit/common/dbp-lit-element';
import {defineCustomElement} from '@dbp-toolkit/common/utils';
import {LoginStatus} from '@dbp-toolkit/auth/src/util.js';
import {loadState} from '@nextcloud/initial-state';
import {getLanguage} from '@nextcloud/l10n';
import {generateUrl} from '@nextcloud/router';
import {getMetadataText} from './activities.js';
import {getTranslator} from './i18n.js';
import {installNotificationBridge} from './notifications.js';

/**
 * @typedef {{
 *   lang: string,
 *   entryPointUrl?: string,
 *   keycloak?: {url: string, realm: string, clientId: string} | null,
 *   hiddenActivities?: string[],
 *   configured?: boolean,
 *   adminSettingsUrl?: string | null,
 * }} ShellConfig
 *
 * @typedef {{
 *   appId: string,
 *   shellTag: string,
 *   activities: import('./activities.js').Activity[],
 *   config?: ShellConfig,
 *   providerAttributes?: Record<string, string>,
 *   fileDialogs?: boolean,
 *   notifications?: boolean,
 *   silentCheckSsoUrl?: string,
 *   labels?: Partial<Record<'activities' | 'loggedIn' | 'login' | 'notConfigured' | 'setupInstructions' | 'openSettings', string>>,
 *   icon?: string,
 * }} HostOptions
 */

/** @param {string} path */
const icon = (path) => html`
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
        <path d=${path}></path>
    </svg>
`;

class NextcloudShell extends DBPLitElement {
    /**
     * @param {HostOptions} host
     * @param {ShellConfig} config
     */
    constructor(host, config) {
        super();
        this.providerRoot = true;
        this.hostOptions = host;
        this.config = config;
        this.lang = config.lang;
        this.t = getTranslator(getLanguage() || config.lang);
        /** @type {Record<string, unknown> | null} */
        this.auth = null;
        /** @type {import('./activities.js').Activity | undefined} */
        this._activeActivity = undefined;
        /** @type {HTMLElement | null} */
        this._activityElement = null;
        this._activityLoadFailed = false;
        this._navigationOpen = false;
        this._switchCounter = 0;
        this._originalTitle = document.title;
        this._onPopState = () => this._showRoute(this._routeFromLocation());
        this._onShowActivity = (/** @type {CustomEvent} */ event) => {
            if (typeof event.detail?.name === 'string') {
                this._navigate(event.detail.name);
            }
        };
        /** @type {AbortController | undefined} */
        this._bridges = undefined;
        /** @type {Promise<void> | undefined} */
        this._fileDialogs = undefined;
    }

    static get properties() {
        return {
            ...super.properties,
            lang: {type: String},
            auth: {type: Object},
            _activeActivity: {state: true},
            _activityElement: {state: true},
            _activityLoadFailed: {state: true},
            _navigationOpen: {state: true},
        };
    }

    createRenderRoot() {
        // Render into the light DOM so Nextcloud's app layout styles apply.
        this.replaceChildren();
        return this;
    }

    connectedCallback() {
        super.connectedCallback();
        this._bridges = new AbortController();
        const {signal} = this._bridges;
        window.addEventListener('popstate', this._onPopState, {signal});
        this.addEventListener('dbp-show-activity', this._onShowActivity, {signal});
        if (this.hostOptions.notifications) {
            installNotificationBridge(signal);
        }
        this._showRoute(this._routeFromLocation(), true);
    }

    disconnectedCallback() {
        this._bridges?.abort();
        this._fileDialogs = undefined;
        this._switchCounter++;
        document.title = this._originalTitle;
        this._activityElement = null;
        super.disconnectedCallback();
    }

    get visibleActivities() {
        return this.hostOptions.activities.filter(
            (activity) => !this.config.hiddenActivities?.includes(activity.metadata.routing_name),
        );
    }

    /** @param {string} route */
    _routeUrl(route) {
        return generateUrl(`/apps/${this.hostOptions.appId}/{activity}`, {activity: route});
    }

    _routeFromLocation() {
        const prefix = `/apps/${this.hostOptions.appId}/`;
        const path = window.location.pathname;
        const index = path.lastIndexOf(prefix);
        if (index < 0) {
            return '';
        }
        try {
            return decodeURIComponent(path.slice(index + prefix.length).split('/')[0]);
        } catch {
            return '';
        }
    }

    /** @param {string} route */
    _navigate(route) {
        this._navigationOpen = false;
        if (
            this.config.configured === false ||
            route === this._activeActivity?.metadata.routing_name ||
            !this.visibleActivities.some((activity) => activity.metadata.routing_name === route)
        ) {
            return;
        }
        window.history.pushState({}, '', this._routeUrl(route));
        this._showRoute(route);
    }

    /** @param {string} route */
    _showRoute(route, initial = false) {
        if (this.config.configured === false) {
            return;
        }
        const visible = this.visibleActivities;
        const activity =
            visible.find((entry) => entry.metadata.routing_name === route) ?? visible[0];
        if (!activity) {
            return;
        }
        if (activity.metadata.routing_name !== route) {
            // Keycloak may still need the initial callback parameters.
            const callback = initial ? window.location.search + window.location.hash : '';
            window.history.replaceState(
                window.history.state,
                '',
                this._routeUrl(activity.metadata.routing_name) + callback,
            );
        }
        void this._activate(activity);
    }

    /** @param {import('./activities.js').Activity} activity */
    async _activate(activity) {
        if (this._activeActivity === activity && this._activityElement !== null) {
            return;
        }
        const switchId = ++this._switchCounter;
        const {metadata} = activity;
        this._activeActivity = activity;
        this._activityElement = null;
        this._activityLoadFailed = false;
        document.title = `${getMetadataText(metadata, 'short_name', this.lang)} - ${this._originalTitle}`;

        try {
            await Promise.all([activity.load(), this._installFileDialogs()]);
            // The activity loader must register its custom element before resolving.
            if (!customElements.get(metadata.element)) {
                throw new Error(`Activity did not register "${metadata.element}"`);
            }
        } catch (error) {
            if (switchId === this._switchCounter) {
                console.error(`Loading activity "${metadata.element}" failed`, error);
                this._activityLoadFailed = true;
            }
            return;
        }
        if (switchId !== this._switchCounter) {
            return;
        }

        const element = document.createElement(metadata.element);
        if (metadata.subscribe) {
            element.setAttribute('subscribe', metadata.subscribe);
        }
        this._activityElement = element;
    }

    async _installFileDialogs() {
        if (!this.hostOptions.fileDialogs || !this._bridges) {
            return;
        }
        const {signal} = this._bridges;
        this._fileDialogs ??= import('./file-handling.js').then(({installFileDialogBridge}) => {
            if (!signal.aborted) {
                installFileDialogBridge(this, this.hostOptions.appId, this.t, signal);
            }
        });
        await this._fileDialogs;
    }

    _renderAuth() {
        const keycloak = this.config.keycloak;
        if (!keycloak) {
            return nothing;
        }
        return html`
            <dbp-auth-keycloak
                subscribe="requested-login-status"
                lang=${this.lang}
                entry-point-url=${this.config.entryPointUrl ?? ''}
                url=${keycloak.url}
                realm=${keycloak.realm}
                client-id=${keycloak.clientId}
                silent-check-sso-redirect-uri=${this.hostOptions.silentCheckSsoUrl ?? nothing}
                try-login></dbp-auth-keycloak>
        `;
    }

    _renderLoginStatus() {
        if (!this.config.keycloak) {
            return nothing;
        }
        const {labels} = this.hostOptions;
        const status = this.auth?.['login-status'];
        if (status === LoginStatus.LOGGED_IN) {
            const fullName = this.auth?.['user-full-name'];
            const loggedIn = labels?.loggedIn ?? this.t('loggedIn');
            return html`
                <div class="dbp-nextcloud-login-status" title=${loggedIn}>
                    <span class="dbp-nextcloud-nav-icon">${icon(mdiAccountCircleOutline)}</span>
                    <span>${typeof fullName === 'string' && fullName ? fullName : loggedIn}</span>
                </div>
            `;
        }
        if (status === LoginStatus.LOGGED_OUT) {
            return html`
                <button
                    type="button"
                    class="dbp-nextcloud-login-button"
                    @click=${() =>
                        this.sendSetPropertyEvent(
                            'requested-login-status',
                            LoginStatus.LOGGED_IN,
                            true,
                        )}>
                    <span class="dbp-nextcloud-nav-icon">${icon(mdiLogin)}</span>
                    <span>${labels?.login ?? this.t('login')}</span>
                </button>
            `;
        }
        return html`
            <div class="dbp-nextcloud-login-status">
                <span class="dbp-nextcloud-nav-icon"><span class="icon-loading-small"></span></span>
                <span>${this.t('checkingLogin')}</span>
            </div>
        `;
    }

    _renderNavigation() {
        return html`
            <div
                id="app-navigation"
                class=${classMap({'dbp-nextcloud-navigation--open': this._navigationOpen})}>
                <nav aria-label=${this.hostOptions.labels?.activities ?? this.t('activities')}>
                    <ul class="dbp-nextcloud-nav-list">
                        ${this.visibleActivities.map((activity) => {
                            const {metadata} = activity;
                            const active = activity === this._activeActivity;
                            return html`
                                <li>
                                    <a
                                        href=${this._routeUrl(metadata.routing_name)}
                                        class=${classMap({active})}
                                        aria-current=${active ? 'page' : nothing}
                                        title=${getMetadataText(metadata, 'description', this.lang)}
                                        @click=${(/** @type {MouseEvent} */ event) => {
                                            if (
                                                this.config.configured === false ||
                                                event.button !== 0 ||
                                                event.altKey ||
                                                event.ctrlKey ||
                                                event.metaKey ||
                                                event.shiftKey
                                            ) {
                                                return;
                                            }
                                            event.preventDefault();
                                            this._navigate(metadata.routing_name);
                                        }}>
                                        <span class="dbp-nextcloud-nav-icon">
                                            ${icon(activity.icon)}
                                        </span>
                                        <span class="dbp-nextcloud-nav-name">
                                            ${getMetadataText(metadata, 'short_name', this.lang)}
                                        </span>
                                    </a>
                                </li>
                            `;
                        })}
                    </ul>
                </nav>
                <div class="dbp-nextcloud-nav-footer">${this._renderLoginStatus()}</div>
            </div>
        `;
    }

    _renderContent() {
        if (this.config.configured === false) {
            const {labels, icon: appIcon} = this.hostOptions;
            return html`
                <div class="dbp-nextcloud-empty">
                    ${appIcon ? icon(appIcon) : nothing}
                    <h2>${labels?.notConfigured ?? this.t('notConfigured')}</h2>
                    <p>${labels?.setupInstructions ?? this.t('setupInstructions')}</p>
                    ${
                        this.config.adminSettingsUrl
                            ? html`
                                  <a class="button primary" href=${this.config.adminSettingsUrl}>
                                      ${icon(mdiCogOutline)}
                                      ${labels?.openSettings ?? this.t('openSettings')}
                                  </a>
                              `
                            : nothing
                    }
                </div>
            `;
        }
        if (!this._activeActivity) {
            return html`
                <div class="dbp-nextcloud-empty">${this.t('noActivities')}</div>
            `;
        }
        if (this._activityLoadFailed) {
            return html`
                <div class="dbp-nextcloud-empty">
                    <h2>${this.t('activityLoadFailed')}</h2>
                    <p>${this.t('reloadPage')}</p>
                </div>
            `;
        }
        return this._activityElement === null
            ? html`
                  <div class="dbp-nextcloud-loading"><span class="icon-loading"></span></div>
              `
            : html`
                  <div class="dbp-nextcloud-activity">${this._activityElement}</div>
              `;
    }

    render() {
        const metadata = this._activeActivity?.metadata;
        return html`
            ${this._renderAuth()} ${this._renderNavigation()}
            <main id="app-content">
                <div class="dbp-nextcloud-content-header">
                    <button
                        type="button"
                        class="dbp-nextcloud-nav-toggle"
                        aria-label=${this.t('openNavigation')}
                        aria-expanded=${String(this._navigationOpen)}
                        aria-controls="app-navigation"
                        @click=${() => (this._navigationOpen = !this._navigationOpen)}>
                        ${icon(mdiMenu)}
                    </button>
                    ${
                        metadata
                            ? html`
                                  <div>
                                      <h2>${getMetadataText(metadata, 'short_name', this.lang)}</h2>
                                      <p>${getMetadataText(metadata, 'description', this.lang)}</p>
                                  </div>
                              `
                            : nothing
                    }
                </div>
                ${this._renderContent()}
            </main>
        `;
    }
}

/**
 * Upgrade the shell rendered by the host app. Provider attributes must be set
 * before registration, because DBPLitElement reads them on connection.
 *
 * @param {HostOptions} options
 */
export async function mountNextcloudApp(options) {
    const shell = document.querySelector(options.shellTag);
    if (!shell || customElements.get(options.shellTag)) {
        return;
    }
    /** @type {ShellConfig} */
    const config = options.config ?? loadState(options.appId, 'config');
    shell.classList.add('dbp-nextcloud-shell');
    shell.setAttribute('lang', config.lang);
    if (config.entryPointUrl !== undefined) {
        shell.setAttribute('entry-point-url', config.entryPointUrl);
    }
    if (options.fileDialogs) {
        // The native picker replaces the separate WebAppPassword-based target.
        shell.setAttribute('file-handling-enabled-targets', 'local');
    }
    for (const [attribute, value] of Object.entries(options.providerAttributes ?? {})) {
        shell.setAttribute(attribute, value);
    }
    if (config.keycloak && !customElements.get('dbp-auth-keycloak')) {
        const {AuthKeycloak} = await import('@dbp-toolkit/auth');
        defineCustomElement(
            'dbp-auth-keycloak',
            /** @type {CustomElementConstructor} */ (/** @type {unknown} */ (AuthKeycloak)),
        );
    }
    defineCustomElement(
        options.shellTag,
        class extends NextcloudShell {
            constructor() {
                super(options, config);
            }
        },
    );
}
