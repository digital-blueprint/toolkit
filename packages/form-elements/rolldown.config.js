import {globSync} from 'node:fs';
import serve from 'rollup-plugin-serve';
import emitEJS from 'rollup-plugin-emit-ejs';
import {
    getPackagePath,
    getDistPath,
    assetPlugin,
    getResolveModules,
    getPort,
} from '@dbp-toolkit/dev-utils';
import {createRequire} from 'node:module';
import process from 'node:process';

const require = createRequire(import.meta.url);
const pkg = require('./package.json');
const privatePath = await getDistPath(pkg.name);
const build = typeof process.env.BUILD !== 'undefined' ? process.env.BUILD : 'local';
const buildFull = process.env.ROLLUP_WATCH !== 'true' && build !== 'test';
console.log('build: ' + build);

export default {
    input:
        build !== 'test'
            ? [
                  'src/build/boolean.js',
                  'src/build/date.js',
                  'src/build/datetime.js',
                  'src/build/enum.js',
                  'src/build/number.js',
                  'src/build/string.js',
                  'src/build/submission-select.js',
                  'src/build/time.js',
                  'src/demo.js',
              ]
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
    moduleTypes: {
        '.css': 'js', // work around rolldown handling the CSS import before the URL plugin cab
    },
    plugins: [
        emitEJS({
            src: 'assets',
            include: ['**/*.ejs'],
            data: {getPrivateUrl: (path) => `${privatePath}/${path}`},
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
                {src: 'assets/favicon.ico', dest: 'dist'},
                {
                    src: await getPackagePath('@dbp-toolkit/common', 'src/spinner.js'),
                    dest: 'dist/' + (await getDistPath(pkg.name)),
                },
                {
                    src: await getPackagePath('@dbp-toolkit/common', 'misc/browser-check.js'),
                    dest: 'dist/' + (await getDistPath(pkg.name)),
                },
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
