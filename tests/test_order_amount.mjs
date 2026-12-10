import test from 'node:test';
import assert from 'node:assert/strict';

import { normalizeOrderAmount } from '../website/src/utils/validation.js';

test('流体数量接受正整数', () => {
    for (const amount of [1, 1000, '4000']) {
        const result = normalizeOrderAmount(amount, 'fluid');
        assert.equal(result.valid, true);
        assert.equal(result.amount, Number(amount));
    }
});

test('流体数量拒绝零、负数和非数字', () => {
    for (const amount of [0, -1, '', 'abc', null, undefined, Number.NaN, Infinity]) {
        const result = normalizeOrderAmount(amount, 'fluid');
        assert.equal(result.valid, false, `amount ${String(amount)} should be rejected`);
        assert.match(result.message, /正数/);
    }
});

test('流体数量拒绝小数', () => {
    const result = normalizeOrderAmount(1.5, 'fluid');
    assert.equal(result.valid, false);
    assert.match(result.message, /正整数/);
});

test('物品数量保留原有正数校验', () => {
    assert.equal(normalizeOrderAmount(2.5, 'item').valid, true);
    assert.equal(normalizeOrderAmount(0, 'item').valid, false);
    assert.equal(normalizeOrderAmount(-2, 'item').valid, false);
});
