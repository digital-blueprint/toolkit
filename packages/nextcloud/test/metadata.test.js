import assert from 'node:assert/strict';
import {test} from 'node:test';
import {getMetadataText} from '../src/activities.js';
import {getTranslator} from '../src/i18n.js';

test('activity metadata prefers the full locale, then its base, then English', () => {
    const metadata = {
        element: 'dbp-demo',
        routing_name: 'demo',
        short_name: {en: 'Activity', de: 'Aktivität', de_AT: 'Tätigkeit'},
        description: {},
    };
    assert.equal(getMetadataText(metadata, 'short_name', 'de_AT'), 'Tätigkeit');
    assert.equal(getMetadataText(metadata, 'short_name', 'de-DE'), 'Aktivität');
    assert.equal(getMetadataText(metadata, 'short_name', 'it'), 'Activity');
    assert.equal(getMetadataText(metadata, 'name', 'en'), '');
});

test('picker strings respect the Nextcloud locale, including plural forms', () => {
    const t = getTranslator('de_DE');
    assert.equal(t('chooseCount', {count: 1}), '1 Datei auswählen');
    assert.equal(t('chooseCount', {count: 3}), '3 Dateien auswählen');
    assert.equal(getTranslator('it')('chooseCount', {count: 3}), 'Choose 3 files');
});
