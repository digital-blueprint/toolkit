import {getCurrentUser, getRequestToken} from '@nextcloud/auth';
import {generateRemoteUrl} from '@nextcloud/router';

/**
 * Attach the Nextcloud request token only to requests to this Nextcloud instance.
 *
 * @param {string} path
 * @param {RequestInit} [options]
 */
function request(path, options) {
    const url = new URL(path, window.location.href);
    if (url.origin !== window.location.origin) {
        throw new Error('Expected a same-origin Nextcloud URL');
    }
    const headers = new Headers(options?.headers);
    const token = getRequestToken();
    if (token) {
        headers.set('requesttoken', token);
    }
    return fetch(url, {...options, credentials: 'same-origin', redirect: 'error', headers});
}

/**
 * @param {{source: string, encodedSource?: string, basename: string, mime?: string, mtime?: Date}} node
 */
export async function downloadNode(node) {
    const response = await request(node.encodedSource ?? node.source);
    if (!response.ok) {
        throw new Error(`Downloading "${node.basename}" failed: ${response.status}`);
    }
    const blob = await response.blob();
    return new File([blob], node.basename, {
        type: node.mime || blob.type,
        lastModified: node.mtime?.getTime() ?? Date.now(),
    });
}

/** @param {string} name @param {number} attempt */
function candidateName(name, attempt) {
    if (attempt === 1) {
        return name;
    }
    const index = name.lastIndexOf('.');
    return index > 0
        ? `${name.slice(0, index)} (${attempt})${name.slice(index)}`
        : `${name} (${attempt})`;
}

/** @param {string} directory @param {File[]} files */
export async function uploadFiles(directory, files) {
    const user = getCurrentUser();
    if (!user) {
        throw new Error('No Nextcloud user is logged in');
    }
    const root = generateRemoteUrl(`dav/files/${encodeURIComponent(user.uid)}`);
    const folders = directory.split('/').filter(Boolean);
    if (folders.some((name) => name === '.' || name === '..')) {
        throw new Error('Expected a folder in the current Nextcloud user’s files');
    }
    const used = new Set();
    for (const file of files) {
        if (!file.name || /[/\\]/.test(file.name) || file.name === '.' || file.name === '..') {
            throw new Error('Expected a file name without a path');
        }
        for (let attempt = 1; ; attempt++) {
            const name = candidateName(file.name, attempt);
            if (used.has(name)) continue;
            const path = [root, ...[...folders, name].map(encodeURIComponent)].join('/');
            const response = await request(path, {
                method: 'PUT',
                headers: {
                    'Content-Type': file.type || 'application/octet-stream',
                    // Enforce no-overwrite on the server, even across concurrent uploads.
                    'If-None-Match': '*',
                },
                body: file,
            });
            if (response.status === 412 && attempt < 1000) {
                used.add(name);
                continue;
            }
            if (!response.ok) {
                throw new Error(`Uploading "${name}" failed: ${response.status}`);
            }
            used.add(name);
            break;
        }
    }
}
