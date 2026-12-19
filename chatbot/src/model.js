'use strict';
// Picks the model adapter. Default is a free local Ollama model; set
// IVYMATCH_PROVIDER=claude to use the Claude API instead.

function pickModel(provider = process.env.IVYMATCH_PROVIDER || 'ollama') {
  if (provider === 'claude') return require('./claude').claudeModel();
  if (provider === 'ollama' || provider === 'openai') return require('./openai_compat').openaiCompatModel();
  throw new Error(`Unknown IVYMATCH_PROVIDER "${provider}" (use ollama, openai or claude)`);
}

module.exports = { pickModel };
