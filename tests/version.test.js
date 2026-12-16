// Release hygiene: the three version numbers must agree, or phones won't update (web) or will nag (Android).
const { t, done } = require('./h');
const fs = require('fs'), path = require('path');
const R = f => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const html = R('index.html').match(/APP_VERSION = '([\d.]+)'/)[1];
const sw = R('sw.js').match(/VERSION = 'v([\d.]+)'/)[1];
const vj = JSON.parse(R('version.json')).version;
t('index.html, sw.js and version.json agree', html === sw && sw === vj, { html, sw, vj });
global.window = undefined; global.localStorage = undefined;
const N = require('../js/native.js');
const nw = globalThis.B3Native.newer;
t('version compare', nw('1.0.10', '1.0.9') && nw('1.1.0', '1.0.99') && !nw('1.0.0', '1.0.0') && !nw('0.9.9', '1.0.0'));
done('version');
