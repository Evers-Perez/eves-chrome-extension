// How a model is driven, from the settings and what the server says it supports.
import type { ModelCapabilities } from '../providers/types.ts';
import type { AgentSettings } from '../storage/settings.ts';

export function resolveModes(
  agent: AgentSettings,
  caps: ModelCapabilities | null,
): { vision: boolean; toolMode: 'native' | 'text' } {
  const vision = agent.vision === 'on' || (agent.vision === 'auto' && caps?.vision === true);
  const toolMode =
    agent.toolMode === 'auto' ? (caps && !caps.tools ? 'text' : 'native') : agent.toolMode;
  return { vision, toolMode };
}
