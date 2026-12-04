import assert from 'node:assert/strict';
import {test} from 'node:test';

// Provide the Nextcloud page metadata read by @nextcloud/auth and @nextcloud/router.
const head = {
    dataset: {requesttoken: 'test-token'},
    getAttribute: (name) => (name === 'data-user' ? 'demo user' : null),
};
globalThis.document = {
    head,
    getElementsByTagName: (name) => (name === 'head' ? [head] : []),
};
globalThis.window = {
    _oc_webroot: '/cloud',
    location: new URL('https://nextcloud.example/cloud/apps/demo/'),
    localStorage: {},
};

const {downloadNode, uploadFiles} = await import('../src/webdav.js');

test('downloads picker files with the Nextcloud session and preserves file metadata', async (t) => {
    const fetch = t.mock.method(globalThis, 'fetch', () => new Response('contents'));
    const file = await downloadNode({
        source: '/cloud/remote.php/dav/files/demo user/ex#ample.txt',
        encodedSource: '/cloud/remote.php/dav/files/demo%20user/ex%23ample.txt',
        basename: 'ex#ample.txt',
        mime: 'text/plain',
        mtime: new Date(1000),
    });
    const [url, options] = fetch.mock.calls[0].arguments;
    assert.equal(url.pathname, '/cloud/remote.php/dav/files/demo%20user/ex%23ample.txt');
    assert.equal(options.headers.get('requesttoken'), 'test-token');
    assert.equal(options.credentials, 'same-origin');
    assert.equal(options.redirect, 'error');
    assert.equal(file.name, 'ex#ample.txt');
    assert.equal(file.type, 'text/plain');
    assert.equal(file.lastModified, 1000);
    assert.equal(await file.text(), 'contents');
});

test('never sends the Nextcloud request token to another origin', async (t) => {
    const fetch = t.mock.method(globalThis, 'fetch');
    await assert.rejects(
        downloadNode({source: 'https://other.example/file.txt', basename: 'file.txt'}),
        /same-origin Nextcloud URL/,
    );
    assert.equal(fetch.mock.callCount(), 0);
});

test('uses conditional PUTs and retries with a different name on collision', async (t) => {
    const fetch = t.mock.method(globalThis, 'fetch', (url, options) => {
        assert.equal(options.method, 'PUT');
        assert.equal(options.headers.get('if-none-match'), '*');
        assert.equal(options.headers.get('content-type'), 'application/pdf');
        const exists = url.pathname.endsWith('/report.pdf');
        return new Response(null, {status: exists ? 412 : 201});
    });
    const file = new File(['contents'], 'report.pdf', {type: 'application/pdf'});
    await uploadFiles('/My folder', [file, file]);
    assert.deepEqual(
        fetch.mock.calls.map(({arguments: [url]}) => decodeURIComponent(url.pathname)),
        ['report.pdf', 'report (2).pdf', 'report (3).pdf'].map(
            (name) => `/cloud/remote.php/dav/files/demo user/My folder/${name}`,
        ),
    );
});
