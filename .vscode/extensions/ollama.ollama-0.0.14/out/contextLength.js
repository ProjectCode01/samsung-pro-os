"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.minimumMachineContextLength = void 0;
exports.machineContextLength = machineContextLength;
exports.waitForMachineContextLength = waitForMachineContextLength;
exports.waitForMachineContextCheckBeforeStreaming = waitForMachineContextCheckBeforeStreaming;
exports.isMachineContextTooSmall = isMachineContextTooSmall;
exports.formatContextLength = formatContextLength;
exports.parseContextExceededError = parseContextExceededError;
exports.formatContextExceededError = formatContextExceededError;
exports.minimumMachineContextLength = 64 * 1024;
function machineContextLength(models, requestedModel) {
    const requestedKey = modelKey(requestedModel);
    for (const candidate of models) {
        if (!isRecord(candidate)) {
            continue;
        }
        const model = candidate;
        const matches = [model.name, model.model].some(name => typeof name === 'string' && modelKey(name) === requestedKey);
        if (matches && isPositiveInteger(model.context_length)) {
            return model.context_length;
        }
    }
    return undefined;
}
async function waitForMachineContextLength(listModels, requestedModel, isRequestSettled, waitForNextCheck) {
    while (true) {
        const settledBeforeCheck = isRequestSettled();
        const contextLength = machineContextLength(await listModels(), requestedModel);
        if (settledBeforeCheck) {
            return contextLength;
        }
        if (isRequestSettled()) {
            // Ignore a result from a lookup that began before the request settled.
            // Check once more now that Ollama has finished loading the model.
            continue;
        }
        if (!await waitForNextCheck()) {
            return undefined;
        }
    }
}
async function waitForMachineContextCheckBeforeStreaming(check, waitForTimeout, cancelCheck) {
    let checkFinished = false;
    await Promise.race([
        check.finally(() => { checkFinished = true; }),
        waitForTimeout().then(() => {
            if (!checkFinished) {
                cancelCheck();
            }
        })
    ]);
}
function isMachineContextTooSmall(contextLength) {
    return contextLength < exports.minimumMachineContextLength;
}
function formatContextLength(contextLength) {
    return contextLength % 1024 === 0
        ? `${contextLength / 1024}K`
        : contextLength.toLocaleString('en-US');
}
function modelKey(name) {
    const normalized = name.trim().toLowerCase();
    return normalized.endsWith(':latest')
        ? normalized.slice(0, -':latest'.length)
        : normalized;
}
function isPositiveInteger(value) {
    return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function parseContextExceededError(error) {
    const message = typeof error === 'string'
        ? error
        : error instanceof Error
            ? error.message
            : isRecord(error) && typeof error.message === 'string'
                ? error.message
                : String(error ?? '');
    const match = message.match(/request\s*\((\d+)\s*tokens\)\s*exceeds\s*the\s*available\s*context\s*size\s*\((\d+)\s*tokens\)/i);
    if (!match) {
        return undefined;
    }
    const requestedTokens = Number(match[1]);
    const availableTokens = Number(match[2]);
    if (isPositiveInteger(requestedTokens) && isPositiveInteger(availableTokens)
        && requestedTokens > availableTokens) {
        return { requestedTokens, availableTokens };
    }
    return undefined;
}
function formatContextExceededError(exceeded, contextWindow, modelName) {
    const requested = formatContextLength(exceeded.requestedTokens);
    if (exceeded.requestedTokens > contextWindow) {
        const limit = formatContextLength(contextWindow);
        return `Prompt (${requested} tokens) exceeds ${modelName}'s maximum context window (${limit}). Shorten the prompt or remove attachments to continue.`;
    }
    const allocated = formatContextLength(exceeded.availableTokens);
    return `Prompt (${requested} tokens) exceeds the allocated context window (${allocated}) for ${modelName}. Increase the context window or shorten the prompt to continue.`;
}
//# sourceMappingURL=contextLength.js.map