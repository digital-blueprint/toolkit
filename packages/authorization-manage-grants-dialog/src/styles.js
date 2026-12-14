import {css, unsafeCSS} from 'lit';
import {getIconSVGURL} from '@dbp-toolkit/common/src/icon.js';

/**
 * @returns {import('lit').CSSResult}
 */
export function getAuthorizationManageGrantsDialogCSS() {
    return css`
        .modal--manage-grants {
            --dbp-modal-min-width: 280px;
            /* Info panel modals clamp their width to the viewport themselves. */
            --dbp-modal-width: 650px;

            --dbp-modal-min-height: 420px;
            --dbp-modal-max-height: 90vh;
            --dbp-modal-height: 420px;

            --dbp-modal-content-min-height: 0;
            --dbp-modal-content-slot-height: 100%;
            --dbp-modal-slotted-content-height: 100%;

            --dbp-modal-content-overflow-y: hidden;

            /* Disable the decorative line enabled by full-height-line. */
            --dbp-modal-full-height-line-display: none;
        }

        select:not(.select),
        .dropdown-menu {
            background-size: 1em;
            background: none;
        }

        select,
        input[type='checkbox'] {
            cursor: pointer;
            background-color: var(--dbp-background);
            color: var(--dbp-content);
        }

        select[disabled],
        input[type='checkbox'][disabled] {
            cursor: not-allowed;
        }

        .header h3 {
            margin: 0;
        }

        .modal-description {
            margin-bottom: 1em;
        }

        .add-resource-container {
            display: grid;
            grid-template-columns: 1fr auto;
            grid-gap: 1em;
            /* prevent top border not visible on small screens glitches */
            padding-top: 3px;
            /* prevent cut off of the focus-indicator on buttons */
            padding-inline: 3px;
        }

        .resource-select-component {
            flex-grow: 1;
        }

        .add-person-button-container {
            display: flex;
            flex-direction: column;
            gap: 0.5em;
            align-items: flex-end;
        }

        .show-roles-button {
            appearance: none;
            border: 0 none;
            background: none;
            transition: transform 0.2s ease-in-out;
            font-weight: 300;
            /*margin-right: -.75em;*/
            --dbp-border: 0 none;
        }

        .hide-roles-button {
            appearance: none;
            border: 0 none;
            background: none;
            transition: transform 0.2s ease-in-out;
            font-weight: 300;
            --dbp-border: 0 none;
        }

        .show-roles-button dbp-icon {
            top: 0.2em;
        }

        .modal--manage-grants [slot='content'] {
            min-height: 0;
        }

        .grants-list-placeholder {
            display: flex;
            align-items: center;
            justify-content: center;
            gap: 0.5em;
        }

        .grants-list-placeholder dbp-icon[name='information-circle'] {
            font-size: 1.5em;
            position: static;
        }

        .roles-container {
            min-height: 0;
            overflow-y: auto;
        }

        dbp-modal[info-expanded] .show-roles-button dbp-icon[name='chevron-right'] {
            transform: rotate(180deg);
        }

        dbp-modal[info-expanded] .show-roles-button dbp-icon[name='information-circle'] {
            font-size: 1.15em;
        }

        .roles-panel-title {
            margin-bottom: 1em;
        }

        .info-panel-title {
            margin-left: -1.25em;
        }

        .roles-panel-description {
            margin-bottom: 1em;
        }

        .role-list {
            padding-left: 2em;
        }

        .role-item {
            margin-bottom: 1em;
        }

        role-action::marker {
            font-size: 0.5em;
        }

        .role-can {
            font-weight: 400;
        }

        .role-description {
            padding-left: 2em;
        }

        .role-shareable {
            margin: 2em 0 0.75em;
        }

        .footer-menu {
            display: flex;
            justify-content: flex-end;
            gap: 1em;
            margin-top: 1em;
        }

        .main-content.close-confirmation .add-resource-container,
        .main-content.close-confirmation .grants-list-container {
            filter: blur(2px);
        }

        .close-confirmation-warning {
            position: absolute;
            top: 0;
            background: var(--dbp-warning-surface);
            color: var(--dbp-on-warning-surface);
            width: calc(100% - 2em);
            padding: 1em;
            z-index: 10;
        }

        .close-confirmation-warning h3 {
            margin: 0 0 0.5em;
            font-weight: bold;
        }

        .close-confirmation-warning p {
            margin: 0;
        }

        .main-content.close-confirmation:after {
            content: '';
            position: absolute;
            display: block;
            width: 100%;
            height: 100%;
            top: 0;
            left: 0;
            background-color: rgba(0, 0, 0, 0.2);
            z-index: 9;
        }

        .footer-actions,
        .close-confirmation-actions {
            display: flex;
            flex-wrap: wrap;
            justify-content: flex-end;
            gap: 1em;
        }

        .footer-actions[hidden] {
            display: none;
        }

        .close-confirmation {
            width: 100%;
        }

        .main-content {
            display: flex;
            flex-direction: column;
            min-width: 0;
            min-height: 0;
            height: 100%;
            container: main-content / inline-size;
        }

        .grants-list-container {
            overflow-y: auto;
            min-height: 0;
            margin-top: 1.5em;
            /* prevent cut off of the focus-indicator on buttons */
            padding-inline: 3px;
        }

        .grant-holders-list {
            container-name: role-line;
            container-type: inline-size;
        }

        .grant-holder-section {
            padding-block: 1.5em;
            border-top: 1px solid var(--dbp-content);
        }

        .grant-holder-section.highlighted {
            animation: highlight 1s ease-in;
        }

        @keyframes highlight {
            0% {
                background-color: transparent;
            }
            80% {
                background-color: var(--dbp-selected);
            }
            100% {
                background-color: transparent;
            }
        }

        @container main-content (width < 600px) {
            .add-resource-container {
                grid-template-columns: 1fr;
            }

            .grant-holder {
                flex-direction: column;
                align-items: flex-start;
            }
        }

        .grant-holder-heading {
            display: flex;
            flex-wrap: wrap;
            justify-content: space-between;
            align-items: baseline;
            gap: 0.5em;
            font-size: 1em;
            margin: 0 0 1em;
            overflow-wrap: anywhere;
        }

        .grant-holder {
            display: flex;
            gap: 0.5em;
            align-items: baseline;
        }

        .holder-type-icon {
            width: 18px;
            height: 18px;
        }

        .grant-holder-name {
            font-weight: bold;
            display: inline-block;
            margin-left: 0.25em;
        }

        .grant-holder-email {
            font-weight: normal;
        }

        .grant-holder-roles {
            list-style: none;
            margin: 0 0 1em;
            padding: 0;
            display: grid;
            gap: 0.75em;
        }

        .role-grant-row {
            display: flex;
            align-items: center;
            gap: 1em;
            position: relative;
        }

        .role-grant-row dbp-icon-button {
            height: 100%;
        }

        .role-grant-row.marked-to-delete dbp-icon-button {
            background-color: var(--dbp-background);
        }

        .unsaved-role-row {
            /*background-color: var(--dbp-selected);*/
            background: linear-gradient(to right, var(--dbp-selected) 91%, white 91% 100%);
            background: linear-gradient(
                to right,
                var(--dbp-selected) calc(100% - 40px),
                var(--dbp-background) calc(100% - 40px) 100%
            );
        }

        .role-grant-name-share-container {
            display: flex;
            gap: 0.5em;
            flex-grow: 1;
            flex-wrap: wrap;
            justify-content: space-between;
        }

        .unsaved-role-row select {
            background: var(--dbp-selected);
            color: #222120;
            border-color: #222120;
        }

        .role-grant-row.marked-to-delete:after {
            content: '';
            display: block;
            height: 2px;
            width: calc(100% - 40px - 1em);
            left: 0.5em;
            background: #181818;
            opacity: 0.5;
            position: absolute;
            top: calc(50% - 1px);
            pointer-events: none;
        }

        .role-grant-name-selector-wrapper {
            overflow-wrap: anywhere;
            flex-basis: 250px;
            position: relative;
        }

        .role-grant-name-selector-wrapper:after {
            content: '';
            width: 1em;
            height: 1em;
            display: block;
            position: absolute;
            top: 50%;
            transform: translateY(-50%);
            right: 0.5em;
            background-color: var(--dbp-content);
            mask: url('${unsafeCSS(getIconSVGURL('chevron-down'))}') center / contain no-repeat;
            -webkit-mask: url('${unsafeCSS(getIconSVGURL('chevron-down'))}') center / contain
                no-repeat;
            pointer-events: none;
        }

        .unsaved-role-row .role-grant-name-selector-wrapper:after {
            background-color: #222120;
        }

        .role-grant-name-selector-wrapper select {
            height: 40px;
        }

        .role-grant-name-selector-wrapper:has(select:open)::after {
            transform: translateY(-50%) rotate(180deg);
        }

        .role-grant-name-selector {
            width: 100%;
            height: 100%;
            padding: 0 1em;
            max-width: calc(250px - 2em);
        }

        .role-grant-name-selector option {
            background-color: var(--dbp-background);
            color: var(--dbp-content);
        }

        .role-grant-shareable {
            display: flex;
            align-items: center;
            gap: 0.5em;
            flex-shrink: 0;
            height: 40px;
            padding: 0 0 0 0.4em;
        }

        .role-grant-shareable input[type='checkbox'] {
            width: 1.25em;
            height: 1.25em;
        }

        .add-role-button-container {
            display: flex;
            gap: 1em;
            /*justify-content: space-between;*/
        }

        @container role-line (width < 550px ) {
            .grant-holder-section > div {
                padding-left: 0.5em;
            }

            .grant-holder-roles > .role-grant-row {
                padding-left: 0.5em;
            }

            .role-grant-row {
                gap: 0;
            }

            .role-grant-row dbp-icon-button {
                margin-top: 0.75em;
            }

            .role-grant-name-share-container {
                flex-direction: column;
                align-items: flex-start;
            }

            .role-grant-name-selector-wrapper {
                flex-basis: initial;
                width: calc(100% - 0.5em);
                padding-top: 0.5em;
            }

            .role-grant-name-selector-wrapper select {
                width: 100%;
                max-width: calc(100% - 2em - 2px);
            }

            .role-grant-shareable {
                padding-left: 0;
                position: relative;
            }

            .role-grant-row.marked-to-delete:after {
                display: none;
            }

            /* select chevron background */
            .role-grant-name-selector-wrapper:after {
                right: 1.5em;
                top: calc(50% + 0.25em);
            }

            .role-grant-row.marked-to-delete .role-grant-name-selector-wrapper:before,
            .role-grant-row.marked-to-delete .role-grant-shareable:before {
                content: '';
                display: block;
                height: 2px;
                width: calc(100% - 1em);
                left: 0.5em;
                background: #181818;
                position: absolute;
                pointer-events: none;
            }

            .role-grant-row.marked-to-delete .role-grant-name-selector-wrapper:before {
                opacity: 1;
                top: calc(50% - 1px + 0.25em);
            }

            .role-grant-row.marked-to-delete .role-grant-shareable:before {
                opacity: 0.35;
                top: calc(50% - 1px);
            }
        }

        @media (max-width: 999px) {
            .close-confirmation-warning {
                bottom: 0;
                top: initial;
            }
        }
    `;
}
