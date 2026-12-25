// Word-by-word comparison of two versions of a clause, for showing changes as
// a lawyer's redline. Returns [{ type: "same" | "removed" | "added", text }].

const tokens = (text) => String(text ?? "").match(/\s+|[\p{L}\p{M}\p{N}]+(?:[.,'’-][\p{L}\p{M}\p{N}]+)*|[^\s]/gu) ?? [];

export function redline(before, after) {
    const a = tokens(before);
    const b = tokens(after);
    const width = b.length + 1;
    // lengths[i * width + j]: the longest common run of a from i and b from j.
    const lengths = new Uint16Array((a.length + 1) * width);
    for (let i = a.length - 1; i >= 0; i -= 1) {
        for (let j = b.length - 1; j >= 0; j -= 1) {
            lengths[i * width + j] = a[i] === b[j] ? lengths[(i + 1) * width + j + 1] + 1 : Math.max(lengths[(i + 1) * width + j], lengths[i * width + j + 1]);
        }
    }
    const steps = [];
    let i = 0;
    let j = 0;
    while (i < a.length || j < b.length) {
        if (i < a.length && j < b.length && a[i] === b[j]) {
            steps.push(["same", a[i]]);
            i += 1;
            j += 1;
        } else if (i < a.length && (j === b.length || lengths[(i + 1) * width + j] >= lengths[i * width + j + 1])) {
            steps.push(["removed", a[i]]);
            i += 1;
        } else {
            steps.push(["added", b[j]]);
            j += 1;
        }
    }
    // Group each changed stretch: all removed words, then all added ones. A
    // lone space between two changes joins them, so phrases read whole.
    const parts = [];
    let removed = "";
    let added = "";
    const push = (type, text) => {
        if (!text) return;
        if (parts.at(-1)?.type === type) parts.at(-1).text += text;
        else parts.push({ type, text });
    };
    const flush = () => {
        push("removed", removed);
        push("added", added);
        removed = "";
        added = "";
    };
    steps.forEach(([type, text], index) => {
        if (type === "removed") removed += text;
        else if (type === "added") added += text;
        else if ((removed || added) && /^\s+$/.test(text) && steps[index + 1] && steps[index + 1][0] !== "same") {
            removed += text;
            added += text;
        } else {
            flush();
            push("same", text);
        }
    });
    flush();
    return parts;
}
