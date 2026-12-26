'use strict';
// Picks the model adapter. Default is the Claude API (needs ANTHROPIC_API_KEY);
// IVYMATCH_PROVIDER=ollama uses a free local model instead.

function pickModel(provider = process.env.IVYMATCH_PROVIDER || 'claude') {
  if (provider === 'claude' && !process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    throw new Error('ANTHROPIC_API_KEY is not set. Set it in your terminal first (see README), or use IVYMATCH_PROVIDER=ollama.');
  }
  if (provider === 'claude') return require('./claude').claudeModel();
  if (provider === 'ollama' || provider === 'openai') return require('./openai_compat').openaiCompatModel();
  throw new Error(`Unknown IVYMATCH_PROVIDER "${provider}" (use ollama, openai or claude)`);
}

module.exports = { pickModel };
