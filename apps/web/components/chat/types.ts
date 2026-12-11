export type AgentInfo = {
  id: string;
  slug: string;
  name: string;
  description: string;
  model: string;
  /** Tool names, e.g. "web_search". The API sends them; older callers may not. */
  tools?: string[];
};
