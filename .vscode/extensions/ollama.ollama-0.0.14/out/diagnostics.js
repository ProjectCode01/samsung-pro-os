"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OllamaDiagnosticsConfigurationTracker = void 0;
exports.ollamaDiagnosticsClientOptions = ollamaDiagnosticsClientOptions;
exports.inspectOllamaModels = inspectOllamaModels;
exports.loadedModelContextDiagnosticLines = loadedModelContextDiagnosticLines;
exports.maximumSupportedContextLength = maximumSupportedContextLength;
exports.thinkingDiagnosticLines = thinkingDiagnosticLines;
const contextLength_1 = require("./contextLength");
const thinking_1 = require("./thinking");
class OllamaDiagnosticsConfigurationTracker {
    lastResolvedConfiguration;
    lastUsedConfiguration;
    recordResolved(configuration) {
        this.lastResolvedConfiguration = copyConfiguration(configuration);
    }
    recordUsed(configuration) {
        this.lastUsedConfiguration = copyConfiguration(configuration);
    }
    select(workspaceConfiguration) {
        if (this.lastUsedConfiguration) {
            return {
                configuration: copyConfiguration(this.lastUsedConfiguration),
                source: 'used-provider-group'
            };
        }
        if (this.lastResolvedConfiguration) {
            return {
                configuration: copyConfiguration(this.lastResolvedConfiguration),
                source: 'resolved-provider-group'
            };
        }
        return {
            configuration: copyConfiguration(workspaceConfiguration),
            source: 'workspace-settings'
        };
    }
}
exports.OllamaDiagnosticsConfigurationTracker = OllamaDiagnosticsConfigurationTracker;
function ollamaDiagnosticsClientOptions(host, configuredHeaders, request) {
    const headers = {};
    for (const [name, value] of Object.entries(configuredHeaders)) {
        if (typeof value === 'string') {
            headers[name] = value;
        }
    }
    return { host, headers, fetch: request };
}
async function inspectOllamaModels(client) {
    const [availableResult, loadedResult] = await Promise.allSettled([
        client.list(),
        client.ps()
    ]);
    const inspection = {};
    const availableModels = availableResult.status === 'fulfilled'
        ? availableResult.value.models ?? []
        : [];
    if (availableResult.status === 'fulfilled') {
        inspection.availableModels = modelNames(availableModels);
    }
    else {
        inspection.availableModelsError = availableResult.reason;
    }
    if (loadedResult.status === 'fulfilled') {
        inspection.loadedModelLines = await loadedModelContextDiagnosticLines(loadedResult.value.models ?? [], availableModels, model => client.show({ model }));
    }
    else {
        inspection.loadedModelsError = loadedResult.reason;
    }
    return inspection;
}
async function loadedModelContextDiagnosticLines(models, availableModels, getModelMetadata) {
    const loadedModels = models
        .map(loadedLocalModel)
        .filter((model) => model !== undefined);
    if (loadedModels.length === 0) {
        return [
            'No local models are currently loaded. Send a prompt to a local Ollama model, then rerun `Ollama: Diagnose Models`.'
        ];
    }
    const modelLines = await Promise.all(loadedModels.map(async (model) => {
        let maximum = maximumSupportedContextLength(findModelMetadata(availableModels, model.name));
        if (maximum === undefined) {
            try {
                maximum = maximumSupportedContextLength(await getModelMetadata(model.name));
            }
            catch {
                // Maximum context metadata is optional; the runtime allocation remains useful.
            }
        }
        return loadedModelContextLine(model, maximum);
    }));
    return [
        `Ollama reports ${loadedModels.length} loaded local model(s):`,
        ...modelLines
    ];
}
function findModelMetadata(models, requestedModel) {
    const requestedKey = modelKey(requestedModel);
    return models.find(candidate => isRecord(candidate) && [candidate.name, candidate.model].some(name => typeof name === 'string' && modelKey(name) === requestedKey));
}
function modelNames(models) {
    return models.flatMap(model => {
        if (!isRecord(model) || typeof model.name !== 'string' || model.name.length === 0) {
            return [];
        }
        return [model.name];
    });
}
function maximumSupportedContextLength(metadata) {
    if (!isRecord(metadata)) {
        return undefined;
    }
    for (const value of [
        positiveInteger(metadata.max_context_length),
        positiveIntegerField(metadata.details, 'max_context_length'),
        positiveInteger(metadata.context_length),
        positiveIntegerField(metadata.details, 'context_length'),
        modelInfoContextLength(metadata.model_info, 'max_context_length'),
        modelInfoContextLength(metadata.model_info, 'context_length')
    ]) {
        if (value !== undefined) {
            return value;
        }
    }
    return undefined;
}
function loadedLocalModel(candidate) {
    if (!isRecord(candidate)) {
        return undefined;
    }
    const name = [candidate.name, candidate.model]
        .find(value => typeof value === 'string' && value.length > 0);
    if (typeof name !== 'string' || isRemoteModel(candidate, name)) {
        return undefined;
    }
    return {
        name,
        contextLength: positiveInteger(candidate.context_length)
    };
}
function loadedModelContextLine(model, maximum) {
    const allocation = model.contextLength === undefined
        ? 'unavailable'
        : (0, contextLength_1.formatContextLength)(model.contextLength);
    const maximumContext = maximum === undefined
        ? 'unavailable'
        : (0, contextLength_1.formatContextLength)(maximum);
    const warningSuffix = model.contextLength !== undefined && (0, contextLength_1.isMachineContextTooSmall)(model.contextLength)
        ? `; WARNING: runtime allocation is below the recommended ${(0, contextLength_1.formatContextLength)(contextLength_1.minimumMachineContextLength)}`
        : '';
    return `- ${model.name}: runtime context allocation: ${allocation}; maximum supported context: ${maximumContext}${warningSuffix}`;
}
function isRemoteModel(model, name) {
    if (typeof model.remote_host === 'string' && model.remote_host.length > 0) {
        return true;
    }
    const tag = name.split(':').at(-1)?.toLowerCase() ?? '';
    return tag === 'cloud' || tag.endsWith('-cloud');
}
function modelKey(name) {
    const normalized = name.trim().toLowerCase();
    return normalized.endsWith(':latest')
        ? normalized.slice(0, -':latest'.length)
        : normalized;
}
function modelInfoContextLength(modelInfo, expectedKey) {
    const entries = modelInfo instanceof Map
        ? modelInfo.entries()
        : isRecord(modelInfo)
            ? Object.entries(modelInfo)
            : [];
    for (const [key, value] of entries) {
        const contextLength = positiveInteger(value);
        if ((key === expectedKey || key.endsWith(`.${expectedKey}`)) && contextLength !== undefined) {
            return contextLength;
        }
    }
    return undefined;
}
function positiveIntegerField(value, key) {
    return isRecord(value) ? positiveInteger(value[key]) : undefined;
}
function positiveInteger(value) {
    return typeof value === 'number' && Number.isSafeInteger(value) && value > 0
        ? value
        : undefined;
}
function copyConfiguration(configuration) {
    return {
        url: configuration.url,
        headers: { ...configuration.headers }
    };
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function thinkingDiagnosticLines(models, configuredThinkingLevels) {
    const configuredMap = isRecord(configuredThinkingLevels) ? configuredThinkingLevels : undefined;
    if (models.length === 0) {
        return [];
    }
    const lines = ['Thinking settings:'];
    for (const model of models) {
        const policy = model.thinkingPolicy;
        const rawOverride = configuredMap && Object.hasOwn(configuredMap, model.model)
            ? configuredMap[model.model]
            : undefined;
        if (!policy) {
            const override = rawOverride === undefined ? 'none' : `${formatThinkingValue(rawOverride)} (ignored)`;
            lines.push(`- ${model.model}: configurable thinking values unavailable; configured override: ${override}; think will be omitted to use server default`);
            continue;
        }
        const effective = (0, thinking_1.supportedThinkingLevel)(policy, rawOverride);
        const defaultLabel = model.defaultSource === 'server'
            ? `server-advertised default: ${formatThinkingValue(policy.defaultLevel)}`
            : model.defaultSource === 'compatibility'
                ? `compatibility fallback default: ${formatThinkingValue(policy.defaultLevel)}`
                : `default: ${formatThinkingValue(policy.defaultLevel)}`;
        const supportedList = `supported values: [${policy.levels.map(formatThinkingValue).join(', ')}]`;
        let overrideStatus;
        if (rawOverride === undefined) {
            overrideStatus = 'configured override: none; think will be omitted to use server default';
        }
        else if (effective !== undefined) {
            overrideStatus = `configured override: ${formatThinkingValue(rawOverride)}; effective setting for next request: ${formatThinkingValue(effective)}`;
        }
        else {
            overrideStatus = `configured override: ${formatThinkingValue(rawOverride)} (unsupported, ignored); think will be omitted to use server default`;
        }
        lines.push(`- ${model.model}: ${supportedList}; ${defaultLabel}; ${overrideStatus}`);
    }
    return lines;
}
function formatThinkingValue(value) {
    if (typeof value === 'boolean') {
        return String(value);
    }
    if (typeof value === 'string') {
        return JSON.stringify(value);
    }
    return String(value);
}
//# sourceMappingURL=diagnostics.js.map