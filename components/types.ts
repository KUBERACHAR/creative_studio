export interface Skill {
  id: string;
  name: string;
  description: string;
  icon: string;
  promptTemplate: string;
  preferredModels: Record<string, string>;
}

export interface Usage {
  totalCostUsd: number;
  responses: number;
  generatedAssets: number;
}

export interface ModelCatalog {
  agentModels: Array<{ id: string; label: string; tag?: string }>;
  mediaModels: Partial<Record<string, Array<{ id: string; title: string }>>>;
  errors: string[];
}
