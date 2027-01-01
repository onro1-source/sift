import Anthropic from '@anthropic-ai/sdk';
import { TOOLS } from '../sift/ai.js';
const c = new Anthropic({ apiKey: 'x', dangerouslyAllowBrowser: true });
const messages: Anthropic.Beta.BetaMessageParam[] = [];
c.beta.messages.stream({ model: 'claude-opus-5-6', max_tokens: 16000, output_config: { effort: 'medium' }, cache_control: { type: 'ephemeral' }, betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default', system: 's', tools: TOOLS, messages });
