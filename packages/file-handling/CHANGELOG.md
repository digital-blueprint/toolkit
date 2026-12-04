# Changelog

## Unreleased

- Let host applications replace the source and sink dialogs using the cancelable `dbp-file-dialog-open` event.
- Nextcloud file picker: fix the error "can't access property "off", this.tabulatorTable is null" when the file picker is removed before its first render finished (task #76111, subtask #49534)

## 0.3.14

- Send unsupported file type errors to the configured notification target

## 0.3.12

- Add event `dbp-file-sink-dialog-closed` when the file sink dialog is closed

## 0.3.8

- Add event `dbp-file-source-dialog-closed` when the file source dialog is closed
