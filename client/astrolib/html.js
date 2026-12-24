// Decode one layer of CVR entities. Only pass individual references to the
// browser's decoder so literal markup and ordinary ampersands stay intact.
// Some labels also include a backslash before an escaped character.
const decoder = document.createElement('textarea');
const entity = /\\?(&(?:#\d+|#[xX][\da-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);)/g;

export function decodeHtmlEntities(value) {
    return String(value ?? '').replace(entity, (match, reference) => {
        decoder.innerHTML = reference;
        return decoder.value === reference ? match : decoder.value;
    });
}

const escapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

// For plain strings in HTML text or quoted attributes. Keep IDs and local
// settings literal, even when they contain something that looks like an entity.
export function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, char => escapes[char]);
}

// Use for CVR display strings in templates. For textContent use the decoder alone.
export function apiTextHtml(value) {
    return escapeHtml(decodeHtmlEntities(value));
}
