// 下单数量校验：流体以 mB 为单位，必须为正整数；物品同样要求正数。
export function normalizeOrderAmount(amount, stackType) {
    const numeric = Number(amount);

    if (!Number.isFinite(numeric) || numeric <= 0) {
        return { valid: false, amount: Number.NaN, message: '下单数量必须是正数' };
    }

    if (stackType === 'fluid' && !Number.isInteger(numeric)) {
        return { valid: false, amount: numeric, message: '流体数量必须是正整数（单位 mB）' };
    }

    return { valid: true, amount: numeric, message: '' };
}
