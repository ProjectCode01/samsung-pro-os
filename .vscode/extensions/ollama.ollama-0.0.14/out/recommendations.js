"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OutdatedModelWarningTracker = void 0;
exports.parseModelRecommendations = parseModelRecommendations;
exports.isRecommendedModel = isRecommendedModel;
exports.recommendedReplacement = recommendedReplacement;
exports.isOutdatedAgentModel = isOutdatedAgentModel;
class OutdatedModelWarningTracker {
    maxChats;
    conversations = new Map();
    nextConversationID = 1;
    constructor(maxChats = 100) {
        this.maxChats = maxChats;
    }
    beginRequest(history, hasAssistantResponse) {
        // The VS Code provider API has no chat ID. Treat a successful, assistant-free
        // exact history as a new chat, but keep failed retries and growing histories
        // attached to their existing conversation state.
        const recentConversations = [...this.conversations.values()].reverse();
        const exact = recentConversations.find(conversation => historiesEqual(conversation.history, history));
        let conversation = exact
            ? (hasAssistantResponse || !exact.lastRequestSucceeded ? exact : undefined)
            : (hasAssistantResponse ? longestHistoryPrefix(recentConversations, history) : undefined);
        if (!conversation) {
            if (this.conversations.size >= this.maxChats) {
                const oldestConversationID = this.conversations.keys().next().value;
                if (oldestConversationID !== undefined) {
                    this.conversations.delete(oldestConversationID);
                }
            }
            conversation = {
                id: this.nextConversationID++,
                history: [],
                warnedModels: new Set(),
                lastRequestSucceeded: false
            };
        }
        else {
            this.conversations.delete(conversation.id);
        }
        conversation.history = [...history];
        conversation.lastRequestSucceeded = false;
        this.conversations.set(conversation.id, conversation);
        return { conversationID: conversation.id };
    }
    hasShown(request, model) {
        return this.conversations.get(request.conversationID)?.warnedModels.has(warningModelKey(model)) ?? false;
    }
    markShown(request, model) {
        this.conversations.get(request.conversationID)?.warnedModels.add(warningModelKey(model));
    }
    finishRequest(request, succeeded) {
        const conversation = this.conversations.get(request.conversationID);
        if (conversation) {
            conversation.lastRequestSucceeded = succeeded;
        }
    }
}
exports.OutdatedModelWarningTracker = OutdatedModelWarningTracker;
function historiesEqual(left, right) {
    return left.length === right.length && left.every((message, index) => message === right[index]);
}
function longestHistoryPrefix(conversations, history) {
    let match;
    for (const conversation of conversations) {
        if (conversation.history.length > 0 &&
            conversation.history.length < history.length &&
            conversation.history.every((message, index) => message === history[index]) &&
            (!match || conversation.history.length > match.history.length)) {
            match = conversation;
        }
    }
    return match;
}
const outdatedAgentModelFamilies = new Set([
    'codellama',
    'llama3',
    'llama3.1',
    'llama3.2',
    'llama3.3',
    'mistral',
    'qwen2.5',
    'qwen2.5-coder',
    'starcoder'
]);
const outdatedDeepSeekR1Tags = new Set([
    '',
    'latest',
    '1.5b',
    '7b',
    '8b',
    '14b',
    '32b'
]);
function parseModelRecommendations(payload) {
    if (!isRecord(payload) || !Array.isArray(payload.recommendations)) {
        return [];
    }
    const recommendations = [];
    const seen = new Set();
    for (const item of payload.recommendations) {
        if (!isRecord(item) || typeof item.model !== 'string') {
            continue;
        }
        const model = pinnedRecommendationModel(item.model);
        const key = recommendationKey(model);
        if (!model || seen.has(key)) {
            continue;
        }
        seen.add(key);
        recommendations.push({ model });
    }
    return recommendations;
}
function isRecommendedModel(name, recommendations) {
    const key = recommendationKey(name);
    return recommendations.some(recommendation => recommendationKey(recommendation.model) === key);
}
function recommendedReplacement(currentModel, availableModels, recommendations) {
    const available = new Map(availableModels.map(model => [recommendationKey(model.name), model.name]));
    const currentKey = recommendationKey(currentModel);
    const recommendation = recommendations.find(candidate => recommendationKey(candidate.model) !== currentKey &&
        isCloudModel(candidate.model) === isCloudModel(currentModel));
    if (!recommendation) {
        return undefined;
    }
    return available.get(recommendationKey(recommendation.model)) ?? recommendation.model;
}
function isOutdatedAgentModel(name) {
    const { family, tag } = normalizedModelReference(name);
    if (outdatedAgentModelFamilies.has(family)) {
        return true;
    }
    return family === 'deepseek-r1' && outdatedDeepSeekR1Tags.has(tag);
}
function recommendationKey(name) {
    const normalized = name.trim().toLowerCase();
    return normalized.endsWith(':latest') ? normalized.slice(0, -':latest'.length) : normalized;
}
function pinnedRecommendationModel(name) {
    const model = name.trim();
    const normalized = model.toLowerCase();
    if (normalized === 'gemma4' || normalized === 'gemma4:latest') {
        return 'gemma4:12b';
    }
    return model;
}
function warningModelKey(name) {
    return name.trim().toLowerCase();
}
function normalizedModelReference(name) {
    const pathParts = name.trim().toLowerCase().split('/');
    const reference = pathParts.at(-1) ?? '';
    const separator = reference.indexOf(':');
    const family = separator >= 0 ? reference.slice(0, separator) : reference;
    let tag = separator >= 0 ? reference.slice(separator + 1) : '';
    if (tag === 'cloud') {
        tag = '';
    }
    else if (tag.endsWith('-cloud')) {
        tag = tag.slice(0, -'-cloud'.length);
    }
    return { family, tag };
}
function isCloudModel(name) {
    const tag = name.split(':').at(-1)?.toLowerCase() ?? '';
    return tag === 'cloud' || tag.endsWith('-cloud');
}
function isRecord(value) {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
}
//# sourceMappingURL=recommendations.js.map