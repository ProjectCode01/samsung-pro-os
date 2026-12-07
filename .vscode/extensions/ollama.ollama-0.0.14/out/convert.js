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
exports.toOllamaMessages = toOllamaMessages;
exports.textSegments = textSegments;
exports.toOllamaTools = toOllamaTools;
exports.isTextPart = isTextPart;
exports.isDataPart = isDataPart;
exports.isToolCallPart = isToolCallPart;
exports.isToolResultPart = isToolResultPart;
const vscode = __importStar(require("vscode"));
const node_util_1 = require("node:util");
function toOllamaMessages(messages) {
    const converted = [];
    for (const message of messages) {
        const text = textSegments(message.content);
        const images = [];
        const toolCalls = [];
        const toolResults = [];
        for (const part of message.content) {
            if (isDataPart(part)) {
                if (part.mimeType.startsWith('image/')) {
                    images.push(Buffer.from(part.data).toString('base64'));
                }
            }
            else if (isToolCallPart(part)) {
                toolCalls.push({
                    id: part.callId,
                    function: {
                        name: part.name,
                        arguments: part.input
                    }
                });
            }
            else if (isToolResultPart(part)) {
                const result = toolResultContent(part);
                toolResults.push({
                    role: 'tool',
                    content: result.content,
                    ...(result.images.length > 0 ? { images: result.images } : {}),
                    tool_call_id: part.callId
                });
            }
        }
        if (text.length > 0 || images.length > 0 || toolCalls.length > 0) {
            converted.push({
                role: roleToOllama(message.role),
                content: text.join('\n'),
                images: images.length > 0 ? images : undefined,
                tool_calls: toolCalls.length > 0 ? toolCalls : undefined
            });
        }
        converted.push(...toolResults);
    }
    return converted;
}
function textSegments(parts) {
    const segments = [];
    let adjacentText = false;
    for (const part of parts) {
        if (isTextPart(part)) {
            if (adjacentText) {
                segments[segments.length - 1] += part.value;
            }
            else {
                segments.push(part.value);
            }
            adjacentText = true;
            continue;
        }
        adjacentText = false;
        if (isDataPart(part) && part.mimeType.startsWith('text/')) {
            segments.push(new TextDecoder().decode(part.data));
        }
    }
    return segments;
}
function toOllamaTools(tools) {
    return (tools ?? []).map(tool => ({
        type: 'function',
        function: {
            name: tool.name,
            description: tool.description,
            parameters: toolInputSchema(tool.inputSchema)
        }
    }));
}
function toolInputSchema(schema) {
    if (schema === undefined || schema === null || (typeof schema === 'object' && !Array.isArray(schema) && Object.keys(schema).length === 0)) {
        // Ollama reserializes {} as { type: '', properties: null }, which its
        // template parser rejects. Describe parameterless tools as objects.
        return { type: 'object', properties: {} };
    }
    return schema;
}
function roleToOllama(role) {
    if (role === vscode.LanguageModelChatMessageRole.Assistant) {
        return 'assistant';
    }
    const systemRole = vscode.LanguageModelChatMessageRole.System;
    if (systemRole !== undefined && role === systemRole) {
        return 'system';
    }
    return 'user';
}
function toolResultContent(part) {
    const content = [];
    const images = [];
    for (const item of part.content) {
        if (isTextPart(item)) {
            content.push(item.value);
            continue;
        }
        if (isDataPart(item)) {
            if (item.mimeType.startsWith('image/')) {
                images.push(Buffer.from(item.data).toString('base64'));
                continue;
            }
            if (item.mimeType.startsWith('text/')) {
                content.push(new TextDecoder().decode(item.data));
            }
            else if (isJsonMimeType(item.mimeType)) {
                content.push(new TextDecoder().decode(item.data));
            }
            continue;
        }
        content.push(JSON.stringify(item));
    }
    return { content: content.join('\n'), images };
}
function isJsonMimeType(mimeType) {
    const normalized = mimeType.split(';', 1)[0].trim().toLowerCase();
    return normalized === 'application/json'
        || (normalized.startsWith('application/') && normalized.endsWith('+json'));
}
function isTextPart(part) {
    return part instanceof vscode.LanguageModelTextPart || (typeof part === 'object' &&
        part !== null &&
        'value' in part &&
        typeof part.value === 'string' &&
        !('callId' in part) &&
        !('mimeType' in part) &&
        // Thinking parts also have a value; serialized VS Code parts need revival.
        !('id' in part) &&
        !('metadata' in part) &&
        !('$mid' in part) &&
        // Preserve arbitrary JSON tool results with a value and additional fields.
        Object.keys(part).every(key => key === 'value' || key === 'audience') &&
        (!('audience' in part) || part.audience === undefined || (Array.isArray(part.audience) &&
            // VS Code audiences are Assistant (0), User (1), and Extension (2).
            part.audience.every(audience => audience === 0 || audience === 1 || audience === 2))));
}
function isDataPart(part) {
    return (typeof part === 'object' &&
        part !== null &&
        'mimeType' in part &&
        typeof part.mimeType === 'string' &&
        'data' in part &&
        node_util_1.types.isUint8Array(part.data));
}
function isToolCallPart(part) {
    return part instanceof vscode.LanguageModelToolCallPart || (typeof part === 'object' &&
        part !== null &&
        'callId' in part &&
        typeof part.callId === 'string' &&
        'name' in part &&
        typeof part.name === 'string' &&
        !('content' in part));
}
function isToolResultPart(part) {
    return part instanceof vscode.LanguageModelToolResultPart || (typeof part === 'object' &&
        part !== null &&
        'callId' in part &&
        typeof part.callId === 'string' &&
        'content' in part &&
        Array.isArray(part.content));
}
//# sourceMappingURL=convert.js.map