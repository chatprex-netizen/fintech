export type AutomationItem = {
  id: string;
  name: string;
  description: string | null;
  active: boolean;
  trigger: string;
  config: string;
  templateId: string | null;
  message: string | null;
  runs: number;
  lastRunAt: string | null;
};

export type AutomationLogItem = {
  id: string;
  automationId: string;
  targetKey: string;
  status: string;
  detail: string | null;
  createdAt: string;
  automation: {
    id: string;
    name: string;
    trigger: string;
  };
};

export type TemplateRecord = {
  id: string;
  name: string;
  language: string;
  category: string;
  body: string;
  variables: string;
  status: string;
};

export type MetaStatusInfo = {
  mock: boolean;
  configured: boolean;
  phoneNumberIdMasked: string;
  wabaIdMasked: string;
  verifyToken: string;
  webhookUrl: string;
};
