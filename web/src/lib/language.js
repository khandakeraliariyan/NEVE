// Neve reads and answers in English only. These find Bangla in what people send.
// The taka sign (৳) is a currency symbol rather than Bangla text, so it doesn't count.
const BANGLA = /[\u0980-\u09F1\u09F4-\u09FF]/u;
const BANGLA_ALL = new RegExp(BANGLA.source, "gu");

export const hasBangla = (text) => BANGLA.test(String(text ?? ""));

// The share of the letters, marks and digits in the text that are Bangla, from 0 to 1.
export function banglaShare(text) {
    const value = String(text ?? "");
    const bangla = value.match(BANGLA_ALL)?.length ?? 0;
    if (!bangla) return 0;
    const all = value.match(/[\p{L}\p{M}\p{N}]/gu)?.length ?? 0;
    return bangla / Math.max(all, bangla);
}
