const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'MathJaxOption.js'), 'utf8');

function loadOptions() {
    const calls = [];
    const hub = {
        Config(options) {
            assert.equal(this, hub);
            // Build local arrays and objects for strict comparisons across realms.
            calls.push(JSON.parse(JSON.stringify(options)));
        },
    };
    const context = {MathJax: {Hub: hub}};
    vm.runInNewContext(source, context, {filename: 'MathJaxOption.js'});
    assert.equal(calls.length, 1);
    assert.deepEqual(Object.keys(context), ['MathJax']);
    return calls[0];
}

test('configures the MathJax 2 browser global directly with no loader', () => {
    const options = loadOptions();
    assert.equal(options['HTML-CSS'].scale, 120);
    assert.deepEqual(options.TeX.extensions, ['color.js', 'AMSmath.js', 'AMScd.js', 'enclose.js']);
    assert.deepEqual(options.TeX.equationNumbers, {autoNumber: 'AMS'});
});

test('keeps both WordPress spellings and the escaped LaTeX inline pair', () => {
    const {tex2jax} = loadOptions();
    assert.deepEqual(tex2jax.inlineMath, [['$latex', '$'], ['$LATEX', '$'], ['\\(', '\\)']]);
    assert.equal(tex2jax.processEscapes, true);
});

test('matches display math without treating bare square brackets as math', () => {
    assert.deepEqual(loadOptions().tex2jax.displayMath, [['$$', '$$'], ['\\[', '\\]']]);
});

test('retains established aliases and adds corrected spellings', () => {
    const {Macros: macros} = loadOptions().TeX;
    for (const [canonical, ...aliases] of [
        ['evaluated', 'evaleted', 'eval'],
        ['differential', 'diferential', 'dd'],
        ['variation', 'varidation', 'var'],
        ['matrixquantity', 'matrixquantiry', 'mqty'],
        ['pqty', 'qty'],
        ['matrixelement', 'matrixel', 'mel'],
    ]) {
        for (const alias of aliases) {
            assert.deepEqual(macros[alias], macros[canonical], alias);
        }
    }
});

test('groups the curly-brace quantity and spells the given condition correctly', () => {
    const {Macros: macros} = loadOptions().TeX;
    assert.deepEqual(macros.quantity, ['{\\left\\{ #1 \\right\\}}', 1]);
    assert.match(macros.qgiven[0], /\\text\{given\}/);
});

test('preserves TeX arguments and defaults', () => {
    const {Macros: macros} = loadOptions().TeX;
    assert.deepEqual(macros.N, ['{\\mathbb N}']);
    assert.deepEqual(macros.sin.slice(1), [2, '']);
    assert.deepEqual(macros.dv.slice(1), [3, '']);
    assert.deepEqual(macros.mel.slice(1), [3]);
    for (const [name, [replacement, arity = 0, defaultValue]] of Object.entries(macros)) {
        let depth = 0;
        for (let index = 0; index < replacement.length; index += 1) {
            if (replacement[index] === '\\') {
                index += 1; // Control symbols such as \{ are not group delimiters.
            } else if (replacement[index] === '{') {
                depth += 1;
            } else if (replacement[index] === '}') {
                depth -= 1;
                assert.ok(depth >= 0, name);
            }
        }
        assert.equal(depth, 0, name);
        const args = Array.from(replacement.matchAll(/#([1-9])/g), (match) => Number(match[1]));
        assert.equal(Math.max(0, ...args), arity, name);
        if (defaultValue !== undefined) {
            assert.equal(typeof defaultValue, 'string', name);
            assert.ok(arity > 0, name);
        }
    }
});
