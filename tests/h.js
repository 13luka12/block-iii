let pass = 0, fail = 0; const fails = [];
function t(name, cond, extra) { if (cond) pass++; else { fail++; fails.push(name + (extra !== undefined ? '  -> ' + JSON.stringify(extra) : '')); } }
function section(n) { /* quiet */ }
function done(label) {
  fails.forEach(f => console.log('  FAIL ' + f));
  console.log(label + ': ' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
}
module.exports = { t, section, done };
