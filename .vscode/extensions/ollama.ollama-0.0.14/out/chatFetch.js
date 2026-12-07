"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.trustedCACertificates = trustedCACertificates;
exports.createChatFetch = createChatFetch;
const undici_1 = require("undici");
const node_tls_1 = require("node:tls");
function trustedCACertificates(loadCertificates = node_tls_1.getCACertificates) {
    return [...new Set([
            ...loadCertificates('default'),
            ...loadCertificates('system')
        ])];
}
function createChatFetch(headersTimeout, loadCertificates = node_tls_1.getCACertificates, bodyTimeout = 0) {
    const dispatcher = new undici_1.Agent({
        headersTimeout,
        bodyTimeout,
        connect: { ca: trustedCACertificates(loadCertificates) }
    });
    let disposed = false;
    // The Ollama SDK keeps only the body until iteration starts. Keep its Response
    // alive so Undici's finalizer cannot cancel that unread stream.
    const responses = new Set();
    return {
        fetch: async (input, init) => {
            const response = await (0, undici_1.fetch)(input, {
                ...init,
                dispatcher
            });
            responses.add(response);
            return response;
        },
        dispose: () => {
            if (disposed) {
                return;
            }
            disposed = true;
            responses.clear();
            void dispatcher.destroy().catch(() => undefined);
        }
    };
}
//# sourceMappingURL=chatFetch.js.map