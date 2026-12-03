import {globSync} from 'node:fs';
import serve from 'rollup-plugin-serve';
import emitEJS from 'rollup-plugin-emit-ejs';
import {
    getBuildInfo,
    assetPlugin,
    getDistPath,
    getPackagePath,
    getResolveModules,
    getPort,
} from '@dbp-toolkit/dev-utils';
import {createRequire} from 'node:module';
import process from 'node:process';
import url from 'node:url';

const require = createRequire(import.meta.url);
const pkg = require('./package.json');
const privatePath = await getDistPath(pkg.name);
const basePath = '/dist/';
const build = typeof process.env.BUILD !== 'undefined' ? process.env.BUILD : 'local';
console.log('build: ' + build);
const matomoUrl = 'https://analytics.tugraz.at/';
const matomoSiteId = 131;
const buildFull = process.env.ROLLUP_WATCH !== 'true' && build !== 'test';

export default {
    input:
        build != 'test'
            ? ['src/dbp-matomo.js', 'src/dbp-matomo-demo.js']
            : globSync('test/**/*.js').filter((file) => file !== 'test/runner.js'),
    treeshake: build !== 'test',
    output: {
        dir: 'dist',
        entryFileNames: '[name].js',
        chunkFileNames: 'shared/[name].[hash].js',
        format: 'esm',
        sourcemap: true,
        minify: buildFull,
        cleanDir: true,
    },
    resolve: {
        modules: getResolveModules(),
    },
    plugins: [
        emitEJS({
            src: 'assets',
            include: ['**/*.ejs', '**/.*.ejs'],
            data: {
                getUrl: (p) => {
                    return url.resolve(basePath, p);
                },
                getPrivateUrl: (p) => {
                    return `${privatePath}/${p}`;
                },
                name: pkg.name,
                environment: build,
                matomoUrl: matomoUrl,
                matomoSiteId: matomoSiteId,
                buildInfo: getBuildInfo(build),
            },
        }),
        await assetPlugin(pkg.name, 'dist', {
            copyTargets: [
                {
                    src: await getPackagePath('@dbp-toolkit/common', 'assets/demo-fonts.css'),
                    dest: `dist/${privatePath}/fonts`,
                },
                {
                    src: await getPackagePath('@fontsource/nunito-sans', '.'),
                    dest: `dist/${privatePath}/fonts`,
                    rename: 'nunito-sans',
                },
                {src: 'assets/index.html', dest: 'dist'},

                {src: 'assets/favicon.ico', dest: 'dist'},
            ],
        }),
        process.env.ROLLUP_WATCH === 'true'
            ? serve({
                  contentBase: 'dist',
                  host: '127.0.0.1',
                  port: await getPort('127.0.0.1', [8002, 8004]),
              })
            : false,
    ],
};
