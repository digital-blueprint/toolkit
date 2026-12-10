import {html, LitElement, css} from 'lit';
import {ifDefined} from 'lit/directives/if-defined.js';
import * as commonUtils from './common-utils.js';
import iconNamesByDirectory from './icon-names.js';
import {name as pkgName} from './../package.json';

const iconAliases = [
    ['iconoir_settings', 'settings'],
    ['source_icons_eye-empty', 'eye-empty'],
    ['source_icons_eye-off', 'eye-off'],
];

export function getIconNames() {
    return [...new Set(Object.values(iconNamesByDirectory).flat())].sort();
}

export function getIconSVGURL(name) {
    const iconName = iconAliases.find(([alias]) => alias === name)?.[1] ?? name;
    const directory = Object.entries(iconNamesByDirectory).find(([, names]) =>
        names.includes(iconName),
    )?.[0];
    const path = directory ? `icons/${directory}` : 'icons';
    return commonUtils.getAssetURL(pkgName, `${path}/${encodeURI(iconName)}.svg`);
}

function getIconMaskImage(name) {
    const iconPart = name.trim().split(' ').join('');
    const pair = iconAliases.find(([alias, canonical]) => alias === name || canonical === name);
    const alternateName = pair?.find((entry) => entry !== name);
    const iconURL = `url(${getIconSVGURL(name)})`;
    // Prefer the requested name's CSS override, then fall back to its other name.
    const fallback = alternateName
        ? `var(--dbp-override-icon-${alternateName}, ${iconURL})`
        : iconURL;
    return `var(--dbp-override-icon-${iconPart}, ${fallback})`;
}

/**
 * Gives CSS for showing an icon in cases where there is no way to use a web component.
 * For example: <style> a:after { ${getIconCSS('envelope')}; }</style>
 * @param {string} name - The icon name
 * @returns {string}
 */
export function getIconCSS(name) {
    const maskImage = getIconMaskImage(name);
    return `
        background-color: currentColor;
        mask-image: ${maskImage};
        -webkit-mask-image: ${maskImage};
        mask-size: contain;
        -webkit-mask-size: contain;
        mask-repeat: no-repeat;
        -webkit-mask-repeat: no-repeat;
        mask-position: center center;
        -webkit-mask-position: center center;
        margin-left: 0.2em;
        padding-left: 0.3em;
        content: "X";
    `;
}

/**
 * Use getIconNames() to list the bundled icons.
 */
export class Icon extends LitElement {
    constructor() {
        super();
        this.name = 'bolt';
        this.ariaLabel = undefined;
    }

    static get properties() {
        return {
            name: {type: String},
            ariaLabel: {type: String, attribute: 'aria-label', reflect: true},
        };
    }

    static get styles() {
        // language=css
        return css`
            :host {
                display: inline-block;
                height: 1em;
                width: 1em;
                min-width: 1em;
                min-height: 1em;
                top: 0.125em;
                position: relative;
            }

            #svg {
                height: 100%;
                width: 100%;
                background-repeat: no-repeat;
                background-position: center;
                background-color: currentColor;
                mask-repeat: no-repeat;
                mask-position: center;
                mask-size: 100% 100%;
                -webkit-mask-repeat: no-repeat;
                -webkit-mask-position: center;
                -webkit-mask-size: 100% 100%;
            }
        `;
    }

    render() {
        const maskImage = getIconMaskImage(this.name);

        return html`
            <style>
                #svg {
                    -webkit-mask-image: ${maskImage};
                    mask-image: ${maskImage};
                }
            </style>
            <div
                id="svg"
                aria-label="${ifDefined(this.ariaLabel ? this.ariaLabel : undefined)}"></div>
        `;
    }
}
