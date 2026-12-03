import {css} from 'lit';

/**
 * @typedef {Element & {value: unknown, shouldOmitEmptyValue?: () => boolean}} FormElementComponent
 */

export const sanitizeForHtmlId = (str) => {
    return str
        .replace(/[^a-z0-9]/gi, '-') // Replace non-alphanumeric characters with hyphens
        .replace(/^-+|-+$/g, '') // Remove leading and trailing hyphens
        .replace(/^[0-9]/, 'id-$&') // Prepend 'id-' if the string starts with a number
        .toLowerCase(); // Convert to lowercase
};

export const getFieldsetCSS = () => {
    // language=css
    return css`
        fieldset {
            border: none;
            margin: 10px 0;
            padding: 0;
        }

        fieldset label {
            font-weight: var(--dbp-label-font-weight, var(--dbp-font-weight-bold));
            margin-bottom: var(--dbp-label-margin-bottom, 0);
            display: block;
        }

        fieldset input:not([type='radio']):not([type='checkbox']),
        fieldset select,
        fieldset textarea {
            box-sizing: border-box;
            width: 100%;
            padding: 2px 5px;
            border: var(--dbp-border);
            background-color: var(--dbp-background);
            color: var(--dbp-content);
            min-height: 2rem;
        }
    `;
};

/**
 * Validates all required fields in the form.
 * @param {HTMLFormElement} formElement
 * @param {boolean} silent - If true, validates without showing error messages (default: false)
 * @returns {Promise<boolean>} true if all required fields are valid, false otherwise
 */
export const validateRequiredFields = async (formElement, silent = false) => {
    const elementWebComponents = getElementWebComponents(formElement);
    const data = gatherFormDataFromElement(formElement);

    const evaluationPromises = elementWebComponents.map((element) => {
        return new Promise((resolve) => {
            const event = new CustomEvent('evaluate', {
                detail: {
                    data: data,
                    respond: resolve, // Pass a callback for the component to use
                    silent: silent, // Pass silent flag to prevent showing validation errors
                },
            });
            element.dispatchEvent(event);
        });
    });

    const responses = await Promise.all(evaluationPromises);
    return !responses.includes(false); // Return true if no component returned false
};

/**
 * Gets all web components in the form that match the "dbp-.*-element" pattern
 * @param {HTMLFormElement} formElement
 * @returns {FormElementComponent[]}
 */
export const getElementWebComponents = (formElement) => {
    return /** @type {FormElementComponent[]} */ (
        Array.from(formElement.getElementsByTagName('*')).filter((el) =>
            el.tagName.toLowerCase().match(/^dbp-.*-element$/),
        )
    );
};

/**
 * Converts an object to a string that can be used as a data-value attribute to support non-primitive values
 * @param {unknown} myObject
 * @returns {string}
 */
export const stringifyForDataValue = (myObject) => {
    return JSON.stringify(myObject).replace(/"/g, '&quot;');
};

export const gatherFormDataFromElement = (formElement) => {
    let customElementValues = {};

    // Gather data from "dbp-.*-element" web components
    const elementWebComponents = getElementWebComponents(formElement);
    elementWebComponents.forEach((element) => {
        const name = element.getAttribute('name') || element.id;
        if (!element.shouldOmitEmptyValue?.()) {
            customElementValues[name] = element.value;
        }
    });

    // Check if any elements have a "data-value" attribute, because we want to use that value instead of the form value
    // Objects, that were stringify-ed by stringifyForDataValue are also supported
    const elementsWithDataValue = formElement.querySelectorAll('[data-value]');
    let dataValues = {};
    elementsWithDataValue.forEach((element) => {
        const formElement = /** @type {FormElementComponent} */ (element);
        if (formElement.shouldOmitEmptyValue?.()) return;

        const name = element.getAttribute('name') || element.id;
        const rawValue = element.getAttribute('data-value');
        // Reverse encoding before parsing
        const decodedValue = rawValue.replace(/&quot;/g, '"');

        try {
            dataValues[name] = JSON.parse(decodedValue);
        } catch {
            dataValues[name] = rawValue; // If JSON parsing fails, return the raw string
        }
    });

    const data = {};

    // 1. First, add all custom element values as the base
    for (let [key, value] of Object.entries(customElementValues)) {
        setNestedValue(data, key, value);
    }

    // 2. Then process form data, which can override custom element values
    const formData = new FormData(formElement);
    for (let [key, value] of formData.entries()) {
        setNestedValue(data, key, value);
    }

    // 3. Finally, apply dataValues which have the highest priority
    for (let [key, value] of Object.entries(dataValues)) {
        setNestedValue(data, key, value);
    }

    return data;
};

export const setNestedValue = (obj, path, value) => {
    const keys = path.replace(/\]/g, '').split('[');
    let current = obj;

    for (let i = 0; i < keys.length; i++) {
        const key = keys[i];
        if (i === keys.length - 1) {
            // Last key, set the value
            current[key] = value;
        } else {
            // Not the last key, create nested object if it doesn't exist
            if (!current[key] || typeof current[key] !== 'object') {
                current[key] = {};
            }
            current = current[key];
        }
    }
};
