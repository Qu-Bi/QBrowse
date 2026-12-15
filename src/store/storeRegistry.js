// Lightweight registry to break circular static/dynamic store imports cleanly.
const STORE_REGISTRY = new Map();

export function registerStore(name, store) {
    if (name && store) {
        STORE_REGISTRY.set(name, store);
    }
    return store;
}

export function getStore(name) {
    return STORE_REGISTRY.get(name) || null;
}
