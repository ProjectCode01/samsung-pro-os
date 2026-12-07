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
exports.activate = activate;
exports.deactivate = deactivate;
const vscode = __importStar(require("vscode"));
const ollama_1 = require("ollama");
const provider_1 = require("./provider");
const diagnostics_1 = require("./diagnostics");
const defaultOllamaURL = 'http://127.0.0.1:11434';
const ollamaVendor = 'ollama-models';
function activate(context) {
    const output = vscode.window.createOutputChannel('Ollama');
    const provider = new provider_1.OllamaLanguageModelProvider(output);
    output.appendLine('Activated Ollama language model provider.');
    context.subscriptions.push(output, provider, vscode.lm.registerLanguageModelChatProvider(ollamaVendor, provider), vscode.commands.registerCommand('ollama.refreshModels', () => provider.refresh()), vscode.commands.registerCommand('ollama.diagnoseModels', () => diagnoseModels(output, provider)));
}
function deactivate() { }
async function diagnoseModels(output, provider) {
    output.show(true);
    output.appendLine('--- Diagnostics ---');
    provider.resetThinkingDiagnostics();
    const allVSCodeModels = await vscode.lm.selectChatModels();
    output.appendLine(`VS Code returned ${allVSCodeModels.length} total language model(s).`);
    for (const model of allVSCodeModels) {
        output.appendLine(`- ${model.vendor}/${model.id} (${model.name})`);
    }
    const ollamaVSCodeModels = allVSCodeModels.filter(model => model.vendor === ollamaVendor);
    output.appendLine(`VS Code returned ${ollamaVSCodeModels.length} Ollama language model(s).`);
    const settings = vscode.workspace.getConfiguration('ollama');
    for (const line of provider.getThinkingDiagnosticLines(settings.get('thinkingLevels'))) {
        output.appendLine(line);
    }
    await inspectDirectOllamaModels(output, provider);
    output.appendLine('--- End Diagnostics ---');
}
async function inspectDirectOllamaModels(output, provider) {
    const settings = vscode.workspace.getConfiguration('ollama');
    const workspaceEndpoint = settings.get('endpoint', defaultOllamaURL) || defaultOllamaURL;
    const selected = provider.selectDiagnosticsConfiguration({
        url: workspaceEndpoint,
        headers: getConfiguredHeaders(settings)
    });
    const { url: endpoint, headers } = selected.configuration;
    output.appendLine(`Direct Ollama API is inspecting ${configurationSourceLabel(selected.source)} at ${endpoint}.`);
    const source = new vscode.CancellationTokenSource();
    const disposables = [source];
    const ollama = new ollama_1.Ollama((0, diagnostics_1.ollamaDiagnosticsClientOptions)(endpoint, headers, (0, provider_1.createFetch)(source.token, disposables)));
    const timer = setTimeout(() => source.cancel(), 5000);
    try {
        const inspection = await (0, diagnostics_1.inspectOllamaModels)(ollama);
        if (inspection.availableModels !== undefined) {
            const availableModelNames = inspection.availableModels;
            if (availableModelNames.length > 0) {
                output.appendLine(`Direct Ollama API returned ${availableModelNames.length} model(s).`);
                for (const model of availableModelNames.slice(0, 20)) {
                    output.appendLine(`- ${model}`);
                }
                if (availableModelNames.length > 20) {
                    output.appendLine(`... ${availableModelNames.length - 20} more`);
                }
            }
        }
        else {
            output.appendLine(`Direct Ollama API failed at ${endpoint}: ${formatError(inspection.availableModelsError)}`);
        }
        if (inspection.loadedModelLines !== undefined) {
            for (const line of inspection.loadedModelLines) {
                output.appendLine(line);
            }
        }
        else {
            output.appendLine(`Could not inspect loaded Ollama models at ${endpoint}: ${formatError(inspection.loadedModelsError)}`);
        }
    }
    finally {
        clearTimeout(timer);
        (0, provider_1.disposeAll)(disposables);
    }
}
function getConfiguredHeaders(settings) {
    const configured = settings.get('headers', {});
    const headers = {};
    for (const [name, value] of Object.entries(configured)) {
        if (typeof value === 'string') {
            headers[name] = value;
        }
    }
    return headers;
}
function configurationSourceLabel(source) {
    switch (source) {
        case 'used-provider-group':
            return 'the most recently used provider group';
        case 'resolved-provider-group':
            return 'the most recently resolved provider group';
        case 'workspace-settings':
            return 'workspace settings';
    }
}
function formatError(error) {
    return error instanceof Error ? error.message : String(error);
}
//# sourceMappingURL=extension.js.map