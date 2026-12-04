import {assert} from 'chai';

import '../src/dbp-file-source';
import '../src/dbp-file-sink';
import '../src/demo';

suite('dbp-file-source basics', () => {
    let node;

    setup(async () => {
        node = document.createElement('dbp-file-source');
        document.body.appendChild(node);
        await node.updateComplete;
    });

    teardown(() => {
        node.remove();
    });

    test('should render', () => {
        assert.isNotNull(node.shadowRoot);
    });

    test('lets a host intercept a source dialog through shadow DOM and open the default later', () => {
        const host = document.createElement('div');
        host.attachShadow({mode: 'closed'}).append(node);
        document.body.append(host);
        let openDefault;
        let defaultOpens = 0;
        node.openModal = () => defaultOpens++;
        host.addEventListener('dbp-file-dialog-open', (event) => {
            assert.equal(event.detail.element, node);
            assert.equal(event.detail.kind, 'source');
            event.preventDefault();
            openDefault = event.detail.openDefault;
        });
        try {
            node.openDialog();
            assert.equal(defaultOpens, 0);
            assert.isFunction(openDefault);
            openDefault();
            assert.equal(defaultOpens, 1);
        } finally {
            host.remove();
        }
    });

    test('should send unsupported file type errors to the configured notification', () => {
        let notification;
        const handleNotification = (event) => {
            event.preventDefault();
            notification = event.detail;
        };
        window.addEventListener('dbp-notification-send', handleNotification, {once: true});

        node.allowedMimeTypes = 'application/pdf';
        node.notificationTargetId = 'dialog-notification';

        assert.isFalse(node.checkFileType(new File(['content'], 'attachment.txt')));
        assert.equal(notification.targetNotificationId, 'dialog-notification');
    });
});

test('opens the built-in sink dialog if the host does not claim it', () => {
    const sink = document.createElement('dbp-file-sink');
    sink.enabledTargets = 'local';
    let defaultOpens = 0;
    sink.openModal = () => defaultOpens++;
    sink.addEventListener('dbp-file-dialog-open', (event) => {
        assert.equal(event.detail.kind, 'sink');
        assert.equal(event.detail.element, sink);
    });
    sink.openDialog();
    assert.equal(defaultOpens, 1);
});

suite('dbp-file-source demo', () => {
    let node;

    setup(async () => {
        node = document.createElement('dbp-file-source-demo');
        document.body.appendChild(node);
        await node.updateComplete;
    });

    teardown(() => {
        node.remove();
    });

    test('should render', () => {
        assert.isNotNull(node.shadowRoot);
    });

    test('should propagate language changes to file handling components', async () => {
        node.lang = 'en';
        await node.updateComplete;

        const components = node.shadowRoot.querySelectorAll('dbp-file-source, dbp-file-sink');
        assert.lengthOf(components, 6);
        components.forEach((component) => assert.equal(component.lang, 'en'));

        node.lang = 'de';
        await node.updateComplete;

        components.forEach((component) => assert.equal(component.lang, 'de'));
    });
});
