import {createInstance} from 'i18next';

const i18n = createInstance();
void i18n.init({
    initAsync: false,
    fallbackLng: 'en',
    interpolation: {escapeValue: false},
    resources: {
        en: {
            translation: {
                activities: 'Activities',
                openNavigation: 'Open navigation',
                noActivities: 'No activities are available.',
                notConfigured: 'This app is not configured yet',
                setupInstructions: 'Ask your administrator to configure this app.',
                openSettings: 'Open app settings',
                activityLoadFailed: 'The activity could not be loaded',
                reloadPage: 'Please reload the page. The app might have been updated.',
                loggedIn: 'Logged in',
                login: 'Log in',
                checkingLogin: 'Checking login …',
                chooseFiles: 'Choose files',
                uploadFromDevice: 'Upload from device',
                choose: 'Choose',
                chooseCount_one: 'Choose {{count}} file',
                chooseCount_other: 'Choose {{count}} files',
                pickerError: 'The Nextcloud file picker could not be opened',
                loadingFiles_one: 'Loading {{count}} file from Nextcloud …',
                loadingFiles_other: 'Loading {{count}} files from Nextcloud …',
                loadFilesError: 'The selected files could not be loaded from Nextcloud',
                saveFiles_one: 'Save {{count}} file',
                saveFiles_other: 'Save {{count}} files',
                downloadInstead: 'Download instead',
                saveInFolder: 'Save in {{folder}}',
                home: 'Home',
                savingFiles_one: 'Saving {{count}} file to Nextcloud …',
                savingFiles_other: 'Saving {{count}} files to Nextcloud …',
                savedFiles_one: 'Saved {{count}} file in {{folder}}',
                savedFiles_other: 'Saved {{count}} files in {{folder}}',
                saveFilesError: 'The files could not be saved to Nextcloud',
            },
        },
        de: {
            translation: {
                activities: 'Aktivitäten',
                openNavigation: 'Navigation öffnen',
                noActivities: 'Es sind keine Aktivitäten verfügbar.',
                notConfigured: 'Diese App ist noch nicht konfiguriert',
                setupInstructions:
                    'Wenden Sie sich an Ihre Administration, um diese App zu konfigurieren.',
                openSettings: 'App-Einstellungen öffnen',
                activityLoadFailed: 'Die Aktivität konnte nicht geladen werden',
                reloadPage:
                    'Bitte laden Sie die Seite neu. Die App wurde möglicherweise aktualisiert.',
                loggedIn: 'Angemeldet',
                login: 'Anmelden',
                checkingLogin: 'Anmeldung wird geprüft …',
                chooseFiles: 'Dateien auswählen',
                uploadFromDevice: 'Vom Gerät hochladen',
                choose: 'Auswählen',
                chooseCount_one: '{{count}} Datei auswählen',
                chooseCount_other: '{{count}} Dateien auswählen',
                pickerError: 'Die Nextcloud-Dateiauswahl konnte nicht geöffnet werden',
                loadingFiles_one: '{{count}} Datei wird aus Nextcloud geladen …',
                loadingFiles_other: '{{count}} Dateien werden aus Nextcloud geladen …',
                loadFilesError:
                    'Die ausgewählten Dateien konnten nicht aus Nextcloud geladen werden',
                saveFiles_one: '{{count}} Datei speichern',
                saveFiles_other: '{{count}} Dateien speichern',
                downloadInstead: 'Stattdessen herunterladen',
                saveInFolder: 'In {{folder}} speichern',
                home: 'Alle Dateien',
                savingFiles_one: '{{count}} Datei wird in Nextcloud gespeichert …',
                savingFiles_other: '{{count}} Dateien werden in Nextcloud gespeichert …',
                savedFiles_one: '{{count}} Datei in {{folder}} gespeichert',
                savedFiles_other: '{{count}} Dateien in {{folder}} gespeichert',
                saveFilesError: 'Die Dateien konnten nicht in Nextcloud gespeichert werden',
            },
        },
    },
});

/** @param {string} locale */
export function getTranslator(locale) {
    return i18n.getFixedT(locale.toLowerCase().replaceAll('_', '-'));
}
