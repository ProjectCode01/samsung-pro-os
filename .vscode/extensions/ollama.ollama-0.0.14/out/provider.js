"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.OllamaLanguageModelProvider = void 0;
exports.isMissingStreamCompletionError = isMissingStreamCompletionError;
exports.isAbortedRequestError = isAbortedRequestError;
exports.createFetch = createFetch;
exports.disposeAll = disposeAll;
const vscode = __importStar(require("vscode"));
const crypto_1 = require("crypto");
const ollama_1 = require("ollama");
const convert_1 = require("./convert");
const recommendations_1 = require("./recommendations");
const chatFetch_1 = require("./chatFetch");
const contextLength_1 = require("./contextLength");
const diagnostics_1 = require("./diagnostics");
const thinking_1 = require("./thinking");
const inferenceTimeout_1 = require("./inferenceTimeout");
const defaultOllamaURL = 'http://127.0.0.1:11434';
const recommendationTimeoutMS = 2000;
const initialContextCheckDelayMS = 25;
const maxContextCheckDelayMS = 500;
const machineContextCheckTimeoutMS = 1000;
const fallbackContextWindow = 32768;
const defaultMaxOutputTokens = 4096;
const defaultCharsPerToken = 4;
const usageMimeType = 'usage'; // matches VS Code CustomDataPartMimeTypes.Usage
class OllamaAPIError extends Error {
    status;
    endpoint;
    responseError;
    signinURL;
    constructor(message, status, endpoint, responseError, signinURL) {
        super(message);
        this.status = status;
        this.endpoint = endpoint;
        this.responseError = responseError;
        this.signinURL = signinURL;
    }
}
class OllamaLanguageModelProvider {
    output;
    changeEmitter = new vscode.EventEmitter();
    tokenCounts = new CalibratedTokenEstimator();
    outdatedModelWarnings = new recommendations_1.OutdatedModelWarningTracker();
    machineContextWarnings = new Set();
    diagnosticsConfigurations = new diagnostics_1.OllamaDiagnosticsConfigurationTracker();
    recoveredContextLengths = new Map();
    thinkingDiagnosticGroups = new Map();
    onDidChangeLanguageModelChatInformation = this.changeEmitter.event;
    constructor(output) {
        this.output = output;
    }
    refresh() {
        this.recoveredContextLengths = new Map();
        this.resetThinkingDiagnostics();
        this.output?.appendLine('Refreshing Ollama language models.');
        this.changeEmitter.fire();
    }
    dispose() {
        this.recoveredContextLengths = new Map();
        this.resetThinkingDiagnostics();
        this.changeEmitter.dispose();
    }
    selectDiagnosticsConfiguration(workspaceConfiguration) {
        return this.diagnosticsConfigurations.select(workspaceConfiguration);
    }
    resetThinkingDiagnostics() {
        this.thinkingDiagnosticGroups.clear();
    }
    getThinkingDiagnosticLines(configuredLevels) {
        return [...this.thinkingDiagnosticGroups.values()].flatMap(group => {
            const lines = (0, diagnostics_1.thinkingDiagnosticLines)(group.models, configuredLevels);
            return lines.length > 0
                ? [`Thinking settings for ${diagnosticEndpoint(group.url)}:`, ...lines.slice(1)]
                : [];
        });
    }
    async provideLanguageModelChatInformation(options, token) {
        const configuration = getConfiguration(options);
        const diagnosticsKey = JSON.stringify(configuration);
        this.thinkingDiagnosticGroups.delete(diagnosticsKey);
        this.diagnosticsConfigurations.recordResolved(configuration);
        const disposables = [];
        const request = createFetch(token, disposables);
        const ollama = new ollama_1.Ollama({
            host: configuration.url,
            headers: configuration.headers,
            fetch: request
        });
        const version = await ollama.version()
            .then(response => response.version)
            .catch(() => undefined);
        try {
            try {
                const body = await ollama.list();
                const availableModels = (body.models ?? []).filter(isOllamaTagsModel);
                const recommendations = await fetchModelRecommendations(configuration, request, token, this.output);
                const models = configuration.models.length > 0
                    ? selectConfiguredModels(configuration.models, availableModels)
                    : availableModels;
                const hydratedModels = await hydrateModels(ollama, models);
                const versionSuffix = version ? ` with Ollama ${version}` : '';
                const recommendationSuffix = recommendations.length > 0
                    ? ` using ${recommendations.length} recommendation(s)`
                    : '';
                this.output?.appendLine(`Providing ${models.length} Ollama model(s) from ${configuration.url}${versionSuffix}${recommendationSuffix}.`);
                const languageModels = hydratedModels.map(({ model, show }) => this.toLanguageModel(model, show, configuration, (0, recommendations_1.recommendedReplacement)(model.name, availableModels, recommendations), (0, recommendations_1.isRecommendedModel)(model.name, recommendations)));
                this.thinkingDiagnosticGroups.set(diagnosticsKey, {
                    url: configuration.url,
                    models: languageModels
                });
                return languageModels;
            }
            catch (error) {
                throw this.userFacingError(error);
            }
        }
        finally {
            disposeAll(disposables);
        }
    }
    async provideLanguageModelChatResponse(model, messages, options, progress, token) {
        const ollamaMessages = (0, convert_1.toOllamaMessages)(messages);
        const warningRequest = this.outdatedModelWarnings.beginRequest(warningHistory(ollamaMessages), messages.some(message => message.role === vscode.LanguageModelChatMessageRole.Assistant));
        let confirmed;
        try {
            confirmed = await this.confirmOutdatedModelUse(model, warningRequest, token);
        }
        catch (error) {
            this.outdatedModelWarnings.finishRequest(warningRequest, false);
            throw error;
        }
        if (!confirmed) {
            this.outdatedModelWarnings.finishRequest(warningRequest, false);
            this.output?.appendLine(`Cancelled chat request to ${model.model} before sending.`);
            throw new vscode.CancellationError();
        }
        const disposables = [];
        const inferenceTimeout = (0, inferenceTimeout_1.inferenceTimeoutMilliseconds)(vscode.workspace.getConfiguration('ollama').get('inferenceTimeoutMinutes'));
        const chatFetch = (0, chatFetch_1.createChatFetch)(inferenceTimeout);
        disposables.push(chatFetch);
        const ollama = new ollama_1.Ollama({
            host: model.url,
            headers: model.headers,
            fetch: createFetch(token, disposables, chatFetch.fetch)
        });
        const tools = (0, convert_1.toOllamaTools)(options.tools);
        this.diagnosticsConfigurations.recordUsed(model);
        this.output?.appendLine(`Sending chat request to ${model.model} at ${model.url}.`);
        let requestSucceeded = false;
        let machineContextSource;
        let streamCompleted = false;
        let stream;
        try {
            let promptTokenCount;
            let completionTokenCount;
            const thinkingLevels = vscode.workspace.getConfiguration('ollama').get('thinkingLevels');
            const rawThinkingLevel = thinkingLevels && typeof thinkingLevels === 'object'
                && !Array.isArray(thinkingLevels) && Object.hasOwn(thinkingLevels, model.model)
                ? thinkingLevels[model.model]
                : undefined;
            const thinkingLevel = (0, thinking_1.supportedThinkingLevel)(model.thinkingPolicy, rawThinkingLevel);
            const totalContextWindow = (model.maxInputTokens ?? fallbackContextWindow)
                + (model.maxOutputTokens ?? defaultMaxOutputTokens);
            const configuredModelOptions = options.modelOptions ? { ...options.modelOptions } : undefined;
            const canRecoverContext = model.local && configuredModelOptions?.num_ctx === undefined;
            // Keep successful allocations stable across turns, isolated by server and credentials.
            // Refresh replaces the map so an in-flight request cannot repopulate the new cache.
            const recoveredContextLengths = this.recoveredContextLengths;
            const contextKey = (0, crypto_1.createHash)('sha256')
                .update(JSON.stringify([model.url, model.model, model.headers, totalContextWindow]))
                .digest('hex');
            const recoveredNumCtx = canRecoverContext ? recoveredContextLengths.get(contextKey) : undefined;
            const requestOptions = recoveredNumCtx !== undefined
                ? { ...configuredModelOptions, num_ctx: recoveredNumCtx }
                : configuredModelOptions;
            let chatRequestSettled = false;
            let retryNumCtx;
            const request = {
                model: model.model,
                messages: ollamaMessages,
                stream: true,
                tools: tools.length > 0 ? tools : undefined,
                think: thinkingLevel,
                // Keep user queries and tool pairs intact; recover from a size error
                // instead of letting the server truncate history before rendering it.
                truncate: model.local ? false : undefined,
                options: requestOptions
            };
            const streamRequest = (async () => {
                try {
                    return await ollama.chat(request);
                }
                catch (error) {
                    const exceeded = (0, contextLength_1.parseContextExceededError)(error);
                    if (!canRecoverContext || token.isCancellationRequested || !exceeded
                        || exceeded.requestedTokens > totalContextWindow) {
                        throw error;
                    }
                    const target = Math.min(totalContextWindow, Math.ceil((exceeded.requestedTokens + (model.maxOutputTokens ?? defaultMaxOutputTokens)) / 1024) * 1024);
                    if (target <= Math.max(recoveredNumCtx ?? 0, exceeded.availableTokens)) {
                        throw error;
                    }
                    retryNumCtx = target;
                    this.output?.appendLine(`Prompt (${exceeded.requestedTokens} tokens) exceeded Ollama context (${exceeded.availableTokens}). Retrying ${model.model} with num_ctx=${retryNumCtx}...`);
                    // Retry only before receiving a stream, never replay partially emitted tool calls.
                    return ollama.chat({ ...request, options: { ...requestOptions, num_ctx: retryNumCtx } });
                }
            })();
            void streamRequest.then(() => { chatRequestSettled = true; }, () => { chatRequestSettled = true; });
            let contextLengthCheck;
            if (model.local) {
                machineContextSource = new vscode.CancellationTokenSource();
                const cancelMachineContextCheck = token.onCancellationRequested(() => machineContextSource?.cancel());
                disposables.push(machineContextSource, cancelMachineContextCheck);
                if (token.isCancellationRequested) {
                    machineContextSource.cancel();
                }
                const contextOllama = new ollama_1.Ollama({
                    host: model.url,
                    headers: model.headers,
                    fetch: createFetch(machineContextSource.token, disposables)
                });
                contextLengthCheck = this.checkMachineContextLength(contextOllama, model, () => chatRequestSettled, machineContextSource.token);
            }
            stream = await streamRequest;
            const streamDisposable = token.onCancellationRequested(() => stream?.abort());
            disposables.push(streamDisposable);
            if (token.isCancellationRequested) {
                throw new vscode.CancellationError();
            }
            if (contextLengthCheck && machineContextSource) {
                const contextSource = machineContextSource;
                // Hold buffered chunks briefly while confirming the loaded model's context.
                await (0, contextLength_1.waitForMachineContextCheckBeforeStreaming)(contextLengthCheck, () => waitForContextCheck(machineContextCheckTimeoutMS, contextSource.token).then(() => undefined), () => contextSource.cancel());
                contextSource.cancel();
            }
            try {
                for await (const chunk of stream) {
                    // Aborting the fetch does not discard messages already buffered by the SDK.
                    if (token.isCancellationRequested) {
                        throw new vscode.CancellationError();
                    }
                    const response = chunk;
                    if (response.done || response.status === 'success' || response.done_reason) {
                        streamCompleted = true;
                    }
                    if (typeof chunk.prompt_eval_count === 'number' && chunk.prompt_eval_count >= 0) {
                        promptTokenCount = chunk.prompt_eval_count;
                    }
                    if (typeof chunk.eval_count === 'number' && chunk.eval_count >= 0) {
                        completionTokenCount = chunk.eval_count;
                    }
                    const content = response.message?.content;
                    if (content) {
                        progress.report(new vscode.LanguageModelTextPart(content));
                    }
                    for (const toolCall of response.message?.tool_calls ?? []) {
                        if (token.isCancellationRequested) {
                            throw new vscode.CancellationError();
                        }
                        progress.report(new vscode.LanguageModelToolCallPart(toolCall.id ?? (0, crypto_1.randomUUID)(), toolCall.function.name, toolCall.function.arguments));
                    }
                }
            }
            catch (streamError) {
                // Some Ollama backends end the stream with done_reason but without the
                // client's recognised done/success marker; treat that as a normal end.
                if (!streamCompleted || !isMissingStreamCompletionError(streamError)) {
                    throw streamError;
                }
            }
            if (token.isCancellationRequested) {
                throw new vscode.CancellationError();
            }
            const usagePart = buildUsageDataPart(promptTokenCount, completionTokenCount);
            if (usagePart) {
                progress.report(usagePart);
            }
            // Tool definitions contribute prompt tokens that the text estimator does not count.
            if (promptTokenCount !== undefined && tools.length === 0) {
                this.tokenCounts.record(model.id, messages, promptTokenCount);
            }
            if (retryNumCtx !== undefined && !token.isCancellationRequested) {
                recoveredContextLengths.set(contextKey, Math.max(retryNumCtx, recoveredContextLengths.get(contextKey) ?? 0));
                if (recoveredContextLengths.size > 100) {
                    recoveredContextLengths.delete(recoveredContextLengths.keys().next().value);
                }
            }
            requestSucceeded = true;
        }
        catch (error) {
            if (token.isCancellationRequested && (isAbortedRequestError(error) || error instanceof vscode.CancellationError)) {
                this.output?.appendLine(`Chat request to ${model.model} was cancelled.`);
                throw new vscode.CancellationError();
            }
            throw await this.handleChatError(model, error);
        }
        finally {
            if (!requestSucceeded) {
                stream?.abort();
            }
            machineContextSource?.cancel();
            this.outdatedModelWarnings.finishRequest(warningRequest, requestSucceeded);
            disposeAll(disposables);
        }
    }
    async provideTokenCount(model, input, _token) {
        return this.tokenCounts.count(model.id, input);
    }
    async handleChatError(model, error) {
        this.output?.appendLine(`Ollama request failed for ${model.model}: ${formatError(error)}`);
        if (isAuthError(error)) {
            const message = isCloudModel(model.model)
                ? `Run ollama signin to use ${model.model}.`
                : 'Run ollama signin and try again.';
            if (error.signinURL) {
                const action = 'Sign in to Ollama';
                const selected = await vscode.window.showErrorMessage(message, action);
                if (selected === action) {
                    await vscode.env.openExternal(vscode.Uri.parse(error.signinURL));
                }
            }
            else {
                void vscode.window.showErrorMessage(message);
            }
            return new Error(message);
        }
        const exceeded = (0, contextLength_1.parseContextExceededError)(error);
        if (exceeded) {
            const totalContextWindow = (model.maxInputTokens ?? fallbackContextWindow)
                + (model.maxOutputTokens ?? defaultMaxOutputTokens);
            const message = (0, contextLength_1.formatContextExceededError)(exceeded, totalContextWindow, model.name);
            return new Error(message);
        }
        return this.userFacingError(error);
    }
    async checkMachineContextLength(ollama, model, isChatRequestSettled, token) {
        if (!model.local) {
            return;
        }
        let contextLength;
        let nextDelayMS = initialContextCheckDelayMS;
        try {
            contextLength = await (0, contextLength_1.waitForMachineContextLength)(() => ollama.ps().then(processes => processes.models), model.model, isChatRequestSettled, async () => {
                const completed = await waitForContextCheck(nextDelayMS, token);
                nextDelayMS = Math.min(nextDelayMS * 2, maxContextCheckDelayMS);
                return completed;
            });
        }
        catch (error) {
            if (token.isCancellationRequested) {
                return;
            }
            this.output?.appendLine(`Could not check Ollama's allocated context length: ${formatError(error)}`);
            return;
        }
        if (contextLength === undefined) {
            return;
        }
        const warningKey = model.url;
        if (!(0, contextLength_1.isMachineContextTooSmall)(contextLength)) {
            this.machineContextWarnings.delete(warningKey);
            return;
        }
        if (this.machineContextWarnings.has(warningKey)) {
            return;
        }
        this.machineContextWarnings.add(warningKey);
        const allocated = (0, contextLength_1.formatContextLength)(contextLength);
        const minimum = (0, contextLength_1.formatContextLength)(contextLength_1.minimumMachineContextLength);
        this.output?.appendLine(`Ollama allocated a ${allocated} context window for ${model.model}; at least ${minimum} is recommended.`);
        const learnHow = 'Learn how';
        void vscode.window.showWarningMessage(`Ollama is using a ${allocated} context window. Set it to at least ${minimum} in Ollama Settings, reload this window, then resend your prompt.`, learnHow).then(selected => {
            if (selected === learnHow) {
                return vscode.env.openExternal(vscode.Uri.parse('https://docs.ollama.com/context-length'));
            }
            return undefined;
        }, error => {
            this.output?.appendLine(`Could not show context length guidance: ${formatError(error)}`);
            return undefined;
        }).then(undefined, error => {
            this.output?.appendLine(`Could not open context length guidance: ${formatError(error)}`);
        });
    }
    userFacingError(error) {
        if (isAuthError(error)) {
            return new Error('Run ollama signin and try again.');
        }
        if (error instanceof Error) {
            if (error.cause && typeof error.cause === 'object' && 'message' in error.cause && typeof error.cause.message === 'string') {
                return new Error(`${error.message}: ${error.cause.message}`);
            }
            return error;
        }
        return new Error(String(error));
    }
    async confirmOutdatedModelUse(model, warningRequest, token) {
        if (!(0, recommendations_1.isOutdatedAgentModel)(model.name)) {
            return true;
        }
        if (this.outdatedModelWarnings.hasShown(warningRequest, model.model)) {
            return true;
        }
        const replacement = model.recommendedReplacement;
        const guidance = replacement
            ? ` We recommend ${replacement} for stronger coding and tool use.`
            : ' We recommend choosing a newer model for stronger coding and tool use.';
        const chooseAnotherModel = 'Choose another model';
        const continueAnyway = 'Continue anyway';
        const outcome = await showWarningMessageUntilCancelled(`${model.name} may not work as reliably with VS Code agent tools.${guidance}`, [chooseAnotherModel, continueAnyway], token);
        if (outcome.kind === 'cancelled') {
            return false;
        }
        if (outcome.kind === 'error') {
            this.output?.appendLine(`Could not show model recommendation guidance: ${formatError(outcome.error)}`);
            return true;
        }
        this.outdatedModelWarnings.markShown(warningRequest, model.model);
        const selected = outcome.selected;
        if (selected === chooseAnotherModel) {
            try {
                await vscode.commands.executeCommand('workbench.action.chat.openModelPicker');
            }
            catch (error) {
                this.output?.appendLine(`Could not open the model picker: ${formatError(error)}`);
                try {
                    await vscode.commands.executeCommand('workbench.action.chat.manage');
                }
                catch (fallbackError) {
                    this.output?.appendLine(`Could not open model management: ${formatError(fallbackError)}`);
                }
            }
            return false;
        }
        return selected === continueAnyway || selected === undefined;
    }
    toLanguageModel(model, show, configuration, replacement, recommended) {
        const capabilities = mergedCapabilities(model.capabilities, show?.capabilities);
        const name = model.name;
        const id = modelIdentifier(model);
        const family = modelFamily(model, show);
        const hasServerThinkingMetadata = show?.thinking !== undefined
            && typeof show.thinking === 'object'
            && show.thinking !== null;
        const policy = hasCapability(capabilities, 'thinking', 'reasoning')
            ? (0, thinking_1.thinkingPolicy)(id, family, show?.thinking)
            : undefined;
        const defaultSource = policy
            ? (hasServerThinkingMetadata ? 'server' : 'compatibility')
            : undefined;
        const { maxInputTokens, maxOutputTokens } = modelTokenLimits(model, show);
        return {
            id,
            name,
            family,
            tooltip: recommended ? 'Recommended' : name,
            version: '1.0',
            maxInputTokens,
            maxOutputTokens,
            capabilities: {
                toolCalling: hasCapability(capabilities, 'tools', 'tool'),
                imageInput: hasCapability(capabilities, 'vision', 'image')
            },
            model: id,
            url: configuration.url,
            headers: configuration.headers,
            local: !isRemoteModel(model) && !isCloudModel(id),
            thinkingPolicy: policy,
            defaultSource,
            recommendedReplacement: replacement
        };
    }
}
exports.OllamaLanguageModelProvider = OllamaLanguageModelProvider;
function isMissingStreamCompletionError(error) {
    return error instanceof Error
        && error.message === 'Did not receive done or success response in stream.';
}
/**
 * Build a `usage` data part summarising token consumption for the request.
 *
 * Returns `undefined` when either the prompt or completion token count was
 * not collected (e.g. the stream ended before reporting stats), so callers
 * can treat an `undefined` result as "nothing to report".
 */
