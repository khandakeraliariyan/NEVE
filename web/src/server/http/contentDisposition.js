// The Content-Disposition header for a download. A header can't hold letters
// such as Bangla ones, so the name is sent twice: with those letters replaced,
// and in full in the encoded filename* form that browsers prefer.
export function attachment(filename) {
    const plain = filename.replace(/[^\x20-\x7e]+/g, "-").replace(/["\\]/g, "").replace(/-{2,}/g, "-");
    const encoded = encodeURIComponent(filename).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
    return `attachment; filename="${plain}"; filename*=UTF-8''${encoded}`;
}
