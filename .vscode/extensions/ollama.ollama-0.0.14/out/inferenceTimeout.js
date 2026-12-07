"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.maximumInferenceTimeoutMinutes = exports.minimumInferenceTimeoutMinutes = exports.defaultInferenceTimeoutMinutes = void 0;
exports.inferenceTimeoutMilliseconds = inferenceTimeoutMilliseconds;
exports.defaultInferenceTimeoutMinutes = 10;
exports.minimumInferenceTimeoutMinutes = 1;
exports.maximumInferenceTimeoutMinutes = 60;
function inferenceTimeoutMilliseconds(value) {
    const minutes = typeof value === 'number'
        && Number.isInteger(value)
        && value >= exports.minimumInferenceTimeoutMinutes
        && value <= exports.maximumInferenceTimeoutMinutes
        ? value
        : exports.defaultInferenceTimeoutMinutes;
    return minutes * 60 * 1000;
}
//# sourceMappingURL=inferenceTimeout.js.map