function buildUsageDataPart(promptTokenCount, completionTokenCount) {
    if (promptTokenCount === undefined || completionTokenCount === undefined) {
        return undefined;
    }
    return new vscode.LanguageModelDataPart(new TextEncoder().encode(JSON.stringify({
        prompt_tokens: promptTokenCount,
        completion_tokens: completionTokenCount,
        total_tokens: promptTokenCount + completionTokenCount
    })), usageMimeType);
}
function warningHistory(messages) {
    return messages.map(message => (0, crypto_1.createHash)('sha256')
        .update(JSON.stringify(message))
        .digest('hex'));
}
async function showWarningMessageUntilCancelled(message, actions, token) {
    if (token.isCancellationRequested) {
        return { kind: 'cancelled' };
    }
    return new Promise(resolve => {
        let settled = false;
        let cancellation;
        const finish = (outcome) => {
            if (settled) {
                return;
            }
            settled = true;
            cancellation?.dispose();
            resolve(outcome);
        };
        cancellation = token.onCancellationRequested(() => finish({ kind: 'cancelled' }));
        if (settled) {
            cancellation.dispose();
        }
        void vscode.window.showWarningMessage(message, ...actions).then(selected => finish({ kind: 'selection', selected }), error => finish({ kind: 'error', error }));
    });
}
function waitForContextCheck(delayMS, token) {
    if (token.isCancellationRequested) {
        return Promise.resolve(false);
    }
    return new Promise(resolve => {
        let settled = false;
        let cancellation;
        const timer = setTimeout(() => finish(true), delayMS);
        const finish = (completed) => {
            if (settled) {
                return;
            }
            settled = true;
            clearTimeout(timer);
            cancellation?.dispose();
            resolve(completed);
        };
        cancellation = token.onCancellationRequested(() => finish(false));
        if (settled) {
            cancellation.dispose();
        }
    });
}
async function fetchModelRecommendations(configuration, request, token, output) {
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
        timedOut = true;
        controller.abort();
    }, recommendationTimeoutMS);
    try {
        const baseURL = configuration.url.endsWith('/') ? configuration.url : `${configuration.url}/`;
        const url = new URL('api/experimental/model-recommendations', baseURL);
        const headers = new Headers(configuration.headers);
        if (!headers.has('accept')) {
            headers.set('accept', 'application/json');
        }
        const response = await request(url, { method: 'GET', headers, signal: controller.signal });
        const recommendations = (0, recommendations_1.parseModelRecommendations)(await response.json());
        if (recommendations.length === 0) {
            output?.appendLine(`Ollama returned no model recommendations from ${url}.`);
            return [];
        }
        return recommendations;
    }
    catch (error) {
        if (isAbortError(error) && token.isCancellationRequested) {
            throw error;
        }
        const reason = timedOut
            ? `request timed out after ${recommendationTimeoutMS}ms`
            : formatError(error);
        output?.appendLine(`Model recommendations are unavailable; continuing without them: ${reason}`);
        return [];
    }
    finally {
        clearTimeout(timer);
    }
}
function getConfiguration(options) {
    const configuration = options?.configuration;
    const settings = vscode.workspace.getConfiguration('ollama');
    const endpoint = settings.get('endpoint', defaultOllamaURL) || defaultOllamaURL;
    return {
        url: typeof configuration?.url === 'string' && configuration.url.length > 0 ? configuration.url : endpoint,
        models: Array.isArray(configuration?.models)
            ? configuration.models.filter((model) => typeof model === 'string' && model.length > 0)
            : [],
        headers: getConfiguredHeaders(configuration, settings)
    };
}
function selectConfiguredModels(configuredModels, availableModels) {
    const byID = new Map(availableModels.map(model => [modelIdentifier(model), model]));
    const byName = new Map(availableModels.map(model => [model.name, model]));
    return configuredModels.map(name => byID.get(name) ?? byName.get(name) ?? { name });
}
async function hydrateModels(ollama, models) {
    return Promise.all(models.map(async (model) => ({
        model,
        show: shouldHydrateModel(model) ? await showModel(ollama, modelIdentifier(model)) : undefined
    })));
}
function modelIdentifier(model) {
    // Proxies may return a display name that differs from the request identifier.
    return typeof model.model === 'string' && model.model.length > 0 ? model.model : model.name;
}
function isOllamaTagsModel(model) {
    return isRecord(model) && typeof model.name === 'string' && model.name.length > 0;
}
async function showModel(ollama, model) {
    const request = { model, verbose: false };
    return ollama.show(request)
        .then(show => show)
        .catch(() => undefined);
}
function shouldHydrateModel(model) {
    if (!isRemoteModel(model)) {
        return true;
    }
    return model.capabilities === undefined
        || hasCapability(model.capabilities, 'thinking', 'reasoning')
        || (sharedContextWindow(model, undefined) === undefined
            && explicitTokenLimit(model, undefined, 'input') === undefined);
}
function isRemoteModel(model) {
    return typeof model.remote_host === 'string' && model.remote_host.length > 0;
}
function diagnosticEndpoint(endpoint) {
    try {
        const url = new URL(endpoint);
        // Identify the server without exposing URL credentials or query parameters.
        return `${url.origin}${url.pathname}`;
    }
    catch {
        return 'the configured Ollama server';
    }
}
function getConfiguredHeaders(configuration, settings) {
    const configured = isRecord(configuration?.headers)
        ? configuration.headers
        : settings.get('headers', {});
    const headers = {};
    for (const [name, value] of Object.entries(configured)) {
        if (typeof value === 'string') {
            headers[name] = value;
        }
    }
    return headers;
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
function modelFamily(model, show) {
    const family = model.details?.family ?? show?.details?.family;
    return typeof family === 'string' && family.length > 0
        ? family
        : model.name.split(':')[0] || model.name;
}
function modelTokenLimits(model, show) {
    const explicitMaxInputTokens = explicitTokenLimit(model, show, 'input');
    const explicitMaxOutputTokens = explicitTokenLimit(model, show, 'output');
    const contextWindow = sharedContextWindow(model, show)
        ?? (explicitMaxInputTokens === undefined ? fallbackContextWindow : undefined);
    if (contextWindow === undefined) {
        return {
            maxInputTokens: explicitMaxInputTokens ?? fallbackContextWindow,
            maxOutputTokens: explicitMaxOutputTokens ?? defaultMaxOutputTokens
        };
    }
    // VS Code displays input + output; Ollama reports one shared context window.
    const maxOutputTokens = outputTokenLimit(contextWindow, explicitMaxOutputTokens);
    return {
        maxInputTokens: contextWindow - maxOutputTokens,
        maxOutputTokens
    };
}
function explicitTokenLimit(model, show, kind) {
    const keys = kind === 'input' ? ['max_input_tokens'] : ['max_output_tokens'];
    for (const value of [
        numericField(model, keys),
        numericField(show, keys),
        numericField(model.details, keys),
        numericField(show?.details, keys),
        numericModelInfoValue(model.model_info, keys),
        numericModelInfoValue(show?.model_info, keys)
    ]) {
        if (value !== undefined && value > 0) {
            return value;
        }
    }
    return undefined;
}
function sharedContextWindow(model, show) {
    const keys = ['max_context_length', 'context_length'];
    for (const value of [
        numericParameterValue(show?.parameters, 'num_ctx'),
        numericParameterValue(show?.modelfile, 'num_ctx'),
        numericField(model, keys),
        numericField(show, keys),
        numericField(model.details, keys),
        numericField(show?.details, keys),
        numericModelInfoValue(model.model_info, keys),
        numericModelInfoValue(show?.model_info, keys)
    ]) {
        if (value !== undefined && value > 0) {
            return value;
        }
    }
    return undefined;
}
function outputTokenLimit(contextWindow, configuredOutputLimit) {
    if (contextWindow <= 1) {
        return 0;
    }
    return Math.min(configuredOutputLimit ?? defaultMaxOutputTokens, contextWindow - 1);
}
function numericParameterValue(text, name) {
    if (!text) {
        return undefined;
    }
    const pattern = new RegExp(`^\\s*(?:PARAMETER\\s+)?${escapeRegExp(name)}\\s+(-?\\d+)\\b`, 'im');
    const match = text.match(pattern);
    if (!match) {
        return undefined;
    }
    const value = Number(match[1]);
    return Number.isSafeInteger(value) ? value : undefined;
}
function escapeRegExp(value) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
function numericField(value, keys) {
    if (!isRecord(value)) {
        return undefined;
    }
    for (const key of keys) {
        const field = value[key];
        if (typeof field === 'number') {
            return field;
        }
    }
    return undefined;
}
function numericModelInfoValue(modelInfo, keys) {
    if (!modelInfo) {
        return undefined;
    }
    const entries = modelInfo instanceof Map ? modelInfo.entries() : Object.entries(modelInfo);
    for (const [key, value] of entries) {
        if (keys.some(expected => key.endsWith(`.${expected}`) || key === expected) && typeof value === 'number') {
            return value;
        }
    }
    return undefined;
}
function hasCapability(capabilities, ...expected) {
    const values = new Set(capabilities.map(capability => capability.toLowerCase()));
    return expected.some(capability => values.has(capability));
}
function mergedCapabilities(...sources) {
    const capabilities = new Set();
    for (const source of sources) {
        for (const capability of source ?? []) {
            capabilities.add(capability);
        }
    }
    return [...capabilities];
}
function isAuthError(error) {
    return error instanceof OllamaAPIError && error.status === 401;
}
function isAbortError(error) {
    return typeof error === 'object'
        && error !== null
        && 'name' in error
        && error.name === 'AbortError';
}
function isAbortedRequestError(error) {
    let current = error;
    const visited = new Set();
    while (typeof current === 'object' && current !== null && !visited.has(current)) {
        visited.add(current);
        if (isAbortError(current)) {
            return true;
        }
        if (current instanceof TypeError && current.message === 'terminated') {
            return true;
        }
        current = 'cause' in current ? current.cause : undefined;
    }
    return false;
}
function isCloudModel(model) {
    const tag = model.split(':').at(-1)?.toLowerCase() ?? '';
    return tag === 'cloud' || tag.endsWith('-cloud');
}
function formatError(error) {
    if (error instanceof Error) {
        if (error.cause && typeof error.cause === 'object' && 'message' in error.cause && typeof error.cause.message === 'string') {
            return `${error.message}: ${error.cause.message}`;
        }
        return error.message;
    }
    return String(error);
}
class CalibratedTokenEstimator {
    charsPerToken = new Map();
    count(modelID, input) {
        const text = inputToText(input);
        if (text.length === 0) {
            return 0;
        }
        return Math.max(1, Math.ceil(text.length / (this.charsPerToken.get(modelID) ?? defaultCharsPerToken)));
    }
    record(modelID, messages, actual) {
        // Tool history and media also contribute tokens absent from inputToText.
        // Calibrating against those totals would inflate subsequent text estimates.
        if (messages.some(message => message.content.some(part => !((0, convert_1.isTextPart)(part)
            || ((0, convert_1.isDataPart)(part) && part.mimeType.startsWith('text/')))))) {
            return;
        }
        const texts = messages.map(message => inputToText(message));
        const text = texts.join('\n');
        if (text.length === 0 || actual <= 0) {
            return;
        }
        const observedCharsPerToken = text.length / actual;
        const currentCharsPerToken = this.charsPerToken.get(modelID) ?? defaultCharsPerToken;
        this.charsPerToken.set(modelID, (currentCharsPerToken + observedCharsPerToken) / 2);
    }
}
function inputToText(input) {
    return typeof input === 'string' ? input : (0, convert_1.textSegments)(input.content).join('\n');
}
function createFetch(token, disposables, request = fetch) {
    return async (input, init) => {
        const linkedSignal = abortSignal(token, init?.signal);
        disposables.push(linkedSignal);
        const response = await request(input, {
            ...init,
            signal: linkedSignal.signal
        });
        await throwIfNotOK(response, endpoint(input));
        return response;
    };
}
function abortSignal(token, signal) {
    const controller = new AbortController();
    const abort = () => controller.abort();
    const disposable = token.onCancellationRequested(abort);
    let disposed = false;
    if (signal) {
        signal.addEventListener('abort', abort, { once: true });
    }
    if (token.isCancellationRequested || signal?.aborted) {
        controller.abort();
    }
    return {
        signal: controller.signal,
        dispose: () => {
            if (disposed) {
                return;
            }
            disposed = true;
            disposable.dispose();
            signal?.removeEventListener('abort', abort);
        }
    };
}
function disposeAll(disposables) {
    for (const disposable of disposables) {
        disposable.dispose();
    }
}
async function throwIfNotOK(response, endpoint) {
    if (response.ok) {
        return;
    }
    const body = await response.text().catch(() => '');
    const parsed = parseErrorBody(body);
    const detail = parsed?.error ?? body;
    throw new OllamaAPIError(`Ollama ${endpoint} failed with HTTP ${response.status}${detail ? `: ${detail}` : ''}`, response.status, endpoint, parsed?.error, parsed?.signin_url);
}
function parseErrorBody(body) {
    if (!body) {
        return undefined;
    }
    try {
        const parsed = JSON.parse(body);
        return typeof parsed === 'object' && parsed !== null ? parsed : undefined;
    }
    catch {
        return undefined;
    }
}
function endpoint(input) {
    const url = typeof input === 'string'
        ? input
        : input instanceof URL
            ? input.toString()
            : input.url;
    try {
        return new URL(url).pathname;
    }
    catch {
        return url;
    }
}
//# sourceMappingURL=provider.js.